import type { FormText } from '../types.js';
import {
  componentPhrase,
  conversionSentence,
  laneNames,
  listed,
  parseVectorType,
  vectorTypeName,
  withArticle,
} from './element-kinds.js';
import type { Element } from './element-kinds.js';

export interface VectorForm {
  readonly name: string;
  readonly lanes: 2 | 3 | 4;
  readonly element: Element;
  readonly generic: boolean;
  readonly typeParameter: 'none' | 'defaulted' | 'open';
  readonly types: readonly string[];
}

const NATIVE: readonly Element[] = ['f32', 'i32', 'u32', 'bool'];

const takesVectors = (form: VectorForm): boolean =>
  form.generic && form.types.some((type) => parseVectorType(type) !== undefined);

const resultNoun = (form: VectorForm): string =>
  form.generic && !takesVectors(form)
    ? `A ${String(form.lanes)}-component vector of element type \`T\``
    : `A \`${form.generic ? `vec${String(form.lanes)}` : vectorTypeName(form.element, form.lanes)}\``;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function scalarDescription(form: VectorForm, argument: string): string {
  if (takesVectors(form)) return 'an `f32`';
  if (form.generic)
    return argument === 'bool'
      ? 'a `bool`. `T` is `bool`'
      : 'of the element type `T`. A literal takes that type, but an `f64` needs `f64(…)`';
  return form.element === 'f64'
    ? 'an `f64`. Widen an `f32` with `f64(…)` first'
    : withArticle(form.element);
}

const described = (form: VectorForm, argument: string): string =>
  `, ${scalarDescription(form, argument)}`;

function laneText(form: VectorForm, letters: string, type: string): string {
  const where = `${capital(componentPhrase(letters))} of the result`;
  if (parseVectorType(type) === undefined) return `${where}${described(form, type)}.`;
  return `${where}, taken from ${withArticle(type)}.`;
}

function valueText(form: VectorForm, type: string): string {
  const from = parseVectorType(type);
  if (from === undefined)
    return `The value for every component of the result${described(form, type)}.`;
  if (form.generic) {
    if (type === `vec${String(form.lanes)}`) return `The \`${type}\` to copy.`;
    return `The \`${type}\` to convert. Each component is converted to \`f32\`. Write \`${vectorTypeName(from.element, form.lanes)}(…)\` for another element type.`;
  }
  if (from.element === form.element) return `The \`${type}\` to copy.`;
  return `The \`${type}\` to convert. ${conversionSentence(from.element, form.element)}`;
}

function resultText(form: VectorForm, names: readonly string[]): string {
  const noun = resultNoun(form);
  if (form.types.length === 0)
    return form.generic || form.element !== 'bool'
      ? `${noun} with every component 0.`
      : `${noun} with every component \`false\`.`;
  if (form.types.length > 1) return `${noun} made of ${listed(names)}, in this order.`;
  const from = parseVectorType(form.types[0]!);
  if (from === undefined) return `${noun} with \`value\` in every component.`;
  if (!form.generic && from.element === form.element) return `${noun} that copies \`value\`.`;
  if (form.generic && form.types[0] === `vec${String(form.lanes)}`) return `A copy of \`value\`.`;
  const target = form.generic ? '`f32`' : `\`${form.element}\``;
  const shown = form.generic ? `A \`vec${String(form.lanes)}\`` : noun;
  return `${shown} with each component of \`value\` converted to ${target}.`;
}

function typeParameters(form: VectorForm): FormText['typeParams'] {
  if (form.typeParameter === 'none') return undefined;
  if (takesVectors(form))
    return {
      T: 'Leave `T` out. A form with a vector argument takes `f32`. Write `vec3i(…)` for another element type.',
    };
  if (form.typeParameter === 'open')
    return { T: 'The element type of the result. For `bool` arguments it is `bool`.' };
  const admitted =
    form.types.length === 0 ? '`f32`, `i32`, `u32` or `bool`' : '`f32`, `i32`, `u32` or `f64`';
  return { T: `The element type of the result: ${admitted}. Defaults to \`f32\`.` };
}

export function vectorText(form: VectorForm): FormText {
  const names = laneNames(form.types);
  const params = form.types.map((type, index) => {
    const name = names[index]!;
    return name === 'value' ? valueText(form, type) : laneText(form, name, type);
  });
  const typeParams = typeParameters(form);
  return {
    params,
    returns: resultText(form, names),
    ...(typeParams === undefined ? {} : { typeParams }),
  };
}

export function vectorForms(
  name: string,
  element: Element,
  lanes: 2 | 3 | 4,
  generic: boolean,
): VectorForm[] {
  const scalar = element === 'bool' ? 'bool' : 'number';
  const shorter = (width: 2 | 3): string => vectorTypeName(element, width);
  const make = (types: readonly string[], over: Partial<VectorForm> = {}): VectorForm => ({
    name,
    lanes,
    element,
    generic,
    typeParameter: generic ? 'defaulted' : 'none',
    types,
    ...over,
  });
  const forms: VectorForm[] = [];
  if (element !== 'f64') forms.push(make([]));
  if (lanes === 2) forms.push(make([scalar, scalar]));
  if (lanes === 3)
    forms.push(
      make([scalar, scalar, scalar]),
      make([shorter(2), scalar]),
      make([scalar, shorter(2)]),
    );
  if (lanes === 4)
    forms.push(
      make([scalar, scalar, scalar, scalar]),
      make([shorter(3), scalar]),
      make([shorter(2), scalar, scalar]),
      make([scalar, shorter(2), scalar]),
      make([scalar, scalar, shorter(2)]),
      make([scalar, shorter(3)]),
      make([shorter(2), shorter(2)]),
    );
  forms.push(make([scalar]), make([vectorTypeName(element, lanes)]));
  if (generic)
    forms.push(
      make(Array<string>(lanes).fill('bool'), { typeParameter: 'open' }),
      make(['bool'], { typeParameter: 'open' }),
    );
  if (element !== 'f64')
    for (const other of NATIVE)
      if (other !== element) forms.push(make([vectorTypeName(other, lanes)]));
  if (element === 'f32')
    forms.push(make([vectorTypeName('f64', lanes)], { generic: false, typeParameter: 'none' }));
  return forms;
}
