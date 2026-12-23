import { describe, expect, it } from 'bun:test';
import { exactly, larger, notKnown, plus, times, TOO_LARGE } from './count.js';

const at = { file: 'a.shade.ts', line: 3 };
const why = { ...at, reason: 'no bound' };

describe('a count of the cost report', () => {
  it('adds, multiplies and compares known numbers', () => {
    expect(plus(exactly(3), exactly(4), at)).toEqual(exactly(7));
    expect(times(exactly(3), exactly(4), at)).toEqual(exactly(12));
    expect(larger(exactly(3), exactly(4), at)).toEqual(exactly(4));
  });

  it('keeps each reason of an unknown number once', () => {
    const other = { ...at, line: 9, reason: 'no bound' };
    expect(plus(notKnown(why), exactly(1), at)).toEqual(notKnown(why));
    expect(times(notKnown(why), notKnown(why, other), at)).toEqual(notKnown(why, other));
  });

  it('knows that nothing times an unknown number is nothing', () => {
    expect(times(exactly(0), notKnown(why), at)).toEqual(exactly(0));
    expect(times(notKnown(why), exactly(0), at)).toEqual(exactly(0));
  });

  it('gives no number that a double cannot hold exactly', () => {
    const big = exactly(2 ** 40);
    expect(times(big, big, at)).toEqual(notKnown({ ...at, reason: TOO_LARGE }));
  });
});
