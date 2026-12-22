import type { FormTexts } from '../types.js';
import * as p from './parts.js';
import { key } from './parts.js';

const IMPLICIT =
  'An `f32` in 0 to 1: the share of compared texels that passed the depth test. The level comes from the screen derivatives.';
const LEVEL_ZERO =
  'An `f32` in 0 to 1: the share of compared texels that passed the depth test. The call reads mip level 0.';
const GATHER_COMPARE =
  'A `vec4` of the four comparison results, each 0 or 1, in the order of the four texels `textureGather` reads.';
const GATHER_DEPTH =
  'A `vec4` of the four depth values that `textureGather` reads, one for each texel.';

export const COMPARE_FORM_TEXTS: FormTexts = {
  [key('textureSampleCompare', 'texture_depth_2d', 'sampler_comparison', 'vec2', 'number')]: {
    params: [p.DEPTH_2D, p.COMPARISON_SAMPLER, p.COORDS_2D, p.DEPTH_REF],
    returns: IMPLICIT,
  },
  [key(
    'textureSampleCompare',
    'texture_depth_2d_array',
    'sampler_comparison',
    'vec2',
    'number',
    'number',
  )]: {
    params: [p.DEPTH_2D_ARRAY, p.COMPARISON_SAMPLER, p.COORDS_2D, p.LAYER, p.DEPTH_REF],
    returns: IMPLICIT,
  },
  [key('textureSampleCompare', 'texture_depth_cube', 'sampler_comparison', 'vec3', 'number')]: {
    params: [p.DEPTH_CUBE, p.COMPARISON_SAMPLER, p.COORDS_CUBE, p.DEPTH_REF],
    returns: IMPLICIT,
  },
  [key(
    'textureSampleCompare',
    'texture_depth_cube_array',
    'sampler_comparison',
    'vec3',
    'number',
    'number',
  )]: {
    params: [p.DEPTH_CUBE_ARRAY, p.COMPARISON_SAMPLER, p.COORDS_CUBE, p.LAYER, p.DEPTH_REF],
    returns: IMPLICIT,
  },
  [key('textureSampleCompareLevel', 'texture_depth_2d', 'sampler_comparison', 'vec2', 'number')]: {
    params: [p.DEPTH_2D, p.COMPARISON_SAMPLER, p.COORDS_2D, p.DEPTH_REF],
    returns: LEVEL_ZERO,
  },
  [key(
    'textureSampleCompareLevel',
    'texture_depth_2d_array',
    'sampler_comparison',
    'vec2',
    'number',
    'number',
  )]: {
    params: [p.DEPTH_2D_ARRAY, p.COMPARISON_SAMPLER, p.COORDS_2D, p.LAYER, p.DEPTH_REF],
    returns: LEVEL_ZERO,
  },
  [key('textureSampleCompareLevel', 'texture_depth_cube', 'sampler_comparison', 'vec3', 'number')]:
    {
      params: [p.DEPTH_CUBE, p.COMPARISON_SAMPLER, p.COORDS_CUBE, p.DEPTH_REF],
      returns: LEVEL_ZERO,
    },
  [key(
    'textureSampleCompareLevel',
    'texture_depth_cube_array',
    'sampler_comparison',
    'vec3',
    'number',
    'number',
  )]: {
    params: [p.DEPTH_CUBE_ARRAY, p.COMPARISON_SAMPLER, p.COORDS_CUBE, p.LAYER, p.DEPTH_REF],
    returns: LEVEL_ZERO,
  },
  [key('textureGatherCompare', 'texture_depth_2d', 'sampler_comparison', 'vec2', 'number')]: {
    params: [p.DEPTH_2D, p.COMPARISON_SAMPLER, p.COORDS_2D, p.DEPTH_REF],
    returns: GATHER_COMPARE,
  },
  [key(
    'textureGatherCompare',
    'texture_depth_2d_array',
    'sampler_comparison',
    'vec2',
    'number',
    'number',
  )]: {
    params: [p.DEPTH_2D_ARRAY, p.COMPARISON_SAMPLER, p.COORDS_2D, p.LAYER, p.DEPTH_REF],
    returns: GATHER_COMPARE,
  },
  [key('textureGatherCompare', 'texture_depth_cube', 'sampler_comparison', 'vec3', 'number')]: {
    params: [p.DEPTH_CUBE, p.COMPARISON_SAMPLER, p.COORDS_CUBE, p.DEPTH_REF],
    returns: GATHER_COMPARE,
  },
  [key(
    'textureGatherCompare',
    'texture_depth_cube_array',
    'sampler_comparison',
    'vec3',
    'number',
    'number',
  )]: {
    params: [p.DEPTH_CUBE_ARRAY, p.COMPARISON_SAMPLER, p.COORDS_CUBE, p.LAYER, p.DEPTH_REF],
    returns: GATHER_COMPARE,
  },
  [key('textureGather', 'texture_depth_2d', 'sampler', 'vec2')]: {
    params: [p.DEPTH_2D, p.SAMPLER, p.COORDS_2D],
    returns: GATHER_DEPTH,
  },
  [key('textureGather', 'texture_depth_2d_array', 'sampler', 'vec2', 'number')]: {
    params: [p.DEPTH_2D_ARRAY, p.SAMPLER, p.COORDS_2D, p.LAYER],
    returns: GATHER_DEPTH,
  },
  [key('textureGather', 'texture_depth_cube', 'sampler', 'vec3')]: {
    params: [p.DEPTH_CUBE, p.SAMPLER, p.COORDS_CUBE],
    returns: GATHER_DEPTH,
  },
  [key('textureGather', 'texture_depth_cube_array', 'sampler', 'vec3', 'number')]: {
    params: [p.DEPTH_CUBE_ARRAY, p.SAMPLER, p.COORDS_CUBE, p.LAYER],
    returns: GATHER_DEPTH,
  },
};
