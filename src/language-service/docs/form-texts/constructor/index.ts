import type { FormTexts } from '../types.js';
import type { Element } from '../../text/form-types/facts.js';
import { matrixFormText, matrixForms } from './matrix-forms.js';
import { SCALAR_FORM_TEXTS } from './scalar-forms.js';
import { vectorForms, vectorText } from './vector-forms.js';

const VECTOR_NAMES: readonly (readonly [string, Element, boolean])[] = [
  ['', 'f32', true],
  ['f', 'f32', false],
  ['i', 'i32', false],
  ['u', 'u32', false],
  ['b', 'bool', false],
  ['f64', 'f64', false],
];

const keyOf = (name: string, types: readonly string[]): string => `${name}(${types.join(', ')})`;

const vectorEntries = ([2, 3, 4] as const).flatMap((lanes) =>
  VECTOR_NAMES.flatMap(([suffix, element, generic]) =>
    vectorForms(`vec${String(lanes)}${suffix}`, element, lanes, generic).map(
      (form) => [keyOf(form.name, form.types), vectorText(form)] as const,
    ),
  ),
);

const matrixEntries = matrixForms().map(
  (form) => [keyOf(form.name, form.types), matrixFormText(form)] as const,
);

export const CONSTRUCTOR_FORM_TEXTS: FormTexts = {
  ...Object.fromEntries(vectorEntries),
  ...Object.fromEntries(matrixEntries),
  ...SCALAR_FORM_TEXTS,
};
