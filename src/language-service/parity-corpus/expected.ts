import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CORPUS_DIRECTORY } from './load.js';
import type { ParityDifference } from './compare.js';

export interface ExpectedDifference {
  readonly source?: string;
  readonly feature: string;
  readonly at?: string;
  readonly labels?: readonly string[];
  readonly answers?: Readonly<Record<string, string>>;
  readonly cause: string;
}

export interface ChangedAnswer {
  readonly feature: string;
  readonly label: string;
  readonly listed: string | undefined;
  readonly found: string;
}

export const EXPECTED_FILE = 'expected-differences.json';

export function loadExpected(directory: string = CORPUS_DIRECTORY): ExpectedDifference[] {
  return JSON.parse(readFileSync(join(directory, EXPECTED_FILE), 'utf8')) as ExpectedDifference[];
}

const matches = (entry: ExpectedDifference, d: ParityDifference): boolean =>
  (entry.source === undefined || entry.source === d.source) &&
  entry.feature === d.feature &&
  (entry.at === undefined || entry.at === d.at);

interface Labelled {
  readonly label: string;
}

interface Help {
  readonly signatures: readonly Labelled[];
}

const itemsOf = (value: unknown): readonly Labelled[] =>
  Array.isArray(value) ? (value as Labelled[]) : [];

function differingItems(d: ParityDifference): string[] {
  const before = new Map(itemsOf(d.old).map((item) => [item.label, JSON.stringify(item)]));
  const after = new Map(itemsOf(d.now).map((item) => [item.label, JSON.stringify(item)]));
  return [...new Set([...before.keys(), ...after.keys()])].filter(
    (label) => before.get(label) !== after.get(label),
  );
}

const helpedNames = (value: unknown): string[] =>
  ((value as Help | undefined)?.signatures ?? []).map(({ label }) => /^[^(<]*/.exec(label)![0]);

function readDifferingLabels(d: ParityDifference): readonly string[] {
  if (d.feature === 'hover') return [(d.at ?? '').replace(/^\S* /, '')];
  if (d.feature === 'signatureHelp') return [...new Set([d.old, d.now].flatMap(helpedNames))];
  return differingItems(d);
}

const labelsRead = new WeakMap<ParityDifference, readonly string[]>();

export function differingLabels(d: ParityDifference): readonly string[] {
  let labels = labelsRead.get(d);
  if (labels === undefined) {
    labels = readDifferingLabels(d);
    labelsRead.set(d, labels);
  }
  return labels;
}

function covered(d: ParityDifference, expected: readonly ExpectedDifference[]): boolean {
  const entries = expected.filter((entry) => matches(entry, d));
  if (entries.some((entry) => entry.labels === undefined)) return true;
  const labels = new Set(entries.flatMap((entry) => entry.labels ?? []));
  const differing = differingLabels(d);
  return differing.length > 0 && differing.every((label) => labels.has(label));
}

function isReal(entry: ExpectedDifference, differences: readonly ParityDifference[]): boolean {
  const reached = differences.filter((d) => matches(entry, d));
  if (entry.labels === undefined) return reached.length > 0;
  const differing = new Set(reached.flatMap(differingLabels));
  return entry.labels.every((label) => differing.has(label));
}

export function subtractExpected(
  differences: readonly ParityDifference[],
  expected: readonly ExpectedDifference[],
): ParityDifference[] {
  return differences.filter((d) => !covered(d, expected));
}

export function staleExpected(
  differences: readonly ParityDifference[],
  expected: readonly ExpectedDifference[],
): ExpectedDifference[] {
  return expected.filter((entry) => !isReal(entry, differences));
}

const newAnswers = (d: ParityDifference, label: string): string[] =>
  d.feature === 'completions'
    ? itemsOf(d.now)
        .filter((item) => item.label === label)
        .map((item) => JSON.stringify(item))
    : [JSON.stringify(d.now ?? null)];

const digestOf = (answers: readonly string[]): string =>
  createHash('sha256')
    .update([...new Set(answers)].sort().join('\n'))
    .digest('hex')
    .slice(0, 12);

export function changedAnswers(
  differences: readonly ParityDifference[],
  expected: readonly ExpectedDifference[],
): ChangedAnswer[] {
  const labelled = differences.map((d) => ({ d, labels: new Set(differingLabels(d)) }));
  return expected
    .filter((entry) => entry.source === undefined)
    .flatMap((entry) =>
      (entry.labels ?? []).map((label) => {
        const reached = labelled.filter(({ d, labels }) => matches(entry, d) && labels.has(label));
        const found = digestOf(reached.flatMap(({ d }) => newAnswers(d, label)));
        return { feature: entry.feature, label, listed: entry.answers?.[label], found };
      }),
    )
    .filter(({ listed, found }) => listed !== found);
}
