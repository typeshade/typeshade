import type { ParamsAndResult } from './facts.js';

export type MathTextName =
  | 'abs'
  | 'acos'
  | 'acosh'
  | 'asin'
  | 'asinh'
  | 'atan'
  | 'atanh'
  | 'cbrt'
  | 'ceil'
  | 'cos'
  | 'cosh'
  | 'exp'
  | 'expm1'
  | 'floor'
  | 'fround'
  | 'log'
  | 'log10'
  | 'log1p'
  | 'log2'
  | 'round'
  | 'sign'
  | 'sin'
  | 'sinh'
  | 'sqrt'
  | 'tan'
  | 'tanh'
  | 'trunc'
  | 'random'
  | 'atanOfPoint'
  | 'pow'
  | 'max'
  | 'min'
  | 'hypot';

export type MathTexts = Readonly<Record<MathTextName, ParamsAndResult>>;

export type PackingTextName =
  | 'pack4x8unorm'
  | 'pack4x8snorm'
  | 'unpack4x8unorm'
  | 'unpack4x8snorm'
  | 'pack2x16float'
  | 'pack2x16unorm'
  | 'pack2x16snorm'
  | 'unpack2x16float'
  | 'unpack2x16unorm'
  | 'unpack2x16snorm'
  | 'pack4xU8'
  | 'pack4xU8Clamp'
  | 'pack4xI8'
  | 'pack4xI8Clamp'
  | 'unpack4xU8'
  | 'unpack4xI8';

export type PackingTexts = Readonly<Record<PackingTextName, ParamsAndResult>>;
