---
id: '0224'
title: An author sees what FXC makes of a shader, with `typeshade explain --driver fxc`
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
    what: The page of the command gains the `--driver` option of `typeshade explain`, in English and in Korean, with one report. Not searched. compiler-changes.md records 0224
  - repo: vscode-typeshade
    what: The skill's text on the command gains one line on `--driver`. No editor feature is owed. Not searched. compiler-changes.md records 0224
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0224, `draft`.                                                                                                                                                         |
| Date and attribution          | 2026-12-28, KST (authorship). Written by an agent session after the owner asked for optimization and static analysis with FXC and similar tools. This row is not an approval. |
| Applicability / Effectivity   | `src/cli/explain/`, for the GLSL ES 3.00 of an entry, on Windows. No release version is assigned.                                                                             |
| Review baseline               | `main` at `1e2a4a1d`. The prototype ran on that tree at commit `b66848d1` of the pull request, with `typeshade/radiance` at `94dfc37`.                                        |
| Review and revision authority | [PR #3324](https://github.com/typeshade/typeshade/pull/3324). Git records the revisions. The review and merge records of the pull request will establish the decisions.       |

## What changes

Change 0211 counts what TypeShade emits. It cannot say what a driver does with that text. This change adds the answer of a real driver compiler.

|        | An author who asks "why does this shader take 23 seconds to link on Windows?"                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------- |
| Before | `typeshade explain` gives characters, loops and texture reads. The driver's cost is found by removing code by hand. |
| After  | `typeshade explain --driver fxc src/scene.shade.ts` adds FXC's instruction count and the link time.                 |

### The report

The layout is a **proposal**. The numbers are **measured** for `examples/gallery/capsule-corp-namek-class/` on the PC of the impact estimate.

```text
main, @fragment, line 4255

  driver compiler: FXC (d3dcompiler_47.dll 10.0.26100.10248), ps_5_0
    instructions                  14900
    link time on this machine      45 s
```

### Rules of the report

1. The report without `--driver` does not change.
2. Each number names its compiler and the version of it. Numbers of two compilers are never added or compared.
3. A link time appears only with `--driver`, and says "on this machine". This amends rule 3 of change 0211, which allows no milliseconds. The other half of that rule stays: the report gives no advice.
4. An instruction count is not a time on a GPU. The help text says so.
5. What the command needs and does not find is named: Windows, Microsoft Edge, or the DLL. The command then exits with 2. It downloads nothing. When only the instruction count cannot be read, the report says so and still gives the link time.
6. A function is named as the author wrote it. No generated name or text appears.
7. An entry with no WebGL2 form has no row of FXC, and the report says so. FXC does not serve that entry in a browser.
8. The command starts Edge with a new profile folder of its own and removes the folder at the end. It never uses the profile of the author. It opens no page of the network, and it draws nothing.

### The compilers

The scope of this proposal is `fxc`. The other two were measured in the prototype. Each joins through an amendment of this file, because `radv` has no answer for Mesa 26 yet and `dxc` gives no instruction count yet.

| Name   | What it stands for                                                              | Where it runs | Prototype                      |
| ------ | ------------------------------------------------------------------------------- | ------------- | ------------------------------ |
| `radv` | An AMD GPU on Linux, through Mesa's own compiler. No GPU is needed with Mesa 25 | Linux         | Ran, 60 entries                |
| `fxc`  | WebGL2 on Windows, through ANGLE on D3D11                                       | Windows       | Ran, 83 programs               |
| `dxc`  | WebGPU on Windows, through Dawn on D3D12                                        | Windows       | Creation time only, 70 entries |

AMD's RGA and Arm's `malioc` are not in this proposal (Alternatives).

### The gate of this repository

`bun run gate:driver` compiles every example with `radv`, once as the base compiler emits it and once as this checkout does, and compares the instruction counts of the same run. There is no recorded baseline, so a new Mesa version cannot fail it. It fails when an entry grows by more than 5% and at least 16 instructions, or is no longer compiled. It does not use the estimated latency. [PR #3329](https://github.com/typeshade/typeshade/pull/3329) holds it. It adds no author-facing name, and the criteria of `changes/README.md` ask no proposal for it. It is written here because it came from the same prototype.

## Why

### What the prototype measured

All of these are **facts** of 2026-12-28 (KST). The Windows runs used a GitHub `windows-latest` runner with no GPU: Microsoft Basic Render Driver, Chromium 156.0.8078.4 ([run 52278499359](https://github.com/typeshade/typeshade/actions/runs/52278499359)). The Linux runs used Mesa 25.2.8 with `RADV_FORCE_FAMILY`, and the SPIR-V that Tint wrote in Chromium 159.0.8154.112.

**1. FXC finds a problem that no gate of this repository sees.** The gallery example `capsule-corp-namek-class` took 27.4, 25.0 and 22.4 s to link through ANGLE on D3D11. The next slowest of the 83 programs took 0.7 s. `fxc.exe` alone, on the HLSL that ANGLE gave it, took 22.5 s. So the time is FXC's.

**2. Emptying one function at a time gives candidates.** The whole program has 14900 instructions. Three functions near the entry leave 2, 28 and 688, because nearly all of the program hangs on them. With `Noise.hash12` empty it has 6017. The text of that function is three lines, and 0211 does not list it among the largest. The HLSL calls it 51 times in the text, and FXC inlines a call (inference). No rewrite that keeps the values was tried, so `hash12` is not confirmed as the cause. Each of the 56 experiments gives an instruction count that does not depend on the load of the machine. Their times do: three ran at once, and most took longer than the whole program alone. The 56 experiments took 1760 s of process time, about 10 minutes.

**3. RADV gives instructions, registers, spills and an estimated latency with no GPU.** It compiled 60 compute entries of the engine in `typeshade/radiance`. The compiles took 1.2 s, and the whole script 2.4 s, in a Linux container. The SPIR-V came from Chromium on its SwiftShader adapter, so that adapter's features shaped it. `vis` and `atomicproof` need a feature that it lacks, and they are left out.

**4. The driver already does most of what the optimizer does, on this corpus.** The prototype emitted `radiance` at `O0`, `O1` and `O2` and compiled 60 compute entries for `navi21`:

| Sum over 60 entries          |      O0 |      O1 |      O2 |
| ---------------------------- | ------: | ------: | ------: |
| Instructions                 |   88195 |   78297 |   78002 |
| Estimated latency            | 1018612 | 1027740 | 1022890 |
| Estimated inverse throughput |  900864 |  909967 |  883983 |

- 40 of the 60 entries have the same estimated latency at `O0` and `O2`, 9 are better and 11 are worse. Only 3 are better and 6 are worse by more than 1%. On `navi31` the counts are 40, 8 and 12.
- `gi.mean` gains most: 1102 to 606 instructions, and more inverse throughput than the whole sum gains. `licm` moves `textureDimensions` and a `log2` out of a loop of 256 turns, and the `O0` result does not show that RADV did it.
- `etcenc.etc2rgb` is **unresolved**: 39% fewer instructions, and 4% more estimated latency. Its branches fall from 331 to 87. The two forms may hold different loops, and the model then compares known turns with assumed ones.

**5. FXC takes longer than DXC.** Dawn created the 63 compute pipelines of `radiance` that both can hold in 23.9 s with DXC turned off, and in 6.3 s with DXC. FXC was faster on 20 of them. Each configuration ran once. `sand.bake` took 10.5 s against 1.2 s.

### What the prototype did not show

- **The program of issue #2638.** The small copy that change 0211 uses linked in about 44 ms, not in 2 to 3 s. The issue's own shader is not public, so its cause is not confirmed.
- **A time on a GPU.** The estimated latency of RADV is Mesa's model. For a loop whose turns the driver does not know, the model assumes a number. No row was compared with a GPU timestamp.
- **Fragment and vertex entries on RADV**, except one small program. `mesh`, the largest file of `radiance`, has no compute entry.
- **The label of the "DXC turned off" run.** The prototype set Dawn's switch, and did not read back which compiler ran.
- **The instructions of DXC.** Only its times were read.
- **Emptying a function on RADV.** It ran on FXC only.
- **An author's name for each function.** The experiment edited ANGLE's HLSL. Its rows include functions that TypeShade made (`_f2i`, `_flow12_shared`), and a function that TypeShade inlined has no row. `ShipMaterial.shade` and `Terrain.shade`, the two largest of `typeshade explain`, are such functions.

### What follows

These are **inferences** from facts 1 to 4:

- A driver's counts are a useful check of an optimizer pass. The estimated latency is not one until it is compared with a GPU, as `etcenc` shows.
- The gain is in what a driver does not do by itself, such as a texture query in a loop, and in facts that only TypeShade knows.
- The gate belongs on `radv`, because the CI runners are Linux.

### Alternatives

- **Ship the output of FXC.** Not possible. A browser takes WGSL or GLSL, and no compiled shader.
- **FXC only.** It runs on Windows only and stands for one path. `radiance` uses WebGPU, which FXC does not serve by default.
- **RGA.** Its release runs offline modes with no AMD GPU. The download failed to unpack in the prototype, so it did not run. RADV covers the same GPUs from a system package.
- **`malioc`.** The best answer for phones. The terms for use in CI were not confirmed, so it waits.
- **Mesa's other compilers** (Intel, Adreno, Mali). Not tried. They could join later as further names.
- **A range analysis that removes the wrappers of a checked division and conversion** (issue #2638, item 3). It is an optimization with its own proof, and not a report. The gate would measure it.
- **A line for each instruction.** FXC can print source lines, but they are lines of ANGLE's HLSL. Emptying functions in the IR, before the inliner, would need no map. That form was not tried.

## Owner's decisions

- OD-3: the author writes nothing new in a shader. What the numbers show is work for the compiler first.
- OD-6: nothing is released, so the option and the JSON can still change.
- OD-13 concerns language forms. The report follows its last part by analogy: a missing compiler, a refused target and an unknown number are each named.
- OD-14: `--driver` and `fxc` are names that an author types, so the owner saw them first (Question 1).
- OD-21: the work is done by a command and in CI, never in the browser of a user.

This proposal reverses no entry. It amends rule 3 of change 0211 (Question 2).

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name of the language, no rule, no diagnostic code and no surface form. It adds an option of a subcommand.

## What it touches

- `src/cli/explain/` and `src/cli/parse-args.ts`: the option, the text and the JSON. The JSON gains an optional `driver` record, which does not raise `version`.
- `scripts/driver-cost/` and `.github/workflows/driver-cost.yml`: the gate ([PR #3329](https://github.com/typeshade/typeshade/pull/3329)). It is not a required check.
- `README.md`, `docs/dx.md`, `docs/performance.md`, `AGENTS.md`, `src/cli/AGENTS.md`.

### Milestones, one pull request each

1. **M1** ([PR #3329](https://github.com/typeshade/typeshade/pull/3329), merged on 2026-12-28 as `ed20acac`). The gate on `radv`, with the compute and the fragment entries of the examples, and a scheduled job on Windows that times the FXC links. No author-facing change. Of the examples, 15 files hold a compute entry and 96 a fragment entry, so compute alone would miss most of them, and `radv` alone would miss fact 1.
2. **M2.** `--driver fxc`, with the instruction count and the link time, on Windows. On another system the command names what is missing and exits with 2.

**Later, not in the approved scope.** `radv` and `dxc` as further values, and a cost for each function of the author. Two prototypes of 2026-12-28 exist for the last one. One empties a function and compiles again; it took about 10 minutes for `capsule-corp-namek-class`. The other compiles each function alone with `radv`; it took 3.9 s and gave a number for 46 of the 73 functions that the fragment entry reaches. Each of these needs an amendment and the owner's answer on its report.

Separate work, not part of this proposal: a fix that makes `capsule-corp-namek-class` link faster (below), and a look at the 11 entries that `O2` makes worse.

**The cause of the slow link was found on 2026-12-29.** FXC's time grows about with the square of the instructions, and TypeShade copied a loop of 4 turns around a large callee. With one such loop kept as a loop that counts down, which FXC does not unroll, the link of the example fell from 45.0 to 21.8 s on the PC above (one link each), and the frame took about 3% longer. An earlier test with no unrolling showed no gain, because FXC unrolls a loop that counts up by itself. The fix is a pull request of its own.

### Tests

1. On the Windows runner, a program with a loop of 64 turns around a texture read gives more instructions than the same program without the loop.
2. A missing Edge, a missing DLL and a system that is not Windows give their sentences and exit status 2. These run on every system, with the search paths replaced.
3. The profile folder is gone after a run, and after a run that fails or passes its time limit.
4. No line of the report holds a name that the source does not have, over all examples. This uses recorded answers of the driver, so it runs on every system.
5. The report without `--driver` is byte-identical to the one before.

### Draft impact estimate

- **Dependencies.** None to install for `fxc`. Windows has Microsoft Edge and `d3dcompiler_47.dll`. A check of 2026-12-29 (KST) on one PC (RTX 2080, Edge 159.0.4402.78, DLL 10.0.26100.10248) ran `msedge --headless --dump-dom` on a page that links the program. In about 2 s it gave the link time on Direct3D 11 and the HLSL that ANGLE hands to FXC. The DLL, called from Windows PowerShell, then gave the instruction count. A PC with no GPU or with a policy that blocks Edge was not tried, so the command names what is missing (rule 5). For `dxc`, a WebGPU pipeline needs the debugging port of Edge, and the `WebSocket` of Node speaks to it. That run gave a creation time and no instruction count.
- **RADV.** `RADV_FORCE_FAMILY` is a variable for Mesa's developers, and Mesa 26 removed it: the driver of 26.2.4 says "Please use AMDGPU drm-shim now", and it gave no device on a GitHub runner. The gate therefore stays on Ubuntu 24.04 with Mesa 25.2. An author with Mesa 26 and no AMD GPU cannot use `--driver radv` in the form that was measured. The drm-shim was not tried. `radv` waits for that answer, and it is not in the approved scope.
- **Time of a run.** About 2 s for a small program, plus the link itself. The command needs a time limit, with a sentence that names it. A slow link is the case that the author asks about, so the limit is minutes and not seconds.
- **Bundle size.** None expected: only `src/cli/` and `scripts/` change.
- **Time in CI.** One more test file on the Windows runner. Not measured.
- **Duration of the work.** Not estimated.

### Questions for the owner

1. **Is `--driver fxc` the name?** Answered: yes, 2026-12-29.
2. **May the report show a link time when the author asks for a driver?** Answered: yes, 2026-12-29, and only with this option. There is a tension with principle 2 of `docs/dx.md`: "The generated code is never the explanation." A driver's count measures generated code. Change 0211 settled the same tension for characters: the report uses the count as a measure, and shows no generated text or name.
3. **Is M1 the start, before any author-facing work?** Done: M1 merged on 2026-12-28.

### Independent review record

Reviewer: an agent that did not write the proposal. Date: 2026-12-28, KST. Revision: the first draft of this file in PR #3324. Verdict: not ready until findings 1 to 5 are fixed.
The author recomputed the numbers of findings 2 and 4 to 8 from the raw data, and each one holds. The reviewer has not read this revision.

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

### Approval and plan record

The owner approved this proposal in the project conversation on 2026-12-29 (KST). The agent had shown the report before and after, with the numbers of the sample above. It named two decisions: the option name `--driver fxc`, and the time that appears only with this option. It said that the first step works on Windows only. It asked whether to settle the proposal with these two and to start the implementation. The owner answered: "네" (yes).

The approved scope is M2. The merge of [PR #3324](https://github.com/typeshade/typeshade/pull/3324) records the acceptance.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing pull request, the versions of Edge and of the DLL, and the results of Tests 1 to 5.

## What it owes downstream

- `typeshade.github.io`: the command's page, in English and in Korean. Pending.
- `vscode-typeshade`: one line of the skill's text. Pending.
- `radiance`: nothing is owed. Its shaders were read for the measurement only.
