/** Split a JavaScript double into the high and low f32 pair an {@link f64T} value carries on
 *  the GPU. `hi` is `Math.fround(x)` and `lo` is `Math.fround(x - hi)`, so `hi + lo`
 *  reconstructs `x` to about 48 significand bits. An infinity, a NaN and a double past the f32
 *  range have the low part 0: `splitF64(1e39)` is `[Infinity, 0]`.
 *
 *  This is the host side of the packing. An f64 uniform field or vertex attribute occupies one
 *  plain `vec2<f32>` slot, size 8 and align 8, and the host writes `splitF64(value)` into it.
 *
 *  A vertex attribute cannot be a `vecN<f64>`. Pass a vector as two `vecN<f32>` locations, one
 *  carrying every high part and one every low part, and rebuild the components in the shader
 *  with {@link f64FromParts}.
 *
 *  Exported from `typeshade`.
 *
 *  @param x - the double to pack.
 *  @returns the `[hi, lo]` pair, both exactly representable as f32.
 *
 *  @example
 *  ```ts
 *  import { splitF64 } from 'typeshade'
 *
 *  const [hi, lo] = splitF64(originLon)
 *  uniformData.set([hi, lo], offsetOfOrigin / 4)
 *  ```
 *
 *  @see {@link f64T} for the type this packs for.
 */
export function splitF64(x: number): [hi: number, lo: number] {
  const hi = Math.fround(x);
  return [hi, lowWordOf(x, hi)];
}

export const lowWordOf = (x: number, hi: number): number =>
  Number.isFinite(hi) ? Math.fround(x - hi) : 0;
