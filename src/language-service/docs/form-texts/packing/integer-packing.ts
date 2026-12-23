import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';

const t = ENGLISH.forms.packing;

export const INTEGER_PACKING_FORM_TEXTS: FormTexts = {
  'fn pack4xU8(vec4<u32>) -> u32': t.pack4xU8,
  'fn pack4xU8Clamp(vec4<u32>) -> u32': t.pack4xU8Clamp,
  'fn pack4xI8(vec4<i32>) -> u32': t.pack4xI8,
  'fn pack4xI8Clamp(vec4<i32>) -> u32': t.pack4xI8Clamp,
  'fn unpack4xU8(u32) -> vec4<u32>': t.unpack4xU8,
  'fn unpack4xI8(u32) -> vec4<i32>': t.unpack4xI8,
};
