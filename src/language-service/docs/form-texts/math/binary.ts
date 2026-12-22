import type { FormTexts } from '../types.js';

const POINT_Y = 'The y coordinate of the point. An `f32` or `f64` scalar.';
const POINT_X = 'The x coordinate of the point. An `f32` or `f64` scalar.';
const FIRST = 'The first value. An `f32`, `f64`, `i32` or `u32` scalar.';
const SECOND =
  'The second value. Its type is the type of `a`. An `f32` beside an `f64` is widened.';
const WIDER = 'It is an `f64` when an argument is one, and an `f32` otherwise.';
const ANGLE_OF_POINT = `The angle in radians from the positive x-axis to the point (\`x\`, \`y\`), from -π to π. ${WIDER}`;

export const MATH_BINARY_FORM_TEXTS: FormTexts = {
  'atan(number, number)': {
    params: [POINT_Y, POINT_X],
    returns: ANGLE_OF_POINT,
  },
  'atan2(number, number)': {
    params: [POINT_Y, POINT_X],
    returns: ANGLE_OF_POINT,
  },
  'pow(number, number)': {
    params: [
      'The base, 0 or more. An `f32` or `f64` scalar. A negative base gives an indeterminate result.',
      'The exponent. An `f32` or `f64` scalar.',
    ],
    returns: `\`base\` raised to the power \`exponent\`. ${WIDER}`,
  },
  'max(number, number)': {
    params: [FIRST, SECOND],
    returns:
      'The greater of `a` and `b`. Its type is the type of `a`, and `f64` when an argument is one.',
  },
  'min(number, number)': {
    params: [FIRST, SECOND],
    returns:
      'The lesser of `a` and `b`. Its type is the type of `a`, and `f64` when an argument is one.',
  },
  'hypot(number, number, number)': {
    params: [
      'The first component of the vector. An `f32` or `f64` scalar.',
      'The second component of the vector. An `f32` or `f64` scalar.',
      'The third component of the vector. An `f32` or `f64` scalar. Leave it out for a vector of two.',
    ],
    returns: `The length of the vector (\`a\`, \`b\`) or (\`a\`, \`b\`, \`c\`). ${WIDER}`,
  },
};
