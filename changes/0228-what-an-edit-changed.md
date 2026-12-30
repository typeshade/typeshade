---
id: '0228'
title: An author sees what an edit changed, with `typeshade explain --against`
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
    what: The page of the command gains the `--against` option of `typeshade explain`, in English and in Korean, with one report. Not searched. compiler-changes.md records 0228
  - repo: vscode-typeshade
    what: The skill's text on the command gains one line on `--against`. No editor feature is owed. Not searched. compiler-changes.md records 0228
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0228, `implemented`.                                                                                                                       |
| Date and attribution          | 2026-12-30, KST (authorship). Written by an agent session after the owner chose the work and answered its questions. This row is not an approval. |
| Applicability / Effectivity   | `src/cli/` and `src/compiler/explain/`, for every entry that `typeshade explain` reports. No release version is assigned.                         |
| Review baseline               | `main` at `1d1764b0`.                                                                                                                             |
| Prerequisites and supersedure | Change 0227 (`main` at `d78fda37` or later). It supersedes nothing.                                                                               |

## What changes

An author, or a coding agent, saves a report before an edit and compares after it:

```
npx typeshade explain --format json fbm.shade.ts > before.json
npx typeshade explain --against before.json fbm.shade.ts
```

Before this change, the second command does not exist. The reader runs `explain` two times and compares two long tables by eye.

### Example 1: fewer turns

`fbm` calls `noise` in a loop, and the edit changes `i < 6` to `i < 4`. The command prints only what changed:

```
fbm.shade.ts, against before.json

fs, @fragment, line 14

                                  WGSL before  after  change  GLSL before  after  change
  math calls in one run, at most          307    205    -33%          307    205    -33%
  arithmetic in one run, at most          314    212    -32%          314    212    -32%

  loops, WGSL, line  in    turns  at most in one run  math calls in one turn  arithmetic in one turn  in the text
  10                 fbm  6 -> 4            18 -> 12                      17                      17       1 loop

  functions, WGSL  line  at most in one run  math calls  arithmetic  characters
  hash                2            72 -> 48  216 -> 144    72 -> 48         104
  noise               3            18 -> 12    90 -> 60   126 -> 84         361
  fbm                 8                   3           0   111 -> 75         216

A smaller number is not a shorter time on a GPU: measure both versions there. The compiler can share or merge code, so the numbers of a function can move with no edit to it.
```

### Example 2: loops and functions that come and go

The edit puts a loop of 40 turns before a loop with an unknown number of turns, and it replaces `costly` by `cheap`. These are the tables of the loops and the functions:

```
  loops, WGSL, line  in      turns  at most in one run  math calls in one turn  arithmetic in one turn  in the text
  4, before          soft  unknown             unknown                       3                       4       1 loop
  6, after           soft       40                  40                       2                       6       1 loop
  7, after           soft  unknown             unknown                       1                       3       1 loop

  functions, WGSL  line  at most in one run   math calls   arithmetic  characters
  soft                4                   1      0 -> 40   2+ -> 203+  137 -> 235
  cheap               3     none -> unknown  none -> 41+  none -> 41+  none -> 26
  costly                    unknown -> none   3+ -> none   2+ -> none  28 -> none
```

### The rules of the comparison

