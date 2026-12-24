import type { Expr } from '../../core/ir/nodes.js';

const typedFloatLits = new WeakSet<Expr>();
const folding = { inDoubles: false };
const writtenValues = new WeakMap<Expr, number>();

export function withWrittenValue(lit: Expr, written: number): Expr {
  writtenValues.set(lit, written);
  return lit;
}

export const writtenValueOf = (lit: Expr, value: number): number => writtenValues.get(lit) ?? value;

export function foldingInDoubles<T>(lower: () => T): T {
  const outer = folding.inDoubles;
  folding.inDoubles = true;
  try {
    return lower();
  } finally {
    folding.inDoubles = outer;
  }
}

export const foldsInDoubles = (): boolean => folding.inDoubles;

export function typedFloatLit(lit: Expr, written?: number): Expr {
  typedFloatLits.add(lit);
  const value = lit.op === 'lit' && typeof lit.value === 'number' ? Math.fround(lit.value) : NaN;
  return withWrittenValue(lit, written ?? value);
}

export const holdsConversion = (expr: Expr): boolean => typedFloatLits.has(expr);

const converted = new WeakSet<Expr>();

export function convertedLit(lit: Expr): Expr {
  converted.add(lit);
  return lit;
}

export const isWrittenNumber = (lit: Expr): boolean => !holdsConversion(lit) && !converted.has(lit);

export const isTypedFloatLit = (expr: Expr): boolean => !folding.inDoubles && holdsConversion(expr);
