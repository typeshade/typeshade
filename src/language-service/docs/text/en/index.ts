import type { DocCatalog } from '../types.js';
import { ATTRIBUTE_TYPE_TEXTS } from './attribute-types.js';
import { ATTRIBUTE_TEXTS } from './attributes.js';
import { BUILTIN_VALUE_TEXTS } from './built-in-values.js';
import { CONSTANT_TEXTS } from './constants.js';
import { FUNCTION_TEXTS } from './functions/index.js';
import { MATH_MEMBER_TEXTS } from './math-members.js';
import { TYPE_TEXTS } from './types.js';

export const ENGLISH: DocCatalog = {
  attributes: ATTRIBUTE_TEXTS,
  attributeTypes: ATTRIBUTE_TYPE_TEXTS,
  builtinValues: BUILTIN_VALUE_TEXTS,
  constants: CONSTANT_TEXTS,
  functions: FUNCTION_TEXTS,
  mathMembers: MATH_MEMBER_TEXTS,
  types: TYPE_TEXTS,
};
