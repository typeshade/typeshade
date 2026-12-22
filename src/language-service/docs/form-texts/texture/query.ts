import type { FormTexts } from '../types.js';
import * as p from './parts.js';
import { key } from './parts.js';

const SIZE_2D = 'The width and height in texels, a `vec2u`.';
const BASE_LEVEL =
  ' It is the size of the mip level `level`, or of level 0 when `level` is left out.';
const LAYERS = 'The count of layers, a `u32`.';

export const QUERY_FORM_TEXTS: FormTexts = {
  [key('textureDimensions', 'texture_2d<E> | texture_2d_array<E>', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: ['The 2D or 2D array texture to measure.', p.DIM_LEVEL],
    returns: SIZE_2D + BASE_LEVEL,
  },
  [key('textureDimensions', 'texture_cube<E> | texture_cube_array<E>', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: ['The cube or cube array texture to measure.', p.DIM_LEVEL],
    returns: 'The width and height of one face in texels, a `vec2u`.' + BASE_LEVEL,
  },
  [key('textureDimensions', 'texture_3d<E>', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: ['The 3D texture to measure.', p.DIM_LEVEL],
    returns: 'The width, height and depth in texels, a `vec3u`.' + BASE_LEVEL,
  },
  [key('textureDimensions', 'texture_1d<E>', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: ['The 1D texture to measure.', p.DIM_LEVEL],
    returns: 'The width in texels, a `u32`.' + BASE_LEVEL,
  },
  [key('textureDimensions', 'texture_multisampled_2d<E>')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: ['The multisampled 2D texture to measure.'],
    returns: SIZE_2D,
  },
  [key(
    'textureDimensions',
    'texture_depth_2d | texture_depth_2d_array | texture_depth_cube | texture_depth_cube_array',
    'number',
  )]: {
    params: ['The depth texture to measure.', p.DIM_LEVEL],
    returns:
      'The width and height in texels, a `vec2u`. On a cube texture it is the size of one face.' +
      BASE_LEVEL,
  },
  [key('textureDimensions', 'texture_depth_multisampled_2d')]: {
    params: ['The multisampled depth texture to measure.'],
    returns: SIZE_2D,
  },
  [key('textureDimensions', 'texture_storage_2d<F, A> | texture_storage_2d_array<F, A>')]: {
    typeParams: p.STORAGE_TYPE_PARAMS,
    params: ['The 2D or 2D array storage texture to measure.'],
    returns: SIZE_2D,
  },
  [key('textureNumSamples', 'texture_multisampled_2d<E> | texture_depth_multisampled_2d')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: ['The multisampled texture to query.'],
    returns: 'The count of samples in each texel, a `u32`.',
  },
  [key('textureNumLayers', 'texture_cube_array<E>')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: ['The cube array texture to query.'],
    returns: LAYERS,
  },
  [key('textureNumLayers', 'texture_depth_cube_array')]: {
    params: ['The cube array depth texture to query.'],
    returns: LAYERS,
  },
  [key('textureNumLayers', 'texture_depth_2d_array')]: {
    params: ['The 2D array depth texture to query.'],
    returns: LAYERS,
  },
  [key('textureNumLayers', 'texture_2d_array<E>')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: ['The 2D array texture to query.'],
    returns: LAYERS,
  },
  [key('textureNumLayers', 'texture_storage_2d_array<F, A>')]: {
    typeParams: p.STORAGE_TYPE_PARAMS,
    params: ['The 2D array storage texture to query.'],
    returns: LAYERS,
  },
  'fn textureBarrier()': { params: [] },
};
