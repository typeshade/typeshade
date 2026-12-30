---
id: '0231'
title: 'An author gives the body of a host function to `typeshade results` and `typeshade explain`, with `--host`'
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
    what: The page of the command gains `--host`, in English and in Korean, with one host file. Not searched. compiler-changes.md records 0231
  - repo: vscode-typeshade
    what: The skill's text gains one line on `--host`. No editor feature is owed. Not searched. compiler-changes.md records 0231
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0231, `implemented`.                                                                                                                             |
| Date and attribution          | 2026-12-30, KST (authorship). Written by an agent session for point 2 of issue #3548, which the owner opened. This row is not an approval.              |
| Applicability / Effectivity   | `typeshade results`, and `typeshade explain` with `--driver fxc`. No shader output changes. No release version is assigned.                             |
| Review baseline               | `main` at `45fbc495`.                                                                                                                                   |
| Prerequisites and supersedure | Changes 0209, 0218, 0224 and 0229, all implemented. It amends rules 4 and 9 of change 0229. Change 0232 gives a stand-in where this file gives no body. |
| Review and revision authority | Git records the revisions. The records below hold the review and the approval.                                                                          |

## What changes

A shader can call a function of the host with `declare function` (surface §79). `typeshade results` skips each function that reaches one, and `typeshade explain --driver fxc` cannot link the shader. The author can now give the body, as an ordinary exported function of a `"use typeshade"` file:

```ts
"use typeshade";
export function hostProject(position: vec2): vec4 { return vec4(position * 0.01, 0., 1.); }
```

One file serves the run on the CPU and the link:

```
npx typeshade results --host host.shade.ts --format json line.shade.ts > before.json
npx typeshade results --against before.json line.shade.ts
npx typeshade explain --host host.shade.ts --driver fxc line.shade.ts
```

For the shader of issue #3548, `typeshade results`:

|        | The entry `vs`, which calls `hostProject`                                                                       |
| ------ | --------------------------------------------------------------------------------------------------------------- |
| Before | `not checked`: `it calls a function of the host, or reads a value of the host`                                  |
| After  | It runs 64 times as every other function. The first lines say `host functions from host.shade.ts: hostProject`. |

### The rules

1. **The file.** It is one file with `"use typeshade"`. It can hold helpers, constants and types. An `import` in it is refused: the saved results hold the whole file (rule 8), and an imported file could be the one that the author edits. An entry, a binding, a module variable, an `override`, a `declare function` and an `extern<T>` are refused too, each with its line and status 2. For a matrix of the host, write a constant.
2. **A function.** An exported function with a body defines the declared function of the same name. The types of the parameters and of the result must be the same. The names of the parameters can differ. `@pure` stays on the declaration, and the command does not check that the body keeps the promise.
3. **A value.** `export const u_gain: f32 = 2.;` defines `declare const u_gain: extern<f32>`. The type must be the same.
4. **A definition that does not fit** stops the command with status 2, before any output. The sentence names both files, the line of the declaration and both signatures.
5. **Which declarations.** A definition serves the declarations of the shader and of each file that it imports. Two files of one program that declare one name have one signature already (surface §79). Each shader of a call takes the definitions that it declares. When two shaders declare one name with two signatures, one definition cannot fit both, so rule 4 applies. The author then makes two calls.
6. **A definition that no shader of the call declares** is no error, because one host file can serve many shaders. A note on the error stream names it, so that a misspelled name shows.
7. **A declaration with no definition** keeps its answer: `results` does not check the functions that reach it. The reason now names the function or the value, and it names `--host`.
8. **The saved results hold the text of the host file and its name.** `--against` runs the shader of today with that saved text, so both sides had the same host and an author cannot forget it. `--against` refuses `--host`, as it refuses `--inputs`. When the file on disk now has another text or is gone, a line says so, and that the saved text was used. A new definition needs a new saved file. The field `host` is new, and results with no `--host` do not have it. The version of the format stays 1.
9. **No row for a host function.** The report compares the author's shader. The saved text is the same on both sides, so a row could never differ. The functions of the host file are not counted, and `--inputs` does not take them. Branches of the host file that no run reached are not listed. The turns of its loops count in the limit of a run, and a derivative in it gets the stand-in of rule 7 of change 0229.
10. **`explain` counts the shader alone.** The characters, the math calls, the loops and the texture reads do not change with `--host`. The page's shader holds the call and not this body, and the body can be a simple one for the check. So `explain` takes `--host` only with `--driver fxc`. Without it, the command stops with status 2 and says why.
11. **The link.** The GLSL of the host file goes between the header and the source of the emitted shader. Surface §79 tells a page to do the same. Each stage gets only the definitions that it reaches, with their helpers and constants, because a vertex shader cannot hold a derivative. The emitted text of the shader does not change. The names of the helpers in the two texts are kept apart. A value of the host is a uniform in that text and not the constant, so that FXC cannot fold it. The report names the file: `host functions from host.shade.ts: hostProject`. The instruction slots hold these bodies.
12. **An error in the host file** prints its diagnostics on the error stream and stops with status 2, with no report. A missing file, and a file with no `"use typeshade"`, give one sentence and status 2.
13. **A directory search leaves out the file of `--host`.** The name of a host file can end in `.shade.ts`.
14. **What does not change.** `typeshade check`, `sync` and `migrate` refuse the option. The option `externs` of `compile()` stays. The tools of the MCP server do not change. The host file is no part of a build.

Sections of `docs/language-design.md` and `docs/use-typeshade-surface.md` do not change.

## Why

