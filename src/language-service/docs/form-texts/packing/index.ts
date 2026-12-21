import type { FormTexts } from '../types.js';
import { FLOAT_PACKING_FORM_TEXTS } from './float-packing.js';
import { INTEGER_PACKING_FORM_TEXTS } from './integer-packing.js';

export const PACKING_FORM_TEXTS: FormTexts = {
  ...FLOAT_PACKING_FORM_TEXTS,
  ...INTEGER_PACKING_FORM_TEXTS,
};
