import { describe, expect, it } from 'bun:test';
import { f32Lit } from './spelling.js';

const LARGEST = (2 - 2 ** -23) * 2 ** 127;
const ABOVE = 1.7014117331926443e38 * 2.00000001;

describe('a float literal of WGSL stays in the range of f32', () => {
  it('has a double above the largest f32 that rounds to it', () => {
    expect(ABOVE).toBeGreaterThan(LARGEST);
    expect(Math.fround(ABOVE)).toBe(LARGEST);
  });

  it.each([1, -1])('writes the largest f32 for it, with the sign %d', (sign) => {
    expect(Number(f32Lit(sign * ABOVE))).toBe(sign * LARGEST);
  });

  it('writes a double inside the range as it is', () => {
    expect(f32Lit(0.1)).toBe('0.1');
  });
});
