---
id: '0229'
title: An author checks that an edit kept the results, with `typeshade results`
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
    what: The page of the command gains `typeshade results`, in English and in Korean, with one report. Not searched. compiler-changes.md records 0229
  - repo: vscode-typeshade
    what: The skill's text gains one step, to save the results before an edit and to compare after it. No editor feature is owed. Not searched. compiler-changes.md records 0229
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0229, `draft`.                                                                                                       |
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

39 functions, 64 runs each: every result is the same.

  not checked, because no run came here
  blend  lines 220, 231, 234, 247

The runs use trial inputs on the CPU. They can show a difference, and they do not prove that there is none.
```

### Example 2: a mistake

In the same file, one `c.b` of `toYCoCg` becomes `c.g`:

```
post.shade.ts, against before.json

39 functions, 64 runs each: 38 the same, 1 differs.

  function  line  runs that differ  largest difference
  toYCoCg     85          60 of 64                 73%

  toYCoCg, the run with the largest difference
    c       vec3(-0.352438, -0.699502, 0.405008)
    before  vec3(-0.336608, -0.378723, -0.362894)
    after   vec3(-0.612736, -0.378723, -0.362894)
```

The lines of example 1 about the places that no run reached and the last line follow here too.

### Example 3: only the rounding differs

In `noise.shade.ts`, which `mesh.shade.ts` imports, `f * f * (3. - 2. * f)` becomes `(3. - 2. * f) * f * f`:

```
mesh.shade.ts, against before.json

153 functions, 64 runs each: 151 the same, 2 differ.

  function      line  runs that differ  largest difference
  valueNoise      16          18 of 64            0.00003%
  eased (vec2)     7          30 of 64            0.00001%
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

With trial inputs alone, the mistake of example 2 changed no run of the entry `blend`, only those of `toYCoCg`. With a file that gives `post`, `eyeR` and four positions, it changed 16 of 64 runs of `blend`, by 1.0% at most.

### The rules of the command

1. **What runs.** Each function that the file declares or reaches through an import runs by itself: helpers, methods and entries. A small mistake can be large in a helper and disappear in an entry, as example 2 shows.
2. **The trial inputs.** They come from a fixed start, the name of the function and the names and types of its inputs. So two runs of the command, on any machine, use the same inputs. The values are small, large, negative, 0 and 1. A uniform, a storage buffer and a module variable get trial values too. A runtime-sized array has 64 elements.
3. **The inputs of a file.** `--inputs` takes the shapes that the tool `run` of the MCP server takes: `bindings`, the values of an entry by the id of a built-in value or the name of an input, and the arguments of a helper. What the file leaves out keeps its trial value. The command stops with status 2 and a sentence when a name or a shape does not fit the shader.
4. **The saved file.** `--format json` writes the version of the command, the inputs that the author gave, and for each function the names and types of its inputs and its results. So `--against` needs no `--inputs`, and it refuses one. The file is read as rule 1 of change 0228 says, with the same sentences.
5. **A result.** It is the returned value, each element of a storage buffer that the function wrote, each texel that it stored, and a `discard`. Two values that are not a number are equal.
6. **The difference.** It is relative to the largest number of the result before. The functions stand in the order of their largest difference. The command does not call a difference harmless: it gives the number.
7. **Textures.** The CPU has no texture memory. A read gives a stand-in: a value that depends smoothly on the place that is read and on nothing else. So an edit that reads another place shows a difference, and one that moves the place by a rounding shows a small one. A derivative gets a small stand-in of the same kind. The report names the functions that read one.
8. **What no run reached.** The command knows which branches ran. It names the lines of each branch that no run reached, because an edit there would stay unseen.
9. **What does not run.** A function that waits at a barrier for the other invocations of its workgroup, one that calls a function of the host, and one whose run fails on both sides are listed with the reason. A run that fails on one side alone is a difference.
10. **New, gone and changed inputs.** A function on one side alone is named. When the names or the types of its inputs changed, the line says so, and the function is not compared. The functions that call it still are.
11. **The limit of the work.** Each function has a limit of statements, and not of time, so that a slow machine makes the same runs. A function that reaches it shows a smaller number of runs.
12. **The last line** says that equal results are no proof.
13. **The status** is 0 when the comparison ran, also with a difference, as in change 0228. It is 1 when a file has an error, and 2 for a call that the command does not take. A failing status for CI belongs to the proposal on a limit for CI.
14. **What it does not say.** It does not run a GPU, whose rounding, texture filter and derivatives differ. It does not draw a picture. The tools of the MCP server do not change.

