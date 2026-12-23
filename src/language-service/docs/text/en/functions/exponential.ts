import type { DocTexts } from '../../types.js';

export const EXPONENTIAL_TEXTS: DocTexts = {
  exp2: 'Returns `2` raised to the power of `x`, componentwise over vectors.',
  ldexp:
    'Returns `x * 2^e`: an `f32` or float vector `x` with an `i32` or integer vector exponent `e` of the same shape. A bare literal exponent is an `i32`. Spelled through `intBitsToFloat` on GLSL ES 3.00, which has no `ldexp`.',
  exp: 'Returns the exponential function (e raised to the power of `x`), componentwise over vectors.',
  log: 'Returns the natural logarithm of `x`, componentwise over vectors.',
  log2: 'Returns the base-2 logarithm of `x`, componentwise over vectors.',
  sqrt: 'Returns the square root of `x`, componentwise over vectors. Also accepts `f64` operands.',
  inverseSqrt:
    'Returns the reciprocal of the square root of `x` (1/sqrt(x)), componentwise over vectors. WGSL spells this `inverseSqrt`, GLSL spells it `inversesqrt`.',
};
