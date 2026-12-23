import { describe, expect, it } from 'bun:test';
import { splitF64 } from './split.js';

describe('splitF64', () => {
  it.each([0, 1, Math.PI, -1 / 3, -1e-9, 2 ** 40 + 0.125, 3.4e38])(
    'gives the nearest f32 of %d and what is left of it',
    (x) => {
      const [hi, lo] = splitF64(x);
      expect(hi).toBe(Math.fround(x));
      expect(lo).toBe(Math.fround(x - hi));
      expect(Math.abs(hi + lo - x)).toBeLessThanOrEqual(Math.abs(x) * 2 ** -48);
    },
  );

  it.each([
    [Infinity, Infinity],
    [-Infinity, -Infinity],
    [1e39, Infinity],
    [-1e300, -Infinity],
    [NaN, NaN],
  ])('gives %d the low part 0, so that the two parts add up to %d', (x, sum) => {
    const [hi, lo] = splitF64(x);
    expect([hi, lo]).toEqual([sum, 0]);
    expect(hi + lo).toBe(sum);
  });
});
