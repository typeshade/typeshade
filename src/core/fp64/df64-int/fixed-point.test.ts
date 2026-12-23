import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../cpu-codegen.js';
import { f32T, fn, i32T, module } from '../../ir/index.js';
import { mulberry32 } from '../../testing/random-ir.js';
import { df64_roundedSum, LOW_BITS, rounded } from './fixed-point.js';

const source = module({
  funcs: [
    fn('pair', { high: i32T, low: i32T, rest: f32T, power: i32T }, ({ high, low, rest, power }) =>
      rounded({ high, low, rest }, power),
    ),
    fn('sum', { high: i32T, low: i32T, rest: f32T, power: i32T }, (limbs) =>
      df64_roundedSum(limbs),
    ),
  ],
});
const { fns } = compileModuleJs(source, { precision: 'f32' });
const pairOf = (high: number, low: number, rest: number, power: number) =>
  fns['pair']!(high, low, rest, power) as unknown as readonly [number, number];
const sumOf = (high: number, low: number, rest: number, power: number) =>
  fns['sum']!(high, low, rest, power) as unknown as readonly [number, number];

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

describe('df64_roundedSum', () => {
  const random = mulberry32(27);
  const upTo = (limit: number): number => Math.trunc((random() * 2 - 1) * limit);

  it('gives the f32 nearest to limbs that cancel, and the f32 nearest to what is left', () => {
    const misses = Array.from({ length: 6000 }, (_, i) => {
      const [high, low] = [upTo([1, 2, 4, 2 ** 26][i % 4]!), upTo(2 ** ((i * 7) % 32))];
      const rest = (upTo(2 ** 24) * 2 ** ((i * 3) % 8)) / LIMB;
      const [first, second] = sumOf(high, low, rest, 2 * LOW_BITS) as [number, number];
      const whole = (BigInt(high) * BigInt(LIMB) + BigInt(low)) * BigInt(LIMB);
      const left = Number(whole + BigInt(rest * LIMB) - BigInt(first));
      const ulp = first === 0 ? 0 : 2 ** (Math.floor(Math.log2(Math.abs(first))) - 23);
      const error = Math.abs(second - left) / Math.max(LIMB, Math.abs(left));
      return { high, low, rest, first, second, left, isNearest: 2 * Math.abs(left) <= ulp, error };
    }).filter(({ isNearest, error }) => !isNearest || error > 2 ** -23);
    expect(misses.slice(0, 3)).toEqual([]);
  });

  it.each([
    ['one bit of the rest', [0, 0, 2 ** -29], [2 ** -58, 0]],
    ['a negative rest', [0, 0, -(2 ** -29)], [-(2 ** -58), 0]],
    ['a rest that a tie turns up', [1, 32, 2 ** -10], [1 + 2 ** -23, 2 ** -39 - 2 ** -24]],
    ['a rest that a tie turns down', [1, 32, -(2 ** -10)], [1, 2 ** -24 - 2 ** -39]],
    ['nothing', [1, -LIMB, 0], [0, 0]],
  ] as const)('reads %s', (_what, [high, low, rest], expected) => {
    expect(sumOf(high, low, rest, 0)).toEqual([...expected]);
  });
});
