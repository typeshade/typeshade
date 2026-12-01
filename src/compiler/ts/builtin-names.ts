import { MATH_FN_ALIAS, MATH_FN_ARITY, isCanonicalMathFn } from './math-alias.js';
import { SCALAR_CAST } from './numeric.js';
import { removedCallSentence } from './removed-names.js';
import { MAT_CTOR, VEC_CTOR } from './lower/constructors.js';
import {
  ATOMIC_INTRINSICS,
  BARRIER_INTRINSICS,
  SUBGROUP_INTRINSICS,
} from '../../core/intrinsics.js';
import { LANG_CONST } from './math-alias.js';
import type { ShaderType } from '../../core/ir/types.js';
import { i32T, u32T, vec2fT, vec4fT, vec4iT, vec4uT } from '../../core/ir/types.js';

/** The bit-level builtins of WGSL §17.10-§17.11 and §17.7.28 (#150). The IR and both backends
 *  have spelled these since the registry was written; nothing on this surface could NAME them.
 *
 *  Kept out of the generic math path because neither their argument nor their result follows
 *  `args[0].type`: a pack takes a vector of `f32` and yields a `u32`, an unpack does the
 *  reverse. The types are exact — WGSL has ONE overload each, so a `vec3` handed to
 *  `pack4x8unorm` or an `i32` to `unpack2x16float` is refused here rather than by Tint. */
export const BIT_BUILTINS: Readonly<
  Record<string, { readonly arg: ShaderType; readonly result: ShaderType }>
> = {
  pack4x8unorm: { arg: vec4fT, result: u32T },
  pack4x8snorm: { arg: vec4fT, result: u32T },
  unpack4x8unorm: { arg: u32T, result: vec4fT },
  unpack4x8snorm: { arg: u32T, result: vec4fT },
  pack2x16float: { arg: vec2fT, result: u32T },
  pack2x16unorm: { arg: vec2fT, result: u32T },
  pack2x16snorm: { arg: vec2fT, result: u32T },
  unpack2x16float: { arg: u32T, result: vec2fT },
  unpack2x16unorm: { arg: u32T, result: vec2fT },
  unpack2x16snorm: { arg: u32T, result: vec2fT },
  // The packed 4x8 INTEGER family (#152, wgsl.txt:21906/21920): a `u32` read as four bytes,
  // component 0 in the low byte. Same one-overload shape as the rows above, so the same table.
  // The two `dot4*Packed` forms take TWO arguments and live in their own table below.
  pack4xU8: { arg: vec4uT, result: u32T },
  pack4xU8Clamp: { arg: vec4uT, result: u32T },
  // Both SIGNED packs return a `u32`, not an `i32`: WGSL declares them `-> u32`
  // (index.bs:20307, :20341), and the value is four bytes in a word rather than a number with
  // a sign. Typed `i32` here, a clean program emitted WGSL Tint refuses — measured,
  // `out[gid.x] = pack4xI8(vec4i(1, 2, 3, 4))` into an i32 buffer is "cannot assign 'u32' to
  // 'i32'", and adding the result to `dot4I8Packed`'s (which IS an i32) is "no matching
  // overload for 'operator + (u32, i32)'". The CPU oracle always returned the unsigned value,
  // so the IR type disagreed with its own oracle as well as with the target.
  pack4xI8: { arg: vec4iT, result: u32T },
  pack4xI8Clamp: { arg: vec4iT, result: u32T },
  unpack4xU8: { arg: u32T, result: vec4uT },
  unpack4xI8: { arg: u32T, result: vec4iT },
};

/** The two packed 4x8 DOT products (#152). Their own table because they take two `u32`s, not
 *  one argument: `dot4U8Packed` sums four unsigned byte products into a `u32`, `dot4I8Packed`
 *  four signed ones into an `i32`. Measured on a real device by dispatching both:
 *  `dot4U8Packed(0x01010101, 0x01010101)` is 4 and `dot4I8Packed(0x80808080, 0x01010101)` is
 *  -512. WGSL-only for now; the `packed4x8Dot` capability fails a module closed on the GLSL backend (Rule 10.3). */
export const PACKED_DOTS: Readonly<Record<string, ShaderType>> = {
  dot4U8Packed: u32T,
  dot4I8Packed: i32T,
};

/** The names routed to {@link lowerBitBuiltinCall}: the ten above, plus the two whose id or
 *  result the call site decides — `quantizeToF16`, whose GLSL spelling is one id per width,
 *  and `bitcast`, whose result is its TYPE ARGUMENT. */
export const BIT_CALLS: ReadonlySet<string> = new Set([
  ...Object.keys(BIT_BUILTINS),
  ...Object.keys(PACKED_DOTS),
  'quantizeToF16',
  'bitcast',
]);

/** The texture reads this surface spells (#8 A7). They are kept out of the generic intrinsic
 *  path for two reasons: `mathResultType` is `args[0].type`, which for a texture call is the
 *  TEXTURE, and each one picks a different neutral id depending on whether the texture is an
 *  array — the same choice the EDSL's overloads make. */
export const TEXTURE_CALLS = new Set([
  'textureSample',
  'textureSampleLevel',
  'textureLoad',
  'textureDimensions',
  'textureNumLayers',
  'textureStore',
  'textureSampleCompare',
  'textureSampleCompareLevel',
  'textureSampleBias',
  'textureSampleGrad',
  'textureGather',
  'textureGatherCompare',
  'textureNumSamples',
]);

// --- A callee that names nothing (Rule 12.1) ---

/** The forms `lowerCall` resolves by name before any table: the array forms and folds, and the
 *  builtins with a lowering of their own. */
const NAMED_FORMS: readonly string[] = [
  'array',
  'fill',
  'min',
  'max',
  'any',
  'all',
  'zip',
  'select',
  'structuredClone',
  'workgroupUniformLoad',
  'random',
  'mod',
];

const builtinCallees: { names?: readonly string[] } = {};

/** Every name `lowerCall` resolves to a builtin, read from the tables it resolves through: the
 *  named forms, the atomics and barriers, the scalar casts, the matrix and vector constructors,
 *  the math expansions, the texture and bit builtins, and every canonical math function. What a
 *  misspelled callee is measured against; `unknown-names.test.ts` holds it to the functions the
 *  ambient library declares, so a name the editor could suggest the compiler suggests too. */
export function builtinCalleeNames(): readonly string[] {
  builtinCallees.names ??= [
    ...new Set([
      ...NAMED_FORMS,
      ...Object.keys(ATOMIC_INTRINSICS),
      ...BARRIER_INTRINSICS,
      ...Object.keys(SCALAR_CAST),
      ...Object.keys(MAT_CTOR),
      ...Object.keys(VEC_CTOR),
      ...TEXTURE_CALLS,
      ...BIT_CALLS,
      ...SUBGROUP_INTRINSICS,
      ...[...Object.keys(MATH_FN_ARITY), ...Object.values(MATH_FN_ALIAS)].filter(
        (name) => isCanonicalMathFn(name) && removedCallSentence(name) === undefined,
      ),
    ]),
  ];
  return builtinCallees.names;
}

/** The builtin values a name may be meant as: the language constants, `Math` and `console`, and
 *  every builtin function, which TypeScript's own suggestion offers for a value too. */
const builtinValues: { names?: readonly string[] } = {};

export const builtinValueNames = (): readonly string[] =>
  (builtinValues.names ??= [
    ...Object.keys(LANG_CONST),
    'Math',
    'console',
    ...builtinCalleeNames(),
  ]);
