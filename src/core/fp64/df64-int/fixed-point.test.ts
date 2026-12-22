import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../cpu-codegen.js';
import { f32T, fn, i32T, module } from '../../ir/index.js';
import { mulberry32 } from '../../testing/random-ir.js';
import { LOW_BITS, rounded } from './fixed-point.js';

const source = module({
  funcs: [
    fn('pair', { high: i32T, low: i32T, rest: f32T, power: i32T }, ({ high, low, rest, power }) =>
      rounded({ high, low, rest }, power),
    ),
  ],
});
const { fns } = compileModuleJs(source, { precision: 'f32' });
const pairOf = (high: number, low: number, rest: number, power: number) =>
  fns['pair']!(high, low, rest, power) as unknown as readonly [number, number];

const LIMB = 2 ** LOW_BITS;

describe('rounded', () => {
  const random = mulberry32(26);
  const upTo = (limit: number): number => Math.trunc((random() * 2 - 1) * limit);

  it('gives the f32 nearest to (high + low / 2^29) * 2^power, and the f32 nearest to what is left', () => {
    const misses = Array.from({ length: 4000 }, (_, i) => {
      const [high, low] = [upTo(2 ** (i % 27)), upTo(2 ** (i % 5 === 0 ? 3 : 31))];
      const power = upTo(60);
      const [first, second] = pairOf(high, low, 0, power).map((x) => x / 2 ** (power - LOW_BITS));
      const left = Number(BigInt(high) * BigInt(LIMB) + BigInt(low) - BigInt(first!));
      const ulp = first === 0 ? 0 : 2 ** (Math.floor(Math.log2(Math.abs(first!))) - 23);
      return { high, low, power, isNearest: 2 * Math.abs(left) <= ulp, left, second };
    }).filter(({ isNearest, left, second }) => !isNearest || second !== Math.fround(left));
    expect(misses).toEqual([]);
  });

  it('adds the rest of the low limb to the second word', () => {
    expect(pairOf(2 ** 25, 5, 0.25, 0)).toEqual([2 ** 25, 5.25 / LIMB]);
    expect(pairOf(0, 0, 0.25, 3)).toEqual([0, 2 / LIMB]);
  });

  it.each([
    ['is infinite past the largest f32', 1, 128, [Infinity, 0]],
    ['is 0 below the smallest normal f32', 1, -127, [0, 0]],
    ['keeps the smallest normal f32', 1, -126, [2 ** -126, 0]],
  ] as const)('%s', (_what, high, power, expected) => {
    expect(pairOf(high, 0, 0, power)).toEqual([...expected]);
    expect(pairOf(-high, 0, 0, power)).toEqual([expected[0] === 0 ? 0 : -expected[0], 0]);
  });
});
