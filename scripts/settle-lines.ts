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
// diff(theirs, result) removes the line of `theirs` that it maps to. It goes where diff(own,
// result) removed it. No other line is added or removed. A blank line is neither the resolver's own
// nor put back: a diff aligns blank lines in more than one way, and a blank line carries no text.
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

export function settledLines(
  own: readonly string[],
  theirs: readonly string[],
  result: readonly string[],
): string[] {
  const ownToTheirs = hunks(own, theirs);
  const ownToResult = hunks(own, result);
  const theirsToResult = hunks(theirs, result);
  const addedByOwn = newIndexes(ownToResult);
  const resolvers = new Set(
    [...newIndexes(theirsToResult)].filter((i) => addedByOwn.has(i) && result[i]!.trim() !== ''),
  );
  const removedFromTheirs = oldIndexes(theirsToResult);
  const putBack = (index: number): boolean => {
    if (own[index]!.trim() === '') return false;
    const there = mapped(ownToTheirs, index);
    return there >= 0 && removedFromTheirs.has(there);
  };
  const out: string[] = [];
  let at = 0;
  for (const h of ownToResult) {
    out.push(...result.slice(at, h.newFrom));
    for (let i = h.oldFrom; i < h.oldFrom + h.oldCount; i++) if (putBack(i)) out.push(own[i]!);
    for (let i = h.newFrom; i < h.newFrom + h.newCount; i++)
      if (!resolvers.has(i)) out.push(result[i]!);
    at = h.newFrom + h.newCount;
  }
  out.push(...result.slice(at));
  return out;
}
