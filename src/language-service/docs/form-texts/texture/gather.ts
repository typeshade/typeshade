import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';
import * as p from './parts.js';
import { key } from './parts.js';

const t = ENGLISH.forms.texture;

export const GATHER_FORM_TEXTS: FormTexts = {
  [key('textureGather', 'number', 'texture_2d<E>', 'sampler', 'vec2')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.channel, t.gather2d, t.sampler, t.coords2d],
    returns: t.channelResult,
  },
  [key('textureGather', 'number', 'texture_2d_array<E>', 'sampler', 'vec2', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.channel, t.gather2dArray, t.sampler, t.coords2d, t.layer],
    returns: t.channelResult,
  },
  [key('textureGather', 'number', 'texture_cube<E>', 'sampler', 'vec3')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.channel, t.gatherCube, t.sampler, t.coordsCube],
    returns: t.channelResult,
  },
  [key('textureGather', 'number', 'texture_cube_array<E>', 'sampler', 'vec3', 'number')]: {
    typeParams: p.ELEMENT_TYPE_PARAMS,
    params: [t.channel, t.gatherCubeArray, t.sampler, t.coordsCube, t.layer],
    returns: t.channelResult,
  },
};
