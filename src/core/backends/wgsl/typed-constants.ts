// Implements: Rule 1.3 (docs/language-design.md; traced in reqs/).

import type { Expr, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { mapChildren, mapStmtExpr } from '../../ir/visit.js';
import { constValue, type Env } from '../../passes/const-value.js';

type Reader = 'rounds' | 'compares' | 'i32' | 'u32';

const LARGEST_CONVERTED: Readonly<Record<Reader, number>> = {
  rounds: Infinity,
  compares: Infinity,
  i32: 2147483520,
  u32: 4294967040,
};

const NO_CONSTS: Env['consts'] = new Map();
const isF32 = (t: ShaderType): boolean => t.kind === 'scalar' && t.scalar === 'f32';

function isAbstractFloat(e: Expr): boolean {
  if (!isF32(e.type)) return false;
  switch (e.op) {
    case 'lit':
      return true;
    case 'unop':
      return isAbstractFloat(e.a);
    case 'binop':
      return isAbstractFloat(e.a) && isAbstractFloat(e.b);
    case 'call':
      return e.declRef === undefined && e.fn !== 'f32' && e.args.every(isAbstractFloat);
    case 'select':
      return isConstantCondition(e.cond) && isAbstractFloat(e.ifTrue) && isAbstractFloat(e.ifFalse);
    default:
      return false;
  }
}

const isConstantCondition = (e: Expr): boolean => e.op === 'lit' || comparesConstants(e);

function hasOneValue(e: Expr, reader: Reader): boolean {
  const [wide, narrow] = [Number, Math.fround].map(
    (round) => constValue(e, { consts: NO_CONSTS, round })?.[0],
  );
  if (wide === undefined || narrow === undefined || wide !== wide) return false;
  const held = Math.fround(narrow);
  if (reader === 'rounds') return Object.is(Math.fround(wide), held);
  return Object.is(wide, held) && held <= LARGEST_CONVERTED[reader];
}

const typed = (e: Expr): Expr => ({ op: 'call', type: e.type, fn: 'f32', args: [e] });

function steppedTree(e: Expr, reader: Reader): Expr {
  if (e.op === 'lit') {
    const value = Math.fround(e.value as number);
    const held = { ...e, value };
    return value > LARGEST_CONVERTED[reader] ? typed(held) : held;
  }
  const step = mapChildren(e, (c) =>
    isF32(c.type) ? steppedTree(c, 'compares') : settle(c, 'rounds'),
  );
  return reader === 'rounds' ? step : typed(step);
}

const comparesConstants = (e: Expr): boolean =>
  e.op === 'compare' && isAbstractFloat(e.a) && isAbstractFloat(e.b);

function readerOf(e: Expr): Reader {
  if (comparesConstants(e)) return 'compares';
  const converts = e.op === 'call' && e.declRef === undefined && e.args.length === 1;
  return converts && (e.fn === 'i32' || e.fn === 'u32') ? e.fn : 'rounds';
}

function settle(e: Expr, reader: Reader): Expr {
  if (isAbstractFloat(e)) return hasOneValue(e, reader) ? e : steppedTree(e, reader);
  const child = readerOf(e);
  return mapChildren(e, (c) => settle(c, child));
}

export function typeConstantFloats(m: ModuleDecl): ModuleDecl {
  const expr = (e: Expr): Expr => settle(e, 'rounds');
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, expr, stmt);
  return {
    ...m,
    consts: m.consts.map((c) =>
      c.valueExpr === undefined ? c : { ...c, valueExpr: expr(c.valueExpr) },
    ),
    vars: m.vars?.map((v) => (v.init === undefined ? v : { ...v, init: expr(v.init) })),
    funcs: m.funcs.map((f) => ({ ...f, body: f.body.map(stmt) })),
  };
}
