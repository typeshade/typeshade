import type { FormTexts } from '../types.js';

export const MATH_UNARY_FORM_TEXTS: FormTexts = {
  'abs(number)': {
    params: ['The value. An `f32`, `f64`, `i32` or `u32` scalar.'],
    returns: 'The absolute value of `x`. Its type is the type of `x`.',
  },
  'acos(number)': {
    params: ['A value from -1 to 1. An `f32` or `f64` scalar.'],
    returns: 'The arc cosine of `x`, in radians, from 0 to π. Its type is the type of `x`.',
  },
  'acosh(number)': {
    params: ['A value of 1 or more. An `f32` or `f64` scalar.'],
    returns: 'The inverse hyperbolic cosine of `x`. Its type is the type of `x`.',
  },
  'asin(number)': {
    params: ['A value from -1 to 1. An `f32` or `f64` scalar.'],
    returns: 'The arc sine of `x`, in radians, from -π/2 to π/2. Its type is the type of `x`.',
  },
  'asinh(number)': {
    params: ['The hyperbolic sine. An `f32` or `f64` scalar.'],
    returns: 'The inverse hyperbolic sine of `x`. Its type is the type of `x`.',
  },
  'atan(number)': {
    params: ['The tangent of the angle. An `f32` or `f64` scalar.'],
    returns: 'The arc tangent of `x`, in radians, from -π/2 to π/2. Its type is the type of `x`.',
  },
  'atanh(number)': {
    params: ['A value strictly between -1 and 1. An `f32` or `f64` scalar.'],
    returns: 'The inverse hyperbolic tangent of `x`. Its type is the type of `x`.',
  },
  'cbrt(number)': {
    params: ['The value to take the cube root of. An `f32` or `f64` scalar.'],
    returns:
      'The cube root of `x`. A negative `x` gives a negative root. Its type is the type of `x`.',
  },
  'ceil(number)': {
    params: ['The value to round up. An `f32` or `f64` scalar.'],
    returns: 'The smallest integer that is not less than `x`. Its type is the type of `x`.',
  },
  'cos(number)': {
    params: ['An angle in radians. An `f32` or `f64` scalar.'],
    returns: 'The cosine of `x`, from -1 to 1. Its type is the type of `x`.',
  },
  'cosh(number)': {
    params: ['A hyperbolic angle. An `f32` or `f64` scalar.'],
    returns: 'The hyperbolic cosine of `x`. Its type is the type of `x`.',
  },
  'exp(number)': {
    params: ['The exponent. An `f32` or `f64` scalar.'],
    returns: 'The number e raised to the power `x`. Its type is the type of `x`.',
  },
  'expm1(number)': {
    params: ['The exponent. An `f32` or `f64` scalar.'],
    returns: 'The number e raised to the power `x`, less 1. Its type is the type of `x`.',
  },
  'floor(number)': {
    params: ['The value to round down. An `f32` or `f64` scalar.'],
    returns: 'The largest integer that is not greater than `x`. Its type is the type of `x`.',
  },
  'fround(number)': {
    params: [
      'The value to round to `f32` precision. An `f32`, `f64`, `i32`, `u32` or `bool` scalar.',
    ],
    returns: '`x` rounded to `f32` precision. Its type is the type of `x`.',
  },
  'log(number)': {
    params: ['A positive value. An `f32` or `f64` scalar.'],
    returns: 'The natural logarithm of `x`. Its type is the type of `x`.',
  },
  'log10(number)': {
    params: ['A positive value. An `f32` or `f64` scalar.'],
    returns: 'The base-10 logarithm of `x`. Its type is the type of `x`.',
  },
  'log1p(number)': {
    params: ['A value greater than -1. An `f32` or `f64` scalar.'],
    returns: 'The natural logarithm of 1 plus `x`. Its type is the type of `x`.',
  },
  'log2(number)': {
    params: ['A positive value. An `f32` or `f64` scalar.'],
    returns: 'The base-2 logarithm of `x`. Its type is the type of `x`.',
  },
  'round(number)': {
    params: [
      'The value to round to the nearest integer. An `f32` or `f64` scalar. ECMAScript `Math.round` rounds a halfway case up; TypeShade does not.',
    ],
    returns:
      'The integer nearest to `x`. A halfway case gives the nearest even integer. Its type is the type of `x`.',
  },
  'sign(number)': {
    params: ['The value whose sign is wanted. An `f32`, `f64` or `i32` scalar.'],
    returns:
      '-1 if `x` is negative, 1 if it is positive and 0 if it is zero. Its type is the type of `x`.',
  },
  'sin(number)': {
    params: ['An angle in radians. An `f32` or `f64` scalar.'],
    returns: 'The sine of `x`, from -1 to 1. Its type is the type of `x`.',
  },
  'sinh(number)': {
    params: ['A hyperbolic angle. An `f32` or `f64` scalar.'],
    returns: 'The hyperbolic sine of `x`. Its type is the type of `x`.',
  },
  'sqrt(number)': {
    params: ['A value of 0 or more. An `f32` or `f64` scalar.'],
    returns: 'The square root of `x`. Its type is the type of `x`.',
  },
  'tan(number)': {
    params: ['An angle in radians. An `f32` or `f64` scalar.'],
    returns: 'The tangent of `x`. Its type is the type of `x`.',
  },
  'tanh(number)': {
    params: ['A hyperbolic angle. An `f32` or `f64` scalar.'],
    returns: 'The hyperbolic tangent of `x`, from -1 to 1. Its type is the type of `x`.',
  },
  'trunc(number)': {
    params: ['The value to round toward zero. An `f32` or `f64` scalar.'],
    returns: 'The integer part of `x`, with the sign of `x`. Its type is the type of `x`.',
  },
  'random()': {
    params: [],
    returns:
      'No value: TypeShade refuses this call (TS8019), because a shader has no random source. `random(seed)` returns an `f32` in [0, 1].',
  },
};
