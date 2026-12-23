import type {
  Quantifier,
  SpecificationBuiltinTexts,
} from '../../../form-types/specification-builtin.js';

const PICK = '`trueValue` where `cond` is true, and `falseValue` otherwise.';
const FALSE_VALUE = 'The value that the result holds where `cond` is false.';
const TRUE_VALUE = 'The value that the result holds where `cond` is true.';
const VECTOR_TYPE =
  '`vec2`, `vec3`, `vec4`, `vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u`, `vec4u`, `vec2b`, `vec3b` or `vec4b`';
const BOOLEAN_VECTORS = '`vec2b`, `vec3b` or `vec4b`';
const SCALARS_AND_BOOL = '`f32`, `i32`, `u32` or `bool`';
const PICKS_VALUE = 'The `bool` that picks the value: true picks `trueValue`.';
const HAS_FALSE_TYPE = 'It has the type of `falseValue`.';

const QUANTITY: Readonly<Record<Quantifier, string>> = {
  any: 'at least one',
  all: 'every',
};

const anyOrEvery = (quantifier: Quantifier): string =>
  `\`true\` when ${QUANTITY[quantifier]} component of \`v\` is true, and \`false\` otherwise.`;

export const SELECTION_TEXTS: SpecificationBuiltinTexts['selection'] = {
  vectorType: `The vector type of \`falseValue\` and \`trueValue\`: ${VECTOR_TYPE}. They have one type.`,
  byVector: {
    params: [
      'The vector that supplies each component where the matching component of `cond` is false.',
      'The vector that supplies each component where the matching component of `cond` is true.',
      `The boolean vector that picks each component. Its type is ${BOOLEAN_VECTORS}, of the size of \`falseValue\`.`,
    ],
    returns:
      'A vector of the type of `falseValue`. Each component comes from `trueValue` where the matching component of `cond` is true, and from `falseValue` otherwise.',
  },
  byBool: {
    params: [
      'The vector that the result equals where `cond` is false.',
      'The vector that the result equals where `cond` is true.',
      'The `bool` that picks a whole vector: true picks `trueValue`.',
    ],
    returns: `${PICK} Its type is that of \`falseValue\`.`,
  },
  scalar: {
    falseType: `The scalar type of \`falseValue\`: ${SCALARS_AND_BOOL}.`,
    trueType: `The scalar type of \`trueValue\`: ${SCALARS_AND_BOOL}.`,
    params: [
      `${FALSE_VALUE} Its type is ${SCALARS_AND_BOOL}.`,
      `${TRUE_VALUE} Its type is ${SCALARS_AND_BOOL}.`,
      PICKS_VALUE,
    ],
    returns: `${PICK} Its type is the scalar type of \`falseValue\`.`,
  },
  generic: {
    type: 'The scalar or vector type of `falseValue` and `trueValue`: `f32`, `i32`, `u32`, `bool`, `f64`, or a vector of one of them. An `f64` vector takes a `bool` condition only.',
    params: [
      `${FALSE_VALUE} It is a scalar or a vector.`,
      `${TRUE_VALUE} ${HAS_FALSE_TYPE}`,
      'The `bool` that picks the value, or a boolean vector that picks each component. True picks `trueValue`.',
    ],
    returns: `${PICK} A boolean vector picks each component. Its type is that of \`falseValue\`.`,
  },
  whole: {
    type: 'The type of `falseValue` and `trueValue`. It is any type but a function, a texture, a sampler or an array of no fixed size.',
    params: [FALSE_VALUE, `${TRUE_VALUE} ${HAS_FALSE_TYPE}`, PICKS_VALUE],
    returns: `${PICK} Its type is that of \`falseValue\`.`,
  },
  test: {
    scalar: {
      param: 'The `bool` to test. It passes through.',
      returns: 'The value of `v`.',
    },
    vectorType: `The boolean vector type of \`v\`: ${BOOLEAN_VECTORS}.`,
    vectorParam: `The boolean vector to test. Its type is ${BOOLEAN_VECTORS}.`,
    vectorResult: anyOrEvery,
    eitherParam: 'The `bool` or the boolean vector to test.',
    eitherResult: (quantifier) => `${anyOrEvery(quantifier)} A \`bool\` counts as one component.`,
  },
};
