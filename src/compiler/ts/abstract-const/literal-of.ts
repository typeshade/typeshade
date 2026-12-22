import type { Expr } from '../../../core/ir/nodes.js';
import { f32T } from '../../../core/ir/types.js';
import { scalarBin } from '../../../core/scalar-arith.js';
import { isTypedFloatLit, typedFloatLit } from '../typed-float-lit.js';
import type { AbstractConst } from './types.js';

const readByExpr = new WeakMap<Expr, AbstractConst>();

export function noteConstantRead(expr: Expr, info: AbstractConst): void {
  readByExpr.set(expr, info);
}

const ARITHMETIC: ReadonlySet<string> = new Set(['+', '-', '*', '/', '%']);

interface Folded {
  readonly value: number;
  readonly typed: boolean;
}

function folded(e: Expr): Folded | undefined {
  const read = readByExpr.get(e);
  if (read !== undefined) return { value: read.value, typed: false };
  if (e.op === 'lit') {
    return typeof e.value === 'number' ? { value: e.value, typed: isTypedFloatLit(e) } : undefined;
  }
  if (e.op === 'unop') {
    const a = folded(e.a);
    return a === undefined ? undefined : { ...a, value: -a.value };
  }
  if (e.op !== 'binop' || !ARITHMETIC.has(e.bop)) return undefined;
  const a = folded(e.a);
  const b = folded(e.b);
  if (a === undefined || b === undefined) return undefined;
  if ((e.bop === '/' || e.bop === '%') && b.value === 0) return undefined;
  const typed = a.typed || b.typed;
  const held = typed ? Math.fround : Number;
  return { value: held(scalarBin(e.bop, held(a.value), held(b.value))), typed };
}

function readsConstant(e: Expr): boolean {
  if (readByExpr.has(e)) return true;
  if (e.op === 'unop') return readsConstant(e.a);
  return e.op === 'binop' && (readsConstant(e.a) || readsConstant(e.b));
}

export function abstractLiteralOf(expr: Expr): Expr | undefined {
  const result = readsConstant(expr) ? folded(expr) : undefined;
  if (result === undefined) return undefined;
  const lit: Expr = { op: 'lit', type: f32T, value: result.value };
  return result.typed ? typedFloatLit(lit) : lit;
}
