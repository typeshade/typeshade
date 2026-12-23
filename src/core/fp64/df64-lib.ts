import { texture2dfT, type BindingDecl, type FuncDecl, type ShaderType } from '../ir/index.js';
import { df64_reduce } from './df64-lib/argument-reduction.js';
import {
  df64_add,
  df64_div,
  df64_inverseSqrt,
  df64_mul,
  df64_scale,
  df64_settle,
  df64_sqr,
  df64_sqrt,
  df64_sub,
} from './df64-lib/arithmetic.js';
import {
  df64_abs,
  df64_eq,
  df64_ge,
  df64_gt,
  df64_le,
  df64_lt,
  df64_max,
  df64_min,
  df64_ne,
} from './df64-lib/compare.js';
import { DF64_DERIVATIVES } from './df64-lib/derivative.js';
import { df64_exp, df64_exp2, df64_halfExpm1, df64_ldexp } from './df64-lib/exponential.js';
import { df64_mix } from './df64-lib/interpolate.js';
import { df64_difference, df64_product, df64_square, df64_sum } from './df64-lib/product-sum.js';
import { df64_log, df64_log1pOfDouble, df64_log2 } from './df64-lib/logarithm.js';
import {
  df64_atan2,
  df64_cos,
  df64_sin,
  df64_sinReduced,
  df64_tan,
} from './df64-lib/trigonometric.js';
import {
  df64_floor,
  df64_fract,
  df64_fromI32,
  df64_fromU32,
  df64_narrow,
  df64_round,
  df64_wholeBits,
} from './df64-lib/whole.js';
export { splitF64 } from './df64-lib/split.js';

export const DF64_SCALARS: ReadonlyMap<string, FuncDecl> = new Map(
  [
    df64_add,
    df64_sub,
    df64_mul,
    df64_scale,
    df64_settle,
    df64_sqr,
    df64_product,
    df64_square,
    df64_sum,
    df64_difference,
    df64_div,
    df64_sqrt,
    df64_inverseSqrt,
    df64_lt,
    df64_gt,
    df64_le,
    df64_ge,
    df64_eq,
    df64_ne,
    df64_abs,
    df64_min,
    df64_max,
    df64_mix,
    df64_floor,
    df64_fract,
    df64_round,
    df64_narrow,
    df64_fromI32,
    df64_fromU32,
    df64_wholeBits,
    df64_ldexp,
    df64_exp,
    df64_exp2,
    df64_halfExpm1,
    df64_log,
    df64_log2,
    df64_log1pOfDouble,
    df64_reduce,
    df64_sinReduced,
    df64_sin,
    df64_cos,
    df64_tan,
    df64_atan2,
    ...DF64_DERIVATIVES,
  ].map(({ decl }) => [decl.name, decl]),
);

/** The fixed name (`'_fp64'`) of the guard texture binding that {@link fp64Lower} adds to
 *  every module whose lowered code calls a guarded df64 helper. A module whose only f64 work is
 *  comparisons, widening and narrowing, negation, or scaling by a power-of-two literal calls
 *  none, and gets no binding. The binding is a 1×1 `texture_2d<f32>` whose
 *  single texel reads exactly 1.0; the emulated arithmetic multiplies its error terms by
 *  that texel so a fast-math compiler cannot fold them away. See {@link fp64Guard} for
 *  why it is a texture.
 *
 *  Use this constant to recognise the binding without hardcoding the string: check
 *  whether a module already declares it (`bindings.find(b => b.name === FP64_GUARD_NAME)`),
 *  or pick the matching binding out of {@link reflect} to know which resource the host must
 *  supply the 1×1 texture for.
 *
 *  Exported from `typeshade`.
 */
export const FP64_GUARD_NAME = '_fp64';
export const FP64_GUARD_TYPE: ShaderType = texture2dfT;

/** The value {@link fp64Guard} returns: a binding declaration for the `_fp64` guard
 *  texture, pinned to the caller's chosen `(group, binding)`. Pass it inside a
 *  module's `uses: [...]` only when the host's bind-group layout is fixed and needs
 *  the guard at a specific slot. Leaving it out is the common case: {@link fp64Lower}
 *  adds the binding at group 0, in the first free slot, to any module whose lowered code
 *  calls a guarded df64 helper. A module that pins a slot here but also declares a
 *  conflicting `_fp64` binding elsewhere (a different type or space) fails emit with `SD0042`.
 *
 *  Exported from `typeshade`.
 */
export interface Fp64GuardHandle {
  /** The binding's shader type: a 2D `f32` texture. */
  readonly type: ShaderType;
  /** The binding declaration, ready for a module's `uses: [...]`. */
  readonly binding: BindingDecl;
}

/** Pin the slot of the fp64 guard texture. Most modules never call this: the guard is
 *  injected for you, and this exists for a fixed bind-group layout that needs it at a chosen
 *  `(group, binding)`.
 *
 *  Every module whose lowered code calls a guarded df64 helper gets a `texture_2d<f32>` binding
 *  named `_fp64` added by {@link fp64Lower}, deterministically at group 0 in the first free
 *  binding. A module whose only f64 work is comparisons, widening and narrowing, negation, or
 *  scaling by a power-of-two literal calls none and gets no binding; a host that binds `_fp64`
 *  unconditionally should look for it in `reflect()` first. The
 *  host must bind a 1 by 1 texture whose single texel reads back exactly 1.0, an RGBA8 white
 *  texel or an R32F 1.0, and the shader multiplies the error-compensation terms by that texel.
 *
 *  It is a texture for a reason. WGSL permits reassociation, and Metal
 *  defaults to fast math, so without a value the compiler cannot see through, a downstream
 *  compiler can legally fold the emulation's terms back to f32 precision. A uniform is not
 *  enough either: some drivers specialize pipelines on observed uniform values and hot-swap a
 *  re-optimized variant that folds the terms anyway. No compiler treats a texel as a
 *  compile-time constant.
 *
 *  Either way the binding appears in {@link reflect} as an ordinary 2D texture, so a host
 *  building its bind group from the reflection creates it without special-casing.
 *
 *  The names around it are reserved. A module declaring its own `_fp64` binding with a
 *  different type or space fails emit with `SD0042`, and a declaration whose name starts with
 *  `df64_` or is one of the emitted `DF64Vec2`, `DF64Vec3`, `DF64Vec4` structs collides with
 *  the emulation and fails with `SD0043`.
 *
 *  Exported from `typeshade`.
 *
 *  @param at - the `group` and `binding` to pin the guard texture to.
 *  @returns the {@link Fp64GuardHandle}: `.binding` for `module({ uses })`, and `.type`.
 *
 *  @example
 *  ```ts
 *  import { fp64Guard } from 'typeshade'
 *  import { module } from 'typeshade/core/ir'
 *
 *  // Only needed when the host's bind-group layout fixes the slot.
 *  const m = module({ uses: [U, fp64Guard({ group: 0, binding: 3 })], funcs: [k] })
 *  ```
 *
 *  @see {@link f64T} for what needs the guard.
 *  @see {@link FP64_GUARD_NAME} for recognising the binding by name.
 */
export function fp64Guard(at: { group: number; binding: number }): Fp64GuardHandle {
  return {
    type: FP64_GUARD_TYPE,
    binding: {
      group: at.group,
      binding: at.binding,
      name: FP64_GUARD_NAME,
      space: 'uniform',
      type: FP64_GUARD_TYPE,
      precision: 'highp',
    },
  };
}
