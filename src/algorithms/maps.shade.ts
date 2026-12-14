"use typeshade";

// ═══ typeshade/algorithms: copy, fill and the maps (change 0072, §72) ═══
//
// Each function is a kernel function (Rule 8.22) with one loop at `i` that writes every element
// of `out` (Rule 8.23), so a pooled array needs no zeroing and the planner fuses it with its
// neighbours (Rule 11.13). A unary map whose operation is a builtin's name is named `<op>Map`
// here, since a kernel function cannot carry a builtin's name (proposal 0072, Amendment 1); the
// host face `../index.ts` exports it under the builtin's name.

/**
 * Copies `x` into `out`: `out[i] = x[i]`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The values to copy, at least as long as `out`.
 */
export function copy(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = x[i];
}

/**
 * Sets every element of `out` to `value`: `out[i] = value`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param value - The number to write.
 */
export function fill(out: array<f32>, value: f32): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = value;
}

/**
 * Fills `out` with an arithmetic sequence: `out[i] = start + i * step`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param start - The value of the first element.
 * @param step - The difference between neighbouring elements.
 * @remarks The index `i` is converted to a 32-bit float before it is multiplied by `step`.
 */
export function sequence(out: array<f32>, start: f32, step: f32): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = start + f32(i) * step;
}

/**
 * Adds two arrays element by element: `out[i] = a[i] + b[i]`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param a - The left operands, at least as long as `out`.
 * @param b - The right operands, at least as long as `out`.
 */
export function add(out: array<f32>, a: array<f32>, b: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = a[i] + b[i];
}

/**
 * Subtracts two arrays element by element: `out[i] = a[i] - b[i]`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param a - The left operands, at least as long as `out`.
 * @param b - The right operands, at least as long as `out`.
 */
export function sub(out: array<f32>, a: array<f32>, b: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = a[i] - b[i];
}

/**
 * Multiplies two arrays element by element: `out[i] = a[i] * b[i]`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param a - The left operands, at least as long as `out`.
 * @param b - The right operands, at least as long as `out`.
 */
export function mul(out: array<f32>, a: array<f32>, b: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = a[i] * b[i];
}

/**
 * Divides two arrays element by element: `out[i] = a[i] / b[i]`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param a - The left operands, at least as long as `out`.
 * @param b - The right operands, at least as long as `out`.
 */
export function div(out: array<f32>, a: array<f32>, b: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = a[i] / b[i];
}

/**
 * Multiplies every element of `x` by a constant: `out[i] = x[i] * k`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 * @param k - The factor.
 */
export function scale(out: array<f32>, x: array<f32>, k: f32): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = x[i] * k;
}

/**
 * Takes the absolute value of every element: `out[i] = abs(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function absMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = abs(x[i]);
}

/**
 * Negates every element: `out[i] = -x[i]`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function negMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = -x[i];
}

/**
 * Takes the square root of every element: `out[i] = sqrt(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function sqrtMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = sqrt(x[i]);
}

/**
 * Takes the reciprocal square root of every element: `out[i] = 1 / sqrt(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function rsqrtMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = inverseSqrt(x[i]);
}

/**
 * Raises e to the power of every element: `out[i] = exp(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function expMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = exp(x[i]);
}

/**
 * Takes the natural logarithm of every element: `out[i] = log(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function logMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = log(x[i]);
}

/**
 * Computes `exp(x) - 1` for every element: `out[i] = exp(x[i]) - 1`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 * @remarks Close to zero (`|x| < 0.01`) the result comes from a series instead of the subtraction,
 * so it keeps its digits where `exp(x) - 1` would lose them.
 */
export function expm1Map(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    const v = x[i];
    let y: f32 = 0.0;
    if (v > -0.01 && v < 0.01) {
      const square = v * v;
      y = v + square * (0.5 + v * (0.1666666667 + v * (0.0416666667 + v * 0.0083333333)));
    } else {
      y = exp(v) - 1.0;
    }
    out[i] = y;
  }
}

/**
 * Computes `log(1 + x)` for every element: `out[i] = log(1 + x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 * @remarks Close to zero (`|x| < 0.01`) the result comes from a series instead of the addition, so
 * it keeps its digits where `log(1 + x)` would lose them.
 */
export function log1pMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    const v = x[i];
    let y: f32 = 0.0;
    if (v > -0.01 && v < 0.01) {
      const square = v * v;
      y = v - square * (0.5 - v * (0.3333333333 - v * (0.25 - v * 0.2)));
    } else {
      y = log(1.0 + v);
    }
    out[i] = y;
  }
}

/**
 * Rounds every element down to a whole number: `out[i] = floor(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function floorMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = floor(x[i]);
}

/**
 * Rounds every element up to a whole number: `out[i] = ceil(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function ceilMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = ceil(x[i]);
}

/**
 * Rounds every element to the nearest whole number: `out[i] = round(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 * @remarks A value halfway between two whole numbers goes to the even one (`0.5` gives `0`, `1.5`
 * gives `2`, `2.5` gives `2`), on the GPU and on the CPU alike.
 */
export function roundMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = round(x[i]);
}

/**
 * Takes the sign of every element: `out[i]` is `-1` for a negative `x[i]`, `0` for zero and `1` for
 * a positive one.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function signMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = sign(x[i]);
}

/**
 * Takes the sine of every element, in radians: `out[i] = sin(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function sinMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = sin(x[i]);
}

/**
 * Takes the cosine of every element, in radians: `out[i] = cos(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function cosMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = cos(x[i]);
}

/**
 * Takes the tangent of every element, in radians: `out[i] = tan(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function tanMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = tan(x[i]);
}

/**
 * Takes the hyperbolic tangent of every element: `out[i] = tanh(x[i])`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function tanhMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = tanh(x[i]);
}

/**
 * Applies the logistic function to every element: `out[i] = 1 / (1 + exp(-x[i]))`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 * @remarks The result stays finite for a large positive or negative `x[i]`: the function never
 * takes the exponential of a large positive number.
 */
export function sigmoidMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    const v = x[i];
    let y: f32 = 0.0;
    if (v >= 0.0) {
      y = 1.0 / (1.0 + exp(-v));
    } else {
      const e = exp(v);
      y = e / (1.0 + e);
    }
    out[i] = y;
  }
}

/**
 * Applies the rectifier to every element: `out[i] = max(x[i], 0)`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 */
export function reluMap(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = max(x[i], 0.0);
}

/**
 * Limits every element to a range: `out[i] = clamp(x[i], lo, hi)`.
 *
 * @param out - Receives the results. Its length decides how many elements are computed, and it
 * needs no clearing first.
 * @param x - The input values, at least as long as `out`.
 * @param lo - The smallest value allowed; it must not be larger than `hi`.
 * @param hi - The largest value allowed.
 */
export function clipMap(out: array<f32>, x: array<f32>, lo: f32, hi: f32): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = clamp(x[i], lo, hi);
}
