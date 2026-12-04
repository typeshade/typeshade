import type { Expr } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import { expandedZero, isLargeZero, largeZeroElement } from './marker.js';

export function expandLargeZeros(e: Expr, memo = new Map<Expr, Expr>()): Expr {
  const known = memo.get(e);
  if (known !== undefined) return known;
  const out = isLargeZero(e)
    ? expandedZero(e, expandLargeZeros(largeZeroElement(e), memo))
    : mapChildren(e, (c) => expandLargeZeros(c, memo));
  memo.set(e, out);
  return out;
}
