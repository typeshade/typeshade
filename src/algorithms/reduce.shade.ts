"use typeshade";

// ═══ typeshade/algorithms: the reductions (change 0072, §72) ═══
//
// A whole reduction is a kernel function with a result (Rule 8.22): its loop folds in Rule 7.2's
// one tree order on every tier, so a sum is the same bits on WebGPU, on WebGL2 and on the CPU
// tier. `max` and `min` are builtins' names, so the kernel functions are `maxAll` and `minAll`
// here and the host face exports them as `max` and `min` (proposal 0072, Amendment 1, the same
// reason as the maps). An axis reduction reads `x` as `[outer, axis, inner]` and writes one loop
// at `i` over `out`, each element a serial fold in ascending `k`, so it fuses with the maps before
// it as far as fact F3 allows and runs apart otherwise.

/**
 * Adds up every element of `x`.
 *
 * @param x - The values to add. It must not be empty.
 * @returns The sum.
 * @remarks The elements are added in one fixed order, so the result is the same on the GPU and on
 * the CPU.
 */
export function sum(x: array<f32>): f32 {
  let s: f32 = 0.0;
  for (let i: u32 = 0; i < x.length; i++) s += x[i];
  return s;
}

/**
 * Finds the largest element of `x`.
 *
 * @param x - The values to compare. It must not be empty.
 * @returns The largest element.
 * @remarks The comparison runs in a fixed order, so the result is the same on the GPU and on the
 * CPU.
 */
export function maxAll(x: array<f32>): f32 {
  let m: f32 = -3.4028234663852886e38;
  for (let i: u32 = 0; i < x.length; i++) m = max(m, x[i]);
  return m;
}

/**
 * Finds the smallest element of `x`.
 *
 * @param x - The values to compare. It must not be empty.
 * @returns The smallest element.
 * @remarks The comparison runs in a fixed order, so the result is the same on the GPU and on the
 * CPU.
 */
export function minAll(x: array<f32>): f32 {
  let m: f32 = 3.4028234663852886e38;
  for (let i: u32 = 0; i < x.length; i++) m = min(m, x[i]);
  return m;
}

/**
 * Adds the elements along one axis of `x`: `out[o * inner + n] = x[o, 0, n] + x[o, 1, n] + ... +
 * x[o, axis - 1, n]`.
 *
 * @param out - Receives one result for each position outside the axis, `outer * inner` in all. It
 * needs no clearing first.
 * @param x - The input, read as an array of shape `[outer, axis, inner]` (`inner` varies fastest),
 * `outer * axis * inner` elements long.
 * @param axis - The length of the axis to reduce.
 * @param inner - The product of the lengths of the dimensions after the axis (1 when the axis is
 * the last). It must be at least 1.
 * @remarks Each sum adds its elements from the first to the last along the axis.
 */
export function sumAxis(out: array<f32>, x: array<f32>, axis: u32, inner: u32): void {
  for (let i: u32 = 0; i < out.length; i++) {
    const o = i / inner;
    const n = i % inner;
    let s: f32 = 0.0;
    for (let k: u32 = 0; k < axis; k++) s = s + x[(o * axis + k) * inner + n];
    out[i] = s;
  }
}

/**
 * Averages the elements along one axis of `x`: the sum along the axis, divided by `axis`.
 *
 * @param out - Receives one result for each position outside the axis, `outer * inner` in all. It
 * needs no clearing first.
 * @param x - The input, read as an array of shape `[outer, axis, inner]` (`inner` varies fastest),
 * `outer * axis * inner` elements long.
 * @param axis - The length of the axis to reduce.
 * @param inner - The product of the lengths of the dimensions after the axis (1 when the axis is
 * the last). It must be at least 1.
 * @remarks Each sum adds its elements from the first to the last along the axis. `axis` must be at
 * least 1: with `0` every result is `NaN`.
 */
export function meanAxis(out: array<f32>, x: array<f32>, axis: u32, inner: u32): void {
  for (let i: u32 = 0; i < out.length; i++) {
    const o = i / inner;
    const n = i % inner;
    let s: f32 = 0.0;
    for (let k: u32 = 0; k < axis; k++) s = s + x[(o * axis + k) * inner + n];
    out[i] = s / f32(axis);
  }
}

/**
 * Multiplies the elements along one axis of `x`: `out[o * inner + n] = x[o, 0, n] * x[o, 1, n] *
 * ... * x[o, axis - 1, n]`.
 *
 * @param out - Receives one result for each position outside the axis, `outer * inner` in all. It
 * needs no clearing first.
 * @param x - The input, read as an array of shape `[outer, axis, inner]` (`inner` varies fastest),
 * `outer * axis * inner` elements long.
 * @param axis - The length of the axis to reduce.
 * @param inner - The product of the lengths of the dimensions after the axis (1 when the axis is
 * the last). It must be at least 1.
 * @remarks Each product multiplies its elements from the first to the last along the axis.
 */
