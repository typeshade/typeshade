import type { Expr } from '../../../core/ir/nodes.js';
import type { ArrayShape } from './limits.js';
import { MAX_ELEMENTS_OUTSIDE_STORAGE } from './max-elements.js';

export function elementsOrStandIn(type: ArrayShape, element: Expr): Expr {
  const size = type.size ?? 0;
  if (!(size <= MAX_ELEMENTS_OUTSIDE_STORAGE)) return { op: 'construct', type, args: [] };
  return { op: 'construct', type, args: Array.from({ length: size }, () => element) };
}
