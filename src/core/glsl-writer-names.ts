// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import { GL_FIRST_INSTANCE, GL_START } from './gl-host-uniforms.js';

export const GLSL_INT_HELPERS = ['_idiv', '_irem', '_udiv', '_urem', '_f2i', '_f2u'] as const;

export const GLSL_BIT_HELPERS = [
  '_popcnt',
  '_brev',
  '_msb',
  '_lsb',
  '_clz',
  '_ctz',
  '_xbits',
  '_ibits',
  '_idot',
] as const;

export const GLSL_STORAGE_FETCH_HELPERS = ['_sfetch', '_sfetchU', '_sfetchI'] as const;

export const GLSL_BIT_FORMAT_HELPERS = [
  '_pack4x8unorm',
  '_pack4x8snorm',
  '_unpack4x8unorm',
  '_unpack4x8snorm',
  '_ldexp',
  '_quantizeF16',
] as const;

export const GLSL_BIT_FORMAT_PARAMETERS = ['_fv', '_fe'] as const;

export const GLSL_KERNEL_AND_STAGE_GLOBALS = [
  GL_START,
  GL_FIRST_INSTANCE,
  'typeshade_frag_pos',
] as const;

export const GLSL_WRITER_DECLARED: readonly string[] = [
  ...GLSL_INT_HELPERS,
  ...GLSL_BIT_HELPERS,
  ...GLSL_STORAGE_FETCH_HELPERS,
  ...GLSL_BIT_FORMAT_HELPERS,
  ...GLSL_BIT_FORMAT_PARAMETERS,
  ...GLSL_KERNEL_AND_STAGE_GLOBALS,
];
