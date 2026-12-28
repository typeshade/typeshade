import { ENGLISH } from '../../text/en/index.js';
import type { FormTexts } from '../types.js';
import { merged, shaped } from './shapes.js';
import type { OpTexts } from './shapes.js';

const t = ENGLISH.forms.specificationBuiltin.interpolation;
const NAMES = ['a', 'b', 't'];

const mixTexts = (blend: string): OpTexts => ({
  params: [...t.ends, blend],
  returns: t.returns,
});

const broadcast = Object.fromEntries(
  ['', 'f64'].flatMap((tag) =>
    ['2', '3', '4'].map((size) => {
      const vec = `vec${size}${tag}`;
      return [`mix(${vec}, ${vec}, number)`, t.broadcast(vec)];
    }),
  ),
);

export const INTERPOLATION_FORM_TEXTS: FormTexts = merged(
  {
    'fn mix<N: num, T: f32_f16>(vec<N, T>, vec<N, T>, T) -> vec<N, T>': shaped(
      { kind: 'vec', domain: 'f32_f16', names: NAMES, fixed: [2], f64: true },
      mixTexts(t.scalarFactor),
    ),
    'fn mix<N: num, T: f32_f16>(vec<N, T>, vec<N, T>, vec<N, T>) -> vec<N, T>': shaped(
      { kind: 'vec', domain: 'f32_f16', names: NAMES, f64: true },
      mixTexts(t.vectorFactor),
    ),
    'fn mix<T: f32_f16>(T, T, T) -> T': shaped(
      { kind: 'scalar', domain: 'f32_f16', names: NAMES, f64: true },
      mixTexts(t.factor),
    ),
    'mix(T, T, T)': shaped(
      { kind: 'generic', domain: 'f32_f16', names: NAMES, f64: true },
      mixTexts(t.factor),
    ),
  },
  broadcast,
);
