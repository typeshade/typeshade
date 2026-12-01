import type { ShaderType } from '../../core/ir/types.js';
import { i32T, u32T, vec2fT, vec4fT, vec4iT, vec4uT } from '../../core/ir/types.js';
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
  pack4xU8: { arg: vec4uT, result: u32T },
  pack4xU8Clamp: { arg: vec4uT, result: u32T },
  pack4xI8: { arg: vec4iT, result: u32T },
  pack4xI8Clamp: { arg: vec4iT, result: u32T },
  unpack4xU8: { arg: u32T, result: vec4uT },
  unpack4xI8: { arg: u32T, result: vec4iT },
};

export const PACKED_DOTS: Readonly<Record<string, ShaderType>> = {
  dot4U8Packed: u32T,
  dot4I8Packed: i32T,
};

export const BIT_CALLS: ReadonlySet<string> = new Set([
  ...Object.keys(BIT_BUILTINS),
  ...Object.keys(PACKED_DOTS),
  'quantizeToF16',
  'bitcast',
]);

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

const builtinValues: { names?: readonly string[] } = {};

export const builtinValueNames = (): readonly string[] =>
  (builtinValues.names ??= [
    ...Object.keys(LANG_CONST),
    'Math',
    'console',
    ...builtinCalleeNames(),
  ]);
