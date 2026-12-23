import type { SpecificationBuiltinTexts } from '../../../form-types/specification-builtin.js';
import { BIT_TEXTS } from './bits.js';
import { COMPARISON_TEXTS } from './comparison.js';
import { DERIVATIVE_TEXTS } from './derivatives.js';
import { GEOMETRY_TEXTS } from './geometry.js';
import { INTERPOLATION_TEXTS } from './interpolation.js';
import { OTHER_TEXTS } from './other.js';
import { SELECTION_TEXTS } from './selection.js';
import { SHAPING_TEXTS } from './shaping.js';
import { UNARY_TEXTS } from './unary.js';

export const SPECIFICATION_BUILTIN_TEXTS: SpecificationBuiltinTexts = {
  shaping: SHAPING_TEXTS,
  bits: BIT_TEXTS,
  comparison: COMPARISON_TEXTS,
  derivatives: DERIVATIVE_TEXTS,
  geometry: GEOMETRY_TEXTS,
  interpolation: INTERPOLATION_TEXTS,
  other: OTHER_TEXTS,
  selection: SELECTION_TEXTS,
  unary: UNARY_TEXTS,
};
