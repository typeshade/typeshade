# The slice playbook for a session that works alone

A session that splits oversized files of `src/` follows this playbook from the first file to the
last merge. Its opening prompt names its files. The plan is `docs/structure-refactoring-plan.md`;
the rules are `CLAUDE.md`. Where this playbook and `CLAUDE.md` differ, `CLAUDE.md` holds.

This session is one of several that run in parallel on the structure refactoring. It is "fire and forget": nobody watches it. The owner said on 2026-11-24, in the orchestrating session (session_017fz53SGjwDwHVKa9RHKiEm): "맡긴 작업은 스스로 종결될 수 있게 해주시고. 발사 후 망각 같은 개념으로" and "남은 작업들도 그렇게 진행하면 병렬 효율성이 최고로 높아질 것 같은데". So you carry each file from start to merged, you merge what the rules below let you merge, you stop cleanly, and you ask the owner nothing unless a rule below says to stop.

## Your files

The opening prompt of the session lists them. Do them one at a time, smallest first. Other sessions own every other oversized file: do not touch a file of `scripts/file-size-baseline.json` that is not in your list.

## Goal for each file

`CLAUDE.md`, File size: a file of `src/` that is not a test has at most 400 lines, and a test file is outside the limit; 200 lines is a goal, not a limit; a file holds one responsibility — one class per file with the types and helpers only it uses, a type that several files use in a types file of the module, functions grouped by responsibility. Split the file into `<dir>/<name>/<part>.ts`, each part named for what it holds (never `part-1`). The original path stays and re-exports what it exported, so no importer changes. Do not cut one class or one function to reach a number, and say in the pull request which parts stay above 200 and why.

## Local first, few pull requests

- Do the three steps of every file locally, one worktree for each file. Verify there. Push your
  branches so that no work stays only in the container: a push without a pull request runs no CI,
  and a draft pull request runs no CI gate.
- Open few pull requests. One pull request carries one step for all your files: first the tests
  of step A, then the comment removals of step B, then the moves of step C. A range that declares
  `Move: comments` or `Move: pure` may span many files, and the checker judges the whole range.
  Start step B's branch from `main` after step A is merged, and step C's after step B is merged,
  so that each `Move:` range holds nothing but its own kind.
- Keep a pull request a draft until its batch is complete and the local checks pass. Then mark it
  ready for review: CI runs once.
- Before a batch is marked ready, an agent that did not write it reviews every file of it against
  this playbook: each removed comment and the test that holds it, the shape and the name of each
  new file, the checker's verdict. On 2026-11-24 a first pass of a similar task had a quarter of
  its results weak or wrong, and a review of a sample missed most of them: review all, not a sample.
- If one file of a batch fails its review or a check, take that file out of the batch and go on.

