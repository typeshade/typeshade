import type { FormTexts } from '../types.js';
import { merged } from './shapes.js';

const SELECT_ARM =
  'T extends (...args: never[]) => unknown ? never : [ keyof T & ( | typeof textureTag | typeof storageTextureTag | typeof depthTextureTag | typeof samplerTag | typeof samplerComparisonTag ), ] extends [never] ? ( [T] extends [never] ? false : T extends { readonly length: infer L } ? typeof arrayTag extends keyof T ? number extends L ? true : false : false : false ) extends true ? never : true extends { [K in keyof T]: [T[K]] extends [never] ? false : T[K] extends { readonly length: infer L } ? typeof arrayTag extends keyof T[K] ? number extends L ? true : false : false : false }[keyof T] ? never : T : never';

const PICK = '`trueValue` where `cond` is true, and `falseValue` otherwise.';
const FALSE_VALUE = 'The value that the result holds where `cond` is false.';
const TRUE_VALUE = 'The value that the result holds where `cond` is true.';
const VECTOR_TYPE =
  '`vec2`, `vec3`, `vec4`, `vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u`, `vec4u`, `vec2b`, `vec3b` or `vec4b`';
const BOOLEAN_VECTORS = '`vec2b`, `vec3b` or `vec4b`';

const anyOrAll = (name: 'any' | 'all', quantity: string): FormTexts => ({
  [`fn ${name}(bool) -> bool`]: {
    params: ['The `bool` to test. It passes through.'],
    returns: 'The value of `v`.',
  },
  [`fn ${name}<N: num>(vec<N, bool>) -> bool`]: {
    typeParams: { V: `The boolean vector type of \`v\`: ${BOOLEAN_VECTORS}.` },
    params: [`The boolean vector to test. Its type is ${BOOLEAN_VECTORS}.`],
    returns: `\`true\` when ${quantity} component of \`v\` is true, and \`false\` otherwise.`,
  },
  [`${name}(bool | BoolVec)`]: {
    params: ['The `bool` or the boolean vector to test.'],
    returns: `\`true\` when ${quantity} component of \`v\` is true, and \`false\` otherwise. A \`bool\` counts as one component.`,
  },
});

export const SELECTION_FORM_TEXTS: FormTexts = merged(
  {
    'fn select<N: num, T: scalar>(vec<N, T>, vec<N, T>, vec<N, bool>) -> vec<N, T>': {
      typeParams: {
        V: `The vector type of \`falseValue\` and \`trueValue\`: ${VECTOR_TYPE}. They have one type.`,
      },
      params: [
        'The vector that supplies each component where the matching component of `cond` is false.',
        'The vector that supplies each component where the matching component of `cond` is true.',
        `The boolean vector that picks each component. Its type is ${BOOLEAN_VECTORS}, of the size of \`falseValue\`.`,
      ],
      returns:
        'A vector of the type of `falseValue`. Each component comes from `trueValue` where the matching component of `cond` is true, and from `falseValue` otherwise.',
    },
    'fn select<T: scalar, N: num>(vec<N, T>, vec<N, T>, bool) -> vec<N, T>': {
      typeParams: {
        V: `The vector type of \`falseValue\` and \`trueValue\`: ${VECTOR_TYPE}. They have one type.`,
      },
      params: [
        'The vector that the result equals where `cond` is false.',
        'The vector that the result equals where `cond` is true.',
        'The `bool` that picks a whole vector: true picks `trueValue`.',
      ],
      returns: `${PICK} Its type is that of \`falseValue\`.`,
    },
    'fn select<T: scalar>(T, T, bool) -> T': {
      typeParams: {
        FalseValue: 'The scalar type of `falseValue`: `f32`, `i32`, `u32` or `bool`.',
        TrueValue: 'The scalar type of `trueValue`: `f32`, `i32`, `u32` or `bool`.',
      },
      params: [
        `${FALSE_VALUE} Its type is \`f32\`, \`i32\`, \`u32\` or \`bool\`.`,
        `${TRUE_VALUE} Its type is \`f32\`, \`i32\`, \`u32\` or \`bool\`.`,
        'The `bool` that picks the value: true picks `trueValue`.',
      ],
      returns: `${PICK} Its type is the scalar type of \`falseValue\`.`,
    },
    'select(T, T, bool | BoolVec)': {
      typeParams: {
        T: 'The scalar or vector type of `falseValue` and `trueValue`: `f32`, `i32`, `u32`, `bool`, `f64`, or a vector of one of them. An `f64` vector takes a `bool` condition only.',
      },
      params: [
        `${FALSE_VALUE} It is a scalar or a vector.`,
        `${TRUE_VALUE} It has the type of \`falseValue\`.`,
        'The `bool` that picks the value, or a boolean vector that picks each component. True picks `trueValue`.',
      ],
      returns: `${PICK} A boolean vector picks each component. Its type is that of \`falseValue\`.`,
    },
    [`select(${SELECT_ARM}, ${SELECT_ARM}, bool)`]: {
      typeParams: {
        T: 'The type of `falseValue` and `trueValue`. It is any type but a function, a texture, a sampler or an array of no fixed size.',
      },
      params: [
        FALSE_VALUE,
        `${TRUE_VALUE} It has the type of \`falseValue\`.`,
        'The `bool` that picks the value: true picks `trueValue`.',
      ],
      returns: `${PICK} Its type is that of \`falseValue\`.`,
    },
  },
  anyOrAll('any', 'at least one'),
  anyOrAll('all', 'every'),
  {
    'fn storageBarrier()': { params: [] },
    'fn workgroupBarrier()': { params: [] },
  },
);
