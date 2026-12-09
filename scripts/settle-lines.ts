// The line function behind the synthetic base of a merge (`scripts/commit-diffs.ts`). Given one
// conflicted file as three texts, it returns the base that the diff of the resolution is read
// against:
//
//   own     the file in the merge taken with `-X ours`
//   theirs  the file in the merge taken with `-X theirs`
//   result  the resolution
//
// The base is the resolution with the resolver's own lines taken out and the lines that both
// sides kept put back. A line of the result is the resolver's own when both diff(own, result) and
// diff(theirs, result) add it. A line of `own` is kept by both sides when it lies outside every
// changed hunk of diff(own, theirs). Such a line is put back when diff(own, result) removes it and
// diff(theirs, result) removes the line of `theirs` that it maps to. It goes where diff(theirs,
// result) removed it. No other line is added or removed.
//
// A blank line has no text to tell it from another blank line, and a diff aligns blank lines in
// more than one way. So each blank line is read as "the blank line after line L, the k-th of its
// run", and the diffs compare these readings. A blank line that the resolver adds or removes is
// then as visible as any other line.
//
// The base is checked, and the check fails closed. For every distinct line text x of own or theirs
// (a text that only the result has is the resolver's own), kept(x) <= count of x in result, where
// kept(x) is the number of lines of `own` with text x outside every changed hunk of diff(own,
// theirs). For every such text that is not blank, count of x in result <= count in own + count in
// theirs - kept(x). A blank line has no text of its own, so its upper bound is read on the
// readings above: a resolver that keeps both sides and a blank line between them stays inside it.
// Every line that diff(base, result) adds to the result must be one that was classified as the
// resolver's own. The base must hold no line that is in none of own, theirs and result. When a
// check fails, `settledLines` returns null and the caller takes the file in the merge with `-X
// ours` as the base. That base is stricter: it also charges the text that came from theirs. Two
// diffs align a duplicated line differently, and the check is what finds such a file.
//
// Properties: if result equals own, the base equals own. If result equals theirs, the base equals
// theirs. The base has no line that is in none of own, theirs and result.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** 0-based. For a count of 0, `from` is the index before which the other side inserts or removes. */
export interface Hunk {
  readonly oldFrom: number;
  readonly oldCount: number;
  readonly newFrom: number;
  readonly newCount: number;
}

