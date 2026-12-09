// The diff a merge commit is judged by. A merge is judged against the automatic merge of its two
// parents, so what the second parent brings in is not charged to the branch's change. A conflicted
// file is in that merge with its conflict markers. A resolution is charged only with what the
// resolver wrote beyond both parents. Every lookup is local to one conflict region:
//
//   1. Each region is aligned to its resolved span, the lines of the resolution between the lines
//      that surround the region. The marker lines and the diff3 ancestor section go. A line of a
//      side stays in the region when its resolved span has that line. When the span keeps no
//      non-blank line and both sides have lines, the lines of the first side stay. A rule or
//      section heading that both sides have, and the span lacks, stays too (the first side's
//      line), so that dropping it is a change.
//   2. Only the lines of the diff that fall inside a rewritten region, or in the blank lines next to
//      one, are forgiven, by position. An added line is forgiven when it is blank or one of the
//      lines that a side of that region has. A removed line is forgiven when it is blank or its
//      resolved span still has that line (a side kept in the other order).
//
// A line outside a conflict region stays charged whatever it says, and so does a line of new text.
// Limits: a region of which the resolver keeps nothing, where one side is empty, reads as taking
// the empty side. A line moved between rules inside one region, or the blank lines next to it, is
// not charged. A conflicted file whose name Git quotes, and a modify/delete conflict that the
// resolver settles by the deletion, are read as before. Needs `git merge-tree --write-tree` (Git
// 2.38). An octopus merge keeps the strict reading: judged against HEAD.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readDiff, type Diff } from './doc-impact.js';

const OID = /^[0-9a-f]{40,64}$/;

function run(
  args: string[],
  options: { input?: string; env?: NodeJS.ProcessEnv; cwd?: string } = {},
): string {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 << 20,
    stdio: ['pipe', 'pipe', 'pipe'],
    ...options,
  });
}

function tryRun(args: string[]): string | null {
  try {
    return run(args);
  } catch {
    return null;
  }
}

interface AutomaticMerge {
  readonly tree: string;
  readonly conflicted: readonly string[];
  readonly parents: readonly [string, string];
}

function automaticMerge(): AutomaticMerge | null {
  const gitDir = run(['rev-parse', '--absolute-git-dir']).trim();
  if (!existsSync(join(gitDir, 'MERGE_HEAD'))) return null;
  const heads = readFileSync(join(gitDir, 'MERGE_HEAD'), 'utf8').split('\n').filter(Boolean);
  if (heads.length !== 1) return null;
  let out: string;
  try {
    out = run(['merge-tree', '--write-tree', '--name-only', '--no-messages', 'HEAD', heads[0]!]);
  } catch (error) {
    out = String((error as { stdout?: string }).stdout ?? '');
  }
  const [tree, ...rest] = out.split('\n');
  if (!tree || !OID.test(tree.trim())) return null;
  const conflicted: string[] = [];
  for (const line of rest) {
    if (line === '') break;
    conflicted.push(line);
  }
  return { tree: tree.trim(), conflicted, parents: ['HEAD', heads[0]!] };
}

interface Region {
  /** 1-based, inclusive lines of the rewritten region; `to < from` for an empty one. */
  readonly from: number;
  readonly to: number;
  readonly sides: ReadonlySet<string>;
  readonly span: ReadonlySet<string>;
}

interface Settled {
  readonly text: string;
  readonly regions: readonly Region[];
}

type Part = string | { readonly ours: string[]; readonly theirs: string[] };

function parseMarked(marked: string): Part[] {
  const parts: Part[] = [];
  let mode: 'outside' | 'ours' | 'ancestor' | 'theirs' = 'outside';
  let region: { ours: string[]; theirs: string[] } = { ours: [], theirs: [] };
  for (const line of marked.split('\n')) {
    if (mode === 'outside') {
      if (/^<{7,}( |\r?$)/.test(line)) {
        mode = 'ours';
        region = { ours: [], theirs: [] };
      } else parts.push(line);
    } else if (mode === 'ours' && /^\|{7,}( |\r?$)/.test(line)) mode = 'ancestor';
    else if (mode !== 'theirs' && /^={7,}\r?$/.test(line)) mode = 'theirs';
    else if (/^>{7,}( |\r?$)/.test(line)) {
      parts.push(region);
      mode = 'outside';
    } else if (mode === 'ours') region.ours.push(line);
    else if (mode === 'theirs') region.theirs.push(line);
  }
  return parts;
}