1. **The input.** `--against` takes the file that `typeshade explain --format json` wrote, as UTF-8 with or without a byte order mark. The command stops with status 2 and one sentence when it cannot read the file, when the file is no such report, when the report has another `version`, or when it lacks a value that the comparison needs. The `>` of Windows PowerShell 5.1 writes UTF-16, so that case has a sentence of its own, with the remedy.
2. **Files.** A file is compared with the record of the same name. When the report and the run each hold exactly one file and the report holds no error, these two are compared whatever their names are, so two versions of a shader can stand side by side. The first line then names both. A file that is not compared has a line with its reason: the report does not hold it, it had an error in the report, it or a file that it imports has an error now, or only the report holds it.
3. **Entries and functions.** An entry is paired by its name, stage and file, and a function by its name and file. The file of an import is read from the directory of the compared file, so two copies in two directories match. The line of a function with no name is no part of its name. When several functions of one file have one name, those with equal numbers are paired first, and then the only one left with equal operations and characters. Two others are paired only when one is left on each side. A function that is only on one side has `none` on the other. An entry that is only on one side is named, without its numbers. A rename is one that is gone and one that is new: the command does not guess.
4. **Loops.** A loop belongs to the function that holds it. The compiler knows that function and how deep the loop is nested, and the report gains both. Inside one pair of functions, the command pairs loops of one depth in this order: those with all numbers and the form equal; those with equal turns, operations and form; the only one left with a known number of turns; the only one left with equal operations and form; the only one left. It does not pair the rest: each stands there with `before` or `after`.
5. **Numbers of an entry.** Each number that change 0227 shows for a target is compared for WGSL and for GLSL.
6. **The column `change`.** It is a percentage of the number before. A number with `+` counts a loop as one turn, so it gets no percentage. A small change is `-<0.1%`, never 0%. When only one side has the `+`, the column says `not comparable`. An unknown number and 0 before give an empty cell.
7. **Loops and functions.** The tables show WGSL, or GLSL when WGSL refuses the entry or did not change there. A line says when the loops or the functions of GLSL changed in another way, their characters left out, or did not change there. The functions stand in the order of the operations that they gained or lost, with `no source line known` last.
8. **A target that refuses an entry**, or that is not reported yet, gets a line in an entry that changed, with the state before and after. In the line of rule 9, the name of the entry carries `(GLSL not compared)`.
9. **Nothing changed.** The entries with no difference stand on one line: `no number of WGSL or GLSL changed: vs, fs`. That line does not say that the picture is the same.
10. **The last line** says that a smaller number is not a shorter time on a GPU, and that the numbers of a function can move with no edit to it (change 0227, Alternatives).
11. **The version of the compiler.** The JSON gains `typeshade`, the version of the command that wrote it. When the two differ, a line says that the compiler can be the cause of a change. Two commits of one version look the same to this rule.
12. **The status** stays the status of `explain`: 0, or 1 when a file has an error. A number that rose does not change it.
13. **What it does not take.** `--against` with `--format json` or with `--driver` stops with status 2. The two JSON files hold all numbers, and a program can compare them. The tool `explain` of the MCP server does not change.
14. **What it does not compare.** The numbers as written, the reason that a loop stays a loop, the reason of an `unknown`, the lines that call a function, the number of emitted or inlined copies of a function, what the texture reads include, the functions that no entry reaches, the kernels that a host calls, and the numbers of FXC. The documents say so.

Sections of `docs/language-design.md` and `docs/use-typeshade-surface.md` do not change.

## Why

The owner chose this step on 2026-12-29 (KST) after the speed of the command. A coding agent changes a shader, and then it must know what the change did. It now reads two reports. The report of the entry `setup` of the forest engine's `vis.shade.ts` stands among eight entries. With this change, an edit of one loop of `setup` prints the rows of `setup` and names the seven other entries on one line (measured with a prototype on 2026-12-29, UTC).

Alternatives that are not taken:

- **A Git commit as the baseline.** The command would have to check the old version again, with each file that it imports. It takes twice the time, and it does not work for a file outside a repository. The owner chose the saved report.
- **The names `--compare` and `--baseline`.** The owner chose `--against`.
- **A status that fails when a number rises.** A limit for CI is a proposal of its own.

## Owner's decisions

- OD-3: an author writes nothing new in a shader.
- OD-4: the owner saw the numbers of example 1 before and after in the conversation.
- OD-6: nothing is released, so the text can still change.
- OD-13: what is not compared, not read or refused has its line in the output or in rule 14.
- OD-14: `--against` is a new option. The owner answered the question of its name.

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: no language name, rule, diagnostic code or surface form is added. The command does all of the work.

## What it touches

