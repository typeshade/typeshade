import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';
import { key } from './parts.js';

const t = ENGLISH.forms.texture;

export const SAMPLE_FORM_TEXTS: FormTexts = {
  [key('textureSample', 'texture_2d<f32>', 'sampler', 'vec2')]: {
    params: [t.sampled2d, t.sampler, t.coords2d],
    returns: t.filteredColor,
  },
  [key('textureSample', 'texture_2d_array<f32>', 'sampler', 'vec2', 'number')]: {
    params: [t.sampled2dArray, t.sampler, t.coords2d, t.layer],
    returns: t.filteredColor,
  },
  [key('textureSample', 'texture_cube<f32>', 'sampler', 'vec3')]: {
    params: [t.sampledCube, t.sampler, t.coordsCube],
    returns: t.filteredColor,
  },
  [key('textureSample', 'texture_3d<f32>', 'sampler', 'vec3')]: {
    params: [t.sampled3d, t.sampler, t.coords3d],
    returns: t.filteredColor,
  },
  [key('textureSample', 'texture_1d<f32>', 'sampler', 'number')]: {
    params: [t.sampled1d, t.sampler, t.coords1d],
    returns: t.filteredColor,
  },
  [key('textureSample', 'texture_cube_array<f32>', 'sampler', 'vec3', 'number')]: {
    params: [t.sampledCubeArray, t.sampler, t.coordsCube, t.layer],
    returns: t.filteredColor,
  },
  [key('textureSampleLevel', 'texture_2d<f32>', 'sampler', 'vec2', 'number')]: {
    params: [t.sampled2d, t.sampler, t.coords2d, t.sampleLevel],
    returns: t.filteredColor,
  },
  [key('textureSampleLevel', 'texture_2d_array<f32>', 'sampler', 'vec2', 'number', 'number')]: {
    params: [t.sampled2dArray, t.sampler, t.coords2d, t.layer, t.sampleLevel],
    returns: t.filteredColor,
  },
  [key('textureSampleLevel', 'texture_cube<f32>', 'sampler', 'vec3', 'number')]: {
    params: [t.sampledCube, t.sampler, t.coordsCube, t.sampleLevel],
    returns: t.filteredColor,
  },
  [key('textureSampleLevel', 'texture_3d<f32>', 'sampler', 'vec3', 'number')]: {
    params: [t.sampled3d, t.sampler, t.coords3d, t.sampleLevel],
    returns: t.filteredColor,
  },
  [key('textureSampleLevel', 'texture_1d<f32>', 'sampler', 'number', 'number')]: {
    params: [t.sampled1d, t.sampler, t.coords1d, t.sampleLevel],
    returns: t.filteredColor,
  },
  [key('textureSampleLevel', 'texture_cube_array<f32>', 'sampler', 'vec3', 'number', 'number')]: {
    params: [t.sampledCubeArray, t.sampler, t.coordsCube, t.layer, t.sampleLevel],
    returns: t.filteredColor,
  },
  [key('textureSampleBias', 'texture_2d<f32>', 'sampler', 'vec2', 'number')]: {
    params: [t.sampled2d, t.sampler, t.coords2d, t.bias],
    returns: t.filteredColor,
  },
  [key('textureSampleBias', 'texture_2d_array<f32>', 'sampler', 'vec2', 'number', 'number')]: {
    params: [t.sampled2dArray, t.sampler, t.coords2d, t.layer, t.bias],
    returns: t.filteredColor,
  },
  [key('textureSampleBias', 'texture_cube<f32>', 'sampler', 'vec3', 'number')]: {
    params: [t.sampledCube, t.sampler, t.coordsCube, t.bias],
    returns: t.filteredColor,
  },
  [key('textureSampleBias', 'texture_3d<f32>', 'sampler', 'vec3', 'number')]: {
    params: [t.sampled3d, t.sampler, t.coords3d, t.bias],
    returns: t.filteredColor,
  },
  [key('textureSampleBias', 'texture_cube_array<f32>', 'sampler', 'vec3', 'number', 'number')]: {
    params: [t.sampledCubeArray, t.sampler, t.coordsCube, t.layer, t.bias],
    returns: t.filteredColor,
  },
  [key('textureSampleGrad', 'texture_2d<f32>', 'sampler', 'vec2', 'vec2', 'vec2')]: {
    params: [t.sampled2d, t.sampler, t.coords2d, t.gradientX('vec2'), t.gradientY('vec2')],
    returns: t.filteredColor,
  },
  [key('textureSampleGrad', 'texture_2d_array<f32>', 'sampler', 'vec2', 'number', 'vec2', 'vec2')]:
    {
      params: [
        t.sampled2dArray,
        t.sampler,
        t.coords2d,
        t.layer,
        t.gradientX('vec2'),
        t.gradientY('vec2'),
      ],
      returns: t.filteredColor,
    },
  [key('textureSampleGrad', 'texture_cube<f32>', 'sampler', 'vec3', 'vec3', 'vec3')]: {
    params: [t.sampledCube, t.sampler, t.coordsCube, t.gradientX('vec3'), t.gradientY('vec3')],
    returns: t.filteredColor,
  },
  [key('textureSampleGrad', 'texture_3d<f32>', 'sampler', 'vec3', 'vec3', 'vec3')]: {
    params: [t.sampled3d, t.sampler, t.coords3d, t.gradientX('vec3'), t.gradientY('vec3')],
    returns: t.filteredColor,
  },
  [key(
    'textureSampleGrad',
    'texture_cube_array<f32>',
    'sampler',
    'vec3',
    'number',
    'vec3',
    'vec3',
  )]: {
    params: [
      t.sampledCubeArray,
      t.sampler,
      t.coordsCube,
      t.layer,
      t.gradientX('vec3'),
      t.gradientY('vec3'),
    ],
    returns: t.filteredColor,
  },
};
