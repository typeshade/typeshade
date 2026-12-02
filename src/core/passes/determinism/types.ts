/** Why an operation's result may differ by driver, in WGSL §15.7.4's own categories plus
 *  four of TypeShade's. `ulp` and `absolute` are the spec's numeric bounds (`absolute` also
 *  covers `acos`, `asin` and `tanh`, which the spec bounds by the worse of an absolute error
 *  and an inherited formula); `inherited` is an operation the spec defines by a formula the
 *  driver may reassociate or fuse, the matrix products included; `unbounded` is a derivative
 *  or `determinant`, where the spec asks only for a pragmatically useful result; `filtered` is
 *  a texture read whose footprint, filtering and level selection are implementation-defined,
 *  a gather included; `target` is an operation WGSL settles that the GLSL ES 3.00 spelling may
 *  answer differently on some input; `emulated` is an `f64` operation, computed in f32 pairs
 *  whose error terms a driver may fold; `order` is a floating-point reduction of a kernel
 *  function's loop, which every tier folds in Rule 7.2's tree, so it has one answer on every
 *  tier but not the one the loop's sequential reading gives.
 *
 *  Exported from `typeshade`.
 */
export type DeterminismKind =
  'ulp' | 'absolute' | 'inherited' | 'unbounded' | 'filtered' | 'target' | 'emulated' | 'order';

/** What {@link accuracyOf} says about one operation: `exact` when WGSL gives it one answer
 *  (a correct or correctly rounded result, with the rounding-mode assumption the module header
 *  states) and both targets agree, otherwise the kind of room left and its bound in words,
 *  with a `note` where the GLSL ES 3.00 spelling matters. An `exact` answer carries a `note`
 *  where the one answer holds only for some inputs: a `bitcast` of a NaN or a subnormal `f32`
 *  (change 0045).
 *
 *  Exported from `typeshade`.
 */
export type DeterminismAccuracy =
  | { readonly kind: 'exact'; readonly note?: string }
  | {
      readonly kind: Exclude<DeterminismKind, 'emulated' | 'order'>;
      readonly bound: string;
      readonly note?: string;
    };

/** One row of {@link determinismReport}: an operation the module uses whose result may differ
 *  by driver, with the spec's bound, how many times it occurs and where, in declaration order.
 *  An operation used on `f32` and on emulated `f64` is two rows.
 *
 *  Exported from `typeshade`.
 */
export interface DeterminismEntry {
  /** The operation as the IR names it: a builtin id (`sin`, `fma`, `textureSample`), a binary
   *  operator (`/`, `%`, and for `f64` every arithmetic operator), or a matrix product
   *  (`mat * vec`, `vec * mat`, `mat * mat`), which is a sum of products and not the
   *  component-wise `*`. */
  readonly op: string;
  /** The float the operation computes in: native `f32`, or emulated `f64`. An operation whose
   *  result is not a float is listed under the float it reads: a `pack`'s argument, and the
   *  coordinate of a `textureGather` on an integer texture, which is `f32`. */
  readonly elem: 'f32' | 'f64';
  /** Why the result may differ. */
  readonly kind: DeterminismKind;
  /** The bound in words, from WGSL §15.7.4 for `f32`, from the emulation for `f64`, and from
   *  Rule 7.2's tree for an `order` row. */
  readonly accuracy: string;
  /** How many times the operation occurs in the module. */
  readonly count: number;
  /** Where it occurs: the module constants, module variables and functions whose initializer
   *  or body holds it, by name, in declaration order, each once. */
  readonly where: readonly string[];
  /** What the GLSL ES 3.00 spelling does differently, when that matters. */
  readonly note?: string;
}
