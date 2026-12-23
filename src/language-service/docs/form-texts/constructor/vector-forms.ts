import type { FormText } from '../types.js';
import { laneNames, parseVectorType, vectorTypeName } from './element-kinds.js';
import { ENGLISH } from '../../text/en/index.js';
import type { ResultVector, ScalarArgument } from '../../text/form-types/constructor.js';
import type { Element, Lanes } from '../../text/form-types/facts.js';

const t = ENGLISH.forms.constructors.vector;

export interface VectorForm {
  readonly name: string;
  readonly lanes: Lanes;
  readonly element: Element;
  readonly generic: boolean;
  readonly typeParameter: 'none' | 'defaulted' | 'open';
  readonly types: readonly string[];
}

const NATIVE: readonly Element[] = ['f32', 'i32', 'u32', 'bool'];

const takesVectors = (form: VectorForm): boolean =>
  form.generic && form.types.some((type) => parseVectorType(type) !== undefined);

const resultVector = (form: VectorForm): ResultVector =>
  form.generic && !takesVectors(form)
    ? { kind: 'ofTypeParameter', lanes: form.lanes }
    : {
        kind: 'named',
        type: form.generic ? `vec${String(form.lanes)}` : vectorTypeName(form.element, form.lanes),
      };

function scalarArgument(form: VectorForm, argument: string): ScalarArgument {
  if (takesVectors(form)) return { kind: 'element', element: 'f32' };
  if (!form.generic) return { kind: 'element', element: form.element };
  return {
    kind: argument === 'bool' ? 'boolForTypeParameter' : 'typeParameter',
  };
}

function laneText(form: VectorForm, letters: string, type: string): string {
  if (parseVectorType(type) === undefined) return t.fromScalar(letters, scalarArgument(form, type));
  return t.fromVector(letters, type);
}

function valueText(form: VectorForm, type: string): string {
  const from = parseVectorType(type);
  if (from === undefined) return t.everyComponent(scalarArgument(form, type));
  if (form.generic) {
    if (type === `vec${String(form.lanes)}`) return t.copyParam(type);
    return t.convertToF32Param(type, vectorTypeName(from.element, form.lanes));
  }
  if (from.element === form.element) return t.copyParam(type);
  return t.convertParam(type, from.element, form.element);
}

function resultText(form: VectorForm, names: readonly string[]): string {
  const result = resultVector(form);
  if (form.types.length === 0)
    return t.zero(result, form.generic || form.element !== 'bool' ? 'zero' : 'false');
  if (form.types.length > 1) return t.madeOf(result, names);
  const from = parseVectorType(form.types[0]!);
  if (from === undefined) return t.splat(result);
  if (!form.generic && from.element === form.element) return t.copies(result);
  if (form.generic && form.types[0] === `vec${String(form.lanes)}`) return t.copyResult;
  if (!form.generic) return t.converted(result, form.element);
  return t.converted({ kind: 'named', type: `vec${String(form.lanes)}` }, 'f32');
}

function typeParameters(form: VectorForm): FormText['typeParams'] {
  if (form.typeParameter === 'none') return undefined;
  if (takesVectors(form)) return { T: t.leftOutType };
  if (form.typeParameter === 'open') return { T: t.boolResultType };
  const last: Element = form.types.length === 0 ? 'bool' : 'f64';
  return { T: t.resultElementType(['f32', 'i32', 'u32', last]) };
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
  lanes: Lanes,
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
    forms.push(
      make([vectorTypeName('f64', lanes)], {
        generic: false,
        typeParameter: 'none',
      }),
    );
  return forms;
}
