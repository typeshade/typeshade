import { ATOMIC_FORM_TEXTS } from './atomic/index.js';
import { CONSTRUCTOR_FORM_TEXTS } from './constructor/index.js';
import { EXTENSION_FORM_TEXTS } from './extension/index.js';
import { MATH_FORM_TEXTS } from './math/index.js';
import { PACKING_FORM_TEXTS } from './packing/index.js';
import { SPECIFICATION_BUILTIN_FORM_TEXTS } from './specification-builtin/index.js';
import { SUBGROUP_FORM_TEXTS } from './subgroup/index.js';
import { TEXTURE_FORM_TEXTS } from './texture/index.js';
import type { FormText, FormTexts } from './types.js';

export const FORM_TEXT_FAMILIES: Readonly<Record<string, FormTexts>> = {
  atomic: ATOMIC_FORM_TEXTS,
  constructor: CONSTRUCTOR_FORM_TEXTS,
  extension: EXTENSION_FORM_TEXTS,
  math: MATH_FORM_TEXTS,
  packing: PACKING_FORM_TEXTS,
  'specification builtin': SPECIFICATION_BUILTIN_FORM_TEXTS,
  subgroup: SUBGROUP_FORM_TEXTS,
  texture: TEXTURE_FORM_TEXTS,
};

const FORM_TEXTS: ReadonlyMap<string, FormText> = new Map(
  Object.values(FORM_TEXT_FAMILIES).flatMap((texts) => Object.entries(texts)),
);

export const formTextOf = (form: string): FormText | undefined => FORM_TEXTS.get(form);
