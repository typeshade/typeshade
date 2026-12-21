import type { FormTexts } from '../types.js';

const castFrom = (target: string, range: string): string =>
  `The number or \`bool\` to cast to \`${target}\`. A \`bool\` gives 1 for \`true\` and 0 for \`false\`. ${range}`;

export const SCALAR_FORM_TEXTS: FormTexts = {
  'f32()': { params: [], returns: 'The `f32` value 0.' },
  'f32(number | bool)': {
    params: [castFrom('f32', 'The result is rounded to 32-bit precision.')],
    returns: '`value` as an `f32`, rounded to 32-bit precision.',
  },
  'i32()': { params: [], returns: 'The `i32` value 0.' },
  'i32(number | bool)': {
    params: [castFrom('i32', 'A literal outside [-2^31, 2^31-1] is a compile error.')],
    returns: '`value` as an `i32`, truncated toward zero.',
  },
  'u32()': { params: [], returns: 'The `u32` value 0.' },
  'u32(number | bool)': {
    params: [castFrom('u32', 'A literal outside [0, 2^32-1] is a compile error.')],
    returns: '`value` as a `u32`, truncated toward zero.',
  },
  'bool()': { params: [], returns: 'The `bool` value `false`.' },
  'bool(number | bool)': {
    params: [
      'The number or `bool` to convert. A `bool` is returned as it is. A number gives `true` when it is not zero.',
    ],
    returns: '`true` when `value` is `true` or not zero, else `false`.',
  },
  'f64(number)': {
    params: [
      'The `f32` to widen. A value that is already `f64` is returned as it is. Cast an integer to `f32` first.',
    ],
    returns: '`value` as an `f64`.',
  },
};
