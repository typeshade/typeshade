import type { FormTexts } from '../types.js';
import { MATH_BINARY_FORM_TEXTS } from './binary.js';
import { MATH_UNARY_FORM_TEXTS } from './unary.js';

export const MATH_FORM_TEXTS: FormTexts = {
  ...MATH_UNARY_FORM_TEXTS,
  ...MATH_BINARY_FORM_TEXTS,
};
