---
name: merge-ready
description: Check one pull request of typeshade before a merge, and merge it. Load this when you are the agent that merges a pull request (your own, or one of a session you orchestrate), and when a check of a pull request is red and you must decide whether it holds the merge.
---

# Merging a pull request

`CLAUDE.md` (Merging) says who may merge what. This skill is the procedure for the agent that merges.
Each step names the fact that it records. A step that did not run is reported as not run.

## Identify

1. Record the pull request number and the full commit of its head.
2. Record the reason that allows the merge: the item of "Approved in advance" that it meets, the owner's words with their date, or OD-17 when the merging agent orchestrates the work.
3. If the pull request holds what OD-14 leaves with the owner (a new name or construct, an open choice of meaning, a change of an entry, a deletion that cannot be undone), stop. Show the owner the pull request and wait.
4. If no reason holds, stop. Show the owner the pull request and wait.

## Read the checks of the current head

A head can carry the check runs of more than one workflow run. A push while a run is in progress cancels that run, and its job `typecheck + unit` then reports `failure` for the same head.

1. Read the check runs of the pull request.
2. For each required check, take the entry with the latest `started_at`: `typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)`, `user journeys (packed tarball, WebGPU)`.
3. `typecheck + unit` and `traceability (Doorstop)` must be `success`. If either is `skipped`, the run is that of a draft.
4. The two GPU gates are `success`, or `skipped` for a pull request of documents only or of `Move: comments`.
5. If a check is red, read the log of the failed job before anything else. Do not re-run first (`CLAUDE.md`, A test leaves the worker as it found it).
6. Read the review threads. None may be open.

## Check the tree that `main` will receive

The checks ran on the `main` of that time. Do this when `main` has moved since the run.

```sh
git fetch origin main
git merge-tree --write-tree origin/main <head>        # exit 0: no conflict
git worktree add --detach ../wt-merge origin/main
ln -sfn "$PWD/node_modules" ../wt-merge/node_modules
cd ../wt-merge
git merge --no-edit <head>
bun scripts/run-tests.ts scripts/file-size-policy.test.ts scripts/comment-policy.test.ts \
  scripts/test-groups.test.ts scripts/code-shape/layer-policy.test.ts src/bundle-ceiling-policy.test.ts
bun check -p tsconfig.json
bun scripts/run-tests.ts src/testing/issue-cases.test.ts   # when a file of src/ changed
bun scripts/run-tests.ts <the test files that the pull request adds or changes>
bun run gate:boundary                        # when a file of src/ changed
cd - && git worktree remove --force ../wt-merge
```

1. Run the block.
2. If a command fails, do not merge. Tell the session that owns the pull request, with the output.
3. If `issue-cases.test.ts` says that an issue gives the wanted result now, the pull request takes `main` and removes `now` from that file. Then its checks run again.

## Checks for one kind of pull request

- A range that declares `Move: pure` or `Move: comments`: run the checker of `main`, not that of the branch, over the whole range, and read "pure".
  `git worktree add --detach ../wt-main origin/main`, then in it: `bun run move:check --repo <your checkout> --base <merge base with origin/main> --head <head> --require`.
- A fix that makes the compiler follow an existing rule or an entry (`CLAUDE.md`, Merging; OD-14, change 2): record two independent reviews, with their authors, before the merge. The commits say `Change: none, <rule or entry>`.
- A pull request never edits `scripts/bundle-ceiling.json`. The one exception is the reset pull request of the orchestrating agent (`CLAUDE.md`, Merging, The bundle ceiling). Its numbers must equal what `bun run bake:bundle-ceiling` writes on that commit.
- A pull request that makes a bundle grow: `bun run gate:boundary` passes on the merged tree. It records no size. Read the table of the CI summary, and give a large growth in the merge report (`CLAUDE.md`, Merging, The bundle ceiling).
- A change of a rule, a surface section or a `Verifies:` marker: `python3 scripts/doorstop-check.py -C -e -F` prints no warning. Read `git status` after it, because the check stages files by itself.

## Merge

WARNING: a merge cannot be undone. Never push to `main`, and never force-push it.

1. Merge with the method `merge` and with the expected commit of the head, so that a later push stops the merge.
2. Record the merge commit.

## After the merge

1. When a file of `src/` changed, run `bun run gate:boundary` on the new `origin/main`.
2. Read the `ci` run of `main` for the merge commit when it has finished. A later push can replace it while it waits for its concurrency group: it shows `cancelled` with no job. Then read the first finished `ci` run of `main` whose commit contains the merge, and report which commit that was (Rule 13.4). When the run of the newest commit of `main` is cancelled, run it again. Report the run as not read until then.
3. Report to the owner: the pull request, the merge commit, the checks that ran with their results, and what did not run.
4. For a case of OD-14, add what the owner has not seen: one example before and after, the texts of each changed diagnostic before and after.
