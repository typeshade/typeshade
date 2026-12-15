import type { Expr, FuncDecl, Stmt } from '../../ir/index.js';
import { u32T, vec2uT, vec3uT, voidT } from '../../ir/types.js';
import {
  FALLBACK_NAMES,
  MAX_KIND,
  MIN_KIND,
  REQUEST_WORDS,
  RESOLVE_WORKGROUP,
  siteId,
} from './names.js';
import type { SiteClass } from './sites.js';
import { add, and, call, cmp, index, lit, member, mul, or, param, ref, vec2u } from './builders.js';

const logRef = (): Expr =>
  ref(FALLBACK_NAMES.binding, { kind: 'struct', name: FALLBACK_NAMES.struct });
const data = (at: Expr): Expr =>
  index(member(logRef(), 'data', { kind: 'array', elem: u32T }), at, u32T);
const dataArray = (): Expr => member(logRef(), 'data', { kind: 'array', elem: u32T });
const countOf = (): Expr => member(logRef(), 'count', { kind: 'atomic', elem: 'u32' });

export function resolveName(entry: string): string {
  return `${entry}${FALLBACK_NAMES.resolveSuffix}`;
}

export function pushFn(): FuncDecl {
  const at = ref('_aq_at', u32T);
  const base = ref('_aq_b', u32T);
  const word = (k: number): Expr => (k === 0 ? base : add(base, lit(k)));
  const body: Stmt[] = [
    { s: 'let', name: '_aq_at', expr: call('atomicAdd', u32T, [countOf(), lit(1)]) },
    {
      s: 'let',
      name: '_aq_cap',
      expr: {
        op: 'binop',
        type: u32T,
        bop: '/',
        a: call('arrayLength', u32T, [dataArray()]),
        b: lit(REQUEST_WORDS),
      },
    },
    {
      s: 'if',
      arms: [
        {
          cond: cmp('<', at, ref('_aq_cap', u32T)),
          body: [
            { s: 'let', name: '_aq_b', expr: mul(at, lit(REQUEST_WORDS)) },
            { s: 'assign', target: data(word(0)), expr: param('site', u32T) },
            { s: 'assign', target: data(word(1)), expr: param('idx', u32T) },
            { s: 'assign', target: data(word(2)), expr: member(param('v', vec2uT), 'x', u32T) },
            { s: 'assign', target: data(word(3)), expr: member(param('v', vec2uT), 'y', u32T) },
          ],
        },
      ],
    },
  ];
  return {
    name: FALLBACK_NAMES.push,
    params: [
      { name: 'site', type: u32T },
      { name: 'idx', type: u32T },
      { name: 'v', type: vec2uT },
    ],
    ret: voidT,
    body,
  };
}

function elementAt(e: Expr, at: string): Expr {
  switch (e.op) {
    case 'member':
      return { ...e, base: elementAt(e.base, at) };
    case 'index':
      return { ...e, base: elementAt(e.base, at), idx: ref(at, u32T) };
    default:
      return e;
  }
}

function pass(c: SiteClass, kind: number): Stmt {
  const i = `_aq_i${c.id}`;
  const r = `_aq_r${c.id}_${kind}`;
  const b = `_aq_b${c.id}_${kind}`;
  const v = `_aq_v${c.id}_${kind}`;
  const cur = `_aq_cur${c.id}`;
  const op = kind === MAX_KIND ? '>' : '<';
  const curRef = ref(cur, vec2uT);
  const vRef = ref(v, vec2uT);
  const field = (e: Expr, f: 'x' | 'y'): Expr => member(e, f, u32T);
  const better = or(
    cmp(op, field(vRef, 'y'), field(curRef, 'y')),
    and(
      cmp('==', field(vRef, 'y'), field(curRef, 'y')),
      cmp(op, field(vRef, 'x'), field(curRef, 'x')),
    ),
  );
  const word = (k: number): Expr => data(k === 0 ? ref(b, u32T) : add(ref(b, u32T), lit(k)));
  return {
    s: 'for',
    init: { s: 'var', name: r, type: u32T, init: lit(0) },
    cond: cmp('<', ref(r, u32T), ref('_aq_count', u32T)),
    update: { s: 'assignOp', target: ref(r, u32T), bop: '+', expr: lit(1) },
    body: [
      { s: 'let', name: b, expr: mul(ref(r, u32T), lit(REQUEST_WORDS)) },
      {
        s: 'if',
        arms: [
          {
            cond: and(
              cmp('==', word(0), lit(siteId(c.id, kind))),
              cmp('==', word(1), ref(i, u32T)),
            ),
            body: [
              { s: 'let', name: v, expr: vec2u(word(2), word(3)) },
              {
                s: 'if',
                arms: [{ cond: better, body: [{ s: 'assign', target: curRef, expr: vRef }] }],
              },
            ],
          },
        ],
      },
    ],
  };
}

function foldClass(c: SiteClass): Stmt[] {
  const i = `_aq_i${c.id}`;
  const cur = `_aq_cur${c.id}`;
  const target = elementAt(c.element, i);
  return [
    { s: 'let', name: `_aq_n${c.id}`, expr: c.count },
    {
      s: 'for',
      init: { s: 'var', name: i, type: u32T, init: member(param('_aq_g', vec3uT), 'x', u32T) },
      cond: cmp('<', ref(i, u32T), ref(`_aq_n${c.id}`, u32T)),
      update: { s: 'assignOp', target: ref(i, u32T), bop: '+', expr: ref('_aq_stride', u32T) },
      body: [
        { s: 'var', name: cur, type: vec2uT, init: target },
        ...(c.hasMax ? [pass(c, MAX_KIND)] : []),
        ...(c.hasMin ? [pass(c, MIN_KIND)] : []),
        { s: 'assign', target, expr: ref(cur, vec2uT) },
      ],
    },
  ];
}

export function resolveEntry(entry: string, classes: readonly SiteClass[]): FuncDecl {
  const count: Expr = call('min', u32T, [
    call('atomicLoad', u32T, [countOf()]),
    {
      op: 'binop',
      type: u32T,
      bop: '/',
      a: call('arrayLength', u32T, [dataArray()]),
      b: lit(REQUEST_WORDS),
    },
  ]);
  return {
    name: resolveName(entry),
    params: [
      { name: '_aq_g', type: vec3uT, builtin: 'global_invocation_id' },
      { name: '_aq_nwg', type: vec3uT, builtin: 'num_workgroups' },
    ],
    ret: voidT,
    body: [
      { s: 'let', name: '_aq_count', expr: count },
      {
        s: 'let',
        name: '_aq_stride',
        expr: mul(member(param('_aq_nwg', vec3uT), 'x', u32T), lit(RESOLVE_WORKGROUP)),
      },
      ...classes.flatMap(foldClass),
    ],
    attrs: [`@compute @workgroup_size(${RESOLVE_WORKGROUP})`],
    stage: 'compute',
    workgroupSize: RESOLVE_WORKGROUP,
  };
}
