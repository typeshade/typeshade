// The diff the pending commit is judged by. A commit that is not a merge is judged by the index
// against HEAD. A merge of two parents (`MERGE_HEAD` has one line) is judged like an ordinary
// commit, by one diff, against a synthetic base tree S that holds no conflict marker. S is the
// staged result with the resolver's own lines taken out and the lines that both sides kept put
// back (`scripts/settle-lines.ts`). All the checks run once on diff(S, index).
//
// Construction. `git merge-tree --write-tree -X ours` and `-X theirs` give two trees, To and Tt.
// Neither holds a marker for a content conflict. A path with the same entry in both is taken by S.
// A path that differs is a conflicted file:
//
//   1. A text file present in the index: S holds the base that `settledLines` gives for
//      (To's file, Tt's file, the index file).
//   2. Any other path (binary, deleted in the index, absent on one side, a modify/delete conflict):
//      S takes the entry of the first of To, Tt, HEAD and MERGE_HEAD that the index equals, and
//      To's entry when the index equals none.
//
// What it charges: text in a conflicted hunk that neither side has, and any edit outside the
// conflicted hunks. What it does not charge: taking ours, theirs or both in a conflict, dropping
// the lines of a conflicted hunk that differ between the sides, and a file that the resolver
// deletes when a parent deleted it. An octopus merge, and every commit that is not a merge, are
// judged against HEAD alone. Histories with no merge base are merged as unrelated histories
// (`--allow-unrelated-histories`), so a file added on both sides is a conflicted file. A Git that
// lacks `merge-tree --write-tree` (before 2.38) judges a merge against HEAD alone.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readDiff, type Diff } from './doc-impact.js';
import { settledLines } from './settle-lines.js';

const OID = /^[0-9a-f]{40,64}$/;

function run(args: string[], options: { input?: string; env?: NodeJS.ProcessEnv } = {}): string {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 256 << 20,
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

interface Entry {
  readonly mode: string;
  readonly oid: string;
}

const entryAt = (tree: string, path: string): Entry | null => {
  const row = tryRun(['ls-tree', '-z', tree, '--', path])?.split('\0')[0];
  const m = row ? /^(\d+) \w+ ([0-9a-f]+)\t/.exec(row) : null;
  return m ? { mode: m[1]!, oid: m[2]! } : null;
};

const sameEntry = (a: Entry | null, b: Entry | null): boolean => a?.oid === b?.oid;

interface Merged {
  readonly tree: string;
  readonly conflicted: readonly string[];
}

function mergedWith(strategy: 'ours' | 'theirs', head: string): Merged | null {
  let out: string;
  try {
    out = run([
      'merge-tree',
      '--write-tree',
      '-z',
      '--name-only',
      '--no-messages',
      '--allow-unrelated-histories',
      '-X',
      strategy,
      'HEAD',
      head,
    ]);
  } catch (error) {
    out = String((error as { stdout?: string }).stdout ?? '');
  }
  const [tree, ...rest] = out.split('\0');
  if (!tree || !OID.test(tree)) return null;
  const end = rest.indexOf('');
  return { tree, conflicted: (end < 0 ? rest : rest.slice(0, end)).filter(Boolean) };
}

interface Resolution {
  readonly entry: Entry | null | 'unmerged';
  readonly text: () => string;
}

function resolutionOf(path: string, staged: boolean): Resolution {
  if (staged) {
    const rows = (tryRun(['ls-files', '-s', '-z', '--', path]) ?? '').split('\0').filter(Boolean);
    const parsed = rows.map((row) => /^(\d+) ([0-9a-f]+) (\d)\t/.exec(row));
    const stage0 = parsed.find((m) => m?.[3] === '0');
    if (!stage0) return { entry: rows.length ? 'unmerged' : null, text: () => '' };
    return {
      entry: { mode: stage0[1]!, oid: stage0[2]! },
      text: () => run(['cat-file', 'blob', stage0[2]!]),
    };
  }
  const top = run(['rev-parse', '--show-toplevel']).trim();
  const file = join(top, path);
  if (!existsSync(file)) return { entry: null, text: () => '' };
  return {
    entry: { mode: '100644', oid: run(['hash-object', '--', file]).trim() },
    text: () => readFileSync(file, 'utf8'),
  };
}

const isText = (...texts: string[]): boolean => texts.every((t) => !t.includes('\0'));

const REGULAR = /^100(644|755)$/;

function settledText(own: string, theirs: string, result: string): string {
  const lines = (text: string): string[] => {
    const parts = text.split('\n');
    if (text.endsWith('\n')) parts.pop();
    return parts;
  };
  const body = settledLines(lines(own), lines(theirs), lines(result)).join('\n');
  return result.endsWith('\n') || result === '' ? `${body}${body ? '\n' : ''}` : body;
}

function syntheticBase(staged: boolean): string | null {
  const gitDir = run(['rev-parse', '--absolute-git-dir']).trim();
  const mergeHead = join(gitDir, 'MERGE_HEAD');
  if (!existsSync(mergeHead)) return null;
  const heads = readFileSync(mergeHead, 'utf8').split('\n').filter(Boolean);
  if (heads.length !== 1) return null;
  const head = heads[0]!;
  const ours = mergedWith('ours', head);
  const theirs = mergedWith('theirs', head);
  if (!ours || !theirs) return null;
  const differing = run([
    'diff-tree',
    '-r',
    '-z',
    '--no-renames',
    '--name-only',
    ours.tree,
    theirs.tree,
  ])
    .split('\0')
    .filter(Boolean);
  const paths = [...new Set([...differing, ...ours.conflicted, ...theirs.conflicted])];
  const changes: { path: string; entry: Entry | null }[] = [];
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-base-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index') };
    for (const path of paths) {
      const toE = entryAt(ours.tree, path);
      const ttE = entryAt(theirs.tree, path);
      const result = resolutionOf(path, staged);
      const resultEntry = result.entry;
      if (resultEntry === 'unmerged') continue;
      const ownText = toE && REGULAR.test(toE.mode) ? run(['cat-file', 'blob', toE.oid]) : null;
      const theirsText = ttE && REGULAR.test(ttE.mode) ? run(['cat-file', 'blob', ttE.oid]) : null;
      const resultText = resultEntry ? result.text() : null;
      if (
        toE &&
        ttE &&
        !sameEntry(toE, ttE) &&
        ownText !== null &&
        theirsText !== null &&
        resultText !== null &&
        isText(ownText, theirsText, resultText)
      ) {
        const blob = run(['hash-object', '-w', '--stdin'], {
          input: settledText(ownText, theirsText, resultText),
        }).trim();
        changes.push({ path, entry: { mode: toE.mode, oid: blob } });
        continue;
      }
      const candidates = [toE, ttE, entryAt('HEAD', path), entryAt(head, path)];
      const found = candidates.findIndex((c) => sameEntry(c, resultEntry));
      const chosen = found < 0 ? toE : candidates[found]!;
      if (!sameEntry(chosen, toE) || chosen?.mode !== toE?.mode)
        changes.push({ path, entry: chosen });
    }
    if (!changes.length) return ours.tree;
    run(['read-tree', ours.tree], { env });
    for (const { path, entry } of changes) {
      if (entry)
        run(['update-index', '--add', '--cacheinfo', `${entry.mode},${entry.oid},${path}`], {
          env,
        });
      else run(['update-index', '--force-remove', '--', path], { env });
    }
    return run(['write-tree'], { env }).trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function readCommitDiff(staged: boolean): Diff {
  return readDiff(syntheticBase(staged) ?? 'HEAD', staged);
}
