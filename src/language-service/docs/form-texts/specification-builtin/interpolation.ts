import type { FormTexts } from '../types.js';
import { merged, shaped } from './shapes.js';
import type { OpTexts } from './shapes.js';

const NAMES = ['a', 'b', 't'];
const ENDS = [
  'The value that the result equals where `t` is 0.',
  'The value that the result equals where `t` is 1.',
];
const BLEND = '`a * (1 - t) + b * t`: the linear blend of `a` and `b`.';

const mixTexts = (blend: string): OpTexts => ({
  params: [...ENDS, blend],
  returns: BLEND,
});

const broadcast = Object.fromEntries(
  ['', 'f64'].flatMap((tag) =>
    ['2', '3', '4'].map((size) => {
      const vec = `vec${size}${tag}`;
      return [
        `mix(${vec}, ${vec}, number)`,
        {
          params: [
            `The \`${vec}\` that the result equals where \`t\` is 0.`,
            `The \`${vec}\` that the result equals where \`t\` is 1.`,
            'The blend factor, an `f32`. The one factor applies to every component.',
          ],
          returns: `A \`${vec}\`: the linear blend of \`a\` and \`b\`, \`a * (1 - t) + b * t\`.`,
        },
      ];
    }),
  ),
);

export const INTERPOLATION_FORM_TEXTS: FormTexts = merged(
  {
    'fn mix<N: num, T: f32_f16>(vec<N, T>, vec<N, T>, T) -> vec<N, T>': shaped(
      { kind: 'vec', domain: 'f32_f16', names: NAMES, fixed: [2], f64: true },
      mixTexts('The blend factor, a scalar. The one factor applies to every component.'),
    ),
    'fn mix<N: num, T: f32_f16>(vec<N, T>, vec<N, T>, vec<N, T>) -> vec<N, T>': shaped(
      { kind: 'vec', domain: 'f32_f16', names: NAMES, f64: true },
      mixTexts('The blend factors, one for each component.'),
    ),
    'fn mix<T: f32_f16>(T, T, T) -> T': shaped(
      { kind: 'scalar', domain: 'f32_f16', names: NAMES, f64: true },
      mixTexts('The blend factor.'),
    ),
    'mix(T, T, T)': shaped(
      { kind: 'generic', domain: 'f32_f16', names: NAMES, f64: true },
      mixTexts('The blend factor.'),
    ),
  },
  broadcast,
);
