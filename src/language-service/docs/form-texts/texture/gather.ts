import type { FormTexts } from '../types.js';
import * as p from './parts.js';
import { key } from './parts.js';

const COMPONENT =
  'The channel to read: 0 for red, 1 for green, 2 for blue, 3 for alpha. Write it as a literal in the call.';
const RETURNS =
  'A `vec4` of the chosen channel of the four texels, one for each texel. Its type is `vec4`, `vec4i` or `vec4u`, by the element type `E`.';
const COLOR_2D = 'The 2D texture to read. Its element type picks the result type.';
const COLOR_2D_ARRAY = 'The 2D array texture to read. Its element type picks the result type.';
const COLOR_CUBE = 'The cube texture to read. Its element type picks the result type.';
const COLOR_CUBE_ARRAY = 'The cube array texture to read. Its element type picks the result type.';

export const GATHER_FORM_TEXTS: FormTexts = {
  [key('textureGather', 'number', 'texture_2d<E>', 'sampler', 'vec2')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [COMPONENT, COLOR_2D, p.SAMPLER, p.COORDS_2D],
    returns: RETURNS,
  },
  [key('textureGather', 'number', 'texture_2d_array<E>', 'sampler', 'vec2', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [COMPONENT, COLOR_2D_ARRAY, p.SAMPLER, p.COORDS_2D, p.LAYER],
    returns: RETURNS,
  },
  [key('textureGather', 'number', 'texture_cube<E>', 'sampler', 'vec3')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [COMPONENT, COLOR_CUBE, p.SAMPLER, p.COORDS_CUBE],
    returns: RETURNS,
  },
  [key('textureGather', 'number', 'texture_cube_array<E>', 'sampler', 'vec3', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [COMPONENT, COLOR_CUBE_ARRAY, p.SAMPLER, p.COORDS_CUBE, p.LAYER],
    returns: RETURNS,
  },
};
