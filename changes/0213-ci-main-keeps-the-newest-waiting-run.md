---
id: '0213'
title: CI on main keeps the run in progress and the newest waiting run
status: draft
rules:
  - '13.4'
surface: []
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream: []
---

<!-- doc-refs: skip-file — a draft proposal names files of an unmerged implementation -->

**Document control**

| Field                         | Record                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0213`, `status: draft`. `0212` is taken by open pull request #3031.                                                                 |
| Date and attribution          | Written 2026-12-23, UTC, by a coding agent for the orchestrating session.                                                                            |
| Applicability / Effectivity   | Rule 13.4, `ci.yml`, `package-smoke.yml`, `downstream.yml` and the texts that restate the old behaviour. No `src/` code of the compiler. No release. |
| Review baseline               | `origin/main` at `f3541ed4`.                                                                                                                         |
| Review and revision authority | The pull request of this file, not yet assigned. Git records revisions. The orchestrating session shows the owner the rule text before the merge.    |

## What changes

**Before.** Each push to `main` has a `concurrency` group of its own (`github.sha`), in the three
workflows. Each commit of `main` gets a full run, and no run is replaced (change `0147`).

**After.** All pushes to `main` of one workflow share one group, and `cancel-in-progress` stays
false for `main`. GitHub lets the run in progress finish. It keeps one waiting run, the newest, and
cancels an older waiting one. GitHub calls this the default, `queue: single`: "any existing
`pending` job or workflow in the same concurrency group will be canceled"
([Control workflow concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency),
read 2026-12-23).

The group of each of the three workflows is this expression, with the prefix it has today:

```yaml
concurrency:
  group: ci-${{ github.ref != 'refs/heads/main' && github.ref || github.event_name == 'push' && github.run_attempt == 1 && 'main' || github.run_id }}
  cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}
```

| Run                                     | Group                    | A later push to `main` can cancel it      |
| --------------------------------------- | ------------------------ | ----------------------------------------- |
| push to `main`, first attempt           | `ci-main`                | only while it waits                       |
| re-run of a run on `main`               | `ci-<run id>`, its own   | no                                        |
| manual dispatch on `main`, the schedule | `ci-<run id>`, its own   | no                                        |
| release (`publish.yml` calls `ci.yml`)  | `ci-refs/tags/<tag>`     | no                                        |
| pull request                            | `ci-refs/pull/<n>/merge` | no; a push to its branch still cancels it |
| dispatch on another branch              | `ci-refs/heads/<name>`   | no                                        |

In a called workflow the `github` context "is always associated with the caller workflow"
([Reusing workflow configurations](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations)).
So in the `ci.yml` that `publish.yml` calls, `github.event_name` is `release` or
`workflow_dispatch`, never `push`. The prefix is a literal and not `github.workflow`, which would
give the caller's name.

A re-run gets a group of its own. Without that, a re-run of an old run would take the waiting place
and cancel the newest commit's run.

Nothing that a pull request runs before a merge changes: not its group, its cancellation, its jobs
or their conditions.

**Rule 13.4, last line of the second paragraph.**

Before:

```text
Each skipped gate runs on `main` after the merge, and a run on `main` is never cancelled by a later push. A push to `main`, a manual dispatch and a release run every gate. A range that the checker refuses is an ordinary change.
```

After:

```text
Each skipped gate runs on `main` after the merge, in the run of that commit or of a later commit, which holds its change. A later push to `main` cancels no run in progress; it replaces only the run that waits (change `0213`). No push to `main` cancels a manual dispatch or a release. A run for a push to `main`, a manual dispatch or a release runs every gate. A range that the checker refuses is an ordinary change.
```

## What is lost

1. A commit of `main` can have no run of its own. Its run shows `cancelled`, with no job.
2. A red run names a range of merges, not one merge: the commits after the previous run that has a
   result, up to the commit of the red run.
3. A later commit holds the change of an earlier one, but it can also change it again. A fault that a
   later merge removes or hides before the next run is never reported.
4. GitHub orders a group by the time each run started to wait, and says that "ordering is not
   guaranteed" (the same page). Two pushes within seconds can leave the older commit waiting and
   cancel the newer one. The newer commit is then tested only by the next push or by a re-run.

**How to find the first red merge.**

1. Find the newest run of the workflow on `main` before the red one that has a result and is green.
2. List the merges between the two: `git log --first-parent --oneline <green>..<red>`.
3. Run the failing check locally on those commits, by bisection.
4. When the check runs only in CI, re-run the cancelled run of a commit. It runs in its own group.

## Why

On 2026-12-23 the runs of `main` filled the queue. The orchestrating session counted 90 waiting
jobs; 45 of them tested commits of `main` that a later merge had passed. About 6 jobs ran at a
time, and pull requests waited behind them. These counts are the orchestrating session's
observation; this proposal did not measure them again.

The orchestrating session asked the owner whether to keep on `main` only the newest check: one run
in progress and the newest waiting one. The owner answered "네" (yes), on 2026-12-23. The question
did not name Rule 13.4 or change `0147`, which both say that a run on `main` is never cancelled by
a later push. So the rule text goes to the owner before the merge.

Alternatives:

- **Keep one group for each commit (today).** Each commit has its result. The queue stays as above.
- **`cancel-in-progress: true` on `main`.** It saves more, but under frequent merges no run finishes,
  and a skipped gate can stay unreported without limit. Rejected.
- **`queue: max`.** It keeps up to 100 waiting runs and cancels none, so it saves nothing.
- **Skip jobs on `main` by path.** It saves less, and it needs a second selection to maintain.

## Owner's decisions

The proposal rests on no entry of `docs/owner-decisions.md` about CI. OD-4 applies to the handling:
the owner sees the rule before and after. It reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no name, rule, diagnostic code or surface form. It changes which
CI runs on `main` are kept.

## What it touches

- `rules: [13.4]`: the last line of the second paragraph, above, and its item
  `reqs/rules/RULE-1304.md`.
- `.github/workflows/ci.yml`, `package-smoke.yml`, `downstream.yml`: the `group` expression, and the
  header of `ci.yml`.
- `AGENTS.md`, `.github/AGENTS.md`, `docs/structure-refactoring-plan.md` section 9.1,
  `docs/structure-slice-playbook.md`: the text that says a run on `main` is never cancelled, or
  that each merge commit has a run.
- `.claude/skills/merge-ready/SKILL.md`, After the merge: what to read when the run of the merge
  commit was replaced.
- `scripts/workflow-concurrency.test.ts` (new): evaluates the two expressions of each workflow for
  each kind of run in the table above. It fails when a pull request, a dispatch, the schedule, a
  re-run or a release shares the group of `main`.
- Change `0147` stays as it is, the record of its date.

### Draft impact estimate

Three lines of workflow, the texts above and one test. No effect on an author, a host or a
downstream repository. The saving depends on how close merges are; it is not estimated.

### Independent review record

Not yet done.

### Approval and plan record

This record does not yet apply. Acceptance needs the decision on this pull request.

### Configuration and validation record

This record does not yet apply. Delivery needs the implementing commit, the new test, and one
observation on `main` of a waiting run that a later push replaced.

## What it owes downstream

Nothing.
