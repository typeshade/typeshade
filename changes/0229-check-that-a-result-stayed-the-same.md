---
id: '0229'
title: An author checks that an edit kept the results, with `typeshade results`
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
    what: The page of the command gains `typeshade results`, in English and in Korean, with one report. Not searched. compiler-changes.md records 0229
  - repo: vscode-typeshade
    what: The skill's text gains one step, to save the results before an edit and to compare after it. No editor feature is owed. Not searched. compiler-changes.md records 0229
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0229, `implemented`.                                                                                                 |
| Date and attribution          | 2026-12-30, KST (authorship). Written by an agent session after the owner chose the work. This row is not an approval.      |
| Applicability / Effectivity   | The command `typeshade`, for every function of a `"use typeshade"` file that a CPU can run. No release version is assigned. |
| Review baseline               | `main` at `05583efb`.                                                                                                       |
| Prerequisites and supersedure | Change 0228 (`main` at `05583efb` or later), whose workflow it follows. It supersedes nothing.                              |

## What changes

An author, or a coding agent, saves the results of a file before an edit and compares after it:

```
npx typeshade results --format json post.shade.ts > before.json
npx typeshade results --against before.json post.shade.ts
```

Before this change, no command does this. `typeshade explain --against` says that an edit made a shader cheaper, and it cannot say that the picture stayed the same.

The command runs each function of the file on the CPU, at `f32`, with trial inputs. The second command uses the same inputs and names each function whose result differs.

The three examples below are real files or edits, measured with a prototype on 2026-12-30 (UTC). The words of the output are a proposal.

### Example 1: an edit that keeps every result

In the forest engine's `post.shade.ts`, `max(max(c.r, c.g), c.b)` becomes `max(c.r, max(c.g, c.b))`:

```
post.shade.ts, against before.json

39 functions, 64 runs each
  22  the same
  17  the same, with stand-ins for textures or derivatives:
      historyAt, leftBy, blend, gather, copy, meter, ...

  not checked, because no run came here
  post.shade.ts:211, 214, 217, 220, 224, 225, 231, 234, 247, 250, 252  blend
  post.shade.ts:306                                                    adapt

The runs use trial inputs on the CPU. Equal results are no proof that every result is equal. A difference can come from an input that the application never gives.
```

### Example 2: a mistake

In the same file, one `c.b` of `toYCoCg` becomes `c.g`:

```
post.shade.ts, against before.json

39 functions, 64 runs each
  21  the same
  17  the same, with stand-ins for textures or derivatives
   1  differs

  function  where             runs that differ  largest difference
  toYCoCg   post.shade.ts:85          60 of 64                 73%

  toYCoCg, the run with the largest difference
    c       vec3(-0.352438, -0.699502, 0.405008)
    before  vec3(-0.336608, -0.378723, -0.362894)
    after   vec3(-0.612736, -0.378723, -0.362894)
```

The other lines of example 1 follow here too.

### Example 3: only the rounding differs

In `noise.shade.ts`, which `mesh.shade.ts` imports, `f * f * (3. - 2. * f)` becomes `(3. - 2. * f) * f * f`:

```
mesh.shade.ts, against before.json

153 functions, 64 runs each: 2 differ

  function      where              runs that differ  largest difference
  valueNoise    noise.shade.ts:16          18 of 64            0.00003%
  eased (vec2)  noise.shade.ts:7           30 of 64            0.00001%
```

### Inputs of the author's own

Trial inputs reach most of a file and seldom look like a frame. An author can give inputs that do:

```
npx typeshade results --inputs post.inputs.json --format json post.shade.ts > before.json
```

```json
{
  "bindings": { "post": { "size": [1920, 1080, 0.00052, 0.00093] } },
  "invocations": { "blend": [{ "position": [100.5, 50.5, 0, 1] }] },
  "args": { "toYCoCg": [[[1, 0.5, 0.25]]] }
}
```

