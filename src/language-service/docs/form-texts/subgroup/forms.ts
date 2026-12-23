import { ENGLISH } from '../../text/en/index.js';
import type { ElementKind } from '../../text/form-types/subgroup-texture.js';
import type { FormText, FormTexts } from '../types.js';

const t = ENGLISH.forms.subgroup;

export const vectorKey = (name: string, kind: ElementKind, extra: string = ''): string =>
  `fn ${name}<N: num, T: ${kind}>(vec<N, T>${extra}) -> vec<N, T>`;

export const scalarKey = (name: string, kind: ElementKind, extra: string = ''): string =>
  `fn ${name}<T: ${kind}>(T${extra}) -> T`;

export interface LaneOperation {
  readonly kind: ElementKind;
  readonly extra?: string;
  readonly params: readonly string[];
  returns(vector: boolean): string;
}

const entryOf = (
  operation: LaneOperation,
  typeParam: Readonly<Record<string, string>>,
  vector: boolean,
): FormText => ({
  typeParams: typeParam,
  params: operation.params,
  returns: operation.returns(vector),
});

export function bothForms(name: string, operation: LaneOperation): FormTexts {
  return {
    [vectorKey(name, operation.kind, operation.extra)]: entryOf(
      operation,
      { V: t.vectorType(operation.kind) },
      true,
    ),
    [scalarKey(name, operation.kind, operation.extra)]: entryOf(
      operation,
      { Value: t.scalarType(operation.kind) },
      false,
    ),
  };
}
