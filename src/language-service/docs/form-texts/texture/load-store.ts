import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';
import * as p from './parts.js';
import { key } from './parts.js';

const t = ENGLISH.forms.texture;

export const LOAD_STORE_FORM_TEXTS: FormTexts = {
  [key('textureLoad', 'texture_2d<E>', 'TexelCoord2', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.load2d, t.texel2d, t.loadLevel],
    returns: t.loadedTexel,
  },
  [key('textureLoad', 'texture_2d_array<E>', 'TexelCoord2', 'number', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.load2dArray, t.texel2d, t.layer, t.loadLevel],
    returns: t.loadedTexel,
  },
  [key('textureLoad', 'texture_3d<E>', 'TexelCoord3', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.load3d, t.texel3d, t.loadLevel],
    returns: t.loadedTexel,
  },
  [key('textureLoad', 'texture_1d<E>', 'number', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.load1d, t.texel1d, t.loadLevel],
    returns: t.loadedTexel,
  },
  [key('textureLoad', 'texture_multisampled_2d<E>', 'TexelCoord2', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.loadMultisampled, t.texel2d, t.sampleIndex],
    returns: t.loadedTexel,
  },
  [key('textureLoad', 'texture_depth_multisampled_2d', 'TexelCoord2', 'number')]: {
    params: [t.loadDepthMultisampled, t.texel2d, t.sampleIndex],
    returns: t.depthSample,
  },
  [key('textureLoad', 'texture_storage_2d<F, A>', 'TexelCoord2')]: {
    typeParams: p.LOAD_TYPE_PARAMS,
    params: [t.storageRead, t.texel2d],
    returns: t.storageTexel,
  },
  [key('textureLoad', 'texture_storage_2d_array<F, A>', 'TexelCoord2', 'number')]: {
    typeParams: p.LOAD_TYPE_PARAMS,
    params: [t.storageArrayRead, t.texel2d, t.layer],
    returns: t.storageTexel,
  },
  [key('textureLoad', 'texture_storage_3d<F, A>', 'TexelCoord3')]: {
    typeParams: p.LOAD_TYPE_PARAMS,
    params: [t.storageRead, t.texel3d],
    returns: t.storageTexel,
  },
  [key('textureStore', 'texture_storage_3d<F, A>', 'TexelCoord3', 'StorageTexel<F>')]: {
    typeParams: p.STORE_TYPE_PARAMS,
    params: [t.storageWrite, t.texel3d, t.storedValue],
  },
  [key('textureStore', 'texture_storage_2d<F, A>', 'TexelCoord2', 'StorageTexel<F>')]: {
    typeParams: p.STORE_TYPE_PARAMS,
    params: [t.storageWrite, t.texel2d, t.storedValue],
  },
  [key(
    'textureStore',
    'texture_storage_2d_array<F, A>',
    'TexelCoord2',
    'number',
    'StorageTexel<F>',
  )]: {
    typeParams: p.STORE_TYPE_PARAMS,
    params: [t.storageArrayWrite, t.texel2d, t.layer, t.storedValue],
  },
};
