import type { DocTexts } from '../../types.js';

export const SCALAR_TEXTS: DocTexts = {
  bool: 'Converts the numeric scalar `value` to `bool`: true where `value` is not zero, spelled as the compare `value != 0`. A `bool` argument is returned as it is.',
  f64: 'Casts `value` to the emulated double `f64`: an `f32`, an `i32`, a `u32` or a `bool`, each without rounding. A value that is already `f64` is returned as it is.',
  f32: 'Casts `value` to `f32` single-precision floating-point by inlining a literal value rounded to 32-bit precision. This is equivalent to `Math.fround(value)`.',
  i32: "Casts `value` to `i32` signed 32-bit integer by truncating toward zero. Literal values outside [-2^31, 2^31-1] are a compile error; at runtime, out-of-range values wrap via two's-complement.",
  u32: "Casts `value` to `u32` unsigned 32-bit integer by truncating toward zero. Literal values outside [0, 2^32-1] are a compile error; at runtime, out-of-range values wrap via two's-complement.",
};
