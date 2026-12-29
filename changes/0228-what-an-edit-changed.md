---
id: '0228'
title: An author sees what an edit changed, with `typeshade explain --against`
status: draft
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
| Identity and status           | Change 0228, `draft`.                                                                                                                             |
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

A smaller number is not a shorter time on a GPU. Measure the time of the two shaders there.
```

### Example 2: loops and functions that come and go

The edit replaces a loop with an unknown number of turns by two loops, and `costly` by `cheap`. These are the tables of the loops and the functions:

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

1. **The input.** `--against` takes the file that `typeshade explain --format json` wrote. The command stops with status 2 and one sentence when it cannot read the file, when the file is no such report, when the report has another `version`, or when it lacks a number that the comparison needs.
2. **Files.** A file is compared with the record of the same name. When the report and the run each hold exactly one file, these two are compared whatever their names are, so two versions of a shader can stand side by side. A file with no earlier record gets a line that says so. A file of the report that this run did not read is named too.
3. **Entries and functions.** They are paired by their name, and an entry by its stage too. Several of one name are paired in the order of their lines. A name that is only on one side is shown as `none` there. The line of a function is the line after the edit. A rename is one function that is gone and one that is new: the command does not guess.
4. **Loops.** A loop has no name. It belongs to the last function that begins at or above its line. The loops of one function are paired in the order of their lines, only when their number did not change and no two are on one line. Otherwise the table shows each loop of that function with `before` or `after` and pairs none.
5. **Numbers of an entry.** Each number that change 0227 shows for a target is compared for WGSL and for GLSL. The count as written is not shown, because the count of a target is nearer to what runs.
6. **The percentage.** It is the change of the number, from the number before. A number with `+` counts a loop as one turn, so it gets no percentage. The same holds for `unknown` and for 0 before.
7. **Loops and functions.** The tables show WGSL. They show GLSL when WGSL refuses the entry, or when only GLSL changed there. The functions stand in the order of the operations that they gained or lost.
8. **A target that refuses an entry** on one side or on both gets a line that says which side.
9. **Nothing changed.** The entries with no difference are named on one line: `no number changed: vs, fs`. That line does not say that the picture is the same.
10. **The last line** says that a smaller number is not a shorter time on a GPU.
11. **The status** stays the status of `explain`: 0, or 1 when a file has an error. A number that rose does not change it.
12. **What it does not take.** `--against` with `--format json` or with `--driver` stops with status 2. The two JSON files hold all numbers, and a program can compare them. The tool `explain` of the MCP server does not change.
13. **What it does not compare.** The reason that a loop stays a loop, the reason of an `unknown`, the lines that call a function and the numbers of FXC.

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
- OD-13: what is not compared, not read or refused has its line in the output or in rule 13.
- OD-14: `--against` is a new option. The owner answered the question of its name.

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: no language name, rule, diagnostic code or surface form is added. The command does all of the work.

## What it touches

- `src/compiler/explain/compare.ts` (new): the pairs of entries, functions and loops. `src/compiler/explain/text-compare.ts` (new): the text.
- `src/cli/explain/earlier-report.ts` (new): reads the file and refuses another one. `src/cli/explain/explain.ts`, `src/cli/run.ts` and `src/cli/parse-args.ts`: the option.
- `src/cli/usage.ts` (new): the help text moves there from `src/cli/run.ts`, which is near its limit of 400 lines, and gains the option.
- `README.md`, `docs/dx.md`, the skill of `packages/mcp/`, `src/AGENTS.md` and `src/cli/AGENTS.md` where they list these files, `CHANGELOG.md`.

### Draft impact estimate

- **Tests.** (1) Both examples, as whole texts. (2) Each sentence of rule 1, with its status. (3) A second file, a renamed file, a file that is new and one that was not read. (4) An entry that is new, one that is gone, a target that is refused on one side. (5) A changed loop of GLSL alone. (6) A report compared with itself says that no number changed, for each example of the repository. (7) The options that `--against` does not take.
- **Compatibility.** No output of an existing command changes, except the help. The JSON does not change. No bundle for a browser holds this code (`src/cli/explain/boundary.test.ts`).
- **Time of the command.** One `explain` and the reading of one file.

### Questions for the owner

1. **The name of the option.** Answered: `--against`, 2026-12-30 (Approval and plan record).
2. **The baseline: a saved report or a Git commit.** Answered: the saved report of `--format json`, 2026-12-30.

### Independent review record

Not yet run.

### Approval and plan record

The owner approved the order "speed, then the comparison before and after, then the check that the result stayed the same" on 2026-12-29 (KST): "네". The agent then showed the numbers of example 1 in a shorter layout and asked the two questions above, with `--against` and the saved report as the recommendation. It said that it writes the proposal and implements it on that answer. The owner answered on 2026-12-30 (KST): "추천대로". The answer covers the merge of this proposal and of an implementation that adds no other name (OD-14, change 4).

The agent decided rules 2 to 13 after that, from a prototype on the two examples and on the forest engine. The layout above differs from the one that the owner saw: it has both targets, and it uses the columns of the existing report.

## What it owes downstream

- `typeshade.github.io`: the option on the page of the command, in English and in Korean. Pending.
- `vscode-typeshade`: the text of the skill. Pending.
