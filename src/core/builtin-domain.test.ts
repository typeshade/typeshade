import { describe, expect, it } from 'bun:test';
import { OUTSIDE_DOMAIN } from './builtin-domain.js';

const outside = (fn: string, a: number, b = 0): boolean | undefined => OUTSIDE_DOMAIN[fn]?.(a, b);

describe('OUTSIDE_DOMAIN', () => {
  it.each([
    ['pow', -2, 0.5],
    ['pow', -2, 2],
    ['pow', 0, -1],
    ['pow', 0, 0],
    ['sqrt', -1, 0],
    ['inverseSqrt', 0, 0],
    ['log', 0, 0],
    ['log2', -1, 0],
    ['acos', 1.5, 0],
    ['asin', -1.5, 0],
    ['acosh', 0.5, 0],
    ['atanh', 1, 0],
    ['smoothstep', 1, 1],
  ] as const)('%s(%s, %s) is outside', (fn, a, b) => {
    expect(outside(fn, a, b)).toBe(true);
  });

  it.each([
    ['pow', -0, 2],
    ['pow', 0, 2],
    ['pow', 2, 0.5],
    ['sqrt', -0, 0],
    ['log', 1, 0],
    ['acos', -1, 0],
    ['acosh', 1, 0],
    ['atanh', 0.5, 0],
    ['smoothstep', 2, 1],
  ] as const)('%s(%s, %s) is accepted', (fn, a, b) => {
    expect(outside(fn, a, b)).toBe(false);
  });

  it('knows no unknown name, nor an inherited one', () => {
    for (const name of ['unknown', 'normalize', 'toString', 'constructor', '__proto__']) {
      expect(OUTSIDE_DOMAIN[name]).toBeUndefined();
    }
  });
});