- `src/compiler/explain/compare.ts` (new): the pairs of entries, functions and loops. `src/compiler/explain/text-compare.ts` (new): the text.
- `src/cli/explain/earlier-report.ts` (new): reads the file and refuses another one. `src/cli/explain/explain.ts`, `src/cli/run.ts` and `src/cli/parse-args.ts`: the option.
- `src/core/explain/runs.ts` and `src/compiler/explain/report.ts`: the function and the depth of a loop. `src/cli/explain/json.ts`: the version of the command.
- `src/cli/usage.ts` (new): the help text moves there from `src/cli/run.ts`, which is near its limit of 400 lines, and gains the option.
- `README.md`, `docs/dx.md`, the skill of `packages/mcp/`, `src/AGENTS.md` and `src/cli/AGENTS.md` where they list these files, `CHANGELOG.md`.

### Draft impact estimate

- **Tests.** (1) Both examples, as whole texts. (2) Each sentence of rule 1, with its status. (3) A second file, a renamed file, a file that is new and one that was not read. (4) An entry that is new, one that is gone, a target that is refused on one side. (5) A changed loop of GLSL alone. (6) A report compared with itself says that no number changed, for each example of the repository. (7) Two loops that changed places, nested loops, loops that cannot be paired, a loop after a nested function, two functions of one name, and a function with no name whose line moved. (8) A bound that became unknown, and a report of another version. (9) The options that `--against` does not take.
- **Compatibility.** No output of an existing command changes, except the help. The JSON gains three fields: `typeshade`, and `inFunction` and `depth` of a loop. A report of an earlier build lacks them, and `--against` refuses it with a sentence. No bundle for a browser holds this code (`src/cli/explain/boundary.test.ts`).
- **Time of the command.** One `explain` and the reading of one file.

### Questions for the owner

1. **The name of the option.** Answered: `--against`, 2026-12-30 (Approval and plan record).
2. **The baseline: a saved report or a Git commit.** Answered: the saved report of `--format json`, 2026-12-30.

### Independent review record

First review, 2026-12-30 (KST), of `84278142`, by an agent that did not write the proposal. It ran the prototype on cases of its own and found no reversed entry and no question for the owner. It would accept the text after findings 1 to 5. Dispositions:

| Finding                                                                                                                      | Disposition                                                                |
| ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1. Blocking. Two loops that changed places looked like two loops with other turns.                                           | Fixed: rule 4 pairs equal loops first, and pairs none when it cannot tell. |
| 2. Blocking. The last function that begins above a loop is not always its function.                                          | Fixed: the compiler gives the function and the depth.                      |
| 3. Blocking. Two functions of one name were paired by position.                                                              | Fixed: rule 3 has the file, and equal functions first.                     |
| 4. Blocking. `no number changed` was false for the numbers as written, and hid a refused target.                             | Fixed: the words of rule 9, the note of rule 8, and rule 14.               |
| 5. Blocking. A change of the compiler looked like a change of the edit.                                                      | Fixed: rule 11. Its limit is in the rule.                                  |
| 6. A function with no name was keyed by its line.                                                                            | Fixed: rule 3.                                                             |
| 7. The documented command can write UTF-16 in Windows PowerShell 5.1.                                                        | Fixed: rule 1. PowerShell itself did not run.                              |
| 8 and 9. Two files of other names, and files with errors, had no true line.                                                  | Fixed: rule 2.                                                             |
| 10 and 11. The limit of the numbers of a function, and the changes of GLSL, had no line.                                     | Fixed: rules 7 and 10.                                                     |
| 12. Rule 13 was not complete.                                                                                                | Fixed: rule 14.                                                            |
| 13. A bound that became unknown looked like a saving, one word for an entry of one side, and a last line with no comparison. | Fixed: rules 3 and 6. The last line stands only after a comparison.        |
| Prototype: a malformed report stopped the command with an exception.                                                         | Fixed: each value that the comparison reads is checked.                    |

Second review, 2026-12-30 (KST), of the text after these corrections and of the prototype at `c660bb45`, by the same agent. It would accept the text after four corrections, with no third full review. All ten findings are applied:

