import type { FormTexts } from '../types.js';
import { merged, triple } from './shapes.js';
import type { Domain, TripleOptions } from './shapes.js';

const unary = (
  name: string,
  domain: Domain,
  param: string,
  returns: string,
  options: TripleOptions = {},
): FormTexts => triple(name, domain, ['x'], { params: [param], returns }, options);

export const UNARY_FORM_TEXTS: FormTexts = merged(
  unary(
    'abs',
    'fiu32_f16',
    'The value whose absolute value to take.',
    'The absolute value of `x`. For an unsigned `x` it is `x` itself.',
    { f64: true },
  ),
  unary(
    'acos',
    'f32_f16',
    'The cosine whose arccosine to take. It lies in [-1, 1].',
    'The angle in radians, in [0, π], whose cosine is `x`.',
  ),
  unary(
    'acosh',
    'f32_f16',
    'The value whose inverse hyperbolic cosine to take. It is at least 1.',
    'The hyperbolic angle `a`, at least 0, such that `cosh(a)` equals `x`.',
  ),
  unary(
    'asin',
    'f32_f16',
    'The sine whose arcsine to take. It lies in [-1, 1].',
    'The angle in radians, in [-π/2, π/2], whose sine is `x`.',
  ),
  unary(
    'asinh',
    'f32_f16',
    'The value whose inverse hyperbolic sine to take.',
    'The hyperbolic angle `a` such that `sinh(a)` equals `x`.',
  ),
  unary(
    'atan',
    'f32_f16',
    'The tangent whose arctangent to take.',
    'The angle in radians, in [-π/2, π/2], whose tangent is `x`.',
  ),
  unary(
    'atanh',
    'f32_f16',
    'The value whose inverse hyperbolic tangent to take. Its magnitude is less than 1.',
    'The hyperbolic angle `a` such that `tanh(a)` equals `x`.',
  ),
  unary(
    'ceil',
    'f32_f16',
    'The value to round up.',
    'The smallest integer that is not less than `x`, held as a float.',
  ),
  unary('cos', 'f32_f16', 'The angle in radians.', 'The cosine of `x`, in [-1, 1].', { f64: true }),
  unary(
    'cosh',
    'f32_f16',
    'The hyperbolic angle.',
    'The hyperbolic cosine of `x`. It is at least 1.',
  ),
  unary('exp', 'f32_f16', 'The exponent.', '`e` raised to the power of `x`.'),
  unary('exp2', 'f32_f16', 'The exponent.', '`2` raised to the power of `x`.'),
  unary(
    'floor',
    'f32_f16',
    'The value to round down.',
    'The largest integer that is not greater than `x`, held as a float.',
    { f64: true },
  ),
  unary(
    'fract',
    'f32_f16',
    'The value whose fractional part to take.',
    '`x` minus `floor(x)`, in [0, 1).',
    { f64: true },
  ),
  unary(
    'log',
    'f32_f16',
    'The value whose natural logarithm to take. It is greater than 0.',
    'The natural logarithm of `x`.',
  ),
  unary(
    'log2',
    'f32_f16',
    'The value whose base-2 logarithm to take. It is greater than 0.',
    'The base-2 logarithm of `x`.',
  ),
  unary(
    'round',
    'f32_f16',
    'The value to round.',
    '`x` rounded to the nearest integer. A half rounds to the nearest even integer.',
    { f64: true },
  ),
  unary(
    'sign',
    'fi32_f16',
    'The value whose sign to take.',
    'The sign of `x`: -1 when `x` is negative, 1 when it is positive, and 0 when it is zero.',
  ),
  unary('sin', 'f32_f16', 'The angle in radians.', 'The sine of `x`, in [-1, 1].', { f64: true }),
  unary('sinh', 'f32_f16', 'The hyperbolic angle.', 'The hyperbolic sine of `x`.'),
  unary(
    'sqrt',
    'f32_f16',
    'The value whose square root to take. It is not negative.',
    'The square root of `x`.',
  ),
  unary('tan', 'f32_f16', 'The angle in radians.', 'The tangent of `x`.'),
  unary('tanh', 'f32_f16', 'The hyperbolic angle.', 'The hyperbolic tangent of `x`, in (-1, 1).'),
  unary(
    'trunc',
    'f32_f16',
    'The value to truncate.',
    '`x` with its fractional part removed: `x` rounded toward zero.',
  ),
  unary(
    'degrees',
    'f32_f16',
    'The angle in radians.',
    'The angle `x` in degrees: `x` times 180/π.',
  ),
  unary(
    'radians',
    'f32_f16',
    'The angle in degrees.',
    'The angle `x` in radians: `x` times π/180.',
  ),
  unary(
    'inverseSqrt',
    'f32_f16',
    'The value whose inverse square root to take. It is greater than 0.',
    'The reciprocal of the square root of `x`.',
  ),
  unary('saturate', 'f32_f16', 'The value to clamp.', '`x` clamped to [0, 1].', { tFirst: true }),
);
