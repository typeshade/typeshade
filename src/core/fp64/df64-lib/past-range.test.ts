import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../oracle.js';
import { fp64Lower } from '../../passes/fp64-lower.js';

const BODIES: Readonly<Record<string, readonly [body: string, expected: number]>> = {
  product: ['f64(1e38) * f64(x)', Infinity],
  square: ['f64(x * 1e30) * f64(x * 1e30)', Infinity],
  sum: ['f64(x * 7.5e37) + f64(x * 7.5e37)', Infinity],
  difference: ['f64(x * -7.5e37) - f64(x * 7.5e37)', -Infinity],
  quotient: ['f64(1e38) / f64(x * 2.5e-11)', Infinity],
  by_zero: ['f64(x) / f64(x - x)', Infinity],
  vector_sum: ['(vec2f64(f64(x), f64(x * 7.5e37)) + vec2f64(f64(x), f64(x * 7.5e37))).y', Infinity],
  vector_sum_beside: ['(vec2f64(f64(x), f64(x * 7.5e37)) + vec2f64(f64(x), f64(x * 7.5e37))).x', 8],
  vector_product: [
    '(vec3f64(f64(1e38), f64(x), f64(x)) * vec3f64(f64(x), f64(x), f64(x))).x',
    Infinity,
  ],
  vector_product_beside: [
    '(vec3f64(f64(1e38), f64(x), f64(x)) * vec3f64(f64(x), f64(x), f64(x))).z',
    16,
  ],
  vector_quotient: ['(vec2f64(f64(1e38), f64(x)) / vec2f64(f64(x * 2.5e-11), f64(x))).x', Infinity],
  vector_quotient_beside: ['(vec2f64(f64(1e38), f64(x)) / vec2f64(f64(x * 2.5e-11), f64(x))).y', 1],
  longest: ['length(vec2f64(f64(x * 7.5e37), f64(x * 7.5e37)))', Infinity],
};

const ON_AN_INFINITY: Readonly<Record<string, readonly [body: string, expected: number]>> = {
  under_infinity: ['f64(x) / (f64(1e38) * f64(x))', 0],
  root: ['sqrt(f64(1e38) * f64(x))', Infinity],
  then_finite: ['f64(1e38) * f64(x) + f64(x)', Infinity],
  mixed: ['mix(f64(x), f64(1e38) * f64(x), 0.5)', Infinity],
  no_value: ['f64(1e38) * f64(x) - f64(1e38) * f64(x)', NaN],
};

const SOURCE = `"use typeshade";
${Object.entries({ ...BODIES, ...ON_AN_INFINITY })
  .map(([name, [body]]) => `export function ${name}(x: f32): f32 { return f32(${body}); }`)
  .join('\n')}
`;

describe('an f64 result past the largest f32 is the infinity that TypeScript gives (Rule 4.4)', () => {
  const { module } = bothTake(SOURCE).result;
  const engines = {
    'the oracle': compileModule(module),
    'the float flavour': compileModule(fp64Lower(module), { precision: 'f32' }),
    'the integer flavour': compileModule(fp64Lower(module, { flavor: 'integer' }), {
      precision: 'f32',
    }),
  };
  for (const [engine, { fns }] of Object.entries(engines))
    it.each(Object.entries(BODIES))(`${engine}: %s`, (name, [, expected]) => {
      expect(Math.fround(fns[name]!(4) as number)).toBe(expected);
    });

  it.each(Object.entries(ON_AN_INFINITY))(
    'the float flavour goes on from an infinity: %s',
    (name, [, expected]) => {
      expect(engines['the float flavour'].fns[name]!(4)).toBe(expected);
    },
  );
});
