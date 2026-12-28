import type { Expr } from '../../core/ir/nodes.js';
import { nodeMark } from './node-mark.js';

const typedFloats = nodeMark<true>('typed float');
const writtenValues = nodeMark<number>('written value');
const conversions = nodeMark<true>('converted number');
const folding = { inDoubles: false };

export const withWrittenValue = (lit: Expr, written: number): Expr =>
  writtenValues.put(lit, written);

export const writtenValueOf = (lit: Expr, value: number): number => writtenValues.of(lit) ?? value;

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
  const value = lit.op === 'lit' && typeof lit.value === 'number' ? Math.fround(lit.value) : NaN;
  return withWrittenValue(typedFloats.put(lit, true), written ?? value);
}

export const holdsConversion = (expr: Expr): boolean => typedFloats.of(expr) === true;

export const convertedLit = (lit: Expr): Expr => conversions.put(lit, true);

export const isWrittenNumber = (lit: Expr): boolean =>
  !holdsConversion(lit) && conversions.of(lit) !== true;

export const isTypedFloatLit = (expr: Expr): boolean => !folding.inDoubles && holdsConversion(expr);
