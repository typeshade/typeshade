import type { ShaderType } from '../../core/ir/types.js';

type ArrayType = ShaderType & { readonly kind: 'array' };

export const lengthIsKnown = (type: ArrayType): type is ArrayType & { readonly size: number } =>
  type.size !== undefined && type.sizeOverride === undefined;

export const arraySize = (type: ShaderType): number | undefined =>
  type.kind === 'array' && lengthIsKnown(type) ? type.size : undefined;