The owner used both commands on real shaders (issue #3548). The vertex entry was the function to compare, and it was the one that `results` skipped.

**Observed** on 2026-12-30 (UTC) at `45fbc495`, in a Linux container:

- On the shader of the issue, `typeshade results` runs 1 of 2 functions. With the body written in the shader in place of the declaration, it runs all.
- `compile().glsl.library` gives the functions of a host file as GLSL. With this text in the place of rule 11, a prototype compiled and linked the shader of the issue in Chromium on Linux, with a helper and a constant in the host file.

Not yet shown: that the names of two texts stay apart, and any run on Windows.

Alternatives that are not taken:

- **A JavaScript module, in the shape of `externs`.** It runs on the CPU and gives no text for the link, so the author would write each function twice.
- **A GLSL file.** It links and does not run on the CPU.
- **The body in the shader file, with a mark.** It is new syntax (OD-3), and it would ship.
- **`--host` again with `--against`.** An author who forgets it, or who changed the file, would compare two different hosts.
- **Count the bodies in `explain`.** A body for a check is not the host's code, so the counts would describe no program.

## Owner's decisions

- OD-3: no new syntax. The host file is an ordinary file of the language.
- OD-4: the owner saw the host file and the two commands before the decision.
- OD-6: nothing is released, so the text and the format can still change.
- OD-13: a definition that does not fit, is not used or is missing has its sentence.
- OD-14: `--host` is a new option. The owner answered the questions below.
- OD-21: the work is done by a command on the developer's machine.

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: no language name, rule, diagnostic code or surface form is added. The compiler cannot know the body: only the host has it.

## What it touches

- `src/cli/parse-args.ts`, `src/cli/run.ts`, `src/cli/usage.ts`: the option and its checks. `run.ts` has 357 lines, so the checks go into a file of their own.
- A new directory `src/cli/host/`: reads the file, matches the definitions and writes the sentences.
- `src/compiler/results/file-results.ts`, `src/core/results/machine.ts`, `src/core/results/facts.ts`: a host call runs the definition at `f32`. `src/core/host-externs.ts` holds the call of a host function on the CPU.
- `src/cli/results/`: the field `host`, its check, and the comparison.
- `src/cli/explain/driver-rows.ts`: the text of the host in the linked program.
- `README.md`, `docs/dx.md`, `packages/mcp/skills/`, `src/AGENTS.md`, `src/cli/AGENTS.md`, `CHANGELOG.md`.

### Draft impact estimate

- **Tests.** (1) The shader of the issue as whole texts, before and after an edit of `vs`. (2) Each rule, with a program that fails without it. (3) A host file that changed, and one that is gone, after the save. (4) A helper of the host file with the name of a helper of the shader. (5) The linked text compiles in the browser of the compile gate. (6) Without `--host` only the reason of rule 7 changes.
- **Compatibility.** An older command reads a new file. It does not run the functions that need the host, and it says so.
- **Open risks.** A host body that differs from the real one gives other results. The comparison is still of two versions of the shader on one host. The help says that the results hold for the given bodies.
- **Duration.** Not estimated.

### Questions for the owner

1. **Is `--host <file.shade.ts>` the option, for both commands?** Answered: yes, 2026-12-30. It was recommended, and issue #3548 proposes the name.
2. **Is the definition an ordinary exported function of a `"use typeshade"` file?** Answered: yes, 2026-12-30. It was recommended: one text serves the CPU and the link.

### Independent review record

One review, 2026-12-30 (KST), of the draft at `45fbc495`, by an agent (Opus) that did not write the proposal. It ran programs of its own in Chromium on Linux, and nothing on Windows. It would accept the text after the blocking findings. All findings are applied:

| Finding                                                                                                  | Disposition     |
| -------------------------------------------------------------------------------------------------------- | --------------- |
| 1. Blocking. The whole host file cannot go into both stages: an unused `fwidth` stops the vertex shader. | Fixed: rule 11. |
| 2. Blocking. The text did not say what else the file can hold.                                           | Fixed: rule 1.  |
| 3. `--against` does not run the saved side again.                                                        | Fixed: rule 8.  |
| 4. Branches, loops and derivatives of a host body had no rule.                                           | Fixed: rule 9.  |

### Approval and plan record

On 2026-12-30 (KST) the agent showed the owner the host file and the two commands, with a recommendation. The owner answered: "네". The answer covers the merge of this proposal and of an implementation that adds no other name (OD-14, change 4).

The rules on the saved text, on the counts of `explain`, on an `import` and on a host value were written after that answer. The report on this proposal names them.

### Configuration and validation record

Pull request #3552 implements the proposal. Its commits and its checks are the record of the delivered configuration. An independent review of the implementation found five faults in the linked text of rule 11, and they were fixed before the merge. It found no wrong "the same" in `results`.

Deviations, made part of the approved text here:

1. Rule 11: a constant of the host file that is computed from a host value stays a folded constant in the link. The host value itself is a uniform.
2. Rule 11: when both texts use `f64`, the text of the host follows the declaration of `_fp64` in the shader and not the header, so that it is declared once.
3. Rule 11: the link refuses a host body that is recursive, holds a checked cast or needs an `#extension`, and the report says why.
4. Rule 8: the lines of a report name only the definitions that its functions reach.

Not verified: `--driver fxc` with `--host` on Windows. The linked text compiles and links in Chromium in the compile gate, and the command runs with a stand-in for the system.

## What it owes downstream

- `typeshade.github.io`: the page of the command, in English and in Korean. Pending.
- `vscode-typeshade`: the text of the skill. Pending.
