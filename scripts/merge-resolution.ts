// The diff a merge commit is judged by. A merge is judged against the automatic merge of its two
// parents, so what the second parent brings in is not charged to the branch's change. A conflicted
// file is in that merge with its conflict markers. A resolution is charged only with what the
// resolver wrote beyond both parents:
//
//   1. In each conflicted file, each conflict region is rewritten before the diff. The marker lines
//      go. The ancestor section of a diff3 region goes. A line of either side stays when the
//      resolution has that line. When the resolution keeps no line of a region whose two sides both
//      have lines, the lines of the first side stay, so that the deletion is a change.
//   2. Only the lines of the diff that fall inside a rewritten region, or in the blank lines next to
//      one, are forgiven, by position. An
//      added line is forgiven when it is blank or either parent has that line in that file. A
//      removed line is forgiven when it is blank or the resolution still has that line (a side
//      kept in the other order).
//
// A line outside a conflict region stays charged whatever it says, and so does a line of new text.
// Limits: a region of which the resolver keeps nothing, where one side is empty, reads as taking
// the empty side. A line moved between rules inside one region is not charged. A conflicted file
// whose name Git quotes, and a modify/delete conflict that the resolver settles by the deletion,
// are read as before. Needs `git merge-tree --write-tree` (Git 2.38). An octopus merge keeps the
// strict reading: judged against HEAD.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readDiff, type Diff } from './doc-impact.js';

const OID = /^[0-9a-f]{40,64}$/;

function run(args: string[], options: { input?: string; env?: NodeJS.ProcessEnv } = {}): string {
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

interface Settled {
  readonly text: string;
  /** 1-based, inclusive line ranges of the rewritten regions; `end < start` for an empty one. */
  readonly regions: readonly (readonly [number, number])[];
}

/** One conflicted file as the resolver left it, for the rewrite of rule 1 above. */
export function settleConflicts(marked: string, resolution: string): Settled {
  const kept = new Set(resolution.split('\n'));
  const out: string[] = [];
  const regions: [number, number][] = [];
  let mode: 'outside' | 'ours' | 'ancestor' | 'theirs' = 'outside';
  let sides: [string[], string[]] = [[], []];
  const close = (): void => {
    const [ours, theirs] = sides;
    let lines = [...ours, ...theirs].filter((line) => kept.has(line));
    if (!lines.some((line) => line.trim() !== '') && ours.length && theirs.length) lines = ours;
    regions.push([out.length + 1, out.length + lines.length]);
    out.push(...lines);
  };
  for (const line of marked.split('\n')) {
    if (mode === 'outside') {
      if (/^<{7,}( |\r?$)/.test(line)) {
        mode = 'ours';
        sides = [[], []];
      } else out.push(line);
    } else if (mode === 'ours' && /^\|{7,}( |\r?$)/.test(line)) mode = 'ancestor';
    else if (mode !== 'theirs' && /^={7,}\r?$/.test(line)) mode = 'theirs';
    else if (/^>{7,}( |\r?$)/.test(line)) {
      close();
      mode = 'outside';
    } else if (mode === 'ours') sides[0].push(line);
    else if (mode === 'theirs') sides[1].push(line);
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

const blank = (line: string): boolean => line.trim() === '';

function withoutParentLines(
  diff: Diff,
  tree: string,
  merge: AutomaticMerge,
  settled: ReadonlyMap<string, Settled>,
): Diff {
  const touched = new Map(diff.touched);
  const removedAt = new Map(diff.removedAt);
  const removedLines = new Map(diff.removedLines);
  for (const [file, { text, regions: settledRegions }] of settled) {
    const base = text.split('\n');
    const regions = settledRegions.map(([from, to]): [number, number] => {
      let start = from;
      let end = to;
      while (start > 1 && blank(base[start - 2]!)) start--;
      while (end < base.length && blank(base[end]!)) end++;
      return [start, end];
    });
    const resolved = new Set((resolutionOf(file, diff.staged) ?? '').split('\n'));
    const parents = new Set(
      merge.parents.flatMap((parent) => (tryRun(['show', `${parent}:${file}`]) ?? '').split('\n')),
    );
    const removedInside = (n: number): boolean =>
      regions.some(([from, to]) => n >= from && n <= to);
    const addedInside = (after: number): boolean =>
      regions.some(([from, to]) => after >= from - 1 && after <= to);
    const added = new Set<number>();
    const gone = new Set<number>();
    const goneText: string[] = [];
    const cached = diff.staged ? ['--cached'] : [];
    let oldAt = 0;
    let newAt = 0;
    for (const row of run(['diff', '-U0', ...cached, tree, '--', file]).split('\n')) {
      const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,\d+)? @@/.exec(row);
      if (hunk) {
        oldAt = Number(hunk[1]) + (hunk[2] === '0' ? 1 : 0);
        newAt = Number(hunk[3]);
      } else if (/^\+(?!\+\+ )/.test(row) || row === '+') {
        const line = row.slice(1);
        const forgiven = addedInside(oldAt - 1) && (blank(line) || parents.has(line));
        if (!forgiven) added.add(newAt);
        newAt++;
      } else if (row.startsWith('-') && !row.startsWith('--- ')) {
        const line = row.slice(1);
        const forgiven = removedInside(oldAt) && (blank(line) || resolved.has(line));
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
  return withoutParentLines(readDiff(tree, staged), tree, merge, settled);
}
