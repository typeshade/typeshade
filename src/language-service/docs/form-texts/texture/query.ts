import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';
import * as p from './parts.js';
import { key } from './parts.js';

const t = ENGLISH.forms.texture;

export const QUERY_FORM_TEXTS: FormTexts = {
  [key('textureDimensions', 'texture_2d<E> | texture_2d_array<E>', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.measured2d, t.dimensionsLevel],
    returns: t.size2dAtLevel,
  },
  [key('textureDimensions', 'texture_cube<E> | texture_cube_array<E>', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.measuredCube, t.dimensionsLevel],
    returns: t.faceSizeAtLevel,
  },
  [key('textureDimensions', 'texture_3d<E>', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.measured3d, t.dimensionsLevel],
    returns: t.size3dAtLevel,
  },
  [key('textureDimensions', 'texture_1d<E>', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.measured1d, t.dimensionsLevel],
    returns: t.width1dAtLevel,
  },
  [key('textureDimensions', 'texture_multisampled_2d<E>')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.measuredMultisampled],
    returns: t.size2d,
  },
  [key(
    'textureDimensions',
    'texture_depth_2d | texture_depth_2d_array | texture_depth_cube | texture_depth_cube_array',
    'number',
  )]: {
    params: [t.measuredDepth, t.dimensionsLevel],
    returns: t.depthSizeAtLevel,
  },
  [key('textureDimensions', 'texture_depth_multisampled_2d')]: {
    params: [t.measuredDepthMultisampled],
    returns: t.size2d,
  },
  [key('textureDimensions', 'texture_storage_2d<F, A> | texture_storage_2d_array<F, A>')]: {
    typeParams: p.STORAGE_TYPE_PARAMS,
    params: [t.measuredStorage],
    returns: t.size2d,
  },
  [key('textureDimensions', 'texture_storage_3d<F, A>')]: {
    typeParams: p.STORAGE_TYPE_PARAMS,
    params: [t.measuredStorage3d],
    returns: t.size3d,
  },
  [key('textureNumSamples', 'texture_multisampled_2d<E> | texture_depth_multisampled_2d')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.queriedMultisampled],
    returns: t.sampleCount,
  },
  [key('textureNumLayers', 'texture_cube_array<E>')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.queriedCubeArray],
    returns: t.layerCount,
  },
  [key('textureNumLayers', 'texture_depth_cube_array')]: {
    params: [t.queriedDepthCubeArray],
    returns: t.layerCount,
  },
  [key('textureNumLayers', 'texture_depth_2d_array')]: {
    params: [t.queriedDepth2dArray],
    returns: t.layerCount,
  },
  [key('textureNumLayers', 'texture_2d_array<E>')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.queried2dArray],
    returns: t.layerCount,
  },
  [key('textureNumLayers', 'texture_storage_2d_array<F, A>')]: {
    typeParams: p.STORAGE_TYPE_PARAMS,
    params: [t.queriedStorageArray],
    returns: t.layerCount,
  },
  'fn textureBarrier()': { params: [] },
};
