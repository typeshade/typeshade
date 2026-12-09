// The line function of the synthetic base of a merge. The cases are plain strings: own is the file
// taken with `-X ours`, theirs the file taken with `-X theirs`, result the resolution.
import { describe, expect, it } from 'vitest';
import { hunks, settledLines } from './settle-lines.js';

const lines = (text: string): string[] => (text === '' ? [] : text.split(' '));
const settle = (own: string, theirs: string, result: string): string =>
  settledLines(lines(own), lines(theirs), lines(result)).join(' ');

describe('hunks', () => {
  it('reads an insertion, a deletion and a change as 0-based ranges', () => {
    expect(hunks(['a', 'b'], ['a', 'x', 'b'])).toEqual([
      { oldFrom: 1, oldCount: 0, newFrom: 1, newCount: 1 },
    ]);
    expect(hunks(['a', 'x', 'b'], ['a', 'b'])).toEqual([
      { oldFrom: 1, oldCount: 1, newFrom: 1, newCount: 0 },
    ]);
    expect(hunks(['a', 'x', 'b'], ['a', 'y', 'b'])).toEqual([
      { oldFrom: 1, oldCount: 1, newFrom: 1, newCount: 1 },
    ]);
  });

  it('reads two equal texts as no hunk, and an empty text', () => {
    expect(hunks(['a'], ['a'])).toEqual([]);
    expect(hunks([], ['a'])).toEqual([{ oldFrom: 0, oldCount: 0, newFrom: 0, newCount: 1 }]);
  });
});

describe('settledLines', () => {
  // One conflict hunk: own has `O`, theirs has `T`, the rest is common.
  const own = 'a b O c d';
  const theirs = 'a b T c d';

  it('is the result when the resolver takes ours', () => {
    expect(settle(own, theirs, own)).toBe(own);
  });

  it('is the result when the resolver takes theirs', () => {
    expect(settle(own, theirs, theirs)).toBe(theirs);
  });

  it('is the result when the resolver keeps both sides, in either order', () => {
    expect(settle(own, theirs, 'a b O T c d')).toBe('a b O T c d');
    expect(settle(own, theirs, 'a b T O c d')).toBe('a b T O c d');
  });

  it('leaves out a line that the resolver wrote', () => {
    expect(settle(own, theirs, 'a b N c d')).toBe('a b c d');
  });

  it('leaves out the new line and keeps the line of each side', () => {
    expect(settle(own, theirs, 'a b O N T c d')).toBe('a b O T c d');
  });

  it('puts back a line that both sides kept and the resolver removed', () => {
    expect(settle('a O1 k O2 b', 'a T1 k T2 b', 'a O1 T1 O2 T2 b')).toBe('a O1 k T1 O2 T2 b');
  });

  it('puts back a line outside the hunks that the resolver removed', () => {
    expect(settle(own, theirs, 'a b O c')).toBe('a b O c d');
  });

  it('leaves out a line that the resolver wrote outside the hunks', () => {
    expect(settle(own, theirs, 'a b O c N d')).toBe('a b O c d');
  });

  it('does not put back a line that only one side kept', () => {
    expect(settle('a O b', 'a b', 'a b')).toBe('a b');
  });

  it('does not count a blank line as the resolver’s own or put it back', () => {
    expect(settledLines(['a', 'O', 'b'], ['a', 'T', 'b'], ['a', 'O', '', 'T', 'b'])).toEqual([
      'a',
      'O',
      '',
      'T',
      'b',
    ]);
    expect(settledLines(['a', '', 'b'], ['a', '', 'b'], ['a', 'b'])).toEqual(['a', 'b']);
  });
});

describe('settledLines, properties', () => {
  let seed = 20261209;
  const next = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const pick = (alphabet: string[], max: number): string[] =>
    Array.from(
      { length: Math.floor(next() * (max + 1)) },
      () => alphabet[Math.floor(next() * alphabet.length)]!,
    );
  const alphabet = ['a', 'b', 'c', 'd', 'e', ''];
  const cases = Array.from({ length: 60 }, () => ({
    own: pick(alphabet, 8),
    theirs: pick(alphabet, 8),
    result: pick(alphabet, 9),
  }));

  it('equals own when the result equals own', () => {
    for (const { own, theirs } of cases)
      expect(settledLines(own, theirs, own), JSON.stringify({ own, theirs })).toEqual(own);
  });

  it('equals theirs when the result equals theirs', () => {
    for (const { own, theirs } of cases)
      expect(settledLines(own, theirs, theirs), JSON.stringify({ own, theirs })).toEqual(theirs);
  });

  it('has no line that is in none of own, theirs and result', () => {
    for (const { own, theirs, result } of cases) {
      const known = new Set([...own, ...theirs, ...result]);
      for (const line of settledLines(own, theirs, result))
        expect(known.has(line), JSON.stringify({ own, theirs, result })).toBe(true);
    }
  });
});
