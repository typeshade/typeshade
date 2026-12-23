import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';

const t = ENGLISH.forms.math;

export const MATH_BINARY_FORM_TEXTS: FormTexts = {
  'atan(number, number)': t.atanOfPoint,
  'atan2(number, number)': t.atanOfPoint,
  'pow(number, number)': t.pow,
  'max(number, number)': t.max,
  'min(number, number)': t.min,
  'hypot(number, number, number)': t.hypot,
};
