import type { DocTexts } from '../types.js';

export const MATH_MEMBER_TEXTS: DocTexts = {
  fround:
    'Casts `value` to `f32` single-precision floating-point by inlining a literal value rounded to 32-bit precision. This is equivalent to `Math.fround(value)`.',
  random:
    'Not a GPU builtin: a call with no seed does not compile, because a shader has no random source. Write `random(seed)` with an `f32`, `vec2` or `vec3` seed for a deterministic hash in the range [0, 1].',
  abs: 'Returns the absolute value of `x`. Also accepts `f64` operands.',
  acos: 'Returns the arccosine of `x` (in radians). The domain is `[-1, 1]`. Outside it the GPU result is undefined, and the CPU oracle returns NaN.',
  acosh:
    'Returns the inverse hyperbolic cosine of `x`. The domain is `[1, ∞)`. Below 1 the GPU result is undefined, and the CPU oracle returns NaN.',
  asin: 'Returns the arcsine of `x` (in radians). The domain is `[-1, 1]`. Outside it the GPU result is undefined, and the CPU oracle returns NaN.',
  asinh: 'Returns the inverse hyperbolic sine of `x`.',
  atan: 'Returns the arctangent of `x` (in radians).',
  atanh:
    'Returns the inverse hyperbolic tangent of `x`. When the magnitude of `x` is 1 or more, the GPU result is undefined. The CPU oracle returns `±Infinity` at `±1` and NaN beyond.',
  atan2:
    'Returns the arctangent of `y/x` (in radians), using the signs of both arguments to determine the quadrant, taking arguments in the order `(y, x)`. Compiles to `atan2(y, x)` on WGSL and `atan(y, x)` on GLSL.',
  cbrt: 'Returns the cube root of `x`, computed as `sign(x) * pow(abs(x), 1/3)`, for `f32` scalars only. As for ECMAScript `Math.cbrt`, a negative `x` gives a negative root: `Math.cbrt(-8.)` is -2.',
  ceil: 'Returns the smallest integer not less than `x`.',
  cos: 'Returns the cosine of `x` (in radians). Also accepts `f64` operands.',
  cosh: 'Returns the hyperbolic cosine of `x`.',
  exp: 'Returns the exponential function (e raised to the power of `x`).',
  expm1:
    'Returns e raised to the power of `x` minus 1, computed as `exp(x) - 1`, for `f32` scalars only.',
  floor: 'Returns the largest integer not greater than `x`. Also accepts `f64` operands.',
  hypot:
    'Returns the Euclidean length of the vector with the components `a`, `b` and, where given, `c`, computed via `length`, for `f32` scalars only.',
  log: 'Returns the natural logarithm of `x`.',
  log10:
    'Returns the base-10 logarithm of `x` (log(x) times `Math.LOG10E`), for `f32` scalars only.',
  log1p:
    'Returns the natural logarithm of (1 plus `x`), computed as `log(x + 1)`, for `f32` scalars only.',
  log2: 'Returns the base-2 logarithm of `x`.',
  max: 'Returns the greater of `a` and `b`. With a NaN argument the GPU result is undefined, and the CPU oracle returns the other argument. Also accepts `f64` operands.',
  min: 'Returns the lesser of `a` and `b`. With a NaN argument the GPU result is undefined, and the CPU oracle returns the other argument. Also accepts `f64` operands.',
  pow: "Returns `base` raised to the power of `exponent`; `base ** exponent` is the same operation, and with a constant integer `exponent` a negative run-time `base` has its JavaScript value on the GPU too. Otherwise the GPU result is undefined when `base` is negative, when `base` is 1 and `exponent` is infinite, and when `base` is infinite and `exponent` is 0, and on GLSL ES 3.00 also when `base` is 0 and `exponent` is 0 or less. The CPU oracle gives JavaScript's special values (`Math.pow(-2., 3.)` is -8 and `Math.pow(-2., 0.5)` is NaN); a finite result is the compiler's own libm's, the same on every engine, and may differ from an engine's `Math.pow` in the last bit.",
  round:
    'Rounds `x` to the nearest integer, with halfway cases rounding to the nearest even integer.',
  sign: 'Returns -1 if `x` is negative, 1 if positive, and 0 if zero.',
  sin: 'Returns the sine of `x` (in radians). Also accepts `f64` operands.',
  sinh: 'Returns the hyperbolic sine of `x`.',
  sqrt: 'Returns the square root of `x`. Also accepts `f64` operands.',
  tan: 'Returns the tangent of `x` (in radians). Accepts `f32` and integer scalar operands only.',
  tanh: 'Returns the hyperbolic tangent of `x`.',
  trunc: 'Returns `x` truncated toward zero.',
  E: "The mathematical constant e, inlined as a compile-time `f32` literal (approximately 2.71828). The value matches JavaScript's `Math.E`.",
  LN10: "The natural logarithm of 10, inlined as a compile-time `f32` literal (approximately 2.30259). The value matches JavaScript's `Math.LN10`.",
  LN2: "The natural logarithm of 2, inlined as a compile-time `f32` literal (approximately 0.69315). The value matches JavaScript's `Math.LN2`.",
  LOG10E:
    "The base-10 logarithm of e, inlined as a compile-time `f32` literal (approximately 0.43429). The value matches JavaScript's `Math.LOG10E`.",
  LOG2E:
    "The base-2 logarithm of e, inlined as a compile-time `f32` literal (approximately 1.44270). The value matches JavaScript's `Math.LOG2E`.",
  PI: "The mathematical constant π, inlined as a compile-time `f32` literal (approximately 3.14159). The value matches JavaScript's `Math.PI`.",
  SQRT1_2:
    "The square root of 1/2, inlined as a compile-time `f32` literal (approximately 0.70711). The value matches JavaScript's `Math.SQRT1_2`.",
  SQRT2:
    "The square root of 2, inlined as a compile-time `f32` literal (approximately 1.41421). The value matches JavaScript's `Math.SQRT2`.",
};
