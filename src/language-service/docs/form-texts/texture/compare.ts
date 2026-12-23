import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';
import { key } from './parts.js';

const t = ENGLISH.forms.texture;

export const COMPARE_FORM_TEXTS: FormTexts = {
  [key('textureSampleCompare', 'texture_depth_2d', 'sampler_comparison', 'vec2', 'number')]: {
    params: [t.depth2d, t.comparisonSampler, t.coords2d, t.depthReference],
    returns: t.comparedImplicit,
  },
  [key(
    'textureSampleCompare',
    'texture_depth_2d_array',
    'sampler_comparison',
    'vec2',
    'number',
    'number',
  )]: {
    params: [t.depth2dArray, t.comparisonSampler, t.coords2d, t.layer, t.depthReference],
    returns: t.comparedImplicit,
  },
  [key('textureSampleCompare', 'texture_depth_cube', 'sampler_comparison', 'vec3', 'number')]: {
    params: [t.depthCube, t.comparisonSampler, t.coordsCube, t.depthReference],
    returns: t.comparedImplicit,
  },
  [key(
    'textureSampleCompare',
    'texture_depth_cube_array',
    'sampler_comparison',
    'vec3',
    'number',
    'number',
  )]: {
    params: [t.depthCubeArray, t.comparisonSampler, t.coordsCube, t.layer, t.depthReference],
    returns: t.comparedImplicit,
  },
  [key('textureSampleCompareLevel', 'texture_depth_2d', 'sampler_comparison', 'vec2', 'number')]: {
    params: [t.depth2d, t.comparisonSampler, t.coords2d, t.depthReference],
    returns: t.comparedLevelZero,
  },
  [key(
    'textureSampleCompareLevel',
    'texture_depth_2d_array',
    'sampler_comparison',
    'vec2',
    'number',
    'number',
  )]: {
    params: [t.depth2dArray, t.comparisonSampler, t.coords2d, t.layer, t.depthReference],
    returns: t.comparedLevelZero,
  },
  [key('textureSampleCompareLevel', 'texture_depth_cube', 'sampler_comparison', 'vec3', 'number')]:
    {
      params: [t.depthCube, t.comparisonSampler, t.coordsCube, t.depthReference],
      returns: t.comparedLevelZero,
    },
  [key(
    'textureSampleCompareLevel',
    'texture_depth_cube_array',
    'sampler_comparison',
    'vec3',
    'number',
    'number',
  )]: {
    params: [t.depthCubeArray, t.comparisonSampler, t.coordsCube, t.layer, t.depthReference],
    returns: t.comparedLevelZero,
  },
  [key('textureGatherCompare', 'texture_depth_2d', 'sampler_comparison', 'vec2', 'number')]: {
    params: [t.depth2d, t.comparisonSampler, t.coords2d, t.depthReference],
    returns: t.gatheredComparisons,
  },
  [key(
    'textureGatherCompare',
    'texture_depth_2d_array',
    'sampler_comparison',
    'vec2',
    'number',
    'number',
  )]: {
    params: [t.depth2dArray, t.comparisonSampler, t.coords2d, t.layer, t.depthReference],
    returns: t.gatheredComparisons,
  },
  [key('textureGatherCompare', 'texture_depth_cube', 'sampler_comparison', 'vec3', 'number')]: {
    params: [t.depthCube, t.comparisonSampler, t.coordsCube, t.depthReference],
    returns: t.gatheredComparisons,
  },
  [key(
    'textureGatherCompare',
    'texture_depth_cube_array',
    'sampler_comparison',
    'vec3',
    'number',
    'number',
  )]: {
    params: [t.depthCubeArray, t.comparisonSampler, t.coordsCube, t.layer, t.depthReference],
    returns: t.gatheredComparisons,
  },
  [key('textureGather', 'texture_depth_2d', 'sampler', 'vec2')]: {
    params: [t.depth2d, t.sampler, t.coords2d],
    returns: t.gatheredDepths,
  },
  [key('textureGather', 'texture_depth_2d_array', 'sampler', 'vec2', 'number')]: {
    params: [t.depth2dArray, t.sampler, t.coords2d, t.layer],
    returns: t.gatheredDepths,
  },
  [key('textureGather', 'texture_depth_cube', 'sampler', 'vec3')]: {
    params: [t.depthCube, t.sampler, t.coordsCube],
    returns: t.gatheredDepths,
  },
  [key('textureGather', 'texture_depth_cube_array', 'sampler', 'vec3', 'number')]: {
    params: [t.depthCubeArray, t.sampler, t.coordsCube, t.layer],
    returns: t.gatheredDepths,
  },
};
