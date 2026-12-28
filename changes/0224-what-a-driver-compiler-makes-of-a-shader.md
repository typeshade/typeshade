---
id: '0224'
title: An author sees what a real driver compiler makes of a shader, with `typeshade explain --driver`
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

| Field                         | Record                                                                                                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0224, `draft`.                                                                                                                                                                   |
| Date and attribution          | 2026-12-28, KST (authorship). Written by an agent session after the owner asked for optimization and static analysis with FXC and similar tools. This row is not an approval.           |
| Applicability / Effectivity   | `src/cli/explain/`, and a repository gate under `scripts/`. WGSL and GLSL ES 3.00. No release version is assigned.                                                                      |
| Review baseline               | `main` at `1e2a4a1d`. The prototype ran on that tree at commit `b66848d1` of the pull request, with `typeshade/radiance` at `94dfc37` in the container and at its `main` on the runner. |
| Review and revision authority | The pull request that adds this file. Git records the revisions. The review and merge records of the pull request will establish the decisions.                                         |

## What changes

Change 0211 counts what TypeShade emits. It cannot say what a driver does with that text. This change adds the answer of a real driver compiler.

|        | An author who asks "why does this shader take 23 seconds to link on Windows?"                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------- |
| Before | `typeshade explain` gives characters, loops and texture reads. The driver's cost is found by removing code by hand. |
| After  | `typeshade explain --driver fxc src/scene.shade.ts` adds the driver's numbers, and the functions that cause them.   |

### The report

The layout is a **proposal**. The numbers are **prototype output** for `examples/gallery/capsule-corp-namek-class/`.

```text
main, @fragment, line 4255

  driver compiler: FXC (Windows SDK 10.0.26100.0), ps_5_0, /O2

  instructions                    14900
  temporary registers                29
  compile time on this machine     22 s

  without the body of     instructions
  Noise.hash12                    6017
  Noise.value                     6588
  Noise.fbm                       7502
```

### Rules of the report

1. The report without `--driver` does not change.
2. Each number names its compiler and the version of it. Numbers of two compilers are never added or compared.
3. A compile time appears only with `--driver`, and says "on this machine". This amends rule 3 of change 0211, which allows no milliseconds. The other half of that rule stays: the report gives no advice.
4. An instruction count is not a time on a GPU. The help text says so.
5. A driver compiler that is not installed is named, with the way to get it. The command then exits with 2. It downloads nothing.
6. A function is named as the author wrote it. No generated name or text appears.
7. "Without the body of" is an experiment: the tool empties one function and compiles again. The emptied function returns zero, so the driver can also remove code that used its result. The rows do not add up to the total.

### The compilers

| Name   | What it stands for                                                 | Where it runs | Prototype                      |
| ------ | ------------------------------------------------------------------ | ------------- | ------------------------------ |
| `radv` | An AMD GPU on Linux, through Mesa's own compiler. No GPU is needed | Linux         | Ran, 60 entries                |
| `fxc`  | WebGL2 on Windows, through ANGLE on D3D11                          | Windows       | Ran, 83 programs               |
| `dxc`  | WebGPU on Windows, through Dawn on D3D12                           | Windows       | Creation time only, 70 entries |

AMD's RGA and Arm's `malioc` are not in this proposal (Alternatives).

### The gate of this repository

`bun run gate:driver` compiles a fixed corpus with `radv` and compares the counts with a recorded baseline. It adds no author-facing name, and the criteria of `changes/README.md` ask no proposal for it. It is written here because the command and the gate share one module.

## Why

### What the prototype measured

