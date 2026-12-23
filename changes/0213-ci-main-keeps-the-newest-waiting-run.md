---
id: '0213'
title: CI on main keeps the run in progress and the newest waiting run
status: accepted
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

<!-- doc-refs: skip-file — this proposal names files of an unmerged implementation -->

**Document control**

| Field                         | Record                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0213`, `status: accepted`. `0212` is taken by pull request #3035.                                                                   |
| Date and attribution          | Written 2026-12-23, UTC, by a coding agent for the orchestrating session.                                                                            |
| Applicability / Effectivity   | Rule 13.4, `ci.yml`, `package-smoke.yml`, `downstream.yml` and the texts that restate the old behaviour. No `src/` code of the compiler. No release. |
| Review baseline               | `origin/main` at `f3541ed4`.                                                                                                                         |
| Review and revision authority | Pull request #3043. Git records revisions. The owner saw the rule text before the merge (approval record).                                           |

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
| push to `main`, first attempt           | `ci-main`                | only while it waits for the group         |
| re-run of a run on `main`               | `ci-<run id>`, its own   | no                                        |
| manual dispatch on `main`, the schedule | `ci-<run id>`, its own   | no                                        |
| release (`publish.yml` calls `ci.yml`)  | `ci-refs/tags/<tag>`     | no                                        |
| dry run of `publish.yml` on `main`      | `ci-<run id>`, its own   | no                                        |
| pull request                            | `ci-refs/pull/<n>/merge` | no; a push to its branch still cancels it |
| dispatch on another branch              | `ci-refs/heads/<name>`   | no                                        |

In a called workflow the `github` context "is always associated with the caller workflow"
([Reusing workflow configurations](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations)).
So in the `ci.yml` that `publish.yml` calls, `github.event_name` is `release` or
`workflow_dispatch`, never `push`. The prefix is a literal and not `github.workflow`, which would
give the caller's name.

A re-run gets a group of its own. Without that, a re-run of an old run would take the waiting place
and cancel the newest commit's run. Two points here are inferences, which no GitHub page that was
read states: a run cancelled while it waited can be re-run, and GitHub evaluates `concurrency` again
for the new attempt. A manual dispatch cannot replace a re-run: it runs a branch or a tag, not a
commit.

Nothing that a pull request runs before a merge changes: not its group, its cancellation, its jobs
or their conditions.

**Rule 13.4, second paragraph.** Two places change.

The end of its first line, before and after:

```text
a push to `main` and a release run every gate (change `0055`).
```

```text
a run for a push to `main` or for a release runs every gate of its workflow (change `0055`).
```

Its last line, before:

```text
Each skipped gate runs on `main` after the merge, and a run on `main` is never cancelled by a later push. A push to `main`, a manual dispatch and a release run every gate. A range that the checker refuses is an ordinary change.
```

After:

```text
Each skipped gate runs on `main` after the merge, in the run of that commit or of a later commit. A push to `main` cancels no run that is in progress. It replaces only a run that waits for its concurrency group (change `0213`). When the run of the newest commit of `main` is cancelled, the merging agent runs it again. No push to `main` cancels a manual dispatch or a release. A run for a push to `main`, a manual dispatch or a release runs every gate of its workflow. A range that the checker refuses is an ordinary change.
```

The newest commit of `main` can be left without a result: the order of loss 4, or a manual
cancellation. For `downstream.yml`, whose push has a path filter, the next push may not start it, and
only the Monday schedule would. So the rule gives the merging agent the duty to run it again.

## What is lost

1. A commit of `main` can have no run of its own. Its run shows `cancelled`, with no job.
2. A red run names a range of merges, not one merge: the commits after the previous green run, up to
   the commit of the red run. A workflow that is often red gives long ranges, and one red can hide a
   second fault.
3. A later commit can change what an earlier one changed. A fault that a later merge removes or hides
   before the next run is never reported.
4. GitHub orders a group by the time each run started to wait, and says that "ordering is not
   guaranteed" (the same page). Two pushes within seconds can leave the older commit waiting and
   cancel the newer one.
5. The result of the newest commit can wait for one whole earlier run. A run that holds the group is
   not replaced, also when its jobs still wait for a runner.

**How to find the first red merge.**

1. Find the newest green run of the workflow on `main` before the red one.
2. List the merges between the two: `git log --first-parent --oneline <green>..<red>`.
3. Run the failing check locally on those commits, by bisection.
4. When the check does not run locally (a Windows or macOS smoke), re-run the cancelled run of a
   commit, within GitHub's limit of 30 days.

## Why

On 2026-12-23 the runs of `main` filled the queue. The orchestrating session counted 90 waiting
jobs; 45 of them tested commits of `main` that a later merge had passed. About 6 jobs ran at a
time, and pull requests waited behind them. These counts are the orchestrating session's
observation; this proposal did not measure them again.

The orchestrating session asked the owner whether to keep on `main` only the newest check: one run
in progress and the newest waiting one. The owner answered "네" (yes), on 2026-12-23. The question is
given here as the orchestrating session reported it, not word for word. It did not name Rule 13.4 or
change `0147`, which both say that a run on `main` is never cancelled by a later push. The rule was
therefore shown to the owner afterwards, before acceptance (approval record).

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

- `rules: [13.4]`: the two places of the second paragraph, above, and its item
  `reqs/rules/RULE-1304.md`.
- `.github/workflows/ci.yml`, `package-smoke.yml`, `downstream.yml`: the `group` expression, and the
  header of `ci.yml`. `ci.yml` is in `CONTROL_FILES` of `scripts/doc-test-selection.ts`, so the edit
  invalidates each audit of a document reader.
- `AGENTS.md`, `.github/AGENTS.md`, `docs/structure-refactoring-plan.md` section 9.1,
  `docs/structure-slice-playbook.md`: the text that says a run on `main` is never cancelled, or
  that each merge commit has a run or that a push runs every job.
- `.claude/skills/merge-ready/SKILL.md`, After the merge: what to read when the run of the merge
  commit was replaced.
- `scripts/workflow-concurrency.test.ts` (new): evaluates the concurrency block of each workflow for
  each kind of run in the table above. It fails when a pull request, a dispatch, the schedule, a
  re-run or a release shares the group of `main`.
- Change `0147` stays as it is, the record of its date.

### Draft impact estimate

Three lines of workflow, the texts above and one test. The merging agent gains one duty and a red run
of `main` can need a bisection. No effect on an author, a host or a downstream repository. The saving
depends on how close merges are; it is not estimated.

### Independent review record

An agent that did not write the proposal (Opus, read-only) reviewed revision `6a8bc7a7` on
2026-12-23. It found no error in the group expression.

| Finding                                                                             | Answer                                                                                    |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| M1. The first line of the paragraph would contradict the new last line.             | Fixed: both places change.                                                                |
| M2. The sentence promised a later run that order or a manual cancellation can deny. | Fixed: the merging agent runs a cancelled newest run again.                               |
| M3. "The run that waits" could mean a wait for a runner.                            | Fixed: "waits for its concurrency group", and loss 5.                                     |
| M4. The re-run behaviour was stated as fact.                                        | Fixed: labelled as inference, with a check in the validation record. Not yet observed.    |
| m1. "Every gate" is false for one workflow.                                         | Fixed: "of its workflow".                                                                 |
| m2. The dry run of `publish.yml` on `main` was missing.                             | Fixed: a row and a test case.                                                             |
| m3. The bisection text was loose.                                                   | Fixed.                                                                                    |
| m4. Texts that the list missed.                                                     | Fixed in the implementation. What the README badge shows after a cancellation is unknown. |
| m5. The owner's question is paraphrased.                                            | Kept: the exact words are not in this session's record; said so in "Why".                 |
| m6. The benefit is not estimated.                                                   | Kept: an estimate needs run durations over a period; the counts of "Why" are the basis.   |

### Approval and plan record

- Decision. The orchestrating session showed the owner the last line of Rule 13.4 before and after,
  the new duty of the merging agent and the losses. It asked whether to accept `0213`, merge it, and
  merge #3045 after its checks. The owner answered on 2026-12-23: "계속 진행해주세요" (English: please
  continue). The orchestrating session relayed the question and the answer to the author. The merge
  of pull request #3043 with `status: accepted` is the agreement.
- Not reported as shown. The change at the end of the first line of the same paragraph (finding M1).
  It says the same as the last line: a run runs the gates, and a push can be left without a run.
- Approved revision and scope. The revision of this file that #3043 merges. The scope is Rule 13.4
  and the texts of "What it touches".
- Responsibilities and milestones. The implementation is #3045, merged by the orchestrating session.
  No schedule is agreed.

### Configuration and validation record

This record does not yet apply. Delivery needs the implementing commit, the new test, and two
observations on `main`: a waiting run that a later push replaced, and a re-run of that run while
another run holds `ci-main`. The test evaluates the expression; it cannot show what GitHub does.

## What it owes downstream

Nothing.
