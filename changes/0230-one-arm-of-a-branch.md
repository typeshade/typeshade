---
id: '0230'
title: '`typeshade explain` counts one arm of a branch, and shows the cost by branch'
status: implemented
rules: []
surface: []
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The page of the command changes its sentence that every branch counts as taken, its reports and the version of the JSON, in English and in Korean. Not searched. compiler-changes.md records 0230
  - repo: vscode-typeshade
    what: The skill's text changes its sentence that every branch counts as taken. No editor feature is owed. Not searched. compiler-changes.md records 0230
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0230, `implemented`.                                                                                                                                                                                                                                                        |
| Date and attribution          | 2026-12-30, KST (authorship). Written by an agent session for point 5 of issue #3548, which the owner opened. This row is not an approval.                                                                                                                                         |
| Applicability / Effectivity   | The command `typeshade explain` and the tool `explain` of `@typeshade/mcp`. No shader output changes. No release version is assigned.                                                                                                                                              |
| Review baseline               | `main` at `45fbc495`. The prototype ran at that commit.                                                                                                                                                                                                                            |
| Prerequisites and supersedure | None. It amends change 0211 ("What each number means": turns, runs) and rules 3, 4, 6, 7, 8 and 12 of change 0227. Of rule 8, only the clause on a branch that a uniform turns off changes: such a branch counts when it is the larger arm. No score, no weight and no time stays. |
| Review and revision authority | Git records the revisions. The records below hold the review and the approval.                                                                                                                                                                                                     |

## What changes

The entry `fs` of issue #3548 has `sin` and `cos` in the `if`, and `exp` and `sqrt` in the `else`. One run makes 2 math calls. The report says 4 "in one run, at most", because it counts every branch as taken.

|        | `as written`, math calls in one run, at most | Arithmetic |
| ------ | -------------------------------------------- | ---------- |
| Before | 4                                            | 5          |
| After  | 2                                            | 3          |

The report after the change (excerpt). The numbers are **measured** with a prototype on 2026-12-30 (UTC) at `45fbc495`. The layout is a proposal.

```text
fs, @fragment, line 16

                                  as written  WGSL  GLSL
  math calls in one run, at most           2     4     4
  arithmetic in one run, at most           3     5     5
  WGSL and GLSL compute both arms: line 18

  one run, by branch   in   math calls  arithmetic
  line 18  if          fs            2           3
  line 20  else        fs            2           3
```

WGSL and GLSL keep 4. The compiler writes this small `if` as `select(…)` in WGSL and as `mix(…, bvec4(…))` in GLSL. Both compute the two arms in each run. The line below the numbers says so.

A larger file: `fsVoxel` of the forest engine's `mesh.shade.ts` goes from 255 to 198 math calls and from 984 to 704 in arithmetic, as written. Its first rows:

```text
  one run, by branch      in       math calls  arithmetic
  line 810  if            lightOf         131         531
  line 810  if not taken  lightOf         198         704
  line 809  if            lightOf         198         704
  line 809  if not taken  lightOf         111         442
  ...
  and 17 more branches, and the branches with no operation; --format json gives all
```

### Rules of the report

1. **One arm.** Each "at most in one run" is the largest number that one path through the code gives. Of `if` and `else`, of the cases of a `switch` and of the two sides of `?:`, one arm counts. What follows an early `return`, `break` or `continue` is the other arm. The texture reads of change 0211 count in this way already. `??` is a branch: its right side counts only in the arm where the left side is absent. A dispatch that the compiler writes, as for a call on a union, counts its largest arm and has no row. As in the texture reads, code after a `discard` counts, because a GPU can run it on.
2. **Each number has its own path.** Math calls, arithmetic, the runs of each function and the turns of each loop each take their own largest arm. So two numbers of one row can come from two paths.
3. **`&&` and `||`** count both sides, because one run can evaluate both. They have no rows.
4. **Two separate branches are both counted**, also when their conditions exclude each other, such as `if (n > 7)` and later `if (n <= 7)`. The compiler does not compare conditions. The number is then still above any real run. The help says so.
5. **As written and as emitted.** `as written` follows the source. A call of `select()` that the author wrote counts both values there. A target counts what its text computes. A `?:` of GLSL is one arm. `select` of WGSL and `mix` with a `bvec` compute both values, so both count. Where a target computes both arms of a branch, one line names the targets and the lines.
6. **A constant condition.** The source keeps both arms, and the larger one counts. A target counts what the compiler left. So a row can show an arm that the emitted shader does not hold.
7. **What a row is.** It is the cost of one whole run of the entry in which the branch is reached, and that arm is taken each time. The branches around it take the arm that leads to it. In a loop, or in a function that is called several times, the arm is taken in every turn and call that reaches the branch. Every other branch takes its larger arm.
8. **Which program.** The rows count the program as written, so they go with the column `as written`. Text of the compiler has no row.
9. **Which arms.** They are `if`, `else if`, `else`, `case`, `default`, `?` and `:`, and `present` and `absent` of `??`. An `if` with no `else` has a second row, `if not taken`, and a `switch` with no `default` has `no case taken`. So what follows an early `return` is the row `if not taken`. An `else if` chain is one branch, and a later arm holds the tests before it. Labels with one body are one `case`. The line is that of the word in the source. When two branches of one function start on one line, the row gives `line:column`.
10. **Which branches the text shows.** The 8 branches whose arms hold the most operations in one run, the two numbers of all their arms taken together. A branch whose arms hold no operation has no row in the text. The last line counts the others, and also the branches whose arms hold no operation. The JSON holds every branch. The tool of the MCP server shows the same 8: it has no JSON, and in `mesh.shade.ts` all rows are 846 lines.
11. **Unknown turns.** A loop with unknown turns still counts as one turn, with a `+`. The larger of `10+` and `20` is `20+`: the `+` stays when one of the arms has it. The runs and the turns stay `unknown` when one arm is unknown.
12. **A loop that leaves early.** Code before a `break` or a `return` counts once and not in each turn. One turn of a loop (rule 7 of change 0227) is the most that one path through the turn holds.
13. **A recursion.** The compiler cuts its functions into steps, and one run goes through several of them. So in that loop every arm counts, as today. `as written` stays `unknown`, and a line in place of the rows gives that reason.
14. **The sum of the functions.** The operations of the function rows and of `no source line known` no longer add up to the total. Each row is the most of its own function, and two functions can stand in two arms. The sum is never below the total. The characters still add up.
15. **JSON.** `version` becomes 2, because the numbers have another meaning. Each entry gains `writtenBranches`. It is `null` with a recursion. Each branch has `function` (an `id`), `file`, `line`, `column`, `kind` and `arms`. Each arm has `kind`, `line`, `column`, and `operations` in the shape of change 0227.
16. **`--against`** refuses a report of version 1 with the sentence of today: it names both versions and asks to write the report again. The author writes it from the source before the edit. The rows by branch are not compared, and the documents say so with rule 14 of change 0228.

