import type { Expr } from '../../core/ir/nodes.js';

const typedFloatLits = new WeakSet<Expr>();
const writtenValues = new WeakMap<Expr, number>();

export function withWrittenValue(lit: Expr, written: number): Expr {
  writtenValues.set(lit, written);
  return lit;
}

export const writtenValueOf = (lit: Expr, value: number): number => writtenValues.get(lit) ?? value;

export function typedFloatLit(lit: Expr, written?: number): Expr {
  typedFloatLits.add(lit);
  const value = lit.op === 'lit' && typeof lit.value === 'number' ? Math.fround(lit.value) : NaN;
  return withWrittenValue(lit, written ?? value);
}

export const isTypedFloatLit = (expr: Expr): boolean => typedFloatLits.has(expr);
