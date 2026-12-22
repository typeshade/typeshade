import type { FormTexts } from '../types.js';
import * as p from './parts.js';
import { key } from './parts.js';

const TYPE_PARAMS = p.ELEMENT_TYPE_PARAMS;
const TEXEL = 'The texel at `coords` as a `vec4`, `vec4i` or `vec4u`, by the element type `E`.';
const STORAGE_TEXEL =
  'The texel at `coords`. Its type follows the format `F`: `vec4u` for a `"…uint"` format, `vec4i` for a `"…sint"` format, else `vec4`.';
const SAMPLED_2D = 'The 2D texture to read. Its element type picks the result type.';
const SAMPLED_2D_ARRAY = 'The 2D array texture to read. Its element type picks the result type.';
const SAMPLED_3D = 'The 3D texture to read. Its element type picks the result type.';
const SAMPLED_1D = 'The 1D texture to read. Its element type picks the result type.';
const MULTISAMPLED = 'The multisampled 2D texture to read. Its element type picks the result type.';
const STORAGE =
  'The storage texture to read. It is bound with the access mode `"read"` or `"read_write"`.';
const STORAGE_WRITE =
  'The storage texture to write. It is bound with the access mode `"write"` or `"read_write"`.';
const STORED_VALUE =
  'The texel to store. Its type follows the format `F`: `vec4u` for a `"…uint"` format, `vec4i` for a `"…sint"` format, else `vec4`.';

export const LOAD_STORE_FORM_TEXTS: FormTexts = {
  [key('textureLoad', 'texture_2d<E>', 'TexelCoord2', 'number')]: {
    typeParams: TYPE_PARAMS,
    params: [SAMPLED_2D, p.TEXEL_2D, p.LOAD_LEVEL],
    returns: TEXEL,
  },
  [key('textureLoad', 'texture_2d_array<E>', 'TexelCoord2', 'number', 'number')]: {
    typeParams: TYPE_PARAMS,
    params: [SAMPLED_2D_ARRAY, p.TEXEL_2D, p.LAYER, p.LOAD_LEVEL],
    returns: TEXEL,
  },
  [key('textureLoad', 'texture_3d<E>', 'TexelCoord3', 'number')]: {
    typeParams: TYPE_PARAMS,
    params: [SAMPLED_3D, p.TEXEL_3D, p.LOAD_LEVEL],
    returns: TEXEL,
  },
  [key('textureLoad', 'texture_1d<E>', 'number', 'number')]: {
    typeParams: TYPE_PARAMS,
    params: [SAMPLED_1D, p.TEXEL_1D, p.LOAD_LEVEL],
    returns: TEXEL,
  },
  [key('textureLoad', 'texture_multisampled_2d<E>', 'TexelCoord2', 'number')]: {
    typeParams: TYPE_PARAMS,
    params: [MULTISAMPLED, p.TEXEL_2D, p.SAMPLE_INDEX],
    returns: TEXEL,
  },
  [key('textureLoad', 'texture_depth_multisampled_2d', 'TexelCoord2', 'number')]: {
    params: ['The multisampled 2D depth texture to read.', p.TEXEL_2D, p.SAMPLE_INDEX],
    returns: 'The depth of the sample at `coords`, an `f32`.',
  },
  [key('textureLoad', 'texture_storage_2d<F, A>', 'TexelCoord2')]: {
    typeParams: p.LOAD_TYPE_PARAMS,
    params: [STORAGE, p.TEXEL_2D],
    returns: STORAGE_TEXEL,
  },
  [key('textureLoad', 'texture_storage_2d_array<F, A>', 'TexelCoord2', 'number')]: {
    typeParams: p.LOAD_TYPE_PARAMS,
    params: [
      'The 2D array storage texture to read. It is bound with the access mode `"read"` or `"read_write"`.',
      p.TEXEL_2D,
      p.LAYER,
    ],
    returns: STORAGE_TEXEL,
  },
  [key('textureStore', 'texture_storage_2d<F, A>', 'TexelCoord2', 'StorageTexel<F>')]: {
    typeParams: p.STORE_TYPE_PARAMS,
    params: [STORAGE_WRITE, p.TEXEL_2D, STORED_VALUE],
  },
  [key(
    'textureStore',
    'texture_storage_2d_array<F, A>',
    'TexelCoord2',
    'number',
    'StorageTexel<F>',
  )]: {
    typeParams: p.STORE_TYPE_PARAMS,
    params: [
      'The 2D array storage texture to write. It is bound with the access mode `"write"` or `"read_write"`.',
      p.TEXEL_2D,
      p.LAYER,
      STORED_VALUE,
    ],
  },
};