The texture reads, the characters and the driver's numbers do not change. Sections of `docs/language-design.md` and `docs/use-typeshade-surface.md` do not change.

## Why

A shader with two large modes gets a number far from any run. The number then hides which mode costs. The header says "in one run", so an author reads it as one run.

**Prototype**, measured on 2026-12-30 (UTC), Bun 1.5.0, a Linux container with 4 cores, one run each. The forest engine is a local copy with no recorded commit. Counts are math calls and arithmetic, `before -> after`:

| Entry                              | As written                        | WGSL                              | Branches with operations |
| ---------------------------------- | --------------------------------- | --------------------------------- | ------------------------ |
| `post.shade.ts`, `blend`           | 232 -> 211, 1022 -> 994           | 223 -> 202, 917 -> 889            | 7                        |
| `mesh.shade.ts`, `fsVoxel`         | 255 -> 198, 984 -> 704            | 248 -> 194, 906 -> 682            | 25                       |
| `mesh.shade.ts`, `vsCluster`       | 90+ -> 44+, 643+ -> 319+          | 90+ -> 44+, 640+ -> 315+          | 8                        |
| `air.shade.ts`, `one`              | 245+ -> 146+, 678+ -> 478+        | 102 -> 86, 189 -> 162             | 11                       |
| `capsule-corp-namek-class`, `main` | 215262 -> 77758, 443933 -> 161376 | 214210 -> 77594, 408182 -> 148809 | 31                       |

- **The limit.** Of the 60 entries of `post`, `mesh` and `air`, 43 have at most 8 such branches, and the others have 11 to 40. In `fsVoxel` the arms of the eighth branch hold 10% of the total, and those of the twelfth 4%.
- **Time.** The new walks took 26 ms for `post`, 54 ms for `air`, 129 ms for `capsule-corp-namek-class` and 828 ms for the 30 entries of `mesh`. The whole report without the check takes 0.5, 0.9, 1.4 and 6.6 s today.
- **Correctness.** With every arm added, the prototype gives the counts of today for every entry above. A second program ran three small shaders with random arms, 60,000 runs for each number. No run was above the prototype's number, and the largest runs were equal to it or up to 2 below it.
- The prototype did not make the line "compute both arms", the names of the arms or the JSON.

Alternatives that are not taken:

- **The rows alone, with the old total.** The header stays wrong.
- **Count a `select` of a target as one arm.** The total of the example is then 2 in each column. It hides work that the emitted text asks for.
- **Rows for WGSL and for GLSL.** The compiler merges, folds and copies branches, so a row would have no line, or two.
- **Order the rows by the difference between the arms.** Two equal large modes, as in the issue, would stand last.
- **Read whether two conditions exclude each other.** It can follow for simple cases.

## Owner's decisions

- OD-3: an author writes nothing new in a shader.
- OD-4: the owner saw the numbers and the table of the example. See the approval record for what the owner did not see.
- OD-6: nothing is released, so the JSON can change its version.
- OD-13: a branch that is not shown, a target that computes both arms and a recursion have their line.
- OD-14: the owner answered the questions below.

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: no language name, rule, diagnostic code or surface form is added. The command does all of the work.

## What it touches

