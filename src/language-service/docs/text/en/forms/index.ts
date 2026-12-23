import type { FormCatalog } from '../../form-types/index.js';
import { ATOMIC_TEXTS } from './atomic.js';
import { CONSTRUCTOR_TEXTS } from './constructor.js';
import { EXTENSION_TEXTS } from './extension.js';
import { FALLBACK_TEXTS, specificationName } from './fallback.js';
import { MATH_TEXTS } from './math.js';
import { PACKING_TEXTS } from './packing.js';
import { SPECIFICATION_BUILTIN_TEXTS } from './specification-builtin/index.js';
import { SUBGROUP_TEXTS } from './subgroup.js';
import { TEXTURE_TEXTS } from './texture.js';

export const FORM_TEXT_CATALOG: FormCatalog = {
  specificationName,
  fallback: FALLBACK_TEXTS,
  atomic: ATOMIC_TEXTS,
  constructors: CONSTRUCTOR_TEXTS,
  extension: EXTENSION_TEXTS,
  math: MATH_TEXTS,
  packing: PACKING_TEXTS,
  specificationBuiltin: SPECIFICATION_BUILTIN_TEXTS,
  subgroup: SUBGROUP_TEXTS,
  texture: TEXTURE_TEXTS,
};