export function prodAxis(out: array<f32>, x: array<f32>, axis: u32, inner: u32): void {
  for (let i: u32 = 0; i < out.length; i++) {
    const o = i / inner;
    const n = i % inner;
    let p: f32 = 1.0;
    for (let k: u32 = 0; k < axis; k++) p = p * x[(o * axis + k) * inner + n];
    out[i] = p;
  }
}

/**
 * Finds the largest element along one axis of `x`.
 *
 * @param out - Receives one result for each position outside the axis, `outer * inner` in all. It
 * needs no clearing first.
 * @param x - The input, read as an array of shape `[outer, axis, inner]` (`inner` varies fastest),
 * `outer * axis * inner` elements long.
 * @param axis - The length of the axis to reduce.
 * @param inner - The product of the lengths of the dimensions after the axis (1 when the axis is
 * the last). It must be at least 1.
 * @remarks `axis` must be at least 1.
 */
export function maxAxis(out: array<f32>, x: array<f32>, axis: u32, inner: u32): void {
  for (let i: u32 = 0; i < out.length; i++) {
    const o = i / inner;
    const n = i % inner;
    let m: f32 = x[o * axis * inner + n];
    for (let k: u32 = 1; k < axis; k++) m = max(m, x[(o * axis + k) * inner + n]);
    out[i] = m;
  }
}

/**
 * Finds the smallest element along one axis of `x`.
 *
 * @param out - Receives one result for each position outside the axis, `outer * inner` in all. It
 * needs no clearing first.
 * @param x - The input, read as an array of shape `[outer, axis, inner]` (`inner` varies fastest),
 * `outer * axis * inner` elements long.
 * @param axis - The length of the axis to reduce.
 * @param inner - The product of the lengths of the dimensions after the axis (1 when the axis is
 * the last). It must be at least 1.
 * @remarks `axis` must be at least 1.
 */
export function minAxis(out: array<f32>, x: array<f32>, axis: u32, inner: u32): void {
  for (let i: u32 = 0; i < out.length; i++) {
    const o = i / inner;
    const n = i % inner;
    let m: f32 = x[o * axis * inner + n];
    for (let k: u32 = 1; k < axis; k++) m = min(m, x[(o * axis + k) * inner + n]);
    out[i] = m;
  }
}

/**
 * Finds the position of the largest element along one axis of `x`. `out` holds that position,
 * counted from 0, as a 32-bit float.
 *
 * @param out - Receives one result for each position outside the axis, `outer * inner` in all. It
 * needs no clearing first.
 * @param x - The input, read as an array of shape `[outer, axis, inner]` (`inner` varies fastest),
 * `outer * axis * inner` elements long.
 * @param axis - The length of the axis to reduce.
 * @param inner - The product of the lengths of the dimensions after the axis (1 when the axis is
 * the last). It must be at least 1.
 * @remarks When several elements tie for the largest, `out` holds the first one. `axis` must be at
 * least 1.
 */
export function argMaxAxis(out: array<f32>, x: array<f32>, axis: u32, inner: u32): void {
  for (let i: u32 = 0; i < out.length; i++) {
    const o = i / inner;
    const n = i % inner;
    let best: f32 = x[o * axis * inner + n];
    let at: u32 = 0;
    for (let k: u32 = 1; k < axis; k++) {
      const v = x[(o * axis + k) * inner + n];
      if (v > best) {
        best = v;
        at = k;
      }
    }
    out[i] = f32(at);
  }
}

/**
 * Finds the position of the smallest element along one axis of `x`. `out` holds that position,
 * counted from 0, as a 32-bit float.
 *
 * @param out - Receives one result for each position outside the axis, `outer * inner` in all. It
 * needs no clearing first.
 * @param x - The input, read as an array of shape `[outer, axis, inner]` (`inner` varies fastest),
 * `outer * axis * inner` elements long.
 * @param axis - The length of the axis to reduce.
 * @param inner - The product of the lengths of the dimensions after the axis (1 when the axis is
 * the last). It must be at least 1.
 * @remarks When several elements tie for the smallest, `out` holds the first one. `axis` must be at
 * least 1.
 */
export function argMinAxis(out: array<f32>, x: array<f32>, axis: u32, inner: u32): void {
  for (let i: u32 = 0; i < out.length; i++) {
    const o = i / inner;
    const n = i % inner;
    let best: f32 = x[o * axis * inner + n];
    let at: u32 = 0;
    for (let k: u32 = 1; k < axis; k++) {
      const v = x[(o * axis + k) * inner + n];
      if (v < best) {
        best = v;
        at = k;
      }
    }
    out[i] = f32(at);
  }
}
