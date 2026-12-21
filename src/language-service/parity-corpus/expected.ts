import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CORPUS_DIRECTORY } from './load.js';
import type { ParityDifference } from './compare.js';

export interface ExpectedDifference {
  readonly source: string;
  readonly feature: string;
  readonly at?: string;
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

export function subtractExpected(
  differences: readonly ParityDifference[],
  expected: readonly ExpectedDifference[],
): ParityDifference[] {
  return differences.filter((d) => !expected.some((entry) => matches(entry, d)));
}

export function staleExpected(
  differences: readonly ParityDifference[],
  expected: readonly ExpectedDifference[],
): ExpectedDifference[] {
  return expected.filter((entry) => !differences.some((d) => matches(entry, d)));
}
