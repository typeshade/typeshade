import { describe, expect, it } from 'vitest';
import { f32T } from '../ir/index.js';
import { arrayJs } from './array-literal.js';

const arrayOf = (size: number) => ({ kind: 'array', elem: f32T, size }) as const;

describe('arrayJs', () => {
  it('lists the zeros of a small array', () => {
    expect(arrayJs(arrayOf(3), [], new Map())).toBe('[0, 0, 0]');
  });

  it.each([100_000_000, 2 ** 32, 1e40])('writes a loop for %s zeros', (size) => {
    expect(arrayJs(arrayOf(size), [], new Map())).toBe(`Array.from({ length: ${size} }, () => 0)`);
  });

  it('joins the elements it is given', () => {
    expect(arrayJs(arrayOf(2), [{ js: 'a' }, { js: 'b' }], new Map())).toBe('[a, b]');
  });
});
