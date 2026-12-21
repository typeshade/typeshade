import type { TsDocNamed } from './tsdoc.js';

const ANGLE = 'An angle in radians.';
const HYPERBOLIC = 'A hyperbolic angle.';

const ARGUMENT_TEXT: Readonly<Record<string, string>> = {
  abs: 'The value.',
  acos: 'A value from -1 to 1.',
  acosh: 'A value of 1 or more.',
  asin: 'A value from -1 to 1.',
  asinh: 'The hyperbolic sine.',
  atan: 'The tangent of the angle.',
  atanh: 'A value strictly between -1 and 1.',
  cbrt: 'The value to take the cube root of.',
  ceil: 'The value to round up.',
  cos: ANGLE,
  cosh: HYPERBOLIC,
  exp: 'The exponent.',
  expm1: 'The exponent.',
  floor: 'The value to round down.',
  fround: 'The value to round to `f32`.',
  log: 'A positive value.',
  log10: 'A positive value.',
  log1p: 'A value greater than -1.',
  log2: 'A positive value.',
  round: 'The value to round to the nearest integer.',
  sign: 'The value whose sign is wanted.',
  sin: ANGLE,
  sinh: HYPERBOLIC,
  sqrt: 'A value of 0 or more.',
  tan: ANGLE,
  tanh: HYPERBOLIC,
  trunc: 'The value to round toward zero.',
};

const PAIR_TEXT: Readonly<Record<string, readonly string[]>> = {
  atan2: ['The y coordinate of the point.', 'The x coordinate of the point.'],
  pow: ['The base.', 'The exponent.'],
  max: ['The first value.', 'The second value, of the type of `a`.'],
  min: ['The first value.', 'The second value, of the type of `a`.'],
  hypot: [
    'The first component.',
    'The second component.',
    'The third component. Leave it out for a vector of two.',
  ],
};

export function mathParams(form: string, names: readonly string[]): readonly TsDocNamed[] {
  const pair = PAIR_TEXT[form];
  return names.map((name, i) => ({
    name,
    text: pair?.[i] ?? ARGUMENT_TEXT[form] ?? `The ${name} argument.`,
  }));
}

const RETURNS: Readonly<Record<string, string>> = {
  abs: 'The absolute value of `x`',
  acos: 'The arc cosine of `x`, in radians',
  acosh: 'The inverse hyperbolic cosine of `x`',
  asin: 'The arc sine of `x`, in radians',
  asinh: 'The inverse hyperbolic sine of `x`',
  atan: 'The arc tangent of `x`, in radians',
  atan2: 'The angle in radians from the positive x-axis to the point (`x`, `y`)',
  atanh: 'The inverse hyperbolic tangent of `x`',
  cbrt: 'The cube root of `x`',
  ceil: 'The smallest integer that is not less than `x`',
  cos: 'The cosine of `x`',
  cosh: 'The hyperbolic cosine of `x`',
  exp: 'e raised to the power `x`',
  expm1: 'e raised to the power `x`, less 1',
  floor: 'The largest integer that is not greater than `x`',
  hypot: 'The length of the vector that the arguments form',
  log: 'The natural logarithm of `x`',
  log10: 'The base-10 logarithm of `x`',
  log1p: 'The natural logarithm of 1 plus `x`',
  log2: 'The base-2 logarithm of `x`',
  max: 'The greater of `a` and `b`',
  min: 'The lesser of `a` and `b`',
  pow: '`base` raised to the power `exponent`',
  round: 'The integer nearest to `x`',
  sign: '-1, 0 or 1, by the sign of `x`',
  sin: 'The sine of `x`',
  sinh: 'The hyperbolic sine of `x`',
  sqrt: 'The square root of `x`',
  tan: 'The tangent of `x`',
  tanh: 'The hyperbolic tangent of `x`',
  trunc: 'The integer part of `x`',
};

const RESULT_TYPE: Readonly<Record<string, string>> = {
  max: ', of the type of `a`.',
  min: ', of the type of `a`.',
  pow: ', of the type of `base`.',
  hypot: ', an `f32`.',
};

export function mathReturns(form: string): string {
  if (form === 'random')
    return 'Nothing: a call with no seed does not compile. Write `random(seed)`.';
  if (form === 'fround') return 'The `f32` nearest to `x`.';
  return `${RETURNS[form] ?? `The result for \`x\``}${RESULT_TYPE[form] ?? ', of the type of `x`.'}`;
}
