---
id: '0224'
title: An author sees what FXC makes of a shader, with `typeshade explain --driver fxc`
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
    what: The page of the command gains the `--driver` option of `typeshade explain`, in English and in Korean, with one report. Not searched. compiler-changes.md records 0224
  - repo: vscode-typeshade
    what: The skill's text on the command gains one line on `--driver`. No editor feature is owed. Not searched. compiler-changes.md records 0224
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0224, `implemented`.                                                                                                                                                                           |
| Date and attribution          | 2026-12-28, KST (authorship), narrowed on 2026-12-29. Written by an agent session after the owner asked for optimization and static analysis with FXC and similar tools. This row is not an approval. |
| Applicability / Effectivity   | `src/cli/`, for the GLSL ES 3.00 of a fragment entry, on Windows. No release version is assigned.                                                                                                     |
| Review baseline               | `main` at `bd64c432`.                                                                                                                                                                                 |
| Review and revision authority | [PR #3324](https://github.com/typeshade/typeshade/pull/3324). Git records the revisions, the wider first draft included.                                                                              |

## What changes

WebGL2 on Windows goes through FXC, Microsoft's shader compiler. FXC can take most of a minute for one shader, and change 0211 counts only what TypeShade emits. This change adds the answer of FXC.

|        | An author who asks "why does this page wait 45 seconds on Windows?"                                                                                                |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Before | `typeshade explain` gives characters, loops and texture reads. The link time is found in a browser, by hand.                                                       |
| After  | `typeshade explain --driver fxc src/scene.shade.ts` adds FXC's instruction count and the link time. The part of the shader that costs most is still found by hand. |

### The report

The layout is a **proposal**. The numbers are **measured** on the PC of the impact estimate, for `examples/gallery/capsule-corp-namek-class/` as `main` at `bd64c432` emits it.

```text
main, @fragment, line 4255

  driver compiler: FXC, linked with the vertex entry "vs"
    link time on this machine      41.8 s   (Edge 159.0.4402.78, NVIDIA GeForce RTX 2080, Direct3D 11)
    instruction slots              14900   (d3dcompiler_47.dll 10.0.28000.2270, ps_5_0)
```

### Rules of the report

1. The report without `--driver` does not change.
2. Each number names the tool that gave it, and its version.
3. The link time appears only with `--driver`, and says "on this machine". It holds the work of ANGLE, of FXC for both stages and of the hardware driver. This amends rule 3 of change 0211, which allows no milliseconds. The other half of that rule stays: the report gives no advice.
4. An instruction slot is FXC's own unit, and it is not a time on a GPU. The help text says so.
5. The command asks Edge for Direct3D 11 and reads the renderer. When the renderer is not Direct3D 11, FXC did not run. The report then gives no number and names the renderer. Direct3D 11 without a GPU still runs FXC, so it counts.
6. A row belongs to a `@fragment` entry. It is linked with the only `@vertex` entry of the file, or with a full-screen vertex shader when the file has none. The row names which. For a file with more than one `@vertex` entry, for a `@vertex` entry alone, and for the WebGL2 pass program of a `@compute` entry, the report says "not reported yet".
7. A refused link, a passed time limit and a count that cannot be read are lines of the report, each with its reason. The text of a driver's log is not printed, since it holds generated names.
8. A function is named as the author wrote it. No generated name or text appears.

### The command

- A system that is not Windows and a missing Edge are found before any output. The command names what is missing and exits with 2. It downloads nothing.
- After that, a cost never changes the exit status, as in change 0211. A file with an error prints its diagnostics and gives 1.
- The command starts Edge once for each row, one after the other. The limit is 5 minutes for each.
- The JSON gains `driver` beside `glsl` in the record of a fragment entry, only with the option. It holds `compiler`, `browser`, `renderer`, `linkedWith`, `linkMilliseconds` and `instructionSlots`, or `notReported` with the reason. `null` means unknown. `version` stays 1, since no reader breaks.

### How it runs, and what keeps it safe

1. The page is a local file, and the shader is in it as base64. The result comes back from `--dump-dom` as base64. So no text of a shader can end a script or change the page.
2. Edge starts with a new profile folder in the folder for temporary files, with `--disable-background-networking` and `--disable-sync`. The shader does not leave the machine. A policy of a company can replace the profile folder (`UserDataDir`); the command then finds its own folder unused, and says so.
3. Nothing is drawn. The program is compiled and linked only.
4. The command uses argument arrays and no shell. The PowerShell text is fixed. The paths go in through environment variables.
5. When the limit passes, the command ends the process tree that it started, by its process id, and never by the name of the program. It then removes the profile folder.
6. The instruction count comes from the `d3dcompiler_47.dll` of Edge's version folder, or from the one of Windows when Edge has none. The report prints the version of the one that it used. The flags are those that ANGLE uses first (optimization level 2). When ANGLE had to try again with other flags, the count describes another compile than the link; the help text says so.
7. Windows can forbid PowerShell to load a DLL. The count is then "not read", and the link time stays.

## Why

These are **facts**, measured from 2026-12-28 to 2026-12-29 (KST).

- `capsule-corp-namek-class` takes 41 to 52 s to link in Chrome on the PC of the impact estimate. The next slowest of the 83 programs of the prototype took 0.7 s on a GitHub Windows runner, where this one took 22 to 27 s. No gate and no report of this repository showed it.
- FXC alone takes the same time as the link: 50.3 to 52.4 s against 50.5 to 52.1 s in one session. So the time is FXC's.
- The count led to the cause. FXC's time grows about with the square of the instructions, and TypeShade copied a loop of 4 turns around a large callee. With that loop kept, the link fell from 45.0 to about 22 s. That fix is a pull request of its own.
- Edge gives the link time and the HLSL of ANGLE with nothing installed.

This is an **inference**: an author's own shader can have the same cost, and nothing tells the author today.

### Alternatives

- **Playwright, as the gate uses.** An author would install a browser for one report.
- **The link time alone.** It needs no PowerShell and no DLL. It depends on the machine and its load, so two runs do not compare well. The count does not depend on them, so it stays, and it is optional (point 7).
- **`radv` and `dxc` as further values, and a cost for each function.** Prototypes exist in the history of the pull request. `radv` has no answer for Mesa 26, and `dxc` gives a time and no count. Each needs an amendment and the owner's answer on its report.

[PR #3329](https://github.com/typeshade/typeshade/pull/3329) holds the gate of this repository, `bun run gate:driver`, which came from the same prototype. It is no part of this proposal.

## Owner's decisions

- OD-3: the author writes nothing new in a shader. What the numbers show is work for the compiler first.
- OD-6: nothing is released, so the option and the JSON can still change.
- OD-14: `--driver` and `fxc` are names that an author types, so the owner saw them first (Question 1).
- OD-21: the work is done by a command, never in the browser of a user.

This proposal reverses no entry.

There is a tension with principle 2 of `docs/dx.md`: "The generated code is never the explanation." FXC's count measures generated code. Change 0211 settled the same tension for characters: the report uses the count as a measure, and shows no generated text or name.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name of the language, no rule, no diagnostic code and no surface form. It adds an option of a subcommand. TypeShade cannot know what FXC does with a text.

## What it touches

- `src/cli/parse-args.ts` and `src/cli/run.ts`: the option, its checks and the help text. The sentence "The report gives no milliseconds" gets its exception there and in `README.md`.
- `src/cli/command.ts`: the calls to Node (`child_process`, `os`), behind `CliHost`.
- New files under `src/cli/explain/`: the page, the driver record, the text.
- `.github/workflows/package-smoke.yml`: one step of the Windows job.
- `README.md`, `docs/dx.md`, `docs/performance.md`, `src/cli/AGENTS.md`.

The work is one pull request.

### Tests

1. In the Windows job of `package-smoke.yml`, the packed command reports two small programs. The one with a loop of 64 turns that FXC cannot fold has more instruction slots than the one without it. This job is not a required check.
2. On every system, with a stand-in for the host: not Windows and no Edge give their sentences and exit status 2, before any output.
3. With the same stand-in: a renderer that is not Direct3D 11, a refused link whose log holds a generated name, a passed limit and an unread count give their lines, and the exit status does not change.
4. A stand-in program that starts a child and does not end is ended with its child, and the profile folder is gone.
5. A shader with `</script>` in a comment and a path with a space and Korean letters work.
6. The report without `--driver` is byte-identical to the one before.

### Draft impact estimate

- **Dependencies.** None. Windows has Microsoft Edge and PowerShell.
- **The method on a PC.** On 2026-12-29 (KST) the method above ran on one PC (Windows, RTX 2080, Edge 159.0.4402.78) through Node's `spawnSync`. For `capsule-corp-namek-class` the whole run took 43.3 s, and the link 41.8 s of it. Edge's DLL and the one of Windows (10.0.26100.10248) both gave 14900 slots, in about 45 s each, without optimization flags. The implementation reads the count again with the flags of point 6. A small shader took 1.6 s in all, from a path with a space and Korean letters. After a limit of 8 s no process was left, and the folder could be removed at once; point 5 stays, because one run does not prove it. A PC with no GPU and a PC with a company's policy were not tried.
- **Time of a run.** The link and then the count, so about 90 s for the example above.
- **Bundle size.** None expected: only `src/cli/` changes.
- **Duration of the work.** Not estimated.

### Questions for the owner

1. **Is `--driver fxc` the name?** Answered: yes, 2026-12-29.
2. **May the report show a link time when the author asks for a driver?** Answered: yes, 2026-12-29, and only with this option.

### Independent review record

**First review**, 2026-12-28, of the first draft, by an agent that did not write it. The draft was wider, and the table names parts that are gone.

| #   | Finding                                                                            | Answer                                                                                    |
| --- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1   | Blocking. The sample hid three rows above `hash12`, and the method shows no cause. | Fixed: the rows are shown, and a row is a candidate.                                      |
| 2   | Blocking. The 56 experiments cost about 10 minutes, and the text did not say so.   | Fixed: stated. It is outside the approved scope now.                                      |
| 3   | Blocking. No path from the HLSL's functions to the author's names was shown.       | Fixed for 46 of 73 functions: the second prototype. It is outside the approved scope now. |
| 4   | Blocking. The loss of `etcenc` may come from the model.                            | Fixed: unresolved, and the gate does not use the latency.                                 |
| 5   | Blocking. M1 would not see the slow link of fact 1.                                | Fixed: fragment entries, and a scheduled FXC job.                                         |
| 6   | "9 better, 11 worse" counts noise.                                                 | Fixed: the counts above 1% are given.                                                     |
| 7   | Fact 5 compared two different sets.                                                | Fixed: the 63 shared pipelines.                                                           |
| 8   | 58 entries should be 60, and 2.4 s is the whole script.                            | Fixed.                                                                                    |
| 9   | The source of the SPIR-V and the dropped modules were not named.                   | Fixed.                                                                                    |
| 10  | The tension with principle 2 of `docs/dx.md` was not raised.                       | Fixed: in Question 2, and the sample labels its numbers.                                  |

**Second review**, 2026-12-29, of revision `837fa43ed`, by another agent that did not write it. Verdict: the direction holds, and the text is not ready until findings 1 to 8 are fixed. It ran after the owner's answers, because the scope changed with them. No finding changes the two answers.

| #       | Finding                                                                                                                    | Answer                                                         |
| ------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1       | Blocking. Nothing checks that the renderer is Direct3D 11.                                                                 | Fixed: rule 5 and test 3.                                      |
| 2       | Blocking. One DLL version stood above two numbers, and the link uses Edge's copy.                                          | Fixed: rule 2, the sample and point 6.                         |
| 3       | Blocking. A missing DLL had two answers.                                                                                   | Fixed: only the count is lost.                                 |
| 4       | Blocking. An entry has no link time, and the pairing was open.                                                             | Fixed: rule 6.                                                 |
| 5       | Blocking. Exit status, failures and the limit were open.                                                                   | Fixed: The command, and rule 7.                                |
| 6       | Blocking. The method was shown on a small program only.                                                                    | Fixed: the method ran on the slow example (impact estimate).   |
| 7       | Blocking. No job ran the Windows tests.                                                                                    | Fixed: tests 1 to 4 name their place.                          |
| 8       | Blocking. The safety of processes and texts was not stated.                                                                | Fixed: How it runs, points 1 to 5.                             |
| 9 to 13 | Policies of a company, network requests at start, the unit and the flags of the count, the JSON fields, the touched files. | Fixed in the text.                                             |
| 14      | Text of the wider scope was left.                                                                                          | Fixed: removed.                                                |
| 15      | The tension with `docs/dx.md` was not named to the owner.                                                                  | Named to the owner with the report of this review.             |
| 16, 17  | The sample ages, and recorded answers for all examples are too many.                                                       | Fixed: the sample names its commit, and test 3 uses stand-ins. |

### Approval and plan record

The owner approved this proposal in the project conversation on 2026-12-29 (KST). The agent had shown the report before and after. It named two decisions: the option name `--driver fxc`, and the time that appears only with this option. It said that the first step works on Windows only. It asked whether to settle the proposal with these two and to start the implementation. The owner answered: "네" (yes). The text was then made exact after the second review, inside that scope.

The merge of [PR #3324](https://github.com/typeshade/typeshade/pull/3324) records the acceptance.

### Configuration and validation record

**Delivery.** [PR #3409](https://github.com/typeshade/typeshade/pull/3409), head `612a9163`, merged as `85d4d052` on 2026-12-29 (KST). The owner had seen the output of the command on Windows and approved the merge in the project conversation.

**On a PC.** Windows, RTX 2080, Edge 159.0.4402.78 with `d3dcompiler_47.dll` 10.0.28000.2270, 2026-12-29 (KST), one run each. The first two rows ran at `968f0cac`, an earlier commit of the pull request.

| Program                                                | Link   | Slots | Whole command |
| ------------------------------------------------------ | ------ | ----- | ------------- |
| `capsule-corp-namek-class` before PR #3402             | 42.9 s | 16701 | 119.2 s       |
| `capsule-corp-namek-class` with PR #3402               | 24.3 s | 11561 | 75.7 s        |
| `capsule-corp-namek-class` with PR #3402 at `612a9163` | 25.9 s | 11561 | 76.1 s        |

**Tests of this proposal.**

| #   | Result                                                                                                                                                                                                                            |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Pass at `612a9163` on `windows-latest` with Node 24: 3 slots without the loop and 20 with it.                                                                                                                                     |
| 2   | Pass: `src/cli/explain/driver.test.ts`.                                                                                                                                                                                           |
| 3   | Pass: `src/cli/explain/driver.test.ts`.                                                                                                                                                                                           |
| 4   | Pass: `src/cli/explain/run-limited.test.ts` and the Windows job. On the PC, Edge with an endless page and a limit of 8 s ended with `limit`, and none of its processes was left.                                                  |
| 5   | Pass: `src/cli/explain/page.test.ts` for the comment, and the Windows job for a folder with a space and Korean letters. On the PC the count is the same in four folders, also with letters outside the code page of that Windows. |
| 6   | Pass: `src/cli/explain/driver.test.ts`.                                                                                                                                                                                           |

The four required checks passed on `612a9163`.

**Deviations.** The orchestrating agent accepted each one (OD-17).

1. Edge gets four switches that "How it runs" does not name: `--use-angle=d3d11`, `--ignore-gpu-blocklist`, `--disable-gpu-watchdog` and `--do-not-de-elevate`. They keep the link on Direct3D 11, let a long link end, and keep the output of an elevated terminal. Disposition: closed.
2. The limit of 5 minutes holds for the link and again for the count, so one row can take 10 minutes. The help text and `README.md` say so. Disposition: closed.
3. The sample and the impact estimate give 14900 slots. That count had no optimization flags. The command uses those of ANGLE's first try and gives 16701 for the same program. Disposition: closed.

**A defect found before the merge.** The first script compiled its binding with `Add-Type`, which starts `csc.exe`. That program cannot write to a folder with a letter outside the code page of Windows, so the count was `not read` on the English runner. The script now binds the functions of the DLL in memory.

**Not tested.** An elevated terminal, and a PC with a policy of a company.

## What it owes downstream

- `typeshade.github.io`: the command's page, in English and in Korean. Pending.
- `vscode-typeshade`: one line of the skill's text. Pending.
- `radiance`: nothing is owed. Its shaders were read for the measurement only.
