import { describe, expect, it } from 'bun:test';
import type { Expr } from '../../../core/ir/nodes.js';
import { arrayT, f32T, u32T, vec4fT } from '../../../core/ir/types.js';
import {
  expandedZero,
  isLargeZero,
  isZeroValue,
  LARGE_ZERO_LIMIT,
  largeZeroElement,
  literalCount,
  zeroArrayOf,
  type LargeZero,
} from './marker.js';

const zero: Expr = { op: 'lit', type: f32T, value: 0 };
const vec4Zero: Expr = { op: 'construct', type: vec4fT, args: [zero, zero, zero, zero] };

describe('the zero value of an array is written out up to the limit and a marker past it', () => {
  it('writes out a list of LARGE_ZERO_LIMIT literals', () => {
    const e = zeroArrayOf(arrayT(f32T, LARGE_ZERO_LIMIT), zero);
    expect(e.op === 'construct' && e.args.length).toBe(LARGE_ZERO_LIMIT);
    expect(isLargeZero(e)).toBe(false);
  });

  it('writes out a list of one element whatever its element holds', () => {
    const inner = zeroArrayOf(arrayT(f32T, 60000), zero);
    const e = zeroArrayOf(arrayT(arrayT(f32T, 60000), 1), inner);
    expect(isLargeZero(e)).toBe(false);
  });

  it('makes a marker of one element past the limit, which counts as one literal', () => {
    const e = zeroArrayOf(arrayT(f32T, LARGE_ZERO_LIMIT + 1), zero);
    expect(isLargeZero(e)).toBe(true);
    expect(literalCount(e)).toBe(1);
    expect(e.op === 'construct' && e.args).toEqual([zero]);
  });

  it('counts the literals of the element, not its length', () => {
    expect(isLargeZero(zeroArrayOf(arrayT(vec4fT, 13107), vec4Zero))).toBe(false);
    expect(isLargeZero(zeroArrayOf(arrayT(vec4fT, 13108), vec4Zero))).toBe(true);
  });

  it('reads the element of a marker back and expands it to the written-out list', () => {
    const marker = zeroArrayOf(arrayT(vec4fT, 20000), vec4Zero) as LargeZero;
    expect(largeZeroElement(marker)).toBe(vec4Zero);
    const expanded = expandedZero(marker, vec4Zero);
    expect(expanded.op === 'construct' && expanded.args.length).toBe(20000);
    expect(isLargeZero(expanded)).toBe(false);
  });

  it('does not take a construct with as many arguments as its length for a marker', () => {
    const list: Expr = { op: 'construct', type: arrayT(f32T, 2), args: [zero, zero] };
    const one: Expr = { op: 'construct', type: arrayT(f32T, 1), args: [zero] };
    expect([isLargeZero(list), isLargeZero(one)]).toEqual([false, false]);
  });
});

describe('a zero value is told from a value that only looks like one', () => {
  it('takes a zero literal, a construct of zeros and a marker', () => {
    const marker = zeroArrayOf(arrayT(f32T, LARGE_ZERO_LIMIT + 1), zero);
    expect([zero, vec4Zero, marker].map(isZeroValue)).toEqual([true, true, true]);
  });

  it('refuses a negative zero, a non-zero literal and an empty construct', () => {
    const negative: Expr = { op: 'lit', type: f32T, value: -0 };
    const one: Expr = { op: 'lit', type: u32T, value: 1 };
    const empty: Expr = { op: 'construct', type: vec4fT, args: [] };
    expect([negative, one, empty].map(isZeroValue)).toEqual([false, false, false]);
  });
});
