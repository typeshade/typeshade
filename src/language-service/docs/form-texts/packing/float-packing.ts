import type { FormTexts } from '../types.js';

export const FLOAT_PACKING_FORM_TEXTS: FormTexts = {
  'fn pack4x8unorm(vec4<f32>) -> u32': {
    params: [
      'The four `f32` values to pack, each in [0, 1]. A value outside that range is clamped. Each value is rounded to the nearest step. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds the four values as unsigned normalized bytes. Component 0 is in the low byte.',
  },
  'fn pack4x8snorm(vec4<f32>) -> u32': {
    params: [
      'The four `f32` values to pack, each in [-1, 1]. A value outside that range is clamped. Each value is rounded to the nearest step. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds the four values as signed normalized bytes. Component 0 is in the low byte.',
  },
  'fn unpack4x8unorm(u32) -> vec4<f32>': {
    params: [
      'The `u32` to unpack. Each of its four bytes is read as an unsigned normalized value.',
    ],
    returns: 'A `vec4` of `f32` values in [0, 1]. Component 0 comes from the low byte of `e`.',
  },
  'fn unpack4x8snorm(u32) -> vec4<f32>': {
    params: ['The `u32` to unpack. Each of its four bytes is read as a signed normalized value.'],
    returns: 'A `vec4` of `f32` values in [-1, 1]. Component 0 comes from the low byte of `e`.',
  },
  'fn pack2x16float(vec2<f32>) -> u32': {
    params: [
      'The two `f32` values to pack. Each is rounded to an IEEE-754 binary16 value. A value outside the finite range of binary16 gives an indeterminate result. Component 0 goes to the low 16 bits.',
    ],
    returns:
      'A `u32` that holds the two values as binary16 values. Component 0 is in the low 16 bits.',
  },
  'fn pack2x16unorm(vec2<f32>) -> u32': {
    params: [
      'The two `f32` values to pack, each in [0, 1]. A value outside that range is clamped. Each value is rounded to the nearest step. Component 0 goes to the low 16 bits.',
    ],
    returns:
      'A `u32` that holds the two values as unsigned normalized 16-bit fields. Component 0 is in the low 16 bits.',
  },
  'fn pack2x16snorm(vec2<f32>) -> u32': {
    params: [
      'The two `f32` values to pack, each in [-1, 1]. A value outside that range is clamped. Each value is rounded to the nearest step. Component 0 goes to the low 16 bits.',
    ],
    returns:
      'A `u32` that holds the two values as signed normalized 16-bit fields. Component 0 is in the low 16 bits.',
  },
  'fn unpack2x16float(u32) -> vec2<f32>': {
    params: [
      'The `u32` to unpack. Each of its two 16-bit fields is read as an IEEE-754 binary16 value.',
    ],
    returns: 'A `vec2` of `f32` values. Component 0 comes from the low 16 bits of `e`.',
  },
  'fn unpack2x16unorm(u32) -> vec2<f32>': {
    params: [
      'The `u32` to unpack. Each of its two 16-bit fields is read as an unsigned normalized value.',
    ],
    returns: 'A `vec2` of `f32` values in [0, 1]. Component 0 comes from the low 16 bits of `e`.',
  },
  'fn unpack2x16snorm(u32) -> vec2<f32>': {
    params: [
      'The `u32` to unpack. Each of its two 16-bit fields is read as a signed normalized value.',
    ],
    returns: 'A `vec2` of `f32` values in [-1, 1]. Component 0 comes from the low 16 bits of `e`.',
  },
};
