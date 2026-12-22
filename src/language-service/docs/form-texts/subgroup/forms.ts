import type { FormText, FormTexts } from '../types.js';

export type ElementKind = 'fiu32_f16' | 'iu32';

const COMPONENTS: Readonly<Record<ElementKind, string>> = {
  fiu32_f16: '`f32`, `i32` or `u32`',
  iu32: '`i32` or `u32`',
};

export const vectorKey = (name: string, kind: ElementKind, extra: string = ''): string =>
  `fn ${name}<N: num, T: ${kind}>(vec<N, T>${extra}) -> vec<N, T>`;

export const scalarKey = (name: string, kind: ElementKind, extra: string = ''): string =>
  `fn ${name}<T: ${kind}>(T${extra}) -> T`;

export interface LaneOperation {
  readonly kind: ElementKind;
  readonly extra?: string;
  readonly params: readonly string[];
  readonly returns: string;
  readonly componentwise?: boolean;
}

const entryOf = (
  operation: LaneOperation,
  typeParam: Readonly<Record<string, string>>,
  vector: boolean,
): FormText => ({
  typeParams: typeParam,
  params: operation.params,
  returns:
    vector && operation.componentwise === true
      ? `${operation.returns} Each component is reduced on its own.`
      : operation.returns,
});

export function bothForms(name: string, operation: LaneOperation): FormTexts {
  const components = COMPONENTS[operation.kind];
  return {
    [vectorKey(name, operation.kind, operation.extra)]: entryOf(
      operation,
      {
        V: `The vector type of \`value\`. Its components are ${components}.`,
      },
      true,
    ),
    [scalarKey(name, operation.kind, operation.extra)]: entryOf(
      operation,
      {
        Value: `The scalar type of \`value\`: ${components}.`,
      },
      false,
    ),
  };
}
