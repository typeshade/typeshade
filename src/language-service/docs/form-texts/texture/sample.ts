import type { FormTexts } from '../types.js';
import * as p from './parts.js';
import { key } from './parts.js';

const BIAS = 'The offset added to the implicit level of detail, an `f32`.';
const DDX = (width: string): string =>
  `The gradient of \`coords\` along screen x, a \`${width}\`. With \`ddy\`, it sets the level of detail.`;
const DDY = (width: string): string =>
  `The gradient of \`coords\` along screen y, a \`${width}\`. With \`ddx\`, it sets the level of detail.`;

export const SAMPLE_FORM_TEXTS: FormTexts = {
  [key('textureSample', 'texture_2d<f32>', 'sampler', 'vec2')]: {
    params: [p.SAMPLED_2D, p.SAMPLER, p.COORDS_2D],
    returns: p.COLOR_VEC4,
  },
  [key('textureSample', 'texture_2d_array<f32>', 'sampler', 'vec2', 'number')]: {
    params: [p.SAMPLED_2D_ARRAY, p.SAMPLER, p.COORDS_2D, p.LAYER],
    returns: p.COLOR_VEC4,
  },
  [key('textureSample', 'texture_cube<f32>', 'sampler', 'vec3')]: {
    params: [p.SAMPLED_CUBE, p.SAMPLER, p.COORDS_CUBE],
    returns: p.COLOR_VEC4,
  },
  [key('textureSample', 'texture_3d<f32>', 'sampler', 'vec3')]: {
    params: [p.SAMPLED_3D, p.SAMPLER, p.COORDS_3D],
    returns: p.COLOR_VEC4,
  },
  [key('textureSample', 'texture_1d<f32>', 'sampler', 'number')]: {
    params: [p.SAMPLED_1D, p.SAMPLER, p.COORDS_1D],
    returns: p.COLOR_VEC4,
  },
  [key('textureSample', 'texture_cube_array<f32>', 'sampler', 'vec3', 'number')]: {
    params: [p.SAMPLED_CUBE_ARRAY, p.SAMPLER, p.COORDS_CUBE, p.LAYER],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleLevel', 'texture_2d<f32>', 'sampler', 'vec2', 'number')]: {
    params: [p.SAMPLED_2D, p.SAMPLER, p.COORDS_2D, p.LEVEL_F32],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleLevel', 'texture_2d_array<f32>', 'sampler', 'vec2', 'number', 'number')]: {
    params: [p.SAMPLED_2D_ARRAY, p.SAMPLER, p.COORDS_2D, p.LAYER, p.LEVEL_F32],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleLevel', 'texture_cube<f32>', 'sampler', 'vec3', 'number')]: {
    params: [p.SAMPLED_CUBE, p.SAMPLER, p.COORDS_CUBE, p.LEVEL_F32],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleLevel', 'texture_3d<f32>', 'sampler', 'vec3', 'number')]: {
    params: [p.SAMPLED_3D, p.SAMPLER, p.COORDS_3D, p.LEVEL_F32],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleLevel', 'texture_1d<f32>', 'sampler', 'number', 'number')]: {
    params: [p.SAMPLED_1D, p.SAMPLER, p.COORDS_1D, p.LEVEL_F32],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleLevel', 'texture_cube_array<f32>', 'sampler', 'vec3', 'number', 'number')]: {
    params: [p.SAMPLED_CUBE_ARRAY, p.SAMPLER, p.COORDS_CUBE, p.LAYER, p.LEVEL_F32],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleBias', 'texture_2d<f32>', 'sampler', 'vec2', 'number')]: {
    params: [p.SAMPLED_2D, p.SAMPLER, p.COORDS_2D, BIAS],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleBias', 'texture_2d_array<f32>', 'sampler', 'vec2', 'number', 'number')]: {
    params: [p.SAMPLED_2D_ARRAY, p.SAMPLER, p.COORDS_2D, p.LAYER, BIAS],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleBias', 'texture_cube<f32>', 'sampler', 'vec3', 'number')]: {
    params: [p.SAMPLED_CUBE, p.SAMPLER, p.COORDS_CUBE, BIAS],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleBias', 'texture_3d<f32>', 'sampler', 'vec3', 'number')]: {
    params: [p.SAMPLED_3D, p.SAMPLER, p.COORDS_3D, BIAS],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleBias', 'texture_cube_array<f32>', 'sampler', 'vec3', 'number', 'number')]: {
    params: [p.SAMPLED_CUBE_ARRAY, p.SAMPLER, p.COORDS_CUBE, p.LAYER, BIAS],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleGrad', 'texture_2d<f32>', 'sampler', 'vec2', 'vec2', 'vec2')]: {
    params: [p.SAMPLED_2D, p.SAMPLER, p.COORDS_2D, DDX('vec2'), DDY('vec2')],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleGrad', 'texture_2d_array<f32>', 'sampler', 'vec2', 'number', 'vec2', 'vec2')]:
    {
      params: [p.SAMPLED_2D_ARRAY, p.SAMPLER, p.COORDS_2D, p.LAYER, DDX('vec2'), DDY('vec2')],
      returns: p.COLOR_VEC4,
    },
  [key('textureSampleGrad', 'texture_cube<f32>', 'sampler', 'vec3', 'vec3', 'vec3')]: {
    params: [p.SAMPLED_CUBE, p.SAMPLER, p.COORDS_CUBE, DDX('vec3'), DDY('vec3')],
    returns: p.COLOR_VEC4,
  },
  [key('textureSampleGrad', 'texture_3d<f32>', 'sampler', 'vec3', 'vec3', 'vec3')]: {
    params: [p.SAMPLED_3D, p.SAMPLER, p.COORDS_3D, DDX('vec3'), DDY('vec3')],
    returns: p.COLOR_VEC4,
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
    params: [p.SAMPLED_CUBE_ARRAY, p.SAMPLER, p.COORDS_CUBE, p.LAYER, DDX('vec3'), DDY('vec3')],
    returns: p.COLOR_VEC4,
  },
};
