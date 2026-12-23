import type { DocTexts } from '../../types.js';
import { ATOMIC_TEXTS } from './atomic.js';
import { BARRIER_TEXTS } from './barrier.js';
import { BINDING_TEXTS } from './binding.js';
import { BITS_TEXTS } from './bits.js';
import { COLLECTION_TEXTS } from './collection.js';
import { DERIVATIVE_TEXTS } from './derivative.js';
import { EXPONENTIAL_TEXTS } from './exponential.js';
import { GEOMETRY_TEXTS } from './geometry.js';
import { LOGIC_TEXTS } from './logic.js';
import { MATRIX_TEXTS } from './matrix.js';
import { PACKING_TEXTS } from './packing.js';
import { RANGE_TEXTS } from './range.js';
import { ROUNDING_TEXTS } from './rounding.js';
import { SCALAR_TEXTS } from './scalar.js';
import { SUBGROUP_TEXTS } from './subgroup.js';
import { TEXTURE_TEXTS } from './texture.js';
import { TRIGONOMETRY_TEXTS } from './trigonometry.js';
import { VECTOR_TEXTS } from './vector.js';

export const FUNCTION_FAMILIES: Readonly<Record<string, DocTexts>> = {
  atomic: ATOMIC_TEXTS,
  barrier: BARRIER_TEXTS,
  binding: BINDING_TEXTS,
  bits: BITS_TEXTS,
  collection: COLLECTION_TEXTS,
  derivative: DERIVATIVE_TEXTS,
  exponential: EXPONENTIAL_TEXTS,
  geometry: GEOMETRY_TEXTS,
  logic: LOGIC_TEXTS,
  matrix: MATRIX_TEXTS,
  packing: PACKING_TEXTS,
  range: RANGE_TEXTS,
  rounding: ROUNDING_TEXTS,
  scalar: SCALAR_TEXTS,
  subgroup: SUBGROUP_TEXTS,
  texture: TEXTURE_TEXTS,
  trigonometry: TRIGONOMETRY_TEXTS,
  vector: VECTOR_TEXTS,
};

export const FUNCTION_TEXTS: DocTexts = Object.assign({}, ...Object.values(FUNCTION_FAMILIES));
