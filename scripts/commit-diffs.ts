// The diffs the pending commit is judged by. A commit that is not a merge is judged by one diff,
// the index against HEAD. A two-parent merge (`MERGE_HEAD` exists) is judged by two: the index
// against HEAD, and the index against MERGE_HEAD. `checkCommit` reports a finding only when both
// diffs give it (`scripts/doc-impact.ts`).
//
// Why: text taken whole from one parent equals that parent, so one of the two diffs does not show
// it, and it is never charged, in any conflict style and for any path. Text that the resolver wrote
// and neither parent has differs from both parents and is charged wherever it lies. A change that
// both parents made to the same rule, section or export is charged, and the branch's `Change:`
// declares it. The limit is inherent: a resolution that returns a section to one parent's state
// is a choice, not new text, and is not charged. An octopus merge has no second diff and is judged
// against HEAD alone. A merge with no merge base needs nothing more: both diffs are plain tree
// diffs.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readDiff, type Diff } from './doc-impact.js';

export interface CommitDiffs {
  readonly diff: Diff;
  /** The index against MERGE_HEAD, for a merge of two parents. */
  readonly other?: Diff;
}

export function readCommitDiffs(staged: boolean): CommitDiffs {
  const diff = readDiff('HEAD', staged);
  const gitDir = execFileSync('git', ['rev-parse', '--absolute-git-dir'], {
    encoding: 'utf8',
  }).trim();
  const mergeHead = join(gitDir, 'MERGE_HEAD');
  if (!existsSync(mergeHead)) return { diff };
  const heads = readFileSync(mergeHead, 'utf8').split('\n').filter(Boolean);
  if (heads.length !== 1) return { diff };
  return { diff, other: readDiff(heads[0]!, staged) };
}
