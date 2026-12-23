import { ENGLISH } from '../../text/en/index.js';
import type { Domain } from '../../text/form-types/facts.js';
import type { UnaryName } from '../../text/form-types/specification-builtin.js';
import type { FormTexts } from '../types.js';
import { merged, triple } from './shapes.js';
import type { TripleOptions } from './shapes.js';

const t = ENGLISH.forms.specificationBuiltin.unary;

const unary = (name: UnaryName, domain: Domain, options: TripleOptions = {}): FormTexts =>
  triple(name, domain, ['x'], { params: [t[name].param], returns: t[name].returns }, options);

export const UNARY_FORM_TEXTS: FormTexts = merged(
  unary('abs', 'fiu32_f16', { f64: true }),
  unary('acos', 'f32_f16'),
  unary('acosh', 'f32_f16'),
  unary('asin', 'f32_f16'),
  unary('asinh', 'f32_f16'),
  unary('atan', 'f32_f16'),
  unary('atanh', 'f32_f16'),
  unary('ceil', 'f32_f16'),
  unary('cos', 'f32_f16', { f64: true }),
  unary('cosh', 'f32_f16'),
  unary('exp', 'f32_f16'),
  unary('exp2', 'f32_f16'),
  unary('floor', 'f32_f16', { f64: true }),
  unary('fract', 'f32_f16', { f64: true }),
  unary('log', 'f32_f16'),
  unary('log2', 'f32_f16'),
  unary('round', 'f32_f16', { f64: true }),
  unary('sign', 'fi32_f16'),
  unary('sin', 'f32_f16', { f64: true }),
  unary('sinh', 'f32_f16'),
  unary('sqrt', 'f32_f16'),
  unary('tan', 'f32_f16'),
  unary('tanh', 'f32_f16'),
  unary('trunc', 'f32_f16'),
  unary('degrees', 'f32_f16'),
  unary('radians', 'f32_f16'),
  unary('inverseSqrt', 'f32_f16'),
  unary('saturate', 'f32_f16', { tFirst: true }),
);