interface Hunk {
  readonly oldFrom: number;
  readonly oldTo: number;
  readonly newFrom: number;
  readonly newTo: number;
}

function hunksBetween(a: string, b: string): Hunk[] {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-align-'));
  try {
    writeFileSync(join(dir, 'a'), a);
    writeFileSync(join(dir, 'b'), b);
    let out: string;
    try {
      out = run(['diff', '--no-index', '--no-color', '--no-ext-diff', '-U0', 'a', 'b'], {
        cwd: dir,
      });
    } catch (error) {
      out = String((error as { stdout?: string }).stdout ?? '');
    }
    return [...out.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => {
      const [oldStart, oldCount, newStart, newCount] = [m[1], m[2] ?? '1', m[3], m[4] ?? '1'].map(
        Number,
      ) as [number, number, number, number];
      const oldFrom = oldCount ? oldStart - 1 : oldStart;
      const newFrom = newCount ? newStart - 1 : newStart;
      return { oldFrom, oldTo: oldFrom + oldCount, newFrom, newTo: newFrom + newCount };
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Where the boundary after `line` lines of the old text lies in the new text. */
function boundaryIn(hunks: readonly Hunk[], line: number, start: boolean): number {
  let delta = 0;
  for (const h of hunks) {
    if (h.oldTo < line) delta += h.newTo - h.newFrom - (h.oldTo - h.oldFrom);
    else if (h.oldFrom > line) break;
    else if (h.oldFrom === h.oldTo) return start ? h.newFrom : h.newTo;
    else if (line === h.oldFrom) return h.newFrom;
    else if (line === h.oldTo) return h.newTo;
    else return start ? h.newFrom : h.newTo;
  }
  return line + delta;
}

const blank = (line: string): boolean => line.trim() === '';

const HEADING = /^(\*\*Rule \d+\.\d+\.\*\*|#{1,6} \d+\.)/;
const headingOf = (line: string): string | undefined => HEADING.exec(line)?.[1];

/** One conflicted file as the resolver left it, for the rewrite of rule 1 above. */
export function settleConflicts(marked: string, resolution: string): Settled {
  const parts = parseMarked(marked);
  const union: string[] = [];
  const ranges: [number, number][] = [];
  for (const part of parts) {
    if (typeof part === 'string') union.push(part);
    else {
      ranges.push([union.length, union.length + part.ours.length + part.theirs.length]);
      union.push(...part.ours, ...part.theirs);
    }
  }
  const hunks = hunksBetween(`${union.join('\n')}\n`, `${resolution}\n`);
  const resolved = resolution.split('\n');
  const out: string[] = [];
  const regions: Region[] = [];
  let at = 0;
  for (const part of parts) {
    if (typeof part === 'string') {
      out.push(part);
      continue;
    }
    let [lo, hi] = ranges[at++]!;
    while (lo > 0 && blank(union[lo - 1]!)) lo--;
    while (hi < union.length && blank(union[hi]!)) hi++;
    const span = new Set(resolved.slice(boundaryIn(hunks, lo, true), boundaryIn(hunks, hi, false)));
    const sides = new Set([...part.ours, ...part.theirs]);
    const dropped = new Set(
      part.ours
        .map(headingOf)
        .filter((h): h is string => h !== undefined)
        .filter((h) => part.theirs.some((t) => headingOf(t) === h))
        .filter((h) => ![...span].some((l) => headingOf(l) === h)),
    );
    let ours = part.ours.filter((l) => span.has(l) || dropped.has(headingOf(l) ?? ''));
    const theirs = part.theirs.filter((l) => span.has(l));
    if (
      ![...ours, ...theirs].some((l) => l.trim() !== '') &&
      part.ours.length &&
      part.theirs.length
    )
      ours = part.ours;
    const lines = [...ours, ...theirs];
    regions.push({ from: out.length + 1, to: out.length + lines.length, sides, span });
    out.push(...lines);
  }
  return { text: out.join('\n'), regions };
}

function resolutionOf(path: string, staged: boolean): string | null {
  if (staged) return tryRun(['show', `:${path}`]);
  const top = run(['rev-parse', '--show-toplevel']).trim();
  const file = join(top, path);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

function settledTree(
  merge: AutomaticMerge,
  staged: boolean,
): { tree: string; settled: Map<string, Settled> } {
  const settled = new Map<string, Settled>();
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-merge-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index') };
    run(['read-tree', merge.tree], { env });
    for (const path of merge.conflicted) {
      const marked = tryRun(['show', `${merge.tree}:${path}`]);
      const resolution = resolutionOf(path, staged);
      const entry = tryRun(['ls-tree', merge.tree, '--', path])?.split('\t')[0]?.split(' ');
      if (marked === null || resolution === null || !entry) continue;
      const result = settleConflicts(marked, resolution);
      const blob = run(['hash-object', '-w', '--stdin'], { input: result.text }).trim();
      run(['update-index', '--add', '--cacheinfo', `${entry[0]},${blob},${path}`], { env });
      settled.set(path, result);
    }
    return { tree: settled.size ? run(['write-tree'], { env }).trim() : merge.tree, settled };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function withoutParentLines(diff: Diff, tree: string, settled: ReadonlyMap<string, Settled>): Diff {
  const touched = new Map(diff.touched);
  const removedAt = new Map(diff.removedAt);
  const removedLines = new Map(diff.removedLines);
  for (const [file, { text, regions }] of settled) {
    const base = text.split('\n');
    const near = regions.map((region) => {
      let from = region.from;
      let to = region.to;
      while (from > 1 && blank(base[from - 2]!)) from--;
      while (to < base.length && blank(base[to]!)) to++;
      return { from, to, region };
    });
    const added = new Set<number>();
    const gone = new Set<number>();
    const goneText: string[] = [];
    const cached = diff.staged ? ['--cached'] : [];
    let oldAt = 0;
    let newAt = 0;
    let inHunks = false;
    for (const row of run(['diff', '-U0', ...cached, tree, '--', file]).split('\n')) {
      const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,\d+)? @@/.exec(row);
      if (hunk) {
        inHunks = true;
        oldAt = Number(hunk[1]) + (hunk[2] === '0' ? 1 : 0);
        newAt = Number(hunk[3]);
      } else if (!inHunks) continue;
      else if (row.startsWith('+')) {
        const line = row.slice(1);
        const here = near.filter((n) => oldAt - 1 >= n.from - 1 && oldAt - 1 <= n.to);
        const forgiven = here.some((n) => blank(line) || n.region.sides.has(line));
        if (!forgiven) added.add(newAt);
        newAt++;
      } else if (row.startsWith('-')) {
        const line = row.slice(1);
        const here = near.filter((n) => oldAt >= n.from && oldAt <= n.to);
        const forgiven = here.some((n) => blank(line) || n.region.span.has(line));
        if (!forgiven) {
          gone.add(oldAt);
          goneText.push(line);
        }
        oldAt++;
      }
    }
    touched.set(file, added);
    removedAt.set(file, gone);
    removedLines.set(file, goneText);
  }
  return { ...diff, touched, removedAt, removedLines };
}

/**
 * The diff of the pending commit. A normal commit is read against HEAD. A merge in progress is
 * read as the file header explains.
 */
export function readCommitDiff(staged: boolean): Diff {
  const merge = automaticMerge();
  if (!merge) return readDiff('HEAD', staged);
  const { tree, settled } = settledTree(merge, staged);
  return withoutParentLines(readDiff(tree, staged), tree, settled);
}