export function hunks(a: readonly string[], b: readonly string[]): Hunk[] {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-lines-'));
  try {
    const text = (lines: readonly string[]): string =>
      lines.length ? `${lines.join('\n')}\n` : '';
    writeFileSync(join(dir, 'a'), text(a));
    writeFileSync(join(dir, 'b'), text(b));
    let out: string;
    try {
      out = execFileSync(
        'git',
        ['diff', '--no-index', '--no-color', '--no-ext-diff', '--minimal', '-U0', 'a', 'b'],
        { cwd: dir, encoding: 'utf8', maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'pipe'] },
      );
    } catch (error) {
      out = String((error as { stdout?: string }).stdout ?? '');
    }
    return [...out.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => {
      const oldCount = m[2] === undefined ? 1 : Number(m[2]);
      const newCount = m[4] === undefined ? 1 : Number(m[4]);
      return {
        oldFrom: oldCount ? Number(m[1]) - 1 : Number(m[1]),
        oldCount,
        newFrom: newCount ? Number(m[3]) - 1 : Number(m[3]),
        newCount,
      };
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const SEPARATOR = '\u0001';
const BLANK = `${SEPARATOR}blank${SEPARATOR}`;

function readings(lines: readonly string[]): string[] {
  let previous = '';
  let run = 0;
  return lines.map((line) => {
    if (line.trim() !== '') {
      previous = line;
      run = 0;
      return line;
    }
    return `${BLANK}${previous}${SEPARATOR}${run++}${SEPARATOR}${line}`;
  });
}

const lineOf = (reading: string): string =>
  reading.startsWith(BLANK) ? reading.slice(reading.lastIndexOf(SEPARATOR) + 1) : reading;

const oldIndexes = (list: readonly Hunk[]): Set<number> =>
  new Set(list.flatMap((h) => Array.from({ length: h.oldCount }, (_, i) => h.oldFrom + i)));

const newIndexes = (list: readonly Hunk[]): Set<number> =>
  new Set(list.flatMap((h) => Array.from({ length: h.newCount }, (_, i) => h.newFrom + i)));

/** The index in the second text of a line of the first, or -1 when a changed hunk holds it. */
function mapped(list: readonly Hunk[], index: number): number {
  let delta = 0;
  for (const h of list) {
    if (index >= h.oldFrom + h.oldCount) delta += h.newCount - h.oldCount;
    else if (index >= h.oldFrom) return -1;
    else break;
  }
  return index + delta;
}

/** The index in the first text of a line of the second, or -1 when a changed hunk holds it. */
function mappedBack(list: readonly Hunk[], index: number): number {
  let delta = 0;
  for (const h of list) {
    if (index >= h.newFrom + h.newCount) delta += h.oldCount - h.newCount;
    else if (index >= h.newFrom) return -1;
    else break;
  }
  return index + delta;
}

function countsOf(lines: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return counts;
}

export function settledLines(
  own: readonly string[],
  theirs: readonly string[],
  result: readonly string[],
): string[] | null {
  const ownReadings = readings(own);
  const theirReadings = readings(theirs);
  const resultReadings = readings(result);
  const ownToTheirs = hunks(ownReadings, theirReadings);
  const ownToResult = hunks(ownReadings, resultReadings);
  const theirsToResult = hunks(theirReadings, resultReadings);

  const keptCounts = countsOf(own.filter((_, index) => mapped(hunks(own, theirs), index) >= 0));
  const ownCounts = countsOf(own);
  const theirCounts = countsOf(theirs);
  const resultCounts = countsOf(result);
  for (const line of new Set([...ownCounts.keys(), ...theirCounts.keys()])) {
    const kept = keptCounts.get(line) ?? 0;
    const there = resultCounts.get(line) ?? 0;
    const room = (ownCounts.get(line) ?? 0) + (theirCounts.get(line) ?? 0) - kept;
    if (there < kept || (line.trim() !== '' && there > room)) return null;
  }
  const keptReadings = countsOf(ownReadings.filter((_, index) => mapped(ownToTheirs, index) >= 0));
  const ownReadingCounts = countsOf(ownReadings);
  const theirReadingCounts = countsOf(theirReadings);
  const resultReadingCounts = countsOf(resultReadings);
  for (const reading of new Set([...ownReadingCounts.keys(), ...theirReadingCounts.keys()])) {
    if (!reading.startsWith(BLANK)) continue;
    const room =
      (ownReadingCounts.get(reading) ?? 0) +
      (theirReadingCounts.get(reading) ?? 0) -
      (keptReadings.get(reading) ?? 0);
    if ((resultReadingCounts.get(reading) ?? 0) > room) return null;
  }

  const addedByOwn = newIndexes(ownToResult);
  const resolvers = new Set([...newIndexes(theirsToResult)].filter((i) => addedByOwn.has(i)));
  const removedFromOwn = oldIndexes(ownToResult);
  const putBack = (theirIndex: number): boolean => {
    const ownIndex = mappedBack(ownToTheirs, theirIndex);
    return ownIndex >= 0 && removedFromOwn.has(ownIndex);
  };
  const base: string[] = [];
  let at = 0;
  for (const h of theirsToResult) {
    base.push(...resultReadings.slice(at, h.newFrom));
    for (let i = h.oldFrom; i < h.oldFrom + h.oldCount; i++)
      if (putBack(i)) base.push(theirReadings[i]!);
    for (let i = h.newFrom; i < h.newFrom + h.newCount; i++)
      if (!resolvers.has(i)) base.push(resultReadings[i]!);
    at = h.newFrom + h.newCount;
  }
  base.push(...resultReadings.slice(at));

  const known = new Set([...ownReadings, ...theirReadings, ...resultReadings]);
  if (base.some((reading) => !known.has(reading))) return null;
  for (const i of newIndexes(hunks(base, resultReadings))) if (!resolvers.has(i)) return null;
  return base.map(lineOf);
}

/**
 * The base of one conflicted file as text. When `settledLines` fails its checks, the base is the
 * file taken with `-X ours`, and `fallback` says so.
 */
export function settledText(
  own: string,
  theirs: string,
  result: string,
): { text: string; fallback: boolean } {
  const lines = (text: string): string[] => {
    const parts = text.split('\n');
    if (text.endsWith('\n')) parts.pop();
    return parts;
  };
  const settled = settledLines(lines(own), lines(theirs), lines(result));
  if (settled === null) return { text: own, fallback: true };
  const body = settled.join('\n');
  return { text: result.endsWith('\n') && body !== '' ? `${body}\n` : body, fallback: false };
}
