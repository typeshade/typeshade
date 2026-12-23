import type { DocTexts } from '../../types.js';

export const TRIGONOMETRY_TEXTS: DocTexts = {
  sin: 'Returns the sine of `x` (in radians), componentwise over vectors. Also accepts `f64` operands.',
  cos: 'Returns the cosine of `x` (in radians), componentwise over vectors. Also accepts `f64` operands.',
  tan: 'Returns the tangent of `x` (in radians), componentwise over vectors. Accepts `f32` and integer scalar/vector operands only.',
  asin: 'Returns the arcsine of `x` (in radians), componentwise over vectors. The domain is `[-1, 1]`. Outside it the GPU result is undefined, and the CPU oracle returns NaN.',
  acos: 'Returns the arccosine of `x` (in radians), componentwise over vectors. The domain is `[-1, 1]`. Outside it the GPU result is undefined, and the CPU oracle returns NaN.',
  atan: 'Returns the arctangent of `x` (in radians), componentwise over vectors.',
  atan2:
    'Returns the arctangent of `y/x` (in radians), using the signs of both arguments to determine the quadrant, taking arguments in the order `(y, x)`. Compiles to `atan2(y, x)` on WGSL and `atan(y, x)` on GLSL.',
  sinh: 'Returns the hyperbolic sine of `x`, componentwise over vectors.',
  cosh: 'Returns the hyperbolic cosine of `x`, componentwise over vectors.',
  tanh: 'Returns the hyperbolic tangent of `x`, componentwise over vectors.',
  asinh: 'Returns the inverse hyperbolic sine of `x`, componentwise over vectors.',
  acosh:
    'Returns the inverse hyperbolic cosine of `x`, componentwise over vectors. The domain is `[1, ∞)`. Below 1 the GPU result is undefined, and the CPU oracle returns NaN.',
  atanh:
    'Returns the inverse hyperbolic tangent of `x`, componentwise over vectors. When the magnitude of `x` is 1 or more, the GPU result is undefined. The CPU oracle returns `±Infinity` at `±1` and NaN beyond.',
  degrees: 'Converts `x` from radians to degrees, multiplying by 180/π.',
  radians: 'Converts `x` from degrees to radians, multiplying by π/180.',
};