Rate of pull requests (decided by the orchestrating session on 2026-11-25; the measurement of 2026-11-25 in section Measurements of draft proposal 0152, pull request #1681; the proposal is a draft and not accepted):

1. One pull request carries at least three slices, and more when they are ready.
2. Never put a `Move: pure` range, a `Move: comments` range and an ordinary change in one pull request. Batch within the kind.
3. Keep one ready pull request for each session. Keep the next one a draft until the one before it has merged.
4. Merge at most once in 90 minutes for each session.
5. Mark a pull request ready once. After that, push only to fix a check that is red for the change, or to resolve a real conflict.

Reason: one merge costs about 128 runner minutes, and the account runs 20 jobs at a time. More than about nine merges an hour make the queue grow. Three and a half merges an hour keep it short.

## The three steps, one pull request for each step, in this order

Before step A — the shape report (it changes no file).

1. Run `bun run shape --file <file>`. The tool is `scripts/code-shape.ts`; it only reports (decision D16 of `docs/structure-refactoring-plan.md`, section 9.1).
2. Read signals 3 (HOME), 4 (COHESION) and 5 (OWNERSHIP) for the file.
3. Write the cut plan from these three signals into the body of the pull request.
4. Name in the plan each cut line that signal 4 gives, and the declarations that signal 5 names.
5. Read signals 1 (LAYER) and 2 (BREADTH) too. They name a file in the wrong place and a file with too many imports. Signal 2 points to signal 4 for the cut.
6. Treat a finding as evidence with a pointed remedy. It is not a verdict.

Step A — tests for the invariants the comments state (an ordinary pull request).

1. `bun run comments:remove <file> --dry-run` lists the banned comments and marks the "invariant candidates".
2. Read every comment the removal would delete, candidates included. A comment that states behaviour (an order, a rounding rule, a refusal, a unit, "never", "always", "must") states an invariant. For each, find the test that would fail if the behaviour changed. If none does, add a small behavioural test next to the module's tests (at most 400 lines per test file, aim for 200; no comments; a test file that names a `TS8xxx` code must also read the language service — `src/both-halves-policy.test.ts`; if the test is about something an author writes, use `bothTake`/`bothRefuse` of `src/testing/both-halves.ts`). Prove each new test bites: mutate the source, see it fail, restore the source.
3. A comment that states what no test, name or assert can hold (where a method comes from, what a target or a specification forces) stays: rewrite it to begin with `Why:` in this step (the policy spares it; `Why:` comments may take at most 1% of the lines of `src/`).
4. This pull request changes tests (and `Why:` comment text) only. Commit trailer: `Change: none, tests of existing behaviour; no export, rule, diagnostic or example changes`. If no test was missing and no `Why:` was needed, skip the pull request and say so in step B's body with the list of comment → test that holds it.

Step B — remove the banned comments (`Move: comments`).

1. `bun run comments:remove <file>` (without `--keep-invariants`, now that step A is merged), then `bun run bake:comment-baseline` and `bun run bake:file-size-baseline`.
2. One commit; its message has the lines `Change: none, comment removal without behaviour change` and `Move: comments`; the pull request title starts with `Move:`.

Step C — move the declarations (`Move: pure`).

1. Plan first: list the top-level units (`bun run move:check --clean-report --json`, or the TypeScript AST), group them by the shape rule above, order the moves so that what others depend on moves first.
2. Move ONLY with `bun run move:declarations --from <file> --to <new file> --move <A,B,...> [--closure] [--dry-run] [--bake]`. Run `--dry-run` first. Never retype, rename or edit a body. If the tool refuses, read the reason and change the grouping (two declarations that need each other move together); never work around a refusal by hand. A group the tool cannot move stays in the original file: say so. Two classes that name each other, even in a type position only, are a cycle to the tool. To separate them, give one of them a narrow type of what it uses of the other, in an ordinary pull request between two `Move:` pull requests (tests first, then the change, with every body edit listed in the pull request), and move the classes after it.
   A cut that adds a line to a file at its exact baseline is part of such a pull request. Examples: a cycle cut that adds a parameter, and an `export` that Prettier re-wraps. Do this:
   1. Make one ordinary pull request. It holds the cut and its tool-made moves.
   2. Give no commit a `Move:` line. Do not begin the title with "Move:".
   3. List in the body the changed lines of each ordinary commit.
   4. List in the body, for each move commit, the output of `bun run move:check --base <commit>~1 --head <commit> --require`.
   5. Run every gate.
   6. Have the orchestrating session run the checker of `main` on each move commit and merge the pull request.

   Reason: `scripts/file-size-policy.test.ts` holds each file of the baseline to its exact size. CI checks the whole range as soon as one commit declares `Move: pure`.

3. One commit per moved group, each with `Change: none, declarations move between files without behaviour change` and `Move: pure`; after each, `bun run move:check --base HEAD~1 --head HEAD --require` prints "pure". The pull request title starts with `Move:`.
4. A declaration that signal 5 (OWNERSHIP) names gets no file of its own. It stays where it is.
   1. Add it to the list "Design problems found" in the body of the pull request.
   2. Give for each entry the signal, the file, the line and the remedy that the signal points to.
   3. Leave the fix to an internal cleanup that gives the rule to its owner (the item of `CLAUDE.md`, Merging, for a pull request that gives a rule of the code to its owner inside `src/`; pull request #1677 adds it).
5. A file that signal 4 (COHESION) reports as one component under a giant declaration is "needs a design change".
   1. Report it in the pull request under that name.
   2. Do not cut it in step C to reach a number. `CLAUDE.md`, File size: "Do not split a responsibility only to reach the number".
6. A part with one importer goes into "Design problems found". Add one line on why it is a concept of its own.
7. A file that one function fills is reported. Do not cut it.
8. Never re-key a `KNOWN` edge of `scripts/code-shape/layer-policy.test.ts`. Do one of two things:
   1. Remove the violation. Move the contract type down to `src/core/`.
   2. Leave the edge for S1.
9. A `Move:` range may change nothing else: no test, no document sentence, no other file. If `src/AGENTS.md` or another document describes the file's inside and is now inexact, fix it in a later documentation-only pull request (`Change: none, documentation only`).

## Lessons of series S1

Each rule names the pull request that showed it.

- Module state that moves with its users lives in a `const` holder. A top-level `let` makes a file unclean for `scripts/move-declarations.ts` (#1693).
- Known tool gap: `scripts/move-declarations.ts` does not follow the path keys of the `INTERNAL` list of `src/api-doc-coverage.test.ts`. After a move, run `src/api-doc-coverage.test.ts` and `src/common-modules.test.ts`. A merged-tree check before a merge includes them (#1694).
- One non-move line in a range means that no commit carries `Move:` and the title has no "Move:". The merging session checks each tool-made move commit against its parent with the checker of `main` (#1694, #1698).
- The bake commands refuse a path with no entry. When a file moves, re-key its entry by hand with the same number. Say so in the body (#1699, #1700).
- Push, then wait until the push is visible on the pull request, then mark it ready. A ready event that races a push can leave only the run of the draft. Its required checks are `skipped`, and `skipped` is not green (#1698).
- A move can change a path that a Doorstop item names, in a `path:` link or in an Enforced-by sentence. The commit hook then refuses the commit until a person reviews the item. A child session may not record stamps. The orchestrating session makes such a move itself. Or the child commits first the part that no item names (#1723, #1725).
- After a move or a split, run `src/core/spec-conformance/` and the capability-coverage tests. A coverage row cites a symbol by file. A moved symbol leaves the row stale (#1727).

## Lessons of milestones M1 and M2

Each rule names the pull request that showed it.

- A test that builds a `LoweringScope` uses `createLoweringScope`. `new LoweringScope()` has no dispatch and throws when `lower` is read (#1773).
- Comment removal can remove the text "Rule N.M" that the external reference of a Doorstop item looks for in a test file. After each removal run `python3 scripts/doorstop-check.py -C -e -F`. Add the allowed marker `// Verifies: Rule N.M` where it is needed. A marker line must not push a file over its size baseline (#1746).
- A file that `src/core/coverage/` cites by line blocks comment removal: `remove-comments` refuses it. Change the citations to symbol anchors first (`bun run bake:capability-coverage`) (#1761).
- The move tool refuses a declaration that carries banned comments. A new row in `scripts/comment-baseline.json` is a rise even when the sum stays the same. Remove the comments first, with tests for the invariants they state. Then move (#1763).
- A file listed in `sideEffects` of `package.json` (for example `src/core/ir/builder.ts`) is not split by an internal cleanup. Changing that list is visible to a host (#1753).
- Measure the bundle on the item merged with the newest integration branch, not on an older base. In #1745 the rise of 20 bytes appeared only on the merged tree (#1745).

## Before every push

- Check the open pull requests for your file (`mcp__github__list_pull_requests`, then the files of any that might touch it). If another open pull request edits the file, skip to your next file and come back later; if it is still open when everything else is done, stop and list it.
- For a pull request that declares `Move:`, run the purity check over the whole range as CI does: `bun run move:check --base origin/main --require`. Do not run it on one commit only.
- `bun run precommit --message-file <file>` for each commit; if it lists review items, read each location and add a truthful `Docs-Impact:` line. Never write that line without reading.
- `bunx tsc --noEmit -p tsconfig.json`, `bunx tsc -p tsconfig.tests.json --noEmit`, `bun run lint`, `bun run format:check`, `bun run docs:refs`. `tsconfig.json` does not include the test files. `bun run build` runs the second command, so a type error in a test fails every job that builds; #1584 was red for that on 2026-11-24.
- `bun run gate:boundary` before step C is pushed. A split of a file that a bundle contains can raise the gzip size of that bundle (`docs/structure-refactoring-plan.md`, decision D14). If the check prints FAIL for a budget, follow "The bundle budget" below.
- Tests: let the shell expand the glob and name files, not directories — `bun scripts/run-tests.ts src/*.test.ts <the test files of your directory> src/core/spec-conformance/*.test.ts`. A quoted glob such as `'src/*-policy.test.ts'` is an error: the name is not in the inventory of `scripts/test-inventory.ts`. Three root test files fail in this container on a clean `main` and pass in CI: `scripts/affected-tests.test.ts`, `scripts/doc-test-selection.test.ts`, and `scripts/publish-manifest.test.ts` when there is no build output. Any other failure is yours.
- Traps that broke CI before: in no tracked `.ts` file, fixtures included, write a literal traceability marker (the word Verifies or Implements, a colon, then "Rule N.M" — build such a string from parts) unless you mean to register it; a relative import specifier that climbs out of the package; a non-existent repository-looking path with an extension. A file that a rule of `docs/language-design.md` names in its "Enforced by" line must contain the text `Rule N.M` (`src/reqs.test.ts`); when the moves will leave only re-exports in it, step A puts the marker `// Implements: Rule N.M` in place of one of its comment lines, so the file does not grow. An evidence citation in `src/core/coverage/**` is a symbol anchor (`path#Symbol`), never `path:line`; if a moved declaration is cited there, the anchor follows it only through a re-export — run `bun run bake:capability-coverage` and, if it reports a defect, stop that move (a `Move:` range may not edit the coverage rows) and report.
- Never raise a number in `scripts/comment-baseline.json` or `scripts/file-size-baseline.json`. Never skip, disable or weaken a test. Never push to `main`.

## The bundle budget

A `Move:` range may not change `scripts/bundle-budget.json`. The rise that a `Move: pure` range causes goes in a pull request of its own, before the moves. That pull request sets each exceeded number to the measured number, and no more. Each new number stays at or under its ceiling in `scripts/bundle-ceiling.json`. The `CHANGELOG.md` entry gives the bytes (`CLAUDE.md`, Merging). The orchestrating session measures the rise and merges that pull request. One agent then measures, and one pull request at a time changes the file.

If a number would pass its ceiling, stop and report to the orchestrating session. The owner decides, or the rise waits for the reset at the end of the milestone. A pull request never raises a ceiling.

Do this when `bun run gate:boundary` prints FAIL for a budget at the head of step C:

1. Run the same command on `origin/main`. If it fails there, stop and report: your range is not the cause.
2. Push the branch of step C, and open its pull request as a draft.
3. Send the orchestrating session the pull request, its head commit and the FAIL lines.
4. Go on with your next file.
5. When the orchestrating session answers that the budget is merged, merge `origin/main` into the branch.
6. Run the checks of "Before every push" again.
7. Mark the pull request of step C ready for review, and merge it as this playbook says.

The orchestrating session is the one that the opening prompt names. If the session has none, report the same facts in the final status.

## Batches, milestone branches and milestones

The owner decided on 2026-12-01 how the structure refactoring merges. The owner's words: "러너는 병합 목록을 모아서 한번에 하는걸로" (CI runs once for a collected list of merges) and "깃 브렌치 전략 사용해주시고, 마일스톤으로 잡아줘요" (use a git branch strategy and organise the work as milestones).
The plan of the milestones is in `docs/structure-refactoring-plan.md`, section 6.7.
This section is a procedure for the orchestrating session. A child session follows steps 2 and 3 only.
For an item whose pull request has the base `refactor/mN`, this section holds where "Merging" below differs.

1. Keep `main` as the baseline. Each milestone N has one integration branch, `refactor/mN`. The orchestrating session makes it from `main` when the milestone starts.
2. Give each item of work a branch of its own (the branch of a child session). Open a DRAFT pull request for it whose base is `refactor/mN`. A draft runs only `change scope`.
3. Do not merge an item yourself. A child session reports the pull request and its head, and stops.
4. Read the diff of the item in the orchestrating session.
5. Run the local checks on `refactor/mN` merged with the item.
6. Merge the item into `refactor/mN` with a merge commit. Use no squash, no rebase and no force push.
7. Record the Doorstop stamps in the orchestrating session, on `refactor/mN`.
8. When 3 to 6 items are in, merge `origin/main` into `refactor/mN`.
9. Run the merged-tree checks on the result.
10. Open one pull request from `refactor/mN` to `main`, ready for review. CI runs once on it.
11. List in its body every item with its pull request, its kind of advance approval (`CLAUDE.md`, Merging) and its checks.
12. Put an item that needs the owner in a batch of its own, or leave it out until the owner decides.
13. Assign the batch pull request to its GitHub milestone. The milestones 1 to 7 ("Refactor M1" to "Refactor M7") exist.

Rules for the batch pull request:

- A batch range carries no `Move:` line, because it holds merge commits and non-move commits.
- Before the batch merges, the merging session checks each tool-made move commit against its parent with the checker of `main`. This is the lesson of series S1 (#1694, #1698).
- Measure the bundle numbers on the batch tree.
- Merge the batch only when the rules of "Merging" in `CLAUDE.md` hold for it.

When the batch CI fails:

1. Find the item with `git bisect` over the item merges of `refactor/mN`.
2. Revert the merge of that item on `refactor/mN`. A revert is a new commit, never a force push.
3. Send the item back to its session.
4. Push `refactor/mN` and wait for CI once more.

After the batch merges:

1. Merge `main` into `refactor/mN`.
2. Start the next batch.
3. At the end of the milestone, leave the branch as it is. Deleting branches is the owner's work.

## Merging — you close your own work

- A `Move: comments` or `Move: pure` pull request is approved in advance (`CLAUDE.md`, Merging). Before the merge, run the checker of `main` on the range and read "pure": `git worktree add --detach /tmp/mainwt origin/main && ln -s "$PWD/node_modules" /tmp/mainwt/node_modules && (cd /tmp/mainwt && bun run move:check --repo <your checkout> --base origin/main --head <your branch> --require); git worktree remove --force /tmp/mainwt`. Merge (method `merge`) only when every required check is green on the current head (`typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)`, `user journeys (packed tarball, WebGPU)`; a skipped GPU gate counts as passed — change 0147 skips the two GPU gates for `Move: comments`; `typecheck + unit` and `traceability (Doorstop)` must show `success`, because `skipped` on those two means the checks of the draft) and there is no conflict. A red check is fixed, never bypassed.
- A step A pull request (tests and `Why:` text only) and a documentation-only pull request: merge when every required check is green, under the owner's words quoted above. Record those words, as relayed by the orchestrating session with the date, in the pull request body.
- After each merge, have a Haiku sub-agent read the workflow runs on `main` for the merge commit (the gates a `Move:` pull request skipped run there). A later push can replace the run while it waits for its concurrency group: it shows `cancelled` with no job. Then read the first finished run on `main` whose commit contains your merge, and report which commit that was (Rule 13.4, change `0213`). When the run of the newest commit of `main` is cancelled, run it again.
- A red run on `main` names a range of merges. To find the first red one: take the newest green run of the same workflow before it, list `git log --first-parent --oneline <green>..<red>`, and run the failing check locally on those commits by bisection. For a check that does not run locally (a Windows or macOS smoke), re-run the cancelled run of a commit, within 30 days.
- If the failure comes from your change, fix forward at once in a new pull request; if you cannot within one attempt, revert your merge with a pull request and report.
- Conflicts: other sessions merge slices all day, and all of them edit the two baseline files. When your branch conflicts, merge `origin/main` into it (no rebase of pushed commits, no force-push), re-run the two bake commands rather than resolving a baseline by hand, re-run the checks, and for a `Move:` range re-run the checker of `main` (a merge commit in the range is fine if the checker still reads "pure"; if it does not, open a fresh branch from `main` and replay the moves with the tool).

## Stop and report instead of acting when

- the file turns out not to be clean (the checker says so), or a split needs a behaviour change, an export change, a rule, a diagnostic, an example, or an edit of `docs/owner-decisions.md`, `CLAUDE.md`, a workflow or the checker;
- a comment states an invariant that you cannot hold with a test, an assert or a `Why:` comment;
- `bun scripts/changes.ts --base origin/main` says a rule or surface is touched.
  Stop work on that file only, write what you found in your final status, and go on with the next file.

## Ways of working

- Sub-agents: at most six at a time; Sonnet for tests and moves, Haiku for reading CI logs and check runs; stop each when its report is in; check its key facts yourself before you commit. A workflow of agents is a good fit when the session offers one: one agent slices a file, a second reviews it, a third fixes what the review found.
- Do not sleep or poll for CI: subscribe to your pull request and end the turn; the event wakes you. While one pull request waits, start the next step that does not depend on it (step A of the next file).
- When all your files are done or stopped: unsubscribe from your pull requests, leave no scheduled check-in and no running process, and write one final status in Korean: per file, the pull requests merged with their `main` commits, lines before and after, the parts above 200 lines and why, anything stopped and why, and rows or notes you found wrong on the way (do not fix those). Then stop.
