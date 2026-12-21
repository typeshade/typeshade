import type { CoreDefRow } from '../../../core/builtins/coredef-types.js';
import { COREDEF } from '../../../core/builtins/coredef.js';
import type { WgslSpecOverload } from '../../wgsl-spec/types.js';
import { rowParameterShapes } from './row-shape.js';
import { extentsAgree, intersects, shapesAgree, type Shape } from './shape.js';
import { parseDefinitions, SpecTypes } from './spec-parameterization.js';
import { parseSpecSignature, type SpecSignature } from './spec-signature.js';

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

interface CompiledOverload {
  readonly signature: SpecSignature;
  readonly types: SpecTypes;
  readonly shapes: Map<string, readonly Shape[]>;
}

const compiledOverloads = new WeakMap<WgslSpecOverload, CompiledOverload>();

function compiled(overload: WgslSpecOverload): CompiledOverload {
  let known = compiledOverloads.get(overload);
  if (known === undefined) {
    known = {
      signature: parseSpecSignature(overload.signature),
      types: new SpecTypes(parseDefinitions(overload.parameterization)),
      shapes: new Map(),
    };
    compiledOverloads.set(overload, known);
  }
  return known;
}

function shapesOfType(overload: CompiledOverload, type: string): readonly Shape[] {
  let shapes = overload.shapes.get(type);
  if (shapes === undefined) {
    shapes = overload.types.shapesOfType(type);
    overload.shapes.set(type, shapes);
  }
  return shapes;
}

export function overloadAccepts(overload: WgslSpecOverload, rowShapes: readonly Shape[]): boolean {
  const { signature, types } = compiled(overload);
  if (signature.parameters.length !== rowShapes.length) return false;
  const bound = new Map<string, Shape>();
  return signature.parameters.every((parameter, i) => {
    const row = rowShapes[i]!;
    if (!shapesOfType(compiled(overload), parameter.type).some((shape) => shapesAgree(shape, row)))
      return false;
    if (!types.isMetavariable(parameter.type)) return true;
    const earlier = bound.get(parameter.type);
    if (earlier !== undefined) return bindsTo(earlier, row);
    bound.set(parameter.type, row);
    return true;
  });
}

const knownMatches = new WeakMap<readonly WgslSpecOverload[], WeakMap<CoreDefRow, OverloadMatch>>();

export function matchOverload(
  row: CoreDefRow,
  overloads: readonly WgslSpecOverload[] | undefined,
  matchers: Readonly<Record<string, readonly string[]>> = COREDEF.matchers,
): OverloadMatch {
  const memo = overloads !== undefined && matchers === COREDEF.matchers;
  const known = memo ? knownMatches.get(overloads)?.get(row) : undefined;
  if (known !== undefined) return known;
  const shapes = rowParameterShapes(row, matchers);
  const hits = (overloads ?? []).flatMap((overload, index) =>
    overloadAccepts(overload, shapes) ? [index] : [],
  );
  const verdict: OverloadMatch =
    hits.length === 1
      ? { kind: 'match', overload: hits[0]! }
      : { kind: 'none', reason: hits.length === 0 ? 'no overload' : 'more than one overload' };
  if (memo) {
    let byRow = knownMatches.get(overloads);
    if (byRow === undefined) {
      byRow = new WeakMap();
      knownMatches.set(overloads, byRow);
    }
    byRow.set(row, verdict);
  }
  return verdict;
}
