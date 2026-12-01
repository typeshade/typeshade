import { describe, expect, it } from 'vitest';
import type { Expr } from './nodes.js';
import { f32T } from './types.js';
import {
  ZERO_ARRAY_LITERAL_LIMIT,
  isZeroArray,
  isZeroValue,
  zeroArrayIsLiteral,
  zeroArrayOf,
} from './zero-array.js';

const zero: Expr = { op: 'lit', type: f32T, value: 0 };
const arrayOfF32 = (size: number) => ({ kind: 'array', elem: f32T, size }) as const;

describe('zeroArrayOf', () => {
  it('lists the elements of a small array', () => {
    const e = zeroArrayOf(arrayOfF32(4), zero);
    expect(e).toMatchObject({ op: 'construct', args: [zero, zero, zero, zero] });
    expect(isZeroArray(e)).toBe(false);
  });

  it.each([ZERO_ARRAY_LITERAL_LIMIT + 1, 2 ** 32, 1e40, Number.POSITIVE_INFINITY, Number.NaN])(
    'holds no element of an array of %s',
    (size) => {
      const e = zeroArrayOf(arrayOfF32(size), zero);
      expect(isZeroArray(e)).toBe(true);
      expect(isZeroValue(e)).toBe(true);
    },
  );

  it('counts the literals of an element that is itself a list', () => {
    const column: Expr = {
      op: 'construct',
      type: { kind: 'vec', n: 4, elem: 'f32' },
      args: [zero, zero, zero, zero],
    };
    const e = zeroArrayOf(arrayOfF32(ZERO_ARRAY_LITERAL_LIMIT / 4), column);
    expect(isZeroArray(e)).toBe(true);
  });
});

describe('isZeroValue', () => {
  it('reads a zero literal and a construct of zeros, and nothing else', () => {
    expect(isZeroValue(zero)).toBe(true);
    expect(isZeroValue({ ...zero, value: 1 })).toBe(false);
    const mixed: Expr = {
      op: 'construct',
      type: arrayOfF32(2),
      args: [zero, { ...zero, value: 1 }],
    };
    expect(isZeroValue(mixed)).toBe(false);
  });
});

describe('zeroArrayIsLiteral', () => {
  it('compares the written size with the budget', () => {
    expect(zeroArrayIsLiteral(4, 5)).toBe(true);
    expect(zeroArrayIsLiteral(2 ** 32, 5)).toBe(false);
    expect(zeroArrayIsLiteral(Number.NaN, 5)).toBe(false);
  });
});
