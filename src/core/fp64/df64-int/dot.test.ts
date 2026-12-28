import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../cpu-codegen.js';
import { dot, fn, module, vec2f64T, vec3f64T, vec4f64T } from '../../ir/index.js';
import { fp64Lower } from '../../passes/fp64-lower.js';
import { mulberry32 } from '../../testing/random-ir.js';
import { splitF64 } from '../df64-lib.js';

const source = module({
  funcs: [
    fn('dot2', { a: vec2f64T, b: vec2f64T }, ({ a, b }) => dot(a, b)),
    fn('dot3', { a: vec3f64T, b: vec3f64T }, ({ a, b }) => dot(a, b)),
    fn('dot4', { a: vec4f64T, b: vec4f64T }, ({ a, b }) => dot(a, b)),
  ],
});
const { fns } = compileModuleJs(fp64Lower(source, { flavor: 'integer' }), { precision: 'f32' });

const planes = (v: readonly number[]) => ({
  hi: v.map((x) => splitF64(x)[0]),
  lo: v.map((x) => splitF64(x)[1]),
});
const dotOf = (a: readonly number[], b: readonly number[]): number => {
  const [hi, lo] = fns[`dot${a.length}`]!(
    ...([planes(a), planes(b)] as unknown as never[]),
  ) as unknown as [number, number];
  return hi + lo;
};
const exactly = (a: readonly number[], b: readonly number[]): number =>
  a.reduce((sum, x, i) => sum + x * b[i]!, 0);

describe('the dot product of the integer flavour', () => {
  it.each([
    [
      'whose products pass the largest f32',
      [2 ** 65, 2 ** 65],
      [2 ** 65, 2 ** 35 - 2 ** 65],
      2 ** 100,
    ],
    ['of zeros', [0, 0, 0], [1e30, 0, 5], 0],
    ['with a zero beside a large factor', [0, 2 ** -60], [2 ** 120, 3], 3 * 2 ** -60],
    ['of lanes far apart', [2 ** 60, 2 ** -60, 1, 2 ** 20], [1, 1, 1, 1], 2 ** 60 + 2 ** 20 + 1],
    ['that cancels to its low words', [1 + 2 ** -40, 1], [1, -1], 2 ** -40],
    ['of whole numbers', [3, 5, 7, 11], [13, 17, 19, 23], 510],
    ['below the smallest normal f32', [2 ** -100, 0], [2 ** -100, 0], 0],
  ] as const)('gives the exact sum %s', (_what, a, b, expected) => {
    expect(dotOf(a, b)).toBe(expected);
  });

  it('is within 2^-46 of the largest product, for lanes of any size', () => {
    const random = mulberry32(3);
    const lane = () => (random() - 0.5) * 2 ** (random() * 80 - 40);
    const misses = Array.from({ length: 600 }, (_, i) => {
      const lanes = Array.from({ length: 2 + (i % 3) }, () => [lane(), lane()] as const);
      const [a, b] = [lanes.map(([x]) => x), lanes.map(([, y]) => y)];
      const pairs = [a, b].map((v) => v.map((x) => splitF64(x)[0] + splitF64(x)[1]));
      const largest = Math.max(...lanes.map(([x, y]) => Math.abs(x * y)));
      return Math.abs(dotOf(a, b) - exactly(pairs[0]!, pairs[1]!)) / largest;
    }).filter((error) => error > 2 ** -46);
    expect(misses).toEqual([]);
  });
});
