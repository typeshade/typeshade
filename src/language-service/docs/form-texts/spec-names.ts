import type { CoreDefRow } from '../../../core/builtins/coredef-types.js';
import type { DeclaredTypeParameter } from '../../ambient/declared-function.js';
import { WGSL_SPEC_DESCRIPTIONS } from '../../wgsl-spec/descriptions.js';
import { COREDEF } from '../../../core/builtins/coredef.js';
import { ENGLISH } from '../text/en/index.js';
import { matchOverload, overloadAccepts } from '../spec-remarks/match-overload.js';
import { rowParameterShapes } from '../spec-remarks/row-shape.js';
import { matchDeclaredForm, namesOfOverload } from './declared-match.js';

export interface DeclaredFormShape {
  readonly name: string;
  readonly typeParameters: readonly DeclaredTypeParameter[];
  readonly parameterTypes: readonly string[];
}

export type NoSpecNamesReason =
  'no WGSL function' | 'no overload' | 'more than one overload' | 'a type outside the matcher';

export type SpecNames =
  | { readonly kind: 'names'; readonly names: readonly string[] }
  | { readonly kind: 'none'; readonly reason: NoSpecNamesReason };

function namesOfRow(row: CoreDefRow): SpecNames {
  const overloads = WGSL_SPEC_DESCRIPTIONS.functions[row.name];
  if (overloads === undefined) return { kind: 'none', reason: 'no WGSL function' };
  const verdict = matchOverload(row, overloads);
  if (verdict.kind === 'match')
    return {
      kind: 'names',
      names: namesOfOverload(overloads[verdict.overload]!),
    };
  if (verdict.reason === 'no overload') return { kind: 'none', reason: verdict.reason };
  const shapes = rowParameterShapes(row, COREDEF.matchers);
  const hits = overloads.filter((overload) => overloadAccepts(overload, shapes));
  const names = new Set(hits.map((overload) => namesOfOverload(overload).join()));
  return names.size === 1
    ? { kind: 'names', names: namesOfOverload(hits[0]!) }
    : { kind: 'none', reason: verdict.reason };
}

export function specNamesOf(form: DeclaredFormShape, row: CoreDefRow | undefined): SpecNames {
  return row === undefined ? matchDeclaredForm(form) : namesOfRow(row);
}

export function specParameterNames(
  form: DeclaredFormShape,
  row: CoreDefRow | undefined,
): readonly string[] | undefined {
  const found = specNamesOf(form, row);
  return found.kind === 'names' ? found.names : undefined;
}

export function withSpecName(text: string, declared: string, specification: string | undefined) {
  return specification === undefined || specification === declared
    ? text
    : ENGLISH.forms.specificationName(text, specification);
}