Sections of `docs/language-design.md` and `docs/use-typeshade-surface.md` do not change.

## Why

The owner chose the order "speed, then the comparison before and after, then the check that the result stayed the same". The first two steps are done (#3496, #3512). A coding agent that makes a shader cheaper has no quick way to know that it broke nothing. It can start the application and compare pictures, which needs a GPU.

Measurements of the prototype, on 2026-12-30 (UTC), in a Linux container with 4 cores, with 64 runs for each function, a limit of 0.5 s for each function, and the forest engine at `eca8b84`:

| File            | Functions | Compile | Runs       | Saved file | Branches that no run reached |
| --------------- | --------- | ------- | ---------- | ---------- | ---------------------------- |
| `post.shade.ts` | 39        | 4.1 s   | 0.3 s      | 0.3 MB     | 4 of 79                      |
| `air.shade.ts`  | 61        | 3.7 s   | 1.1 s      | 0.4 MB     | 4 of 120                     |
| `vis.shade.ts`  | 45        | 7.3 s   | 6.6 s      | 0.2 MB     | 30 of 114                    |
| `mesh.shade.ts` | 153       | 10.7 s  | 14 to 17 s | 1.4 MB     | 28 of 361                    |

In `vis.shade.ts`, two compute entries wait at a barrier and did not run. Most of its missing branches belong to such entries.

Alternatives that are not taken:

- **Entries only.** Fewer lines, and example 2 would show no difference with trial inputs.
- **The old source as the baseline** (a file or a Git commit). It compiles two versions in each comparison, and it needs the old version of each import. The owner chose the saved file for change 0228, and one workflow serves both commands.
- **Real textures from image files.** It needs the filter of a GPU on the CPU. It can be a later proposal.
- **A proof that two functions are equal.** Not possible in general, and rounding makes almost each edit unequal.
- **A picture on a GPU.** It needs a browser or a device, and the application's own data.

## Owner's decisions

- OD-3: an author writes nothing new in a shader.
- OD-4: the owner sees the examples above before the decision.
- OD-6: nothing is released, so the text can still change.
- OD-13: what did not run, was not reached or was not compared has its line.
- OD-14: the command and `--inputs` are new names, so the owner answers the questions below.
- OD-21: the command runs on the developer's machine. No bundle for a browser holds it.

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: no language name, rule, diagnostic code or surface form is added. The command does all of the work.

## What it touches

- `src/cli/results/` (new): the command, the saved file and the text.
- `src/compiler/results/` (new): the trial inputs, the runs, the marks of the branches and the comparison. The runs use `compileModuleJs`.
- `src/core/cpu-codegen-runtime.ts`: the caller can give its own stand-ins. The stand-ins of `gpuStubs` do not change.
- `src/cli/explain/earlier-report.ts`: the reading of a saved file moves to a place that both commands use.
- `src/cli/run.ts`, `src/cli/parse-args.ts`, `src/cli/usage.ts`: the command and its options.
- `README.md`, `docs/dx.md`, the skill of `packages/mcp/`, `src/AGENTS.md` and `src/cli/AGENTS.md` where they list these files, `CHANGELOG.md`.

### Draft impact estimate

- **Tests.** (1) The three kinds of edit, as whole texts. (2) Each rule, with a program that fails without it. (3) Each example of the repository against itself: every result is the same. (4) The same file from two processes is equal byte for byte.
- **Compatibility.** No output of an existing command changes, except the help.
- **Time of the command.** One compile and the runs, as in the table.
- **Open risk.** A mistake that only realistic inputs show stays unseen without `--inputs`. Rule 12 says so in each report.

### Questions for the owner

1. **The name of the command.** Recommended: `typeshade results`, beside `typeshade explain`, with the same `--format json` and `--against`. Others: `typeshade verify`, which sounds like a proof, and `typeshade explain --results`, which mixes two reports.
2. **The inputs.** Recommended: trial inputs by default, with `--inputs <file.json>` for the author's own. The other choice is to require a file, which gives fewer blind runs and asks for work before the first use.

## What it owes downstream

- `typeshade.github.io`: the command on its page, in English and in Korean. Pending.
- `vscode-typeshade`: the text of the skill. Pending.
