import type { MathTexts } from '../../form-types/math-packing.js';

export const MATH_TEXTS: MathTexts = {
  abs: {
    params: ['The value. An `f32`, `f64`, `i32` or `u32` scalar.'],
    returns: 'The absolute value of `x`. Its type is the type of `x`.',
  },
  acos: {
    params: ['A value from -1 to 1. An `f32` scalar.'],
    returns: 'The arc cosine of `x`, in radians, from 0 to π. Its type is `f32`.',
  },
  acosh: {
    params: ['A value of 1 or more. An `f32` scalar.'],
    returns: 'The inverse hyperbolic cosine of `x`. Its type is `f32`.',
  },
  asin: {
    params: ['A value from -1 to 1. An `f32` scalar.'],
    returns: 'The arc sine of `x`, in radians, from -π/2 to π/2. Its type is `f32`.',
  },
  asinh: {
    params: ['The hyperbolic sine. An `f32` scalar.'],
    returns: 'The inverse hyperbolic sine of `x`. Its type is `f32`.',
  },
  atan: {
    params: ['The tangent of the angle. An `f32` scalar.'],
    returns: 'The arc tangent of `x`, in radians, from -π/2 to π/2. Its type is `f32`.',
  },
  atanh: {
    params: ['A value strictly between -1 and 1. An `f32` scalar.'],
    returns: 'The inverse hyperbolic tangent of `x`. Its type is `f32`.',
  },
  cbrt: {
    params: ['The value to take the cube root of. An `f32` scalar.'],
    returns: 'The cube root of `x`. A negative `x` gives a negative root. Its type is `f32`.',
  },
  ceil: {
    params: ['The value to round up. An `f32` scalar.'],
    returns: 'The smallest integer that is not less than `x`. Its type is `f32`.',
  },
  cos: {
    params: ['An angle in radians. An `f32` or `f64` scalar.'],
    returns: 'The cosine of `x`, from -1 to 1. Its type is the type of `x`.',
  },
  cosh: {
    params: ['A hyperbolic angle. An `f32` scalar.'],
    returns: 'The hyperbolic cosine of `x`. Its type is `f32`.',
  },
  exp: {
    params: ['The exponent. An `f32` scalar.'],
    returns: 'The number e raised to the power `x`. Its type is `f32`.',
  },
  expm1: {
    params: ['The exponent. An `f32` scalar.'],
    returns: 'The number e raised to the power `x`, less 1. Its type is `f32`.',
  },
  floor: {
    params: ['The value to round down. An `f32` or `f64` scalar.'],
    returns: 'The largest integer that is not greater than `x`. Its type is the type of `x`.',
  },
  fround: {
    params: [
      'The value to round to `f32` precision. An `f32`, `f64`, `i32`, `u32` or `bool` scalar.',
    ],
    returns: '`x` rounded to `f32` precision. Its type is the type of `x`.',
  },
  log: {
    params: ['A positive value. An `f32` scalar.'],
    returns: 'The natural logarithm of `x`. Its type is `f32`.',
  },
  log10: {
    params: ['A positive value. An `f32` scalar.'],
    returns: 'The base-10 logarithm of `x`. Its type is `f32`.',
  },
  log1p: {
    params: ['A value greater than -1. An `f32` scalar.'],
    returns: 'The natural logarithm of 1 plus `x`. Its type is `f32`.',
  },
  log2: {
    params: ['A positive value. An `f32` scalar.'],
    returns: 'The base-2 logarithm of `x`. Its type is `f32`.',
  },
  round: {
    params: [
      'The value to round to the nearest integer. An `f32` or `f64` scalar. ECMAScript `Math.round` rounds a halfway case up; TypeShade does not.',
    ],
    returns:
      'The integer nearest to `x`. A halfway case gives the nearest even integer. Its type is the type of `x`.',
  },
  sign: {
    params: ['The value whose sign is wanted. An `f32` or `i32` scalar.'],
    returns:
      '-1 if `x` is negative, 1 if it is positive and 0 if it is zero. Its type is the type of `x`.',
  },
  sin: {
    params: ['An angle in radians. An `f32` or `f64` scalar.'],
    returns: 'The sine of `x`, from -1 to 1. Its type is the type of `x`.',
  },
  sinh: {
    params: ['A hyperbolic angle. An `f32` scalar.'],
    returns: 'The hyperbolic sine of `x`. Its type is `f32`.',
  },
  sqrt: {
    params: ['A value of 0 or more. An `f32` or `f64` scalar.'],
    returns: 'The square root of `x`. Its type is the type of `x`.',
  },
  tan: {
    params: ['An angle in radians. An `f32` scalar.'],
    returns: 'The tangent of `x`. Its type is `f32`.',
  },
  tanh: {
    params: ['A hyperbolic angle. An `f32` scalar.'],
    returns: 'The hyperbolic tangent of `x`, from -1 to 1. Its type is `f32`.',
  },
  trunc: {
    params: ['The value to round toward zero. An `f32` scalar.'],
    returns: 'The integer part of `x`, with the sign of `x`. Its type is `f32`.',
  },
  random: {
    params: [],
    returns:
      'No value: TypeShade refuses this call (TS8019), because a shader has no random source. `random(seed)` returns an `f32` in [0, 1].',
  },
  atanOfPoint: {
    params: [
      'The y coordinate of the point. An `f32` scalar.',
      'The x coordinate of the point. An `f32` scalar.',
    ],
    returns:
      'The angle in radians from the positive x-axis to the point (`x`, `y`), from -π to π. Its type is `f32`.',
  },
  pow: {
    params: [
      'The base. An `f32` scalar. A negative base gives an indeterminate result unless the exponent is a constant integer.',
      'The exponent. An `f32` scalar.',
    ],
    returns: '`base` raised to the power `exponent`. Its type is `f32`.',
  },
  max: {
    params: [
      'The first value. An `f32`, `f64`, `i32` or `u32` scalar.',
      'The second value. Its type is the type of `a`.',
    ],
    returns: 'The greater of `a` and `b`. Its type is the type of `a`.',
  },
  min: {
    params: [
      'The first value. An `f32`, `f64`, `i32` or `u32` scalar.',
      'The second value. Its type is the type of `a`.',
    ],
    returns: 'The lesser of `a` and `b`. Its type is the type of `a`.',
  },
  hypot: {
    params: [
      'The first component of the vector. An `f32` scalar.',
      'The second component of the vector. An `f32` scalar.',
      'The third component of the vector. An `f32` scalar. Leave it out for a vector of two.',
    ],
    returns: 'The length of the vector (`a`, `b`) or (`a`, `b`, `c`). Its type is `f32`.',
  },
};
