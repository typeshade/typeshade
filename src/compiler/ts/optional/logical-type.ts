import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey } from '../../../core/ir/types.js';

export type Absence = 1 | 2 | 3;
export const LOGICAL_OPTIONAL: unique symbol = Symbol('logical optional');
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
