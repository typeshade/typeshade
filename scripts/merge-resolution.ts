// The diff a merge commit is judged by. A merge is judged against the automatic merge of its two
// parents, so what the second parent brings in is not charged to the branch's change. A conflicted
// file is in that merge with its conflict markers. A resolution is charged only with what the
// resolver wrote beyond both parents:
//
//   1. In each conflicted file, each conflict region is rewritten before the diff. The marker lines
//      go. The ancestor section of a diff3 region goes. A line of either side stays when the
//      resolution has that line, so a side the resolver dropped is no removal.
//   2. A line the resolution adds to a conflicted file is no change when it is blank or when
//      either parent has that line in that file. A line it removes from the rewritten file is no
//      change when it is blank or when the resolution still has that line (a side kept in the
//      other order).
//
// A line outside a conflict region, and a line of new text, stay charged. Needs `git merge-tree
// --write-tree` (Git 2.38). An octopus merge keeps the strict reading: judged against HEAD.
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

/** One conflicted file as the resolver left it, for the rewrite of rule 1 above. */
export function settleConflicts(marked: string, resolution: string): string {
  const kept = new Set(resolution.split('\n'));
  const out: string[] = [];
  let mode: 'outside' | 'ours' | 'ancestor' | 'theirs' = 'outside';
  for (const line of marked.split('\n')) {
    if (mode === 'outside') {
      if (/^<{7,}( |$)/.test(line)) mode = 'ours';
      else out.push(line);
    } else if (mode === 'ours' && /^\|{7,}( |$)/.test(line)) mode = 'ancestor';
    else if (mode !== 'theirs' && /^={7,}$/.test(line)) mode = 'theirs';
    else if (/^>{7,}( |$)/.test(line)) mode = 'outside';
    else if (mode !== 'ancestor' && kept.has(line)) out.push(line);
  }
  return out.join('\n');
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
): { tree: string; settled: Map<string, string> } {
  const settled = new Map<string, string>();
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-merge-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index') };
    run(['read-tree', merge.tree], { env });
    for (const path of merge.conflicted) {
      const marked = tryRun(['show', `${merge.tree}:${path}`]);
      const resolution = resolutionOf(path, staged);
      const entry = tryRun(['ls-tree', merge.tree, '--', path])?.split('\t')[0]?.split(' ');
      if (marked === null || resolution === null || !entry) continue;
      const text = settleConflicts(marked, resolution);
      const blob = run(['hash-object', '-w', '--stdin'], { input: text }).trim();
      run(['update-index', '--add', '--cacheinfo', `${entry[0]},${blob},${path}`], { env });
      settled.set(path, text);
    }
    return { tree: settled.size ? run(['write-tree'], { env }).trim() : merge.tree, settled };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function withoutParentLines(
  diff: Diff,
  merge: AutomaticMerge,
  settled: ReadonlyMap<string, string>,
): Diff {
  const touched = new Map(diff.touched);
  const removedAt = new Map(diff.removedAt);
  const removedLines = new Map(diff.removedLines);
  for (const [file, base] of settled) {
    const resolution = (resolutionOf(file, diff.staged) ?? '').split('\n');
    const resolved = new Set(resolution);
    const parents = new Set(
      merge.parents.flatMap((parent) => (tryRun(['show', `${parent}:${file}`]) ?? '').split('\n')),
    );
    const blank = (line: string): boolean => line.trim() === '';
    const added = touched.get(file);
    if (added)
      touched.set(
        file,
        new Set(
          [...added].filter(
            (n) => !blank(resolution[n - 1] ?? '') && !parents.has(resolution[n - 1]!),
          ),
        ),
      );
    const gone = removedAt.get(file);
    if (gone) {
      const lines = base.split('\n');
      removedAt.set(
        file,
        new Set(
          [...gone].filter((n) => !blank(lines[n - 1] ?? '') && !resolved.has(lines[n - 1]!)),
        ),
      );
    }
    const text = removedLines.get(file);
    if (text)
      removedLines.set(
        file,
        text.filter((l) => !blank(l) && !resolved.has(l)),
      );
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
  return withoutParentLines(readDiff(tree, staged), merge, settled);
}
