import type { FormText, FormTexts } from '../types.js';
import { FLOAT_PACKING_FORM_TEXTS } from './float-packing.js';
import { INTEGER_PACKING_FORM_TEXTS } from './integer-packing.js';

const GENERATED_FORMS: FormTexts = {
  ...FLOAT_PACKING_FORM_TEXTS,
  ...INTEGER_PACKING_FORM_TEXTS,
};

const PARAMETER_LIST = /^fn (\w+)\((.*)\) -> /;
const SHADE_SPELLING: Readonly<Record<string, string>> = {
  'vec4<f32>': 'vec4',
  'vec2<f32>': 'vec2',
  'vec4<u32>': 'vec4u',
  'vec4<i32>': 'vec4i',
};

const declaredKey = (generated: string): string => {
  const [, name, types] = PARAMETER_LIST.exec(generated)!;
  return `${name!}(${types!
    .split(', ')
    .map((type) => SHADE_SPELLING[type] ?? type)
    .join(', ')})`;
};

const HAND_WRITTEN_FORMS: FormTexts = Object.fromEntries(
  Object.entries(GENERATED_FORMS).map(([key, text]): [string, FormText] => [
    declaredKey(key),
    text,
  ]),
);

export const PACKING_FORM_TEXTS: FormTexts = { ...GENERATED_FORMS, ...HAND_WRITTEN_FORMS };
