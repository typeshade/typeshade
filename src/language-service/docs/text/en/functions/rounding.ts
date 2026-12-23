import type { DocTexts } from '../../types.js';

export const ROUNDING_TEXTS: DocTexts = {
  abs: 'Returns the absolute value of `x`, componentwise over vectors. Also accepts `f64` operands.',
  sign: 'Returns -1 if `x` is negative, 1 if positive, and 0 if zero, componentwise over vectors.',
  floor:
    'Returns the largest integer not greater than `x`, componentwise over vectors. Also accepts `f64` operands.',
  ceil: 'Returns the smallest integer not less than `x`, componentwise over vectors.',
  round:
    'Rounds `x` to the nearest integer, with halfway cases rounding to the nearest even integer, componentwise over vectors.',
  trunc: 'Returns `x` truncated toward zero, componentwise over vectors.',
  fract:
    'Returns the fractional part of `x` as `x` minus `floor(x)`, in the range [0, 1], componentwise over vectors. Also accepts `f64` operands.',
  mod: 'Returns the floor-modulo remainder of `a` divided by `b`, with the sign of `b`, componentwise over vectors. `mod(-7, 3)` returns 2, not -1 like the `%` operator, which uses truncating modulo.',
};
