import type { DocTexts } from '../../types.js';

export const RANGE_TEXTS: DocTexts = {
  saturate:
    'Clamps `x` to the range [0, 1], componentwise over vectors. GLSL ES 3.00 has no `saturate`, so it compiles to `clamp(x, 0.0, 1.0)` there.',
  fma: 'Returns `a * b + c`, componentwise over vectors. GLSL ES 3.00 has no `fma`, so the product and sum are inlined there.',
  min: 'Returns the lesser of `a` and `b`, componentwise over vectors. With a NaN argument the GPU result is undefined, and the CPU oracle returns the other argument. Also accepts `f64` operands.',
  max: 'Returns the greater of `a` and `b`, componentwise over vectors. With a NaN argument the GPU result is undefined, and the CPU oracle returns the other argument. Also accepts `f64` operands.',
  clamp:
    'Clamps `x` to the range [low, high], computed as `min(max(x, low), high)`, componentwise over vectors.',
  mix: 'Returns `a * (1 - t) + b * t`. `t` is a scalar or the same shape as `a` and `b`. `f64` vectors accept an `f32` blend factor.',
  step: 'Returns 0 when `x` is less than `edge`, and 1 otherwise. `edge` comes first, followed by `x`. Componentwise over vectors.',
  smoothstep:
    'Applies Hermite interpolation between `edge0` and `edge1`, clamped to `[0, 1]`. Returns 0 when `x` is less than or equal to `edge0`, 1 when greater than or equal to `edge1`, and interpolates smoothly between. Componentwise over vectors.',
};
