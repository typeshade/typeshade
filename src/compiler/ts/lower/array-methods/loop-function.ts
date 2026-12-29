import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { boolT, i32T, u32T, voidT } from '../../../../core/ir/types.js';
import { lowerScalarCast } from '../../numeric.js';
import { walkingByMethod } from '../../sequence/moved.js';
import { I32_MAX } from './loop-limits.js';

export type Method =
  'map' | 'forEach' | 'some' | 'every' | 'reduce' | 'findIndex' | 'findLastIndex';

export function loopFunction(
  name: string,
  method: Method,
  f: FuncDecl,
  own: number,
  capParams: FuncDecl['params'][number][],
  arrayIn: Expr,
  arrayType: ShaderType & { kind: 'array' },
  o: {
    readonly byValue: string | undefined;
    readonly inout: boolean;
    readonly hoisted: readonly { name: string; type: ShaderType }[];
    readonly initName: string | undefined;
    readonly acc: ShaderType | undefined;
    readonly counter: string;
    readonly outName: string | undefined;
    readonly accName: string | undefined;
    readonly fixedLength: Expr | undefined;
    readonly kernel?: boolean;
    readonly shown: string;
    readonly span: Stmt['span'];
    readonly through?: readonly { readonly name: string; readonly type: ShaderType }[];
  },
): FuncDecl {
  const elem = arrayType.elem;
  const lit = (type: ShaderType, value: number | boolean): Expr => ({ op: 'lit', type, value });
  const counterT = o.kernel === true ? u32T : i32T;
  const i: Expr = { op: 'varref', type: counterT, name: o.counter };
  const index: Expr = o.kernel === true ? (lowerScalarCast('i32', i) as Expr) : i;
  const length: Expr = { op: 'call', type: u32T, fn: 'arrayLength', args: [arrayIn] };
  const bound: Expr =
    o.fixedLength ?? (o.kernel === true ? length : (lowerScalarCast('i32', length) as Expr));
  const at = (idx: Expr): Expr => ({ op: 'index', type: elem, base: arrayIn, idx });
  const caps: Expr[] = capParams.map((p) => ({ op: 'param', type: p.type, name: p.name }));
  const call = (passed: readonly Expr[]): Expr => ({
    op: 'call',
    type: f.ret,
    fn: f.name,
    args: [
      ...caps,
      ...passed.slice(0, own),
      ...(o.through ?? []).map((t): Expr => ({ op: 'param', type: t.type, name: t.name })),
    ],
    declRef: f,
  });
  const counting = (from: number, body: Stmt[]): Stmt => ({
    s: 'for',
    init: { s: 'var', name: o.counter, type: counterT, init: lit(counterT, from) },
    cond: { op: 'compare', type: boolT, cop: '<', a: i, b: bound },
    update: {
      s: 'assign',
      target: i,
      expr: { op: 'binop', type: counterT, bop: '+', a: i, b: lit(counterT, 1) },
    },
    body,
    ...(o.kernel === true
      ? { counted: { name: o.counter, op: 'add' as const, step: 1, start: from } }
      : {}),
  });
  const loop = (from: number, body: Stmt[]): Stmt => {
    const s = counting(from, body);
    if (o.kernel === true) return s;
    const by = { shown: o.shown, captured: caps.length };
    return walkingByMethod(o.span === undefined ? s : { ...s, span: o.span }, arrayIn, by);
  };
  const passed = [at(i), index, ...(arrayType.size !== undefined ? [arrayIn] : [])];
  let ret: ShaderType;
  let body: Stmt[];
  switch (method) {
    case 'map': {
      const outType: ShaderType = { kind: 'array', elem: f.ret, size: arrayType.size };
      const out: Expr = { op: 'varref', type: outType, name: o.outName! };
      ret = outType;
      body = [
        { s: 'var', name: o.outName!, type: outType },
        loop(0, [
          {
            s: 'assign',
            target: { op: 'index', type: f.ret, base: out, idx: i },
            expr: call(passed),
          },
        ]),
        { s: 'return', expr: out },
      ];
      break;
    }
    case 'forEach':
      ret = voidT;
      body = [loop(0, [{ s: 'call', expr: call(passed) }])];
      break;
    case 'some':
    case 'every': {
      const some = method === 'some';
      const test = call(passed);
      const fails: Expr = { op: 'compare', type: boolT, cop: '==', a: test, b: lit(boolT, false) };
      ret = boolT;
      if (o.kernel === true) {
        const r: Expr = { op: 'varref', type: u32T, name: o.accName! };
        body = [
          { s: 'var', name: o.accName!, type: u32T, init: lit(u32T, some ? 0 : 1) },
          loop(0, [
            {
              s: 'if',
              arms: [
                {
                  cond: some ? test : fails,
                  body: [
                    {
                      s: 'assignOp',
                      target: r,
                      bop: some ? '|' : '&',
                      expr: lit(u32T, some ? 1 : 0),
                    },
                  ],
                },
              ],
            },
          ]),
          { s: 'return', expr: { op: 'compare', type: boolT, cop: '!=', a: r, b: lit(u32T, 0) } },
        ];
        break;
      }
      body = [
        loop(0, [
          {
            s: 'if',
            arms: [{ cond: some ? test : fails, body: [{ s: 'return', expr: lit(boolT, some) }] }],
          },
        ]),
        { s: 'return', expr: lit(boolT, !some) },
      ];
      break;
    }
    case 'findIndex':
    case 'findLastIndex': {
      const last = method === 'findLastIndex';
      ret = i32T;
      if (o.kernel === true) {
        const r: Expr = { op: 'varref', type: i32T, name: o.accName! };
        const empty = last ? -1 : I32_MAX;
        body = [
          { s: 'var', name: o.accName!, type: i32T, init: lit(i32T, empty) },
          loop(0, [
            {
              s: 'if',
              arms: [
                {
                  cond: call(passed),
                  body: [
                    {
                      s: 'assign',
                      target: r,
                      expr: { op: 'call', type: i32T, fn: last ? 'max' : 'min', args: [r, index] },
                    },
                  ],
                },
              ],
            },
          ]),
          {
            s: 'return',
            expr: last
              ? r
              : {
                  op: 'select',
                  type: i32T,
                  cond: { op: 'compare', type: boolT, cop: '==', a: r, b: lit(i32T, I32_MAX) },
                  ifTrue: lit(i32T, -1),
                  ifFalse: r,
                },
          },
        ];
        break;
      }
      const k: Expr = last
        ? {
            op: 'binop',
            type: i32T,
            bop: '-',
            a: { op: 'binop', type: i32T, bop: '-', a: bound, b: lit(i32T, 1) },
            b: i,
          }
        : i;
      const at_k = [at(k), k, ...(arrayType.size !== undefined ? [arrayIn] : [])];
      body = [
        loop(0, [{ s: 'if', arms: [{ cond: call(at_k), body: [{ s: 'return', expr: k }] }] }]),
        { s: 'return', expr: lit(i32T, -1) },
      ];
      break;
    }
    case 'reduce': {
      const acc: Expr = { op: 'varref', type: o.acc!, name: o.accName! };
      const start: Expr =
        o.initName === undefined
          ? at(lit(i32T, 0))
          : { op: 'param', type: o.acc!, name: o.initName };
      ret = o.acc!;
      body = [
        { s: 'var', name: o.accName!, type: o.acc!, init: start },
        loop(o.initName === undefined ? 1 : 0, [
          { s: 'assign', target: acc, expr: call([acc, ...passed]) },
        ]),
        { s: 'return', expr: acc },
      ];
      break;
    }
  }
  return {
    name,
    params: [
      ...capParams,
      ...(o.byValue === undefined
        ? []
        : [
            {
              name: o.byValue,
              type: arrayType as ShaderType,
              ...(o.inout ? { mode: 'inout' as const } : {}),
            },
          ]),
      ...o.hoisted.map((h) => ({ name: h.name, type: h.type })),
      ...(o.initName === undefined ? [] : [{ name: o.initName, type: o.acc! }]),
    ],
    ret,
    body,
  };
}
