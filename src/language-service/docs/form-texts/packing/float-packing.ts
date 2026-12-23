import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';

const t = ENGLISH.forms.packing;

export const FLOAT_PACKING_FORM_TEXTS: FormTexts = {
  'fn pack4x8unorm(vec4<f32>) -> u32': t.pack4x8unorm,
  'fn pack4x8snorm(vec4<f32>) -> u32': t.pack4x8snorm,
  'fn unpack4x8unorm(u32) -> vec4<f32>': t.unpack4x8unorm,
  'fn unpack4x8snorm(u32) -> vec4<f32>': t.unpack4x8snorm,
  'fn pack2x16float(vec2<f32>) -> u32': t.pack2x16float,
  'fn pack2x16unorm(vec2<f32>) -> u32': t.pack2x16unorm,
  'fn pack2x16snorm(vec2<f32>) -> u32': t.pack2x16snorm,
  'fn unpack2x16float(u32) -> vec2<f32>': t.unpack2x16float,
  'fn unpack2x16unorm(u32) -> vec2<f32>': t.unpack2x16unorm,
  'fn unpack2x16snorm(u32) -> vec2<f32>': t.unpack2x16snorm,
};
