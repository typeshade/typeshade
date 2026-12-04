import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';

export const LARGE_ZERO_LIMIT = 65536;

type ArrayType = Extract<ShaderType, { kind: 'array' }>;

export type LargeZero = Extract<Expr, { op: 'construct' }> & { readonly type: ArrayType };

export function isLargeZero(e: Expr): e is LargeZero {
  return (
    e.op === 'construct' &&
    e.type.kind === 'array' &&
    e.type.size !== undefined &&
    e.type.size !== 1 &&
    e.args.length === 1
  );
}

export function largeZeroElement(marker: LargeZero): Expr {
  return marker.args[0]!;
}

export function literalCount(e: Expr): number {
  if (e.op !== 'construct' || isLargeZero(e)) return 1;
  return e.args.reduce((sum, a) => sum + literalCount(a), 1);
}

export function zeroArrayOf(type: ArrayType, elem: Expr): Expr {
  const size = type.size ?? 0;
  if (size === 1 || size * literalCount(elem) <= LARGE_ZERO_LIMIT)
    return { op: 'construct', type, args: Array.from({ length: size }, () => elem) };
  return { op: 'construct', type, args: [elem] };
}

export function expandedZero(marker: LargeZero, elem: Expr): Expr {
  return {
    op: 'construct',
    type: marker.type,
    args: Array.from({ length: marker.type.size! }, () => elem),
  };
}

export function isZeroValue(e: Expr): boolean {
  if (e.op === 'lit') return Object.is(e.value, 0) || e.value === false;
  if (e.op !== 'construct') return false;
  return isLargeZero(e) || (e.args.length > 0 && e.args.every(isZeroValue));
}