With trial inputs alone, the mistake of example 2 changed none of the 64 runs of the entry `blend`, only those of `toYCoCg`. With a file that gives `post`, `eyeR` and four positions, it changed 32 of 64 runs of `blend`, by 5.7% at most.

### The rules of the command

1. **What runs.** Each function that the file declares or reaches through an import runs by itself: helpers, methods and entries. A small mistake can be large in a helper and disappear in an entry, as example 2 shows.
2. **The trial inputs.** They come from a fixed start and from the names and types of what a function reads. So two runs of the command, on any machine, use the same inputs. The values are small, large, negative, 0 and 1, and `f64` has values too. A uniform, a storage buffer and a module variable get trial values. A runtime-sized array has 64 elements. The built-in ids of one compute invocation agree with each other. Each run starts with fresh buffers and fresh `private` and `workgroup` variables.
3. **The inputs of a file.** `--inputs` takes `bindings` by name, `invocations` with a list for each entry, and `args` with a list for each helper. One invocation has the shape that the tool `run` of the MCP server takes. What the file leaves out keeps its trial value. The command stops with status 2 and a sentence when a name or a shape does not fit the shader.
4. **The saved file.** `--format json` writes the version of the command and of the format, the inputs that the author gave, and for each function the names and types of its inputs and its results. A change of the trial inputs raises the version of the format. `--against` needs no `--inputs`, and it refuses it. Rules 1, 2, 11 and 13 of change 0228 hold for this file too: its reading, the pairing of files, the version of the compiler, and `--format json`.
5. **A result.** It is the returned value, a `discard`, each texel that was stored, and what each object, array, buffer and module variable holds after the run.
6. **The difference.** Each field of a result is compared with its own value before. A percentage is only for a float. From 0, the report gives the absolute difference. A difference of an integer, a `bool`, a `discard`, or of a number against NaN or an infinity has no percentage: the report says `another value`. These functions stand first, and the others follow in the order of their largest difference. The command calls no difference harmless. It does not know bits that are packed into an `f32`.
7. **Stand-ins.** This command gives no texels to the CPU. A read gives a stand-in of the type of the texel. It depends on the name of the texture, and smoothly on the place and the other arguments. So a read of another texture shows a difference, and a place that moved by a rounding shows a small one. A derivative gets a small stand-in of the same kind. The functions that used one are counted apart.
8. **What no run reached.** The command names the lines of each branch that no run reached, because an edit there would stay unseen. A branch is an arm of `if`, `switch`, `?:`, `&&` or `||`, the body of a loop, and what follows an early `return`.
9. **What was not checked.** The report lists such a function with its reason and never counts it as the same: it waits at a barrier for the other invocations of its workgroup, it calls a function of the host, each of its runs failed, or each of its results is NaN. A run that fails on one side alone is a difference. A run of a whole workgroup through its barriers can be a later proposal.
10. **New, gone and changed inputs.** Functions are paired by name and file, as rule 3 of change 0228 says. A function on one side alone is named. When the name or the type of a parameter, or of a binding or a field that the function reads, changed, the line says so, and the function is not compared.
11. **The limit of the work.** One run stops after 100,000 turns of loops and branches, and it counts as failed. A function starts no new run after 1,000,000 of them. The limit counts turns and not time, so that a slow machine makes the same runs. The report gives the number of runs when it is smaller than 64.
12. **The last lines** say that equal results are no proof, and that a difference can come from an input that the application never gives.
13. **The status** is 0 when the comparison ran, also with a difference, as in change 0228. The help says so. It is 1 when a file has an error, and 2 for a call that the command does not take. A failing status for CI belongs to the proposal on a limit for CI.
14. **What it does not say.** It does not run a GPU, whose rounding, texture filter and derivatives differ. It does not draw a picture. The tools of the MCP server do not change.

Sections of `docs/language-design.md` and `docs/use-typeshade-surface.md` do not change.

## Why

