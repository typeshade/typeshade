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

  it('is stale where one of its labels reaches no difference', () => {
    const entries = [entry(['random', 'max'])];
    expect(subtractExpected([d], entries)).toEqual([]);
    expect(staleExpected([d], entries)).toEqual(entries);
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

describe('an expected difference that names no source', () => {
  const at = (source: string, feature: string, word: string, old: unknown, now: unknown) => ({
    ...difference(old, now),
    source,
    feature,
    at: `1:0 ${word}`,
  });
  const labelled = (feature: string): ExpectedDifference => ({
    feature,
    labels: ['sin', 'max'],
    cause: 'c',
  });

  it('covers the hover of its labels in every source', () => {
    const [sin, max, min] = [
      at('s', 'hover', 'sin', 'before', 'after'),
      at('t', 'hover', 'max', 'before', 'after'),
      at('t', 'hover', 'min', 'before', 'after'),
    ];
    expect(subtractExpected([sin!, max!, min!], [labelled('hover')])).toEqual([min!]);
    expect(staleExpected([min!], [labelled('hover')])).toEqual([labelled('hover')]);
  });

  it('covers the signature help of a call of its labels, whatever word the position is on', () => {
    const help = (label: string, documentation: string) => ({
      signatures: [{ label, documentation }],
    });
    const found = ['max(a: f32, b: f32): f32', 'sin<T>(x: T): T', 'min(a: f32): f32'].map((label) =>
      at('s', 'signatureHelp', 'x', help(label, 'before'), help(label, 'after')),
    );
    expect(subtractExpected(found, [labelled('signatureHelp')])).toEqual([found[2]!]);
  });

  it('leaves a call whose help names another function after the change', () => {
    const help = (label: string) => ({ signatures: [{ label }] });
    const moved = at('s', 'signatureHelp', 'x', help('max(a: f32): f32'), help('min(a: f32): f32'));
    expect(subtractExpected([moved], [labelled('signatureHelp')])).toEqual([moved]);
  });
});
