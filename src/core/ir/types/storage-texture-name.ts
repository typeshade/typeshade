import type { ShaderType } from './shader-type.js';

type StorageDim = Extract<ShaderType, { kind: 'storage-texture' }>['dim'];

export const STORAGE_TEXTURE_NAME: Readonly<Record<StorageDim, string>> = {
  '2d': 'texture_storage_2d',
  '2d-array': 'texture_storage_2d_array',
  '3d': 'texture_storage_3d',
};
