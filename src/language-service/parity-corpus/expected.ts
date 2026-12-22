import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CORPUS_DIRECTORY } from './load.js';
import type { ParityDifference } from './compare.js';

export interface ExpectedDifference {
  readonly source: string;
  readonly feature: string;
  readonly at?: string;
  readonly labels?: readonly string[];
  readonly cause: string;
}

export const EXPECTED_FILE = 'expected-differences.json';

export function loadExpected(directory: string = CORPUS_DIRECTORY): ExpectedDifference[] {
  return JSON.parse(readFileSync(join(directory, EXPECTED_FILE), 'utf8')) as ExpectedDifference[];
}

const matches = (entry: ExpectedDifference, d: ParityDifference): boolean =>
  entry.source === d.source &&
  entry.feature === d.feature &&
  (entry.at === undefined || entry.at === d.at);

interface Labelled {
  readonly label: string;
}

const itemsOf = (value: unknown): readonly Labelled[] =>
  Array.isArray(value) ? (value as Labelled[]) : [];

export function differingLabels(d: ParityDifference): readonly string[] {
  const before = new Map(itemsOf(d.old).map((item) => [item.label, JSON.stringify(item)]));
  const after = new Map(itemsOf(d.now).map((item) => [item.label, JSON.stringify(item)]));
  return [...new Set([...before.keys(), ...after.keys()])].filter(
    (label) => before.get(label) !== after.get(label),
  );
}

function covered(d: ParityDifference, expected: readonly ExpectedDifference[]): boolean {
  const entries = expected.filter((entry) => matches(entry, d));
  if (entries.some((entry) => entry.labels === undefined)) return true;
  const labels = new Set(entries.flatMap((entry) => entry.labels ?? []));
  const differing = differingLabels(d);
  return differing.length > 0 && differing.every((label) => labels.has(label));
}

const reaches = (entry: ExpectedDifference, d: ParityDifference): boolean =>
  matches(entry, d) &&
  (entry.labels === undefined || differingLabels(d).some((l) => entry.labels!.includes(l)));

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
  return expected.filter((entry) => !differences.some((d) => reaches(entry, d)));
}
