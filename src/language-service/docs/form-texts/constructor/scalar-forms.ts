import { ENGLISH } from '../../text/en/index.js';
import type { CastTarget } from '../../text/form-types/constructor.js';
import type { FormText, FormTexts } from '../types.js';

const t = ENGLISH.forms.constructors.scalar;

const zero = (target: CastTarget): FormText => ({
  params: [],
  returns: t.zero(target),
});

const cast = (target: CastTarget): FormText => ({
  params: [t.castParam(target)],
  returns: t.castResult[target],
});

export const SCALAR_FORM_TEXTS: FormTexts = {
  'f32()': zero('f32'),
  'f32(number | bool)': cast('f32'),
  'i32()': zero('i32'),
  'i32(number | bool)': cast('i32'),
  'u32()': zero('u32'),
  'u32(number | bool)': cast('u32'),
  'bool()': { params: [], returns: t.boolZero },
  'bool(number | bool)': { params: [t.boolParam], returns: t.boolResult },
  'f64(number)': { params: [t.widenParam], returns: t.widenResult },
};
