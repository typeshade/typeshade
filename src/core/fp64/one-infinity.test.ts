import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';
import { fp64Lower } from '../passes/fp64-lower.js';

const BIG = '(x * f64(7.4e37) + f64(1e30))';
const BESIDE = 'vec2f64(x, x)';
const LANES = `vec2f64(${BIG}, x)`;
const MATRIX = `mat2<f64>(${BIG}, x, x, x)`;

const PAST: Readonly<Record<string, string>> = {
  scaled: `${BIG} * 4.`,
  scaled_from_the_left: `4. * ${BIG}`,
  over_a_quarter: `${BIG} / 0.25`,
  scaled_past_and_halved: `(${BIG} * 8.) * 0.5`,
  scaled_far: `(x * f64(1e30) - f64(1e10)) * ${2 ** 100}`,
  sum: `${BIG} + ${BIG}`,
  difference: `${BIG} - x * f64(-7.4e37)`,
  product: `${BIG} * 3.`,
  square: `${BIG} * ${BIG}`,
  sum_of_products: `${BIG} * f64(0.9) + ${BIG} * f64(0.8)`,
  squares_apart: `${BIG} * ${BIG} - x * x`,
  quotient: `${BIG} / f64(0.3)`,
  of_zero: `${BIG} / (x - f64(4.))`,
  reciprocal: '1. / (x * f64(5e-40))',
  power: `${BIG} ** 3.`,
  general_power: 'f64(10.) ** (x * 10.)',
  exponential: 'exp(x * 25.)',
  exponential_by_a_hair: 'exp(x * 22.19)',
  exponential_of_two: 'exp2(x * 33.)',
  exponential_less_one: 'Math.expm1(x * 25.)',
  exponential_less_one_by_a_hair: 'Math.expm1(x * 22.19)',
  hyperbolic_cosine: 'cosh(x * 25.)',
  hyperbolic_cosine_by_a_hair: 'cosh(x * 22.36)',
  hyperbolic_sine: 'sinh(x * 25.)',
  hyperbolic_sine_by_a_hair: 'sinh(x * 22.36)',
  moved: `ldexp(${BIG}, 10)`,
  in_degrees: `degrees(${BIG})`,
  fused: `fma(${BIG}, x, x)`,
  blended: `mix(${BIG}, x * f64(8.3e37), 1.5)`,
  root_of_zero: 'inverseSqrt(x - f64(4.))',
  longest: `length(vec2f64(${BIG}, ${BIG}))`,
  hypotenuse: `Math.hypot(${BIG}, ${BIG})`,
  apart: `distance(vec2f64(${BIG}, x), vec2f64(-${BIG}, x))`,
  dotted: `dot(${LANES}, ${BESIDE})`,
  lane_scaled: `(${LANES} * 4.).x`,
  lane_scaled_after_a_sum: `((${LANES} + ${BESIDE}) * 4.).x`,
  lane_times_a_scalar: `(${LANES} * x).x`,
  lane_over_a_scalar: `(${LANES} / f64(0.3)).x`,
  transformed: `(${MATRIX} * ${BESIDE}).x`,
  matrix_scaled: 'scaledMatrix[0].x',
  determinant: `determinant(${MATRIX})`,
  larger: `max(${BIG}, ${BIG} * 4.)`,
};

const { module } = bothTake(`"use typeshade";
${Object.entries(PAST)
  .map(
    ([name, form]) => `export function ${name}_is_one(at: f32, sign: f32): f32 {
  const x = f64(at);
  const scaledMatrix = ${MATRIX} * 4.;
  const past = f64(sign) * (f64(1e30) * f64(at * 1e30));
  const made = f64(sign) * (${form});
  if (made < past) { return 1.; }
  if (made > past) { return 2.; }
  if (made !== past) { return 3.; }
  return f32(made);
}`,
  )
  .join('\n')}
`).result;

describe('a result past the largest f32 is one infinity, whatever made it', () => {
  describe.each(['float', 'integer'] as const)('%s', (flavor) => {
    const { fns } = compileModule(fp64Lower(module, { flavor }), { precision: 'f32' });
    it.each(Object.keys(PAST))('%s', (name) => {
      const made = [1, -1].map((sign) => fns[`${name}_is_one`]!(4, sign));
      expect(made).toEqual([Infinity, -Infinity]);
    });
  });
});