The owner chose the order "speed, then the comparison before and after, then the check that the result stayed the same". The first two steps are done (#3496, #3512). A coding agent that makes a shader cheaper has no quick way to know that it broke nothing. It can start the application and compare pictures, which needs a GPU.

Measurements of the prototype, on 2026-12-30 (UTC), in a Linux container with 4 cores, with 64 runs for each function, the limits of rule 11, and the forest engine at `eca8b84`:

| File            | Functions | Compile | Runs   | Saved file | Branches that no run reached | Functions with a run that failed |
| --------------- | --------- | ------- | ------ | ---------- | ---------------------------- | -------------------------------- |
| `post.shade.ts` | 39        | 3.3 s   | 0.3 s  | 0.3 MB     | 16 of 129                    | 0                                |
| `air.shade.ts`  | 61        | 2.5 s   | 0.4 s  | 0.4 MB     | 5 of 168                     | 6, at the limit                  |
| `vis.shade.ts`  | 45        | 5.5 s   | 5.6 s  | 0.2 MB     | 65 of 220                    | 2, at a barrier                  |
| `mesh.shade.ts` | 153       | 7.7 s   | 15.0 s | 1.4 MB     | 67 of 789                    | 0                                |

Other work ran on the machine at the same time. The prototype has rules 7, 8 and 11. It does not have all of rules 2, 5, 6, 9 and 10, so the numbers can move.

Alternatives that are not taken:

- **Entries only.** Fewer lines, and example 2 would show no difference with trial inputs.
- **The old source as the baseline** (a file or a Git commit). It compiles two versions in each comparison, and it needs the old version of each import. The owner chose the saved file for change 0228, and one workflow serves both commands.
- **A run through `dispatch` for an entry with a barrier.** One run is then a whole workgroup, 64 or more invocations, and its trial inputs need a design of their own.
- **Real textures from image files.** It needs the filter of a GPU on the CPU. It can be a later proposal.
- **A proof that two functions are equal.** Not possible in general, and rounding makes almost each edit unequal.
- **A picture on a GPU.** It needs a browser or a device, and the application's own data.

## Owner's decisions

- OD-3: an author writes nothing new in a shader.
- OD-4: the owner saw the three examples in the conversation before the decision.
- OD-6: nothing is released, so the text can still change.
- OD-13: what did not run, was not reached or was not compared has its line.
- OD-14: the command and `--inputs` are new names. The owner answered the questions below.
- OD-21: the command runs on the developer's machine. No bundle for a browser holds it.

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: no language name, rule, diagnostic code or surface form is added. The command does all of the work.

## What it touches

- `src/cli/results/` (new): the command, the saved file and the text.
- `src/compiler/results/` (new): the trial inputs, the runs, the marks of the branches and the comparison. The runs use `compileModuleJs`.
- `src/core/cpu-codegen.ts`, `src/core/cpu-codegen-runtime.ts` and `src/core/oracle.ts`: an internal caller can give its own stand-ins, and it can set and read the module variables. The stand-ins of `gpuStubs` and the public exports do not change.
- `src/cli/explain/earlier-report.ts`: the reading of a saved file moves to a place that both commands use.
- `src/cli/run.ts`, `src/cli/parse-args.ts`, `src/cli/usage.ts`: the command and its options.
- `README.md`, `docs/dx.md`, the skill of `packages/mcp/`, `src/AGENTS.md` and `src/cli/AGENTS.md` where they list these files, `CHANGELOG.md`.

### Draft impact estimate

- **Tests.** (1) The three kinds of edit, as whole texts. (2) Each rule, with a program that fails without it. (3) Each example of the repository against itself: every result is the same. (4) The same file from two processes is equal byte for byte.
- **Compatibility.** No output of an existing command changes, except the help.
- **Time of the command.** One compile and the runs, as in the table.
- **Open risk.** A mistake that only realistic inputs show stays unseen without `--inputs`. Rule 12 says so in each report.

### Questions for the owner

1. **The name of the command.** Answered: `typeshade results`, 2026-12-30 (Approval and plan record). It was recommended: `typeshade results`, beside `typeshade explain`, with the same `--format json` and `--against`. Others: `typeshade verify`, which sounds like a proof, and `typeshade explain --results`, which mixes two reports.
2. **The inputs.** Answered: trial inputs by default and `--inputs`, 2026-12-30. It was recommended: trial inputs by default, with `--inputs <file.json>` for the author's own. The other choice is to require a file, which gives fewer blind runs and asks for work before the first use.

### Independent review record

One review, 2026-12-30 (KST), of `339d9fce`, by an agent (Opus) that did not write the proposal. It ran the prototype on edits of its own. It would accept the text after findings 1 to 7. All twelve are applied:

| Finding                                                                                              | Disposition                                                    |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1. Blocking. A read of the wrong texture gave "same".                                                | Fixed: rule 7. The prototype now shows such an edit of `post`. |
| 2. Blocking. Writes to a parameter and to a module variable were no result.                          | Fixed: rule 5.                                                 |
| 3. Blocking. Module variables could not be set or read, and `workgroup` memory stayed between runs.  | Fixed: rule 2, and "What it touches".                          |
| 4. Blocking. A run that reached the limit had no defined outcome.                                    | Fixed: rules 9 and 11, and the table is measured again.        |
| 5. Blocking. A percentage hid a difference from 0, of an integer and of packed bits.                 | Fixed: rule 6. Bits packed into an `f32` stay a limit.         |
| 6. Blocking. The first line claimed more than was checked.                                           | Fixed: the examples, and rules 7 and 9.                        |
| 7. Blocking. The arms of `?:`, `&&` and `\|\|` were not named.                                       | Fixed: rule 8, and the table is measured again.                |
| 8. The ids of a compute invocation contradicted each other. `dispatch` had no reason against it.     | Fixed: rule 2, and the alternatives.                           |
| 9. The pairing and the inputs of a function were not defined.                                        | Fixed: rules 4 and 10.                                         |
| 10. A line number had no file.                                                                       | Fixed: the examples.                                           |
| 11. The texture memory of the CPU, the shape of `run` and `src/core/oracle.ts` were wrong or absent. | Fixed: rules 3 and 7, and "What it touches".                   |
| 12. The last line covered one direction only.                                                        | Fixed: rule 12.                                                |

The review asked if status 0 stands when results differ. The agent kept the rule of change 0228 and says so in the help (rule 13).

### Approval and plan record

The owner chose this step on 2026-12-29 (KST) and asked for the proposal on 2026-12-30 (KST): "추천대로 결과 확인 기능 제안서부터 써주세요". The agent showed the three examples, the limits and the two questions with their recommendations, and said that it then merges the proposal and implements it. The owner answered on 2026-12-30 (KST): "추천대로 진행해주세요". The answer covers the merge of this proposal and of an implementation that adds no other name (OD-14, change 4).

The answer came before the review was finished. The review changed the layout of the examples: stand-ins are counted apart, and a place has its file. It changed no answered question.

### Configuration and validation record

**Where each rule is.** Rule 1: `src/compiler/results/functions.ts`, `file-results.ts` and `source.ts`. Rule 2: `src/core/results/trial.ts` and `builtin-inputs.ts`. Rule 3: `src/compiler/results/inputs.ts`, `author-inputs.ts` and `author-values.ts`. Rule 4: `src/cli/results/saved-results.ts`. Rule 5: `src/core/results/run-function.ts` and `leaves.ts`. Rule 6: `src/compiler/results/difference.ts` and `compare-run.ts`. Rule 7: `src/core/results/stand-ins.ts`. Rule 8: `src/core/results/marks.ts`. Rules 9 and 10: `src/compiler/results/compare.ts`, `changed-input.ts` and `pairs.ts`. Rule 11: `src/core/results/machine.ts`. Rules 12 and 13: `src/compiler/results/layout.ts` and `src/cli/results/results.ts`. Rule 14: `README.md` and the help.

**Tests.** `src/cli/results/results.test.ts` holds the three kinds of edit as whole texts, `rules.test.ts` the rules, `edits.test.ts` the edits of the two reviews, and `same-bytes.test.ts` two processes. `src/compiler/results/examples.test.ts` compares each example with itself.

**Measured on the forest engine**, on 2026-12-30 (UTC), Bun 1.5.0, a Linux container with 4 cores, times with the compile:

| File            | Functions | Save   | Compare | Saved file |
| --------------- | --------- | ------ | ------- | ---------- |
| `post.shade.ts` | 39        | 5.1 s  | 5.3 s   | 0.48 MB    |
| `air.shade.ts`  | 61        | 7.3 s  | 7.3 s   | 0.87 MB    |
| `vis.shade.ts`  | 45        | 8.2 s  | 8.2 s   | 0.15 MB    |
| `mesh.shade.ts` | 153       | 15.0 s | 16.1 s  | 0.90 MB    |

The three edits of the examples give what the examples say: no difference, `toYCoCg` alone, and `valueNoise` and `eased` alone. The counts of runs and the percentages differ from the prototype, whose inputs were others (`toYCoCg`: 62 of 64, 68%). A read of another texture in `historyAt` differs in 64 of 64 runs.

**Review of the implementation.** Two rounds by an agent (Opus) that did not write the code. The first round gave 16 findings, nine of them blocking: five times "the same" or silence where a result differed or was not compared, and four times a difference after an edit that changed nothing. All 16 are fixed, each with a test in `src/cli/results/edits.test.ts`. The second round confirmed them and gave six more, three of them blocking: a changed default of a parameter, the field initializers of a class that nothing uses, and an arrow in a class field that was listed twice. It also found three ways to change a saved file by hand that passed. All are fixed, each with a test there or in `examples.test.ts`. The agent that orchestrates the work then ran programs for the three blocking ones again; the reviewer did not read the last fixes.

**Deviations and observations.**

- The inputs, the runs and the marks are in `src/core/results/`, not in `src/compiler/results/`. They use `generateModuleJs` with a runtime of their own, so `src/core/cpu-codegen.ts` and `src/core/oracle.ts` do not change. Closed.
- Rule 6: the percentage of one component of a vector is of the largest component of the same vector before, as in the prototype. A component near 0 would otherwise give a very large percentage for a rounding. Closed.
- Rule 6: 0 against -0 reads `the sign of 0` and stands last. Closed.
- Rule 10: a function that only writes a renamed binding, or whose saved inputs do not fit any more, is not compared either. Several functions of one name that nothing tells apart are named as not compared. Closed.
- Rule 9: a run gives every argument, so a changed default of a parameter is named under `not checked` when no result differs. Closed.
- Rule 10: a function is compared when an edit removed a read, or a read together with its declaration. Closed.
- A new module variable that a function both reads and writes is not compared, and the reason says that its name or type changed. Open.
- Rule 2: runs change, in blocks of six, between the initial values of the module variables and trial values, so that an edit of an initial value shows. Closed.
- `src/compiler/ts/sequence/ordered-select.ts` remembers which selections the author wrote as `select()`, which has no branch. "What it touches" does not name it, nor `src/core/debug/`, where the names and the checks of arguments that the MCP server and the debugger used now live. Closed.
- A field of a literal type, such as `kind: 'a'`, gets a trial number that is no member of the type. Open.
- A generic function of an imported file that nothing calls has a line only when that file is given too. Open.
- When one of two union members with the same fields is renamed, the report can show a difference. Open.
- After a class is renamed, its methods are named as gone and as new. Open.
- Windows and PowerShell did not run. Open.

## What it owes downstream

- `typeshade.github.io`: the command on its page, in English and in Korean. Pending.
- `vscode-typeshade`: the text of the skill. Pending.
