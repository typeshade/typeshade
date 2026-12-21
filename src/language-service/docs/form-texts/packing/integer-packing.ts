import type { FormTexts } from '../types.js';

export const INTEGER_PACKING_FORM_TEXTS: FormTexts = {
  'fn pack4xU8(vec4<u32>) -> u32': {
    params: [
      'The four `u32` components to pack. Only the low 8 bits of each are kept. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds the low byte of each component of `e`. Component 0 is in the low byte.',
  },
  'fn pack4xU8Clamp(vec4<u32>) -> u32': {
    params: [
      'The four `u32` components to pack. Each is clamped to [0, 255] first. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds each component of `e`, clamped to [0, 255], as one byte. Component 0 is in the low byte.',
  },
  'fn pack4xI8(vec4<i32>) -> u32': {
    params: [
      'The four `i32` components to pack. Only the low 8 bits of each are kept. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds the low byte of each component of `e`. Component 0 is in the low byte.',
  },
  'fn pack4xI8Clamp(vec4<i32>) -> u32': {
    params: [
      'The four `i32` components to pack. Each is clamped to [-128, 127] first. Component 0 goes to the low byte.',
    ],
    returns:
      'A `u32` that holds each component of `e`, clamped to [-128, 127], as one byte. Component 0 is in the low byte.',
  },
  'fn unpack4xU8(u32) -> vec4<u32>': {
    params: ['The `u32` to unpack. Each of its four bytes is read as an unsigned integer.'],
    returns:
      'A `vec4u`. Each component is a byte of `e`, zero-extended. Component 0 comes from the low byte.',
  },
  'fn unpack4xI8(u32) -> vec4<i32>': {
    params: ['The `u32` to unpack. Each of its four bytes is read as a signed integer.'],
    returns:
      'A `vec4i`. Each component is a byte of `e`, sign-extended. Component 0 comes from the low byte.',
  },
};
