import type { SpecificationBuiltinTexts } from '../../../form-types/specification-builtin.js';

export const UNARY_TEXTS: SpecificationBuiltinTexts['unary'] = {
  abs: {
    param: 'The value whose absolute value to take.',
    returns: 'The absolute value of `x`. For an unsigned `x` it is `x` itself.',
  },
  acos: {
    param: 'The cosine whose arccosine to take. It lies in [-1, 1].',
    returns: 'The angle in radians, in [0, π], whose cosine is `x`.',
  },
  acosh: {
    param: 'The value whose inverse hyperbolic cosine to take. It is at least 1.',
    returns: 'The hyperbolic angle `a`, at least 0, such that `cosh(a)` equals `x`.',
  },
  asin: {
    param: 'The sine whose arcsine to take. It lies in [-1, 1].',
    returns: 'The angle in radians, in [-π/2, π/2], whose sine is `x`.',
  },
  asinh: {
    param: 'The value whose inverse hyperbolic sine to take.',
    returns: 'The hyperbolic angle `a` such that `sinh(a)` equals `x`.',
  },
  atan: {
    param: 'The tangent whose arctangent to take.',
    returns: 'The angle in radians, in [-π/2, π/2], whose tangent is `x`.',
  },
  atanh: {
    param: 'The value whose inverse hyperbolic tangent to take. Its magnitude is less than 1.',
    returns: 'The hyperbolic angle `a` such that `tanh(a)` equals `x`.',
  },
  ceil: {
    param: 'The value to round up.',
    returns: 'The smallest integer that is not less than `x`, held as a float.',
  },
  cos: {
    param: 'The angle in radians.',
    returns: 'The cosine of `x`, in [-1, 1].',
  },
  cosh: {
    param: 'The hyperbolic angle.',
    returns: 'The hyperbolic cosine of `x`. It is at least 1.',
  },
  exp: {
    param: 'The exponent.',
    returns: '`e` raised to the power of `x`.',
  },
  exp2: {
    param: 'The exponent.',
    returns: '`2` raised to the power of `x`.',
  },
  floor: {
    param: 'The value to round down.',
    returns: 'The largest integer that is not greater than `x`, held as a float.',
  },
  fract: {
    param: 'The value whose fractional part to take.',
    returns: '`x` minus `floor(x)`, in [0, 1].',
  },
  log: {
    param: 'The value whose natural logarithm to take. It is greater than 0.',
    returns: 'The natural logarithm of `x`.',
  },
  log2: {
    param: 'The value whose base-2 logarithm to take. It is greater than 0.',
    returns: 'The base-2 logarithm of `x`.',
  },
  round: {
    param: 'The value to round.',
    returns: '`x` rounded to the nearest integer. A half rounds to the nearest even integer.',
  },
  sign: {
    param: 'The value whose sign to take.',
    returns:
      'The sign of `x`: -1 when `x` is negative, 1 when it is positive, and 0 when it is zero.',
  },
  sin: {
    param: 'The angle in radians.',
    returns: 'The sine of `x`, in [-1, 1].',
  },
  sinh: {
    param: 'The hyperbolic angle.',
    returns: 'The hyperbolic sine of `x`.',
  },
  sqrt: {
    param: 'The value whose square root to take. It is not negative.',
    returns: 'The square root of `x`.',
  },
  tan: {
    param: 'The angle in radians.',
    returns: 'The tangent of `x`.',
  },
  tanh: {
    param: 'The hyperbolic angle.',
    returns: 'The hyperbolic tangent of `x`, in [-1, 1].',
  },
  trunc: {
    param: 'The value to truncate.',
    returns: '`x` with its fractional part removed: `x` rounded toward zero.',
  },
  degrees: {
    param: 'The angle in radians.',
    returns: 'The angle `x` in degrees: `x` times 180/π.',
  },
  radians: {
    param: 'The angle in degrees.',
    returns: 'The angle `x` in radians: `x` times π/180.',
  },
  inverseSqrt: {
    param: 'The value whose inverse square root to take. It is greater than 0.',
    returns: 'The reciprocal of the square root of `x`.',
  },
  saturate: {
    param: 'The value to clamp.',
    returns: '`x` clamped to [0, 1].',
  },
};