- `src/core/explain/operation-walk.ts` and `operation-counts.ts`: the walk follows the ways out of a block, as `flow.ts` does for the texture reads. `runs.ts`: the runs and the turns. A new file for the rows by branch.
- `src/core/explain/origins.ts`: which `select` the author wrote as a call. `isWrittenSelect` of `src/compiler/ts/sequence/ordered-select.ts` knows it, and the copies that the report makes lose it.
- `src/compiler/explain/`: the records, the text, and the lines of `else` and `case`, which the IR does not hold and the source file does.
- `src/cli/explain/json.ts` and `earlier-report.ts`: version 2.
- `src/cli/usage.ts`, `README.md`, `docs/dx.md`, `packages/mcp/`: the sentence that every branch counts as taken. `src/AGENTS.md`, `CHANGELOG.md`.

### Draft impact estimate

- **Tests.** (1) The example of the issue as a whole text. (2) One program for each of rules 1 to 14, with numbers counted by hand. (3) A test that runs programs with random arms: no run is above a number of the report. (4) A saved report of version 1 is refused. (5) No emitted byte of an example changes.
- **Compatibility.** Every number of a shader with branches can fall. A program that reads version 1 must read version 2.
- **Open risks.** An author can read a row as a time. Rule 8 of change 0227 stays: a GPU can run both arms for neighbouring pixels, and a driver can write a branch as a choice of two values. The help says both.
- **Duration.** Not estimated.

### Questions for the owner

1. **May the totals take the larger arm in place of the sum?** Answered: yes, 2026-12-30. It was recommended.
2. **May the report gain the rows by branch, each for one whole run?** Answered: yes, 2026-12-30. It was recommended.

### Independent review record

One review, 2026-12-30 (KST), of the draft at `45fbc495`, by an agent (Opus) that did not write the proposal. It ran programs of its own in Chromium on Linux, and nothing on Windows. It would accept the text after the blocking findings. All findings are applied:

| Finding                                                                                                 | Disposition                  |
| ------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 1. Blocking. The table and the open risks disagreed on rule 8 of change 0227, and rule 3 was not named. | Fixed: the document control. |
| 2. Blocking. `??` and a dispatch of the compiler had no rule.                                           | Fixed: rules 1 and 9.        |
| 3. Two branches on one line had one label.                                                              | Fixed: rules 9 and 15.       |
| 4. Branches with no operation were left out in silence.                                                 | Fixed: rule 10.              |

### Approval and plan record

On 2026-12-30 (KST) the agent showed the owner the numbers 4 and 2 and the table by branch, with a recommendation. The owner answered: "네". The answer covers the merge of this proposal and of an implementation that adds no other name (OD-14, change 4).

The owner saw one number before and one after. The prototype ran later and showed that WGSL and GLSL compute both arms of this example (rule 5). The owner has not seen the columns 4 and 4. The report on this proposal must show them.

### Configuration and validation record

**Where each rule is.** Rules 1 to 6 and 11 to 14: `src/core/explain/` (`flow.ts`, `path-walk.ts`, `flow-paths.ts`, `arm-paths.ts`, `written-cost.ts`, `run-counts.ts`, `target-text.ts`). Rules 7 to 10: `src/compiler/explain/` (`branches.ts`, `branch-rows.ts`, `text-branches.ts`). Rules 15 and 16: `src/cli/explain/json.ts`.

**Tests.** `one-arm.test.ts` and `branch-rows.test.ts` hold the rules with numbers counted by hand, `cost-by-branch.test.ts` the example of issue #3548 as a whole text, `no-run-above.test.ts` programs with random arms on the CPU, and `branch-labels.test.ts` that no two rows of a table have one label.

**Review of the implementation**, 2026-12-30 (UTC), by an agent (Opus) that did not write the code. It wrote a generator and a counter of its own. 699 programs with about 38,600 numbers gave no difference, and 678 programs gave none in the emitted text. The WGSL, the GLSL and the diagnostics of 172 files of `examples/` and the forest engine did not change. User time, before and after: 42.5 and 41.6 s for `mesh.shade.ts`, 21.5 and 20.4 s for `capsule-corp-namek-class`. It found rows that a reader could not tell apart, a mark of the compiler in the public module, and a missing test. All are fixed with tests.

**Deviations.**

- The front end changes, which "What it touches" does not list. `src/compiler/ts/sequence/written-branch.ts` marks which node a branch or a `select()` of the author became, and `if-convert` and `glsl-select.ts` keep the line. No emitted byte changes. Closed.
- `typeshade results` reads the same marks, so it now knows a `select()` that the author wrote in a method, and no longer lists its arms as not reached. Closed.
- Rule 9: a row gives `line:column` also when two arms of one branch, or two functions with one printed name, stand on one line. Closed.
- Rule 5: the line "compute both arms" is in the text and not in the JSON. Closed.
- Rule 15: `operations` of an arm is `null` when no run reaches the branch. Closed.
- `typeshade/emit` grows within its ceiling. Closed.

## What it owes downstream

- `typeshade.github.io`: the page of the command, in English and in Korean. Pending.
- `vscode-typeshade`: the text of the skill. Pending.
