import type { Expr } from './nodes.js';
import type { ShaderType } from './types.js';

export const ZERO_ARRAY_LITERAL_LIMIT = 16384;

type ArrayType = Extract<ShaderType, { kind: 'array' }>;
export type ZeroArray = Extract<Expr, { op: 'construct' }> & { readonly type: ArrayType };

export function isZeroArray(e: Expr): e is ZeroArray {
  return e.op === 'construct' && e.type.kind === 'array' && e.args.length === 0;
}

function literalCount(e: Expr): number {
  if (e.op !== 'construct') return 1;
  if (isZeroArray(e)) return 1;
  return e.args.reduce((sum, a) => sum + literalCount(a), 1);
}

export function isZeroValue(e: Expr): boolean {
  if (e.op === 'lit') return e.value === 0 || e.value === false;
  if (e.op !== 'construct') return false;
  return isZeroArray(e) || (e.args.length > 0 && e.args.every(isZeroValue));
}

export function zeroArrayOf(type: ArrayType, elem: Expr): Expr {
  const size = type.size ?? 0;
  if (!(size * literalCount(elem) <= ZERO_ARRAY_LITERAL_LIMIT))
    return { op: 'construct', type, args: [] };
  return { op: 'construct', type, args: Array.from({ length: size }, () => elem) };
}

export function zeroArrayIsLiteral(size: number, elemTextLength: number): boolean {
  return size * elemTextLength <= ZERO_ARRAY_LITERAL_LIMIT * 16;
}
