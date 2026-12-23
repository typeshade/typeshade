import { ENGLISH } from '../../text/en/index.js';
import type { Extremum } from '../../text/form-types/specification-builtin.js';
import type { FormTexts } from '../types.js';
import { merged, shaped, triple } from './shapes.js';

const t = ENGLISH.forms.specificationBuiltin.comparison;
const e = t.extremum;

const SIZES = ['2', '3', '4'] as const;
const COMPONENTS = [
  { suffix: '', scalar: 'f32' },
  { suffix: 'i', scalar: 'i32' },
  { suffix: 'u', scalar: 'u32' },
] as const;

function extremum(name: Extremum): FormTexts {
  const { [`${name}(T, T)`]: _generic, ...general } = triple(
    name,
    'fiu32_f16',
    ['a', 'b'],
    e.values[name],
  );
  const broadcast = Object.fromEntries(
    COMPONENTS.flatMap(({ suffix, scalar }) =>
      SIZES.map((size) => {
        const vec = `vec${size}${suffix}`;
        return [
          `${name}(${vec}, number)`,
          {
            params: [e.vectorParam(vec), e.scalarParam(scalar)],
            returns: e.broadcastResult(name, vec),
          },
        ];
      }),
    ),
  );
  const wide = Object.fromEntries(
    SIZES.flatMap((size) => {
      const vec = `vec${size}f64`;
      return [
        [
          `${name}(${vec}, ${vec})`,
          {
            params: [e.wideFirst(vec), e.wideSecond(vec)],
            returns: e.wideResult(name, vec),
          },
        ],
        [
          `${name}(${vec}, number)`,
          {
            params: [e.vectorParam(vec), e.wideScalarParam],
            returns: e.broadcastResult(name, vec),
          },
        ],
      ];
    }),
  );
  return merged(general, broadcast, wide);
}

const arrayExtremum = (name: Extremum) => ({
  typeParams: { T: e.elementType },
  params: [e.arrayParam],
  returns: e.arrayResult[name],
  summary: e.arraySummary[name],
});

export const COMPARISON_FORM_TEXTS: FormTexts = merged(
  extremum('min'),
  extremum('max'),
  {
    'min(array<T>)': arrayExtremum('min'),
    'max(array<T>)': arrayExtremum('max'),
  },
  triple('step', 'f32_f16', ['edge', 'x'], t.step),
  triple('clamp', 'fiu32_f16', ['x', 'low', 'high'], t.clamp, { tFirst: true }),
  triple('smoothstep', 'f32_f16', ['edge0', 'edge1', 'x'], t.smoothstep),
  triple('fma', 'f32_f16', ['a', 'b', 'c'], t.fma),
  triple('atan2', 'f32_f16', ['y', 'x'], t.atan2, { tFirst: true }),
  {
    'atan(T, T)': shaped(
      { kind: 'generic', domain: 'f32_f16', names: ['y', 'x'] },
      { ...t.atan2, summary: t.atanOfPointSummary },
    ),
  },
);