All of these are **facts** of 2026-12-28 (KST). The Windows runs used a GitHub `windows-latest` runner with no GPU: Microsoft Basic Render Driver, Chromium 156.0.8078.4 ([run 52278499359](https://github.com/typeshade/typeshade/actions/runs/52278499359)). The Linux runs used Mesa 25.2.8 with `RADV_FORCE_FAMILY`, and the SPIR-V that Tint wrote in Chromium 159.0.8154.112.

**1. FXC finds a problem that no gate of this repository sees.** The gallery example `capsule-corp-namek-class` took 27.4, 25.0 and 22.4 s to link through ANGLE on D3D11. The next slowest of the 83 programs took 0.7 s. `fxc.exe` alone, on the HLSL that ANGLE gave it, took 22.5 s. So the time is FXC's.

**2. Emptying one function at a time names the cause.** The whole program has 14900 instructions. With `Noise.hash12` empty it has 6017. The text of that function is three lines, and 0211 does not list it among the largest. The HLSL calls it 51 times in the text, and FXC inlines each call. Each of the 56 experiments gives an instruction count that does not depend on the load of the machine. Their times do: three ran at once, and most took longer than the whole program alone.

**3. RADV gives instructions, registers, spills and an estimated latency with no GPU.** It compiled 58 compute entries of the engine in `typeshade/radiance` in 2.4 s in total, in a Linux container.

**4. The driver already does most of what the optimizer does, on this corpus.** The prototype emitted `radiance` at `O0`, `O1` and `O2` and compiled 60 compute entries for `navi21`:

| Sum over 60 entries          |      O0 |      O1 |      O2 |
| ---------------------------- | ------: | ------: | ------: |
| Instructions                 |   88195 |   78297 |   78002 |
| Estimated latency            | 1018612 | 1027740 | 1022890 |
| Estimated inverse throughput |  900864 |  909967 |  883983 |

- 40 of the 60 entries have the same estimated latency at `O0` and `O2`, 9 are better and 11 are worse. On `navi31` the counts are 40, 8 and 12.
- `gi.mean` gains most: 1102 to 606 instructions. `licm` moves `textureDimensions` and a `log2` out of a loop of 256 turns, and RADV does not do that.
- `etcenc.etc2rgb` loses: 39% fewer instructions, and 4% more estimated latency.

**5. FXC takes longer than DXC.** Dawn created 63 compute pipelines of `radiance` in 23.9 s with DXC turned off. With DXC it created 70 in 6.8 s. `sand.bake` took 10.5 s against 1.2 s.

### What the prototype did not show

- **The program of issue #2638.** The small copy that change 0211 uses linked in about 44 ms, not in 2 to 3 s. The issue's own shader is not public, so its cause is not confirmed.
- **A time on a GPU.** The estimated latency of RADV is Mesa's model. For a loop whose turns the driver does not know, the model assumes a number. No row was compared with a GPU timestamp.
- **Fragment and vertex entries on RADV**, except one small program. `mesh`, the largest file of `radiance`, has no compute entry.
- **The label of the "DXC turned off" run.** The prototype set Dawn's switch, and did not read back which compiler ran.
- **The instructions of DXC.** Only its times were read.

### What follows

These are **inferences** from facts 1 to 4:

- An optimizer pass should be judged by a driver's result. Emitted characters and instruction counts alone are not enough, as `etcenc` shows.
- The gain is in what a driver cannot do: a texture query in a loop, a function that is inlined 51 times, and facts that only TypeShade knows.
- The gate belongs on `radv`, because the CI runners are Linux.

### Alternatives

- **Ship the output of FXC.** Not possible. A browser takes WGSL or GLSL, and no compiled shader.
- **FXC only.** It runs on Windows only and stands for one path. `radiance` uses WebGPU, which FXC does not serve by default.
- **RGA.** Its release runs offline modes with no AMD GPU. The download failed to unpack in the prototype, so it did not run. RADV covers the same GPUs from a system package.
- **`malioc`.** The best answer for phones. The terms for use in CI were not confirmed, so it waits.
- **Mesa's other compilers** (Intel, Adreno, Mali). Not tried. They could join later as further names.
- **A range analysis that removes the wrappers of a checked division and conversion** (issue #2638, item 3). It is an optimization with its own proof, and not a report. The gate would measure it.
- **A line for each instruction.** FXC can print source lines, but they are lines of ANGLE's HLSL. Emptying functions needs no map.

## Owner's decisions

- OD-3: the author writes nothing new in a shader. What the numbers show is work for the compiler first.
- OD-6: nothing is released, so the option and the JSON can still change.
- OD-13: a missing compiler, a refused target and an unknown number are each named.
- OD-14: `--driver` and its three values are names that an author types, so the owner sees them first (Question 1).
- OD-21: the work is done by a command and in CI, never in the browser of a user.

This proposal reverses no entry. It amends rule 3 of change 0211 (Question 2).

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name of the language, no rule, no diagnostic code and no surface form. It adds an option of a subcommand.

## What it touches

- `src/cli/explain/` and `src/cli/parse-args.ts`: the option, the text and the JSON. The JSON gains an optional `driver` record, which does not raise `version`.
- `scripts/`: the gate and its baseline. `.github/workflows/ci.yml`: one step, not a required check at first.
- `README.md`, `docs/dx.md`, `docs/performance.md`, `AGENTS.md`, `src/cli/AGENTS.md`.

### Milestones, one pull request each

1. **M1.** The gate on `radv`, with the compute entries of the examples. No author-facing change.
2. **M2.** `--driver radv` and `--driver fxc`, with the counts and the compile time.
3. **M3.** "Without the body of", for both.
4. **M4.** `--driver dxc`.

Separate work, not part of this proposal: a fix that makes `capsule-corp-namek-class` link faster, and a look at the 11 entries that `O2` makes worse.

### Tests

1. A program with a known loop and texture read gives the expected change of the counts when each is removed.
2. The gate fails on a baseline that was made worse by hand.
3. A missing compiler gives its sentence and exit status 2.
4. No line of the report holds a name that the source does not have, over all examples.
5. The report without `--driver` is byte-identical to the one before.

### Draft impact estimate

- **Dependencies.** The prototype took the driver's input from Chromium (Dawn's `dump_shaders`, and `WEBGL_debug_shaders`). A published command cannot ask every author for Playwright. M2 must find another way to run Tint and ANGLE, or name a browser as a requirement. This is **not resolved**.
- **RADV.** `RADV_FORCE_FAMILY` is a variable for Mesa's developers, and a new Mesa version changes the counts. The gate therefore pins the version.
- **Bundle size.** None expected: only `src/cli/` and `scripts/` change.
- **Time in CI.** 58 entries took 2.4 s in RADV. The emit and the start of Chromium come on top and were not measured apart.
- **Duration of the work.** Not estimated.

### Questions for the owner

1. **Is `--driver radv|fxc|dxc` the name?** Recommendation: yes. The other choice is a subcommand of its own, and an author then learns a second word for one report.
2. **May the report show a compile time when the author asks for a driver?** Recommendation: yes, with "on this machine". Without it, the 22 s of the example above cannot be shown.
3. **Is M1 the start, before any author-facing work?** Recommendation: yes. It serves the optimizer at once, and the open question on dependencies does not hold it.

### Independent review record

Not done yet. The proposal is not ready for the owner's decision until this record is filled.

### Approval and plan record

This record does not yet apply. Acceptance will require the independent review, the owner's answers to the questions, and the approved revision and scope.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing pull requests, the versions of each driver compiler, and the results of Tests 1 to 5.

## What it owes downstream

- `typeshade.github.io`: the command's page, in English and in Korean. Pending.
- `vscode-typeshade`: one line of the skill's text. Pending.
- `radiance`: nothing is owed. Its shaders were read for the measurement only.
