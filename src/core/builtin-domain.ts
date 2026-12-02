/* Why: WGSL evaluates a call whose arguments are all constant when it creates the shader, and an
 *  argument outside the domain is a shader-creation error (WGSL §15.7.2, #613, Rule 12.6).
 *  Measured on Tint (Chromium 141.0.7390.37, SwiftShader):
 *
 *    pow(-2.0, 0.5), pow(-2.0, 2.0)   '-2.0 ^ 2.0' cannot be represented as 'abstract-float'
 *    pow(0.0, -1.0), pow(0.0, 0.0)    '0.0 ^ 0.0' cannot be represented as 'abstract-float'
 *    sqrt(-1.0)                       sqrt must be called with a value >= 0
 *    inverseSqrt(0.0)                 inverseSqrt must be called with a value > 0
 *    log(0.0), log2(-1.0)             log must be called with a value > 0
 *    acos(1.5), asin(-1.5)            acos must be called with a value in the range [-1 .. 1] (inclusive)
 *    acosh(0.5)                       acosh must be called with a value >= 1.0
 *    atanh(1.0)                       atanh must be called with a value in the range (-1 .. 1) (exclusive)
 *    smoothstep(1.0, 1.0, x)          smoothstep called with 'low' (1.0) equal to 'high' (1.0),
 *                                     with a constant `x` and with a run-time one
 *    normalize(vec2(0.0, 0.0))        zero length vector can not be normalized
 *
 *  and accepted: pow(-0.0, 2.0), pow(0.0, 2.0), pow(2.0, 0.5), sqrt(-0.0), log(1.0), acos(-1.0),
 *  acosh(1.0), atanh(0.5), smoothstep(2.0, 1.0, 0.5) (crossed edges are not refused), and every
 *  other call with a run-time argument (`pow(-2.0, x)`, `pow(x, -1.0)`). */
const notAboveZero = (a: number): boolean => a <= 0;
const beyondOne = (a: number): boolean => Math.abs(a) > 1;

export const OUTSIDE_DOMAIN: Readonly<Record<string, (a: number, b: number) => boolean>> =
  Object.assign(Object.create(null) as object, {
    pow: (a: number, b: number) => a < 0 || (a === 0 && b <= 0),
    sqrt: (a: number) => a < 0,
    inverseSqrt: notAboveZero,
    log: notAboveZero,
    log2: notAboveZero,
    acos: beyondOne,
    asin: beyondOne,
    acosh: (a: number) => a < 1,
    atanh: (a: number) => Math.abs(a) >= 1,
    smoothstep: (a: number, b: number) => a === b,
  });
