import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';

const t = ENGLISH.forms.math;

export const MATH_UNARY_FORM_TEXTS: FormTexts = {
  'abs(number)': t.abs,
  'acos(number)': t.acos,
  'acosh(number)': t.acosh,
  'asin(number)': t.asin,
  'asinh(number)': t.asinh,
  'atan(number)': t.atan,
  'atanh(number)': t.atanh,
  'cbrt(number)': t.cbrt,
  'ceil(number)': t.ceil,
  'cos(number)': t.cos,
  'cosh(number)': t.cosh,
  'exp(number)': t.exp,
  'expm1(number)': t.expm1,
  'floor(number)': t.floor,
  'fround(number)': t.fround,
  'log(number)': t.log,
  'log10(number)': t.log10,
  'log1p(number)': t.log1p,
  'log2(number)': t.log2,
  'round(number)': t.round,
  'sign(number)': t.sign,
  'sin(number)': t.sin,
  'sinh(number)': t.sinh,
  'sqrt(number)': t.sqrt,
  'tan(number)': t.tan,
  'tanh(number)': t.tanh,
  'trunc(number)': t.trunc,
  'random()': t.random,
};
