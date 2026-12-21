import type { CoreDefRow } from '../../../core/builtins/coredef-types.js';
import { COREDEF } from '../../../core/builtins/coredef.js';
import type { WgslSpecOverload } from '../../wgsl-spec/types.js';
import { rowParameterShapes } from './row-shape.js';
import { extentsAgree, intersects, shapesAgree, type Shape } from './shape.js';
import { parseDefinitions, SpecTypes } from './spec-parameterization.js';
import { parseSpecSignature } from './spec-signature.js';

export type NoOverloadReason = 'no overload' | 'more than one overload';

export type OverloadMatch =
  | { readonly kind: 'match'; readonly overload: number }
  | { readonly kind: 'none'; readonly reason: NoOverloadReason };

function bindsTo(bound: Shape, row: Shape): boolean {
  return (
    bound.cls === row.cls &&
    extentsAgree(bound.extent, row.extent) &&
    intersects(bound.kinds, row.kinds)
  );
}

export function overloadAccepts(overload: WgslSpecOverload, rowShapes: readonly Shape[]): boolean {
  const signature = parseSpecSignature(overload.signature);
  if (signature.parameters.length !== rowShapes.length) return false;
  const types = new SpecTypes(parseDefinitions(overload.parameterization));
  const bound = new Map<string, Shape>();
  return signature.parameters.every((parameter, i) => {
    const row = rowShapes[i]!;
    if (!types.shapesOfType(parameter.type).some((shape) => shapesAgree(shape, row))) return false;
    if (!types.isMetavariable(parameter.type)) return true;
    const earlier = bound.get(parameter.type);
    if (earlier !== undefined) return bindsTo(earlier, row);
    bound.set(parameter.type, row);
    return true;
  });
}

export function matchOverload(
  row: CoreDefRow,
  overloads: readonly WgslSpecOverload[] | undefined,
  matchers: Readonly<Record<string, readonly string[]>> = COREDEF.matchers,
): OverloadMatch {
  const shapes = rowParameterShapes(row, matchers);
  const hits = (overloads ?? []).flatMap((overload, index) =>
    overloadAccepts(overload, shapes) ? [index] : [],
  );
  if (hits.length === 1) return { kind: 'match', overload: hits[0]! };
  return { kind: 'none', reason: hits.length === 0 ? 'no overload' : 'more than one overload' };
}
