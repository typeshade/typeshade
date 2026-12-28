import {
  textureDepth2dT,
  textureDepth2dArrayT,
  textureDepthCubeT,
  textureDepthCubeArrayT,
  textureDepthMultisampled2dT,
  samplerT,
  samplerComparisonT,
  type ShaderType,
} from '../../../core/ir/types.js';

export const HANDLE_MAP: Readonly<Record<string, ShaderType>> = {
  sampler: samplerT,
  sampler_comparison: samplerComparisonT,
  texture_depth_2d: textureDepth2dT,
  texture_depth_2d_array: textureDepth2dArrayT,
  texture_depth_cube: textureDepthCubeT,
  texture_depth_cube_array: textureDepthCubeArrayT,
  texture_depth_multisampled_2d: textureDepthMultisampled2dT,
};

export const TEXTURE_DIM: Readonly<
  Record<string, '2d' | '2d-array' | 'cube' | '3d' | '1d' | 'cube-array' | '2d-ms'>
> = {
  texture_2d: '2d',
  texture_2d_array: '2d-array',
  texture_cube: 'cube',
  texture_3d: '3d',
  texture_1d: '1d',
  texture_cube_array: 'cube-array',
  texture_multisampled_2d: '2d-ms',
};

export const STORAGE_TEXTURE_DIM: Readonly<
  Record<string, Extract<ShaderType, { kind: 'storage-texture' }>['dim']>
> = {
  texture_storage_2d: '2d',
  texture_storage_2d_array: '2d-array',
  texture_storage_3d: '3d',
};
