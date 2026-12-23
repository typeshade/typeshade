// Implements: Rule 11.12 (docs/language-design.md; traced in reqs/).
import type { BinOp, Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../ir/visit.js';
import { constantBitField } from './constant-bit-field.js';
import { floatToIntHelper, intDivHelper, settledRight, shiftNeedsMask } from '../glsl-int.js';
import {
  elemOf,
  rangeOfExpr,
  rangeOfType,
  writesNoArgument,
  type ValueRange,
} from './value-range.js';
import { integerCastOf } from '../../ir/cast-of.js';

type Ranges = ReadonlyMap<string, ValueRange>;
type ForStmt = Extract<Stmt, { s: 'for' }>;

function rootName(e: Expr): string | undefined {
  if (e.op === 'varref') return e.name;
  return e.op === 'member' || e.op === 'index' ? rootName(e.base) : undefined;
}

function hasRaw(body: readonly Stmt[]): boolean {
  let found = false;
  const walk = (s: Stmt): void => {
    found ||= s.s === 'raw' || s.s === 'placeholder';
    eachStmtExpr(s, () => undefined, walk);
  };
  body.forEach(walk);
  return found;
}

function writtenNames(
  body: readonly Stmt[],
  funcs: ReadonlyMap<string, FuncDecl>,
): ReadonlySet<string> {
  const written = new Set<string>();
  const add = (e: Expr): void => {
    const name = rootName(e);
    if (name !== undefined) written.add(name);
  };
  const seeCall = (e: Expr): void => {
    if (e.op !== 'call') return;
    const callee = funcs.get(e.fn);
    if (callee === undefined && writesNoArgument(e.fn)) return;
    e.args.forEach((a, i) => {
      if (callee === undefined || callee.params[i]?.mode === 'inout') add(a);
    });
  };
  const walk = (s: Stmt): void => {
    if (s.s === 'assign' || s.s === 'assignOp') add(s.target);
    eachStmtExpr(s, (e) => eachExpr(e, seeCall), walk);
  };
  body.forEach(walk);
  return written;
}

function countedStep(loop: ForStmt, name: string): number | undefined {
  const u = loop.update;
  const isCounter = (e: Expr): boolean => e.op === 'varref' && e.name === name;
  const literal = (e: Expr): number | undefined =>
    e.op === 'lit' && typeof e.value === 'number' ? e.value : undefined;
  if (u.s === 'assignOp' && u.bop === '+' && isCounter(u.target)) return literal(u.expr);
  if (u.s !== 'assign' || !isCounter(u.target)) return undefined;
  const sum = u.expr;
  return sum.op === 'binop' && sum.bop === '+' && isCounter(sum.a) ? literal(sum.b) : undefined;
}

function settles(bop: BinOp, a: ValueRange, b: ValueRange | undefined): boolean {
  if (b === undefined) return false;
  if (bop === '<<' || bop === '>>') return b.lo >= 0 && b.hi <= 31;
  if (bop === '%') return a.lo >= 0 && b.lo >= 1;
  return b.lo >= 1 || b.hi <= -2 || (b.hi <= -1 && a.lo > -2147483648);
}

export function settleIntegers(m: ModuleDecl, fullPrecision: boolean): ModuleDecl {
  const funcs = new Map(m.funcs.map((f) => [f.name, f]));
  const declared: ReadonlySet<string> = new Set(funcs.keys());
  const consts = new Map<string, ValueRange>();

  const rangeIn = (e: Expr, ranges: Ranges): ValueRange | undefined =>
    rangeOfExpr(e, {
      ofName: (n) => (n.op === 'constref' ? consts : ranges).get(n.name),
      declared,
      fullPrecision,
    });

  for (const c of m.consts) {
    if (elemOf(c.type) === undefined) continue;
    const value: Expr = c.valueExpr ?? { op: 'lit', type: c.type, value: c.wgslValue };
    const r = rangeIn(value, new Map());
    if (r !== undefined) consts.set(c.name, r);
  }

  const right = (bop: BinOp, a: Expr, b: Expr, ranges: Ranges): Expr => {
    const type = rangeOfType(a.type);
    if (type === undefined) return b;
    if (intDivHelper(bop, b, a.type) === undefined && !shiftNeedsMask(bop, b)) return b;
    return settles(bop, rangeIn(a, ranges) ?? type, rangeIn(b, ranges)) ? settledRight(b) : b;
  };

  const hasEffect = (e: Expr): boolean => {
    let found = false;
    eachExpr(e, (x) => {
      found ||= x.op === 'call' && (declared.has(x.fn) || !writesNoArgument(x.fn));
    });
    return found;
  };

  const constantOf = (e: Expr, ranges: Ranges): number | undefined => {
    if (hasEffect(e)) return undefined;
    const r = rangeIn(e, ranges);
    return r !== undefined && r.lo === r.hi ? r.lo : undefined;
  };

  const bitField = (x: Extract<Expr, { op: 'call' }>, ranges: Ranges): Expr => {
    const offset = constantOf(x.args[1]!, ranges);
    const count = constantOf(x.args[2]!, ranges);
    if (offset === undefined || count === undefined) return x;
    return constantBitField(x.args[0]!, offset, count) ?? x;
  };

  const rewrite = (e: Expr, ranges: Ranges): Expr => {
    const x = mapChildren(e, (c) => rewrite(c, ranges));
    if (x.op === 'binop') return { ...x, b: right(x.bop, x.a, x.b, ranges) };
    if (x.op !== 'call' || declared.has(x.fn)) return x;
    if (x.fn === 'extractBits') return bitField(x, ranges);
    if (x.args.length !== 1) return x;
    const cast = integerCastOf(x);
    if (cast === undefined || x.type.kind !== 'scalar') return x;
    const source = x.args[0]!;
    if (floatToIntHelper(x.type, source.type) === undefined) return x;
    const r = rangeIn(source, ranges);
    const holds =
      r !== undefined &&
      (cast === 'u32'
        ? r.lo >= 0 && r.hi <= 4294967040
        : r.lo >= -2147483648 && r.hi <= 2147483520);
    return holds ? { op: 'construct', type: x.type, args: [source] } : x;
  };

  const settledBody = (
    body: readonly Stmt[],
    outer: Ranges,
    written: ReadonlySet<string>,
  ): Stmt[] => {
    const ranges = new Map(outer);
    const nested = (inner: readonly Stmt[], at: Ranges = ranges): Stmt[] =>
      settledBody(inner, at, written);
    const declare = (name: string, init: Expr | undefined): void => {
      const r = init !== undefined && !written.has(name) ? rangeIn(init, ranges) : undefined;
      if (r === undefined) ranges.delete(name);
      else ranges.set(name, r);
    };
    return body.map((s): Stmt => {
      const f = (e: Expr): Expr => rewrite(e, ranges);
      switch (s.s) {
        case 'let':
        case 'var': {
          const out = mapStmtExpr(s, f);
          declare(s.name, s.s === 'let' ? s.expr : s.init);
          return out;
        }
        case 'assignOp':
          return { ...s, target: f(s.target), expr: right(s.bop, s.target, f(s.expr), ranges) };
        case 'if':
          return {
            ...s,
            arms: s.arms.map((a) => ({ cond: f(a.cond), body: nested(a.body) })),
            elseBody: s.elseBody && nested(s.elseBody),
          };
        case 'switch':
          return {
            ...s,
            scrut: f(s.scrut),
            cases: s.cases.map((c) => ({ values: c.values, body: nested(c.body) })),
            defaultBody: s.defaultBody && nested(s.defaultBody),
          };
        case 'for': {
          const { header, body: inner } = loopRanges(s, ranges);
          return {
            ...s,
            init: nested([s.init])[0]!,
            cond: rewrite(s.cond, header),
            update: nested([s.update], inner)[0]!,
            body: nested(s.body, inner),
          };
        }
        default:
          return mapStmtExpr(s, f);
      }
    });
  };

  const loopRanges = (loop: ForStmt, outer: Ranges): { header: Ranges; body: Ranges } => {
    const init = loop.init;
    if (init.s !== 'var') return { header: outer, body: outer };
    const header = new Map(outer);
    header.delete(init.name);
    const unknown = { header, body: header };
    const type = rangeOfType(init.type);
    const step = countedStep(loop, init.name);
    const c = loop.cond;
    if (type === undefined || init.init === undefined || step === undefined || step < 1)
      return unknown;
    if (writtenNames([...loop.body, { s: 'call', expr: c }], funcs).has(init.name)) return unknown;
    if (c.op !== 'compare' || (c.cop !== '<' && c.cop !== '<=')) return unknown;
    if (c.a.op !== 'varref' || c.a.name !== init.name) return unknown;
    const start = rangeIn(init.init, outer);
    const bound = rangeIn(c.b, header);
    if (start === undefined || bound === undefined) return unknown;
    const hi = c.cop === '<' ? bound.hi - 1 : bound.hi;
    if (hi + step > type.hi) return unknown;
    return {
      header: new Map(header).set(init.name, { lo: start.lo, hi: Math.max(start.hi, hi + step) }),
      body: new Map(header).set(init.name, { lo: start.lo, hi: Math.max(start.lo, hi) }),
    };
  };

  return {
    ...m,
    funcs: m.funcs.map((f) =>
      hasRaw(f.body)
        ? f
        : { ...f, body: settledBody(f.body, new Map(), writtenNames(f.body, funcs)) },
    ),
  };
}
