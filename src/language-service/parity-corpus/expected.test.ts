import { describe, expect, it } from 'bun:test';
import type { ParityDifference } from './compare.js';
import {
  changedAnswers,
  staleExpected,
  subtractExpected,
  type ExpectedDifference,
} from './expected.js';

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

  describe('pins the new answers of each label', () => {
    const pinned = (feature: string, found: readonly ParityDifference[]): ExpectedDifference => ({
      ...labelled(feature),
      answers: Object.fromEntries(
        changedAnswers(found, [labelled(feature)]).map((c) => [c.label, c.found]),
      ),
    });
    const hovers = (max: string) => [
      at('s', 'hover', 'sin', 'before', 'after'),
      at('t', 'hover', 'sin', 'before', 'after'),
      at('t', 'hover', 'max', 'before', max),
    ];

    it('holds in every source, in any order, while the answers stay', () => {
      const entry = pinned('hover', hovers('after'));
      expect(changedAnswers(hovers('after').reverse(), [entry])).toEqual([]);
    });

    it('names the label whose answer changed in one source', () => {
      const entry = pinned('hover', hovers('after'));
      const [changed, ...others] = changedAnswers(hovers('another'), [entry]);
      expect(others).toEqual([]);
      expect(changed).toMatchObject({ feature: 'hover', label: 'max', listed: entry.answers!.max });
      expect(changed!.found).not.toBe(changed!.listed);
    });

    it('reads an item of a completion list, and not the rest of the list', () => {
      const lists = (sin: string, other: string) => [
        at(
          's',
          'completions',
          'x',
          [{ label: 'sin' }, { label: 'max' }, { label: 'other', detail: 'before' }],
          [
            { label: 'sin', detail: sin },
            { label: 'max', detail: 'after' },
            { label: 'other', detail: other },
          ],
        ),
      ];
      const entry = pinned('completions', lists('after', 'after'));
      expect(changedAnswers(lists('after', 'another'), [entry])).toEqual([]);
      expect(changedAnswers(lists('another', 'after'), [entry]).map((c) => c.label)).toEqual([
        'sin',
      ]);
    });

    it('asks for the answers of an entry that lists none', () => {
      const found = changedAnswers(hovers('after'), [labelled('hover')]);
      expect(found.map((c) => [c.label, c.listed])).toEqual([
        ['sin', undefined],
        ['max', undefined],
      ]);
    });
  });
});