| Finding                                                                                    | Disposition                                          |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| 1. Blocking. Equal inner loops of two outer loops that changed places were paired by line. | Fixed: the first step of rule 4 has all numbers.     |
| 2. Blocking. Two functions of one name and one length were confused.                       | Fixed: rule 3 has all numbers.                       |
| 3. Blocking. Two unknown bounds were an equal number of turns.                             | Fixed: the order of rule 4, and only a known number. |
| 4. Blocking. A file that had an error was compared with another file.                      | Fixed: rule 2.                                       |
| 5. The line about GLSL did not see the form of a loop.                                     | Fixed, and rule 7 names what is left out.            |
| 6. A class with no name kept its line.                                                     | Fixed.                                               |
| 7. Loops were paired across functions of one name.                                         | Fixed: inside one pair of functions.                 |
| 8. A file with an error on both sides, or in an import, had no true line.                  | Fixed: rule 2.                                       |
| 9. The last step of rule 3 could be read in two ways.                                      | Fixed.                                               |
| 10. Example 1 and its test were two programs.                                              | Fixed: the test holds the program of the example.    |

Third review, 2026-12-30 (KST), of the implementation at `62c1820b`, by another agent that did not write it. It changed three points of the rules above before the merge of this text: the directory of an import (rule 3), the line about GLSL when it did not change (rule 7) and the smallest percentage (rule 6). A test for it showed that a loop with the same turns must come before a loop with the same operations (rule 4). The dispositions of its findings about the code stand in the pull request of the implementation.

### Approval and plan record

The owner approved the order "speed, then the comparison before and after, then the check that the result stayed the same" on 2026-12-29 (KST): "네". The agent then showed the numbers of example 1 in a shorter layout and asked the two questions above, with `--against` and the saved report as the recommendation. It said that it writes the proposal and implements it on that answer. The owner answered on 2026-12-30 (KST): "추천대로". The answer covers the merge of this proposal and of an implementation that adds no other name (OD-14, change 4).

The agent decided rules 2 to 14 after that, from a prototype on the two examples and on the forest engine. The layout above differs from the one that the owner saw: it has both targets, and it uses the columns of the existing report.

### Configuration and validation record

**Where each rule is.** Rules 1 and 11: `src/cli/explain/earlier-report.ts`. Rules 2 and 10: `src/cli/explain/comparison-text.ts`. Rules 3 and 4: `src/compiler/explain/compare.ts`, with the function and the depth of a loop from `src/core/explain/runs.ts`. Rules 5 to 9: `src/compiler/explain/text-compare.ts`. Rules 12 and 13: `src/cli/explain/explain.ts` and `src/cli/run.ts`. Rule 14: `README.md`.

**Tests**, on 2026-12-29 (UTC), with Bun 1.5.0 in a Linux container with 4 cores, before the commit of this record: the test files of `src/cli/`, `src/core/explain/`, `src/compiler/explain/`, `src/mcp/` and `packages/mcp/src/` (725 pass), and the policy tests with `src/api-surface.test.ts` (3407 pass). `src/cli/explain/against.test.ts` holds the rules, and `src/cli/explain/examples.test.ts` compares each example with itself. `bun run lint`, `bun run format:check`, `bun run docs:refs`, `bun run gate:boundary` and both type checks pass. The whole test suite did not run here. The pull request records its required checks.

**Deviations and observations.**

| Difference                                                                                                                                                                                                                                      | Disposition |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `src/cli/explain/comparison-text.ts` is a new file that "What it touches" does not name.                                                                                                                                                        | Closed      |
| A file outside the working directory has an absolute path and one inside has a relative path. When a shader and its import are on two sides of that line, their functions can be shown as gone and new after a change of the working directory. | Open        |
| Windows paths and PowerShell were read in the code, and did not run.                                                                                                                                                                            | Open        |

## What it owes downstream

- `typeshade.github.io`: the option on the page of the command, in English and in Korean. Pending.
- `vscode-typeshade`: the text of the skill. Pending.
