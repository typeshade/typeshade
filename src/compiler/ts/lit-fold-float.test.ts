// Verifies: Rule 5.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { f64T, f32T } from '../../core/ir/types.js';
import { foldFloatLit } from './lit-fold-float.js';

describe('foldFloatLit', () => {
  it('folds an f32 operation whose value fits the range', () => {
    expect(foldFloatLit(f32T, '+', 1, 2)).toBe(3);
    expect(foldFloatLit(f32T, '*', 3e38, 1)).toBe(3e38);
    expect(foldFloatLit(f32T, '/', 1, 4)).toBe(0.25);
  });

  it('keeps the operation of an f32 value past the range', () => {
    expect(foldFloatLit(f32T, '*', 3e38, 10)).toBeUndefined();
    expect(foldFloatLit(f32T, '+', 3e38, 3e38)).toBeUndefined();
    expect(foldFloatLit(f32T, '-', -3e38, 3e38)).toBeUndefined();
  });

  it('keeps the division by zero', () => {
    expect(foldFloatLit(f32T, '/', 1, 0)).toBeUndefined();
  });

  it('folds an f64 value past the f32 range', () => {
    expect(foldFloatLit(f64T, '*', 3e38, 10)).toBe(3e39);
  });
});
