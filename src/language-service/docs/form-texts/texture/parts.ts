import type { FormText } from '../types.js';

export const key = (name: string, ...types: string[]): string => `${name}(${types.join(', ')})`;

export const ELEMENT = 'The sampled element type of `texture`: `f32`, `i32` or `u32`.';
export const FORMAT = 'The texel format of `texture`, such as `"rgba8unorm"` or `"r32uint"`.';
export const LOAD_ACCESS = 'The access mode of `texture`: `"read"` or `"read_write"`.';
export const STORE_ACCESS = 'The access mode of `texture`: `"write"` or `"read_write"`.';
export const ACCESS = 'The access mode of `texture`: `"read"`, `"write"` or `"read_write"`.';
export const ELEMENT_TYPE_PARAMS: FormText['typeParams'] = { E: ELEMENT };
export const STORAGE_TYPE_PARAMS: FormText['typeParams'] = { F: FORMAT, A: ACCESS };
export const LOAD_TYPE_PARAMS: FormText['typeParams'] = { F: FORMAT, A: LOAD_ACCESS };
export const STORE_TYPE_PARAMS: FormText['typeParams'] = { F: FORMAT, A: STORE_ACCESS };

export const SAMPLED_2D = 'The 2D float texture to sample.';
export const SAMPLED_2D_ARRAY = 'The 2D array float texture to sample.';
export const SAMPLED_CUBE = 'The cube float texture to sample.';
export const SAMPLED_CUBE_ARRAY = 'The cube array float texture to sample.';
export const SAMPLED_3D = 'The 3D float texture to sample.';
export const SAMPLED_1D = 'The 1D float texture to sample.';
export const DEPTH_2D = 'The 2D depth texture to read.';
export const DEPTH_2D_ARRAY = 'The 2D array depth texture to read.';
export const DEPTH_CUBE = 'The cube depth texture to read.';
export const DEPTH_CUBE_ARRAY = 'The cube array depth texture to read.';

export const SAMPLER = 'The sampler that sets the filtering and the address mode.';
export const COMPARISON_SAMPLER =
  'The comparison sampler that sets the filtering and the compare function.';

export const COORDS_2D =
  'The normalized texture coordinate, a `vec2`. 0 to 1 spans the texture. The address mode of the sampler handles values outside that range.';
export const COORDS_3D =
  'The normalized texture coordinate, a `vec3`. 0 to 1 spans the texture. The address mode of the sampler handles values outside that range.';
export const COORDS_CUBE =
  'The direction from the center of the cube, a `vec3`. It need not be normalized.';
export const COORDS_1D =
  'The normalized texture coordinate, an `f32`. 0 to 1 spans the texture. The address mode of the sampler handles values outside that range.';

export const LAYER = 'The zero-based layer to read, a whole number.';
export const DEPTH_REF = 'The reference depth, an `f32`, that each texel depth is compared with.';
export const LEVEL_F32 =
  'The mip level to sample, an `f32`. With a linear mipmap filter, a fraction blends two levels.';

export const TEXEL_2D =
  'The texel position, a `vec2i` or `vec2u`, zero-based, counted in whole texels.';
export const TEXEL_3D =
  'The texel position, a `vec3i` or `vec3u`, zero-based, counted in whole texels.';
export const TEXEL_1D =
  'The texel position, an `i32` or `u32`, zero-based, counted in whole texels.';
export const LOAD_LEVEL = 'The mip level to read, an `i32` or `u32`. Level 0 is the largest.';
export const SAMPLE_INDEX = 'The index of the sample to read, an `i32` or `u32`.';
export const DIM_LEVEL =
  'The mip level to measure, an `i32` or `u32`. It defaults to 0, the largest level.';
export const DEPTH_DIM_LEVEL = `${DIM_LEVEL} A multisampled depth texture takes no level.`;

export const COLOR_VEC4 = 'The filtered texel as a `vec4`: red, green, blue and alpha.';
