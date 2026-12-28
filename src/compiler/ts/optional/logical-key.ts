import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey } from '../../../core/ir/types.js';
import { collectionKeyOf, keysOf, numericDomainOf, recordOf } from '../key-types.js';

export type Absence = 1 | 2 | 3;
export const LOGICAL_OPTIONAL = Symbol('logical optional');
export type OptionalType = ShaderType & {
  readonly [LOGICAL_OPTIONAL]?: { readonly inner: ShaderType; readonly absence: Absence };
};

export function logicalTypeKey(t: ShaderType): string {
  const logical = (t as OptionalType)[LOGICAL_OPTIONAL];
  if (logical !== undefined) {
    const base = typeKey(t);
    return logical.absence === 1 && logicalTypeKey(logical.inner) === typeKey(logical.inner)
      ? base
      : `${base}:${logical.absence}:${logicalTypeKey(logical.inner)}`;
  }
  if (t.kind === 'array')
    return t.size === undefined
      ? `array<${logicalTypeKey(t.elem)}>`
      : `array<${logicalTypeKey(t.elem)},${t.sizeOverride ?? t.size}>`;
  return typeKey(t);
}

export function identityKey(t: ShaderType): string {
  const logical = (t as OptionalType)[LOGICAL_OPTIONAL];
  if (logical !== undefined) {
    const inner = identityKey(logical.inner);
    return logical.absence === 1 && inner === typeKey(logical.inner)
      ? typeKey(t)
      : `${typeKey(t)}:${logical.absence}:${inner}`;
  }
  if (t.kind === 'array') {
    const size = t.size === undefined ? '' : `,${t.sizeOverride ?? t.size}`;
    const record = recordOf(t);
    const keys = record === undefined ? '' : `:${record.numeric === true}${listed(record.keys)}`;
    return `array<${identityKey(t.elem)}${size}>${keys}`;
  }
  if (t.kind === 'collection') {
    const value = t.value === undefined ? '' : identityKey(t.value);
    return `${typeKey(t)}${listed(keysOf(collectionKeyOf(t)))}${value}`;
  }
  return `${typeKey(t)}${listed(keysOf(t))}${listed(numericDomainOf(t))}`;
}

const listed = (values: readonly (string | number)[] | undefined): string =>
  values === undefined ? '' : JSON.stringify(values.map(String).sort());
