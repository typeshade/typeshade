import { UnsupportedFeatureError, type Backend } from './backend.js';
import type { Expr } from './ir/nodes.js';
import { isZeroArray } from './ir/zero-array.js';

export function emitConstruct(
  e: Extract<Expr, { op: 'construct' }>,
  be: Backend,
  r: (x: Expr) => string,
): string {
  if (isZeroArray(e)) {
    if (be.id !== 'wgsl')
      throw new UnsupportedFeatureError(
        `${be.id}: ${be.typeName(e.type)} is too large to write out element by element, and ` +
          `this target has no zero-value constructor for an array.`,
      );
    return `${be.typeName(e.type)}()`;
  }
  // Why: an integer vector of one float vector is a conversion, as `i32(x)` is (Rule 11.12).
  if (e.args.length === 1 && e.type.kind === 'vec' && be.floatToInt !== undefined) {
    const settled = be.floatToInt(e.type, e.args[0]!.type, r(e.args[0]!));
    if (settled !== undefined) return settled;
  }
  return `${be.typeName(e.type)}(${e.args.map(r).join(', ')})`;
}
