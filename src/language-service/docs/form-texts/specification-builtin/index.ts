import type { FormTexts } from '../types.js';
import { BIT_FORM_TEXTS } from './bits.js';
import { COMPARISON_FORM_TEXTS } from './comparison.js';
import { DERIVATIVE_FORM_TEXTS } from './derivatives.js';
import { GEOMETRY_FORM_TEXTS, REFRACTION_FORM_TEXTS } from './geometry.js';
import { INTERPOLATION_FORM_TEXTS } from './interpolation.js';
import { OTHER_FORM_TEXTS } from './other.js';
import { SELECTION_FORM_TEXTS } from './selection.js';
import { merged } from './shapes.js';
import { UNARY_FORM_TEXTS } from './unary.js';

export const SPECIFICATION_BUILTIN_FORM_TEXTS: FormTexts = merged(
  BIT_FORM_TEXTS,
  COMPARISON_FORM_TEXTS,
  DERIVATIVE_FORM_TEXTS,
  GEOMETRY_FORM_TEXTS,
  REFRACTION_FORM_TEXTS,
  INTERPOLATION_FORM_TEXTS,
  OTHER_FORM_TEXTS,
  SELECTION_FORM_TEXTS,
  UNARY_FORM_TEXTS,
);
