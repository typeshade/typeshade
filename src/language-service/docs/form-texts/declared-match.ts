import { WGSL_SPEC_DESCRIPTIONS } from '../../wgsl-spec/descriptions.js';
import type { WgslSpecOverload } from '../../wgsl-spec/types.js';
import { overloadAccepts } from '../spec-remarks/match-overload.js';
import type { Shape } from '../spec-remarks/shape.js';
import { declaredAlternatives, filteredParameterOf } from './declared-shapes.js';
import { parseSpecSignature } from '../spec-remarks/spec-signature.js';
import type { DeclaredFormShape, SpecNames } from './spec-names.js';

export const namesOfOverload = (overload: WgslSpecOverload): readonly string[] =>
  parseSpecSignature(overload.signature).parameters.map((p) => p.name);

const PREDECLARED_ALIAS = /^(vec[234]|mat[234]x[234])(?:[iufbh]|f16)$/;
const SQUARE_MATRIX_ALIAS = /^mat([234])$/;
const STORAGE_TEXTURE_ARGUMENTS = /(texture_storage_\w+)<[^>]*>/g;
const WORKGROUP_PLACE = /ptr<workgroup, ((?:\w|<\w+>)+)>/g;

const specFunctionOf = (name: string): string =>
  PREDECLARED_ALIAS.exec(name)?.[1] ?? name.replace(SQUARE_MATRIX_ALIAS, 'mat$1x$1');

const asDeclared = (text: string): string =>
  text.replace(STORAGE_TEXTURE_ARGUMENTS, '$1').replace(WORKGROUP_PLACE, '$1');

const rewritten = new WeakMap<readonly WgslSpecOverload[], readonly WgslSpecOverload[]>();

function overloadsOf(name: string): readonly WgslSpecOverload[] | undefined {
  const functions = WGSL_SPEC_DESCRIPTIONS.functions;
  const found = functions[name] ?? functions[specFunctionOf(name)];
  if (found === undefined) return undefined;
  let known = rewritten.get(found);
  if (known === undefined) {
    known = found.map((o) => ({
      ...o,
      signature: asDeclared(o.signature),
      parameterization: asDeclared(o.parameterization),
    }));
    rewritten.set(found, known);
  }
  return known;
}

function* assignments(slots: readonly (readonly Shape[])[]): Generator<readonly Shape[]> {
  const chosen: Shape[] = [];
  function* from(slot: number): Generator<readonly Shape[]> {
    if (slot === slots.length) {
      yield [...chosen];
      return;
    }
    for (const shape of slots[slot]!) {
      chosen[slot] = shape;
      yield* from(slot + 1);
    }
  }
  yield* from(0);
}

export function matchDeclaredForm(form: DeclaredFormShape): SpecNames {
  const overloads = overloadsOf(form.name);
  if (overloads === undefined) return { kind: 'none', reason: 'no WGSL function' };
  const slotOfType = new Map<string, number>();
  const slotTypes: string[] = [];
  const slotOfParameter = form.parameterTypes.map(filteredParameterOf).map((type) => {
    const generic = form.typeParameters.some((t) => t.name === type);
    const known = generic ? slotOfType.get(type) : undefined;
    if (known !== undefined) return known;
    slotTypes.push(type);
    if (generic) slotOfType.set(type, slotTypes.length - 1);
    return slotTypes.length - 1;
  });
  const slots = slotTypes.map((type) => declaredAlternatives(type, form.typeParameters));
  if (slots.some((alternatives) => alternatives === undefined))
    return { kind: 'none', reason: 'a type outside the matcher' };
  const hits = new Set<number>();
  for (const assignment of assignments(slots as readonly (readonly Shape[])[])) {
    const shapes = slotOfParameter.map((slot) => assignment[slot]!);
    overloads.forEach((overload, index) => {
      if (overloadAccepts(overload, shapes)) hits.add(index);
    });
  }
  const names = new Map([...hits].map((i) => [namesOfOverload(overloads[i]!).join(), i]));
  if (names.size === 0) return { kind: 'none', reason: 'no overload' };
  if (names.size > 1) return { kind: 'none', reason: 'more than one overload' };
  return { kind: 'names', names: namesOfOverload(overloads[[...hits][0]!]!) };
}
