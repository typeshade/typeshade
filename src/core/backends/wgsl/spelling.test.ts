import { describe, expect, it } from 'bun:test';
import { F32_MAX } from '../../f32-max.js';
import { f32Lit } from './spelling.js';

describe('f32Lit', () => {
  it('spells a value that rounds to the largest finite f32 as that value', () => {
    expect(f32Lit(F32_MAX * 1.00000001)).toBe(String(F32_MAX));
    expect(f32Lit(-F32_MAX * 1.00000001)).toBe(String(-F32_MAX));
  });

  it('refuses a value that rounds to an infinity', () => {
    expect(() => f32Lit(4e38)).toThrow('f32 literal 4e+38');
  });
});
