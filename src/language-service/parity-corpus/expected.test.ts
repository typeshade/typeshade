import { describe, expect, it } from 'bun:test';
import type { ParityDifference } from './compare.js';
import { staleExpected, subtractExpected, type ExpectedDifference } from './expected.js';

const difference = (old: unknown, now: unknown): ParityDifference => ({
  source: 's',
  uri: '/s',
  feature: 'completions',
  at: '1:0 x',
  old,
  now,
});

const entry = (labels?: readonly string[]): ExpectedDifference => ({
  source: 's',
  feature: 'completions',
  ...(labels === undefined ? {} : { labels }),
  cause: 'c',
});

describe('an expected difference that names its labels', () => {
  const d = difference(
    [
      { label: 'random', detail: 'a' },
      { label: 'max', detail: 'm' },
    ],
    [
      { label: 'random', detail: 'b' },
      { label: 'max', detail: 'm' },
    ],
  );

  it('covers a difference only in those labels', () => {
    expect(subtractExpected([d], [entry(['random'])])).toEqual([]);
    expect(staleExpected([d], [entry(['random'])])).toEqual([]);
  });

  it('leaves a difference in another label unexpected, and is stale where it reaches none', () => {
    expect(subtractExpected([d], [entry(['distance'])])).toEqual([d]);
    expect(staleExpected([d], [entry(['distance'])])).toEqual([entry(['distance'])]);
  });

  it('joins the labels of two entries at one position', () => {
    const both = difference(
      [
        { label: 'random', detail: 'a' },
        { label: 'step', detail: 's' },
      ],
      [{ label: 'random', detail: 'b' }, { label: 'step' }],
    );
    expect(subtractExpected([both], [entry(['random']), entry(['step'])])).toEqual([]);
    expect(subtractExpected([both], [entry(['random'])])).toEqual([both]);
  });
});
