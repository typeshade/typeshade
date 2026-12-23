import { describe, expect, it } from 'bun:test';
import { AGREEING, UNKNOWN, UNPROVEN, signedReading, type Reading } from './reading.js';
import { readingsAtType } from './written-readings.js';

const tree = (u32: number): Reading => ({ u32, ts: u32 | 0, tree: true, picks: [] });
const UNPROVEN_PAIR = { u32: NaN, ts: NaN, unproven: true };

describe('readingsAtType', () => {
  it('states the two numbers of a u32 tree whose bits differ from its TypeScript value', () => {
    expect(readingsAtType([tree(3000000000)], 'u32')).toEqual({ u32: 3000000000, ts: -1294967296 });
  });

  it('finds no difference for an agreeing, a bounded or an unknown value', () => {
    expect(readingsAtType([tree(5)], 'u32')).toBeUndefined();
    expect(readingsAtType([AGREEING, UNKNOWN], 'i32')).toBeUndefined();
    expect(readingsAtType([signedReading(-1)], 'i32')).toBeUndefined();
  });

  it('calls a signed pair and an unproven value unproven', () => {
    expect(readingsAtType([signedReading(2 ** 31)], 'i32')).toEqual(UNPROVEN_PAIR);
    expect(readingsAtType([UNPROVEN], 'u32')).toEqual(UNPROVEN_PAIR);
  });
});
