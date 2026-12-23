import type { PackingTexts } from '../../form-types/math-packing.js';

export const PACKING_TEXTS: PackingTexts = {
  pack4x8unorm: {
    params: [
      'The four `f32` values to pack, each in [0, 1]. A value outside that range is clamped. Each value is rounded to the nearest step. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds the four values as unsigned normalized bytes. Component 0 is in the low byte.',
  },
  pack4x8snorm: {
    params: [
      'The four `f32` values to pack, each in [-1, 1]. A value outside that range is clamped. Each value is rounded to the nearest step. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds the four values as signed normalized bytes. Component 0 is in the low byte.',
  },
  unpack4x8unorm: {
    params: [
      'The `u32` to unpack. Each of its four bytes is read as an unsigned normalized value.',
    ],
    returns: 'A `vec4` of `f32` values in [0, 1]. Component 0 comes from the low byte of `e`.',
  },
  unpack4x8snorm: {
    params: ['The `u32` to unpack. Each of its four bytes is read as a signed normalized value.'],
    returns: 'A `vec4` of `f32` values in [-1, 1]. Component 0 comes from the low byte of `e`.',
  },
  pack2x16float: {
    params: [
      'The two `f32` values to pack. Each is rounded to an IEEE-754 binary16 value. A value outside the finite range of binary16 gives an indeterminate result. Component 0 goes to the low 16 bits.',
    ],
    returns:
      'A `u32` that holds the two values as binary16 values. Component 0 is in the low 16 bits.',
  },
  pack2x16unorm: {
    params: [
      'The two `f32` values to pack, each in [0, 1]. A value outside that range is clamped. Each value is rounded to the nearest step. Component 0 goes to the low 16 bits.',
    ],
    returns:
      'A `u32` that holds the two values as unsigned normalized 16-bit fields. Component 0 is in the low 16 bits.',
  },
  pack2x16snorm: {
    params: [
      'The two `f32` values to pack, each in [-1, 1]. A value outside that range is clamped. Each value is rounded to the nearest step. Component 0 goes to the low 16 bits.',
    ],
    returns:
      'A `u32` that holds the two values as signed normalized 16-bit fields. Component 0 is in the low 16 bits.',
  },
  unpack2x16float: {
    params: [
      'The `u32` to unpack. Each of its two 16-bit fields is read as an IEEE-754 binary16 value.',
    ],
    returns: 'A `vec2` of `f32` values. Component 0 comes from the low 16 bits of `e`.',
  },
  unpack2x16unorm: {
    params: [
      'The `u32` to unpack. Each of its two 16-bit fields is read as an unsigned normalized value.',
    ],
    returns: 'A `vec2` of `f32` values in [0, 1]. Component 0 comes from the low 16 bits of `e`.',
  },
  unpack2x16snorm: {
    params: [
      'The `u32` to unpack. Each of its two 16-bit fields is read as a signed normalized value.',
    ],
    returns: 'A `vec2` of `f32` values in [-1, 1]. Component 0 comes from the low 16 bits of `e`.',
  },
  pack4xU8: {
    params: [
      'The four `u32` components to pack. Only the low 8 bits of each are kept. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds the low byte of each component of `e`. Component 0 is in the low byte.',
  },
  pack4xU8Clamp: {
    params: [
      'The four `u32` components to pack. Each is clamped to [0, 255] first. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds each component of `e`, clamped to [0, 255], as one byte. Component 0 is in the low byte.',
  },
  pack4xI8: {
    params: [
      'The four `i32` components to pack. Only the low 8 bits of each are kept. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds the low byte of each component of `e`. Component 0 is in the low byte.',
  },
  pack4xI8Clamp: {
    params: [
      'The four `i32` components to pack. Each is clamped to [-128, 127] first. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds each component of `e`, clamped to [-128, 127], as one byte. Component 0 is in the low byte.',
  },
  unpack4xU8: {
    params: ['The `u32` to unpack. Each of its four bytes is read as an unsigned integer.'],
    returns:
      'A `vec4u`. Each component is a byte of `e`, zero-extended. Component 0 comes from the low byte.',
  },
  unpack4xI8: {
    params: ['The `u32` to unpack. Each of its four bytes is read as a signed integer.'],
    returns:
      'A `vec4i`. Each component is a byte of `e`, sign-extended. Component 0 comes from the low byte.',
  },
};
