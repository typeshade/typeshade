import type {
  CastTarget,
  ConstructorTexts,
  ResultVector,
  ScalarArgument,
} from '../../form-types/constructor.js';
import type { Element } from '../../form-types/facts.js';
import { allOf, capitalized, oneOf, withArticle } from './lists.js';

const CAST_RANGE: Readonly<Record<CastTarget, string>> = {
  f32: '',
  i32: ' A literal outside [-2^31, 2^31-1] is a compile error.',
  u32: ' A literal outside [0, 2^32-1] is a compile error.',
  f64: '',
};

const noun = (result: ResultVector): string =>
  result.kind === 'ofTypeParameter'
    ? `A ${String(result.lanes)}-component vector of element type \`T\``
    : `A \`${result.type}\``;

const componentPhrase = (letters: string): string =>
  letters.length === 1 ? `the \`${letters}\` component` : `the ${allOf([...letters])} components`;

const componentsOfResult = (letters: string): string =>
  `${capitalized(componentPhrase(letters))} of the result`;

function scalarDescription(argument: ScalarArgument): string {
  if (argument.kind === 'boolForTypeParameter') return 'a `bool`. `T` is `bool`';
  if (argument.kind === 'typeParameter')
    return 'of the element type `T`. A literal takes that type';
  return argument.element === 'f64'
    ? 'an `f64`. Widen an `f32` with `f64(…)` first'
    : withArticle(argument.element);
}

function conversionSentence(from: Element, to: Element): string {
  if (from === to) return '';
  if (to === 'bool')
    return 'Each component of the result is `true` where the component is not zero.';
  if (from === 'bool') return '`true` gives 1 and `false` gives 0 in each component of the result.';
  const wasInteger = from === 'i32' || from === 'u32';
  if (to === 'i32' || to === 'u32')
    return wasInteger
      ? 'Each component keeps its 32-bit pattern.'
      : 'Each component is truncated toward zero.';
  if (wasInteger) return `Each component is converted to \`${to}\`.`;
  return from === 'f64'
    ? 'Each component is narrowed to `f32`.'
    : 'Each component is widened to `f64`.';
}

export const CONSTRUCTOR_TEXTS: ConstructorTexts = {
  scalar: {
    zero: (target) => `The \`${target}\` value 0.`,
    castParam: (target) =>
      `The number or \`bool\` to cast to \`${target}\`. A \`bool\` gives 1 for \`true\` and 0 for \`false\`.${CAST_RANGE[target]}`,
    castResult: {
      f32: '`value` as an `f32`, rounded to 32-bit precision.',
      i32: '`value` as an `i32`. A float is truncated toward zero. A `u32` keeps its 32-bit pattern. A `bool` gives 1 or 0.',
      u32: '`value` as a `u32`. A float is truncated toward zero. An `i32` keeps its 32-bit pattern. A `bool` gives 1 or 0.',
      f64: '`value` as an `f64`. A value that is already `f64` is returned as it is.',
    },
    boolZero: 'The `bool` value `false`.',
    boolParam:
      'The number or `bool` to convert. A `bool` is returned as it is. A number gives `true` when it is not zero.',
    boolResult: '`true` when `value` is `true` or not zero, else `false`.',
  },
  matrix: {
    elementType: 'The element type of the matrix: `f32` or `f64`. Defaults to `f32`.',
    zero: (type) => `A \`${type}\` with every component 0.`,
    column: (index, type) =>
      `Column ${String(index)} of the result, a \`${type}\` with one component for each row.`,
    fromColumns: (type, names) => `A \`${type}\` whose columns are ${allOf(names)}, in this order.`,
    component: (column, row, isGeneric) =>
      `The component of the result in column ${column} and row ${row}, ${isGeneric ? 'of the element type `T`' : 'an `f32`'}.`,
    fromComponents: (type, first, last) =>
      `A \`${type}\` filled column by column from \`${first}\` to \`${last}\`.`,
    copyParam: (type) => `The \`${type}\` to copy.`,
    copyResult: 'A copy of `value`.',
    truncateParam: (type, columns, rows) =>
      `The \`${type}\` to truncate. The result keeps its first ${String(columns)} columns and the first ${String(rows)} components of each.`,
    truncateResult: (type) => `The upper-left part of \`value\`, as a \`${type}\`.`,
  },
  vector: {
    zero: (result, value) =>
      value === 'zero'
        ? `${noun(result)} with every component 0.`
        : `${noun(result)} with every component \`false\`.`,
    madeOf: (result, names) => `${noun(result)} made of ${allOf(names)}, in this order.`,
    splat: (result) => `${noun(result)} with \`value\` in every component.`,
    copies: (result) => `${noun(result)} that copies \`value\`.`,
    copyResult: 'A copy of `value`.',
    converted: (result, target) =>
      `${noun(result)} with each component of \`value\` converted to \`${target}\`.`,
    fromScalar: (letters, argument) =>
      `${componentsOfResult(letters)}, ${scalarDescription(argument)}.`,
    fromVector: (letters, type) =>
      `${componentsOfResult(letters)}, taken from ${withArticle(type)}.`,
    everyComponent: (argument) =>
      `The value for every component of the result, ${scalarDescription(argument)}.`,
    copyParam: (type) => `The \`${type}\` to copy.`,
    convertParam: (type, from, to) => `The \`${type}\` to convert. ${conversionSentence(from, to)}`,
    convertToF32Param: (type, otherType) =>
      `The \`${type}\` to convert. Each component is converted to \`f32\`. Write \`${otherType}(…)\` for another element type.`,
    leftOutType:
      'Leave `T` out. A form with a vector argument takes `f32`. Write `vec3i(…)` for another element type.',
    boolResultType: 'The element type of the result. For `bool` arguments it is `bool`.',
    resultElementType: (admitted) =>
      `The element type of the result: ${oneOf(admitted)}. Defaults to \`f32\`.`,
  },
};
