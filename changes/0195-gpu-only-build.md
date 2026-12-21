---
id: '0195'
title: A build that targets only GPU tiers leaves out the CPU runtime, the intrinsics, the libm and the CPU form of each kernel and entry
status: accepted
rules:
  - '11.7'
  - '11.11'
surface:
  - 64
exports:
  - TypeshadeViteOptions
  - HostFaceOptions
  - HostFace
  - TypeshadeTiers
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: radiance
    what: The engine's build passes the new value and its size check moves to the new numbers. Not searched.
  - repo: typeshade.github.io
    what: The Vite plugin options page and the API reference of `TypeshadeViteOptions`, in English and in Korean. Not searched.
  - repo: vscode-typeshade
    what: The skill's text on the plugin options. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0195`, `status: draft`. The front matter is the lifecycle authority.                                                                                                                                                        |
| Date and attribution          | Drafted 2026-12-15 UTC by a Claude agent (Sonnet) for the orchestrating session. Revised the same day after an independent review and after the owner's answers. The date records authorship. The approval is in "Approval and plan record". |
| Applicability / Effectivity   | The Vite plugin (`src/vite.ts`), the generated module (`src/compiler/ts/host-module.ts`), the host runtime edges to the CPU tier (`src/runtime/host/`, `src/core/host-kernel.ts`, `src/core/host-entry.ts`). No release version (OD-6).      |
| Review baseline               | `origin/main` at `8ab96caf`, after pull request #2335 (`760a4cf2`).                                                                                                                                                                          |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. No PR number is assigned when this text is written. The need is issue #1259.                                                                                         |

## What changes

This proposal changes what a build puts in the page of a host. It adds no construct to a `"use typeshade"` file. It does not implement anything.

### The problem, measured

The measurement is the comment of 2026-12-15 on issue #1259. Compiler `8ab96caf`, Vite 7.3.7, bun 1.4.4. The page imports `createDevice`, one kernel function and one `@fragment` entry, and never opens the CPU tier.

- **[fact] A splitting bundler.** The static closure of the page is 323,611 bytes (111,385 gzip). Of its 555,966 bytes before minification, `libm` is 44,112, `rhi/cpu*` 43,037 and `cpu-runtime*` 22,752. Together they are 109,901 bytes (19.8%).
- **[fact] `libm` and `cpu-runtime` come from the emitted module.** A build of `createDevice` alone with no `.shade` module has neither. The emitted module carries a generated JavaScript form of each function (`generateModuleJs`, `src/compiler/ts/host-module.ts:2`) and builds it with `createCodegenRuntime`. That call needs `cpu-runtime`. `src/core/cpu-runtime/builtin-tables.ts` imports `libm`.
- **[fact] The generated form is not used by the CPU tier alone.** The review of this proposal found these readers on the GPU tiers:
  - `rangesOf` (`src/core/host-kernel.ts:1760`) calls `cpu.F[loop.range]`. It runs whenever a kernel has a GPU form (`:1148`).
  - `tailResult` (`:1513`), `glRange` (`:1846`) and `finishOnHost` (`:2303`) read it, as do the made kernels (`src/core/host-kernel-made/capacity.ts`, `making.ts`).
  - The emitted module calls `${MOD}.F[...]` and `${MOD}.C[...]` for an exported helper, an exported constant and a default of an optional parameter (`host-module.ts:122`, `:134`, `:141`, `:188`). Rules 8.20 and 8.21 make those calls synchronous, on every tier.
- **[inference] Two forms.** The generated form splits into a _host form_ and a _CPU-tier form_. The host form is the range, tail, finish and capacity functions, helpers, constants, class members and parameter defaults. Every tier needs it. The CPU-tier form is the body of each entry and each loop. Only a CPU call runs it. Only the second form can leave a GPU-only build. The split is not built, and its size is unknown.
- **[inference] The host form may still pull all of `libm`** through `builtin-tables.ts`. If so, the build needs the builtin tables split by use. The implementation measures it before it keeps any target.
- **[fact] `rhi/cpu*` is still a static edge** after #2335. The heavy edges are `src/runtime/host/draw-runtimes.ts:5` (`cpuDevice`, built synchronously at `:93`) and `src/runtime/host/entry-program.ts:41` (`holdValue`). Lighter edges also exist: `entry-manifest.ts:16`, `draw-manifest.ts:23` and `src/runtime/cpu-program.ts:7` (`CPU_PROGRAM`, a `Symbol.for` and types, which can stay static), `src/runtime/device/texture-options.ts:1` (`FORMATS`) and `src/rhi/mipmaps/generate.ts:11` (`cpuMipmaps`).
- **[fact] A bundler that does not split** inlines every `import()`. The no-split Vite build is 716,582 bytes (234,370 gzip). The no-split bun build of `createDevice` alone is 658,624 bytes (211,942 gzip). A dynamic import gains nothing there.
- **[fact] `intrinsics.ts`** is 0 bytes in the splitting closure and 49,038 in the no-split build. It enters with the fuse planner chain. Proposal 0183 and OD-19 own that chain. This proposal does not touch it.
- **[fact] The bun measurement has no emitted module.** In it the CPU tier is about 25 KB of 658 KB. A plugin option does nothing there. Only design 3 or 4 reaches it. This proposal states that case as not met by designs 1 and 2.

### Before and after, for a host

The `"use typeshade"` file does not change. The host source does not change. One line of the build configuration changes.

Before:

```ts
// vite.config.ts
export default defineConfig({ plugins: [typeshade()] });

// host.ts
const device = await createDevice({ prefer: ['webgpu', 'webgl2'] });
```

After (the recommended design):

```ts
// vite.config.ts
export default defineConfig({ plugins: [typeshade({ tiers: ['webgpu', 'webgl2'] })] });

// host.ts: unchanged
const device = await createDevice({ prefer: ['webgpu', 'webgl2'] });
```

A list without `'webgl2'`, such as `tiers: ['webgpu']`, does not type-check, and the plugin refuses it with "tiers must keep 'webgl2'".

The host writes the tier list twice: in `tiers` and in `prefer`.

A host that calls an exported helper or reads an exported constant keeps working after (the host form stays in every build). A host that calls an entry or kernel that only the CPU tier can run (Question 3) fails to build with a message that names the call.

The numbers after are unknown until the implementation measures them. The target is that the CPU-tier form and the CPU runtime leave the build, in a splitting and in a non-splitting Vite build. How much of the 109,901 bytes that is, is unknown until the host form is split out.

### Designs

The designs are cumulative: 1 is the base. Designs 2, 3 and 4 are alternatives for the part that needs a name.

**Design 1. The CPU-tier form moves behind a lazy module, and the CPU edges become dynamic (recommended, stage 1; adds no name).**

1. The plugin splits the generated form into the host form and the CPU-tier form. The host form stays in the module and stays synchronous (Rules 8.20 and 8.21, which no later tier changes). The CPU-tier form goes in a second generated module, reached by the query mechanism of 0183 (`typeshade-gl`). The CPU tier awaits it before its first CPU call of the module. A call on a GPU tier never waits for it.
2. The heavy edges (`draw-runtimes.ts:5`, `entry-program.ts:41`, `texture-options.ts:1`, `mipmaps/generate.ts:11`) become dynamic imports or move to a light module. `CPU_PROGRAM` stays static.
3. The builtin tables of `cpu-runtime` split by use, if the measurement of the host form needs it.

Gain: a splitting bundler leaves the CPU tier out of the eager closure. Limit: a bundler that does not split inlines the modules, so the bytes stay. Design 1 alone does not meet the need of #1259 for such a bundler.

**Design 2. The plugin names the tiers; the list can leave out the CPU tier only (recommended, stage 2; adds one name; the owner chose this shape on 2026-12-15).** `TypeshadeViteOptions` gains `tiers`. The default is all tiers, so nothing changes for a host that omits it. The list must keep `'webgpu'` and `'webgl2'` (OD-11, OD-15). Two things enforce this:

- The type is `TypeshadeTiers`: a list that starts with `'webgpu'`, `'webgl2'` and may add `'cpu'` and `'wasm'` after them. A list without the first two does not type-check.
- The plugin throws at the start of the build for any other list, with a message that names the missing tier. A host that does not use TypeScript gets the same refusal.

- When `'cpu'` is absent, the plugin writes no CPU-tier form. It replaces each heavy CPU module (`rhi/cpu.js`, the `cpuDevice` barrel, `cpu-runtime`'s heavy parts) with a stub that has the same exports and throws "the cpu tier is not in this build". An empty module would fail in Rollup with "is not exported". A test builds a page in a splitting and in a non-splitting build and checks that no CPU module remains.
- `prefer` stays a run-time list. When it names a tier that the build left out, `createDevice` skips it with a `SkippedTier` whose reason is "not in this build". A `prefer` that leaves no tier throws today's error with that reason. `configure({ prefer })` and a kernel call with no device do the same: with no CPU tier in the build, a call with no device and no GPU throws the same error.
- The plugin never writes less GLSL than today. This is not design 1A of proposal 0183: no tier of the GPU pair can leave a build, so the part of 0183 Question 3 that guarded OD-11 and OD-15 stands.
- A build that omits `'cpu'` omits `'wasm'` too (proposal 0042). A list that names `'wasm'` and no `'cpu'` still needs `rhi/cpu` and the CPU program, because the wasm tier holds the software `RhiDevice`. The implementation of 0042 settles that case. This proposal does not.
- The host form stays in every build. Exported helpers, constants and classes keep working. The build refuses only a call that no GPU tier can run (Question 3).

Cost: a new option (OD-14), and a host that lists tiers removes the CPU tier from its build. OD-11 and OD-15 make the tiers part of TypeShade, and the default keeps all of them. Proposal 0183 (Question 3, answered 2026-12-11) declined a `targets` option that could leave out WebGL2. This proposal revisits that answer in part (OD-16): the option may leave out the CPU tier only, and it never leaves out WebGL2. The cost that 0183 recorded stays: a host that lists tiers must keep the list in step with `prefer`.

**Design 3. A separate runtime entry** (for the bun case, which has no plugin)**.** `typeshade/runtime/gpu` exports `createDevice` with no CPU tier, and the emitted modules import it when the plugin knows the build. It needs no option for the runtime half. The emitted modules still need the plugin to omit the CPU form, so the plugin needs a value anyway. A name would exist in two places (the entry and the option). Not recommended. A bundler with no plugin, such as the bun build of the issue, would use this entry. See Question 2.

**Design 4. Build-time constants.** The runtime guards each CPU edge with a constant (`__TYPESHADE_CPU__`) that a bundler replaces. Every bundler supports a constant, and a minifier drops the dead branch. Not recommended: a host would write the constant by hand, in a form that differs from bundler to bundler. A missing one silently keeps the bytes, and OD-13 reads against silence.

### What stays

The CPU tier stays available when asked for (OD-11): the default build has it, and `tiers` with `'cpu'` has it. The CPU oracle (`compile()`, `typeshade/emit`) is not part of a page build and is not touched. Proposal 0174 milestone 4 (removal of `createRuntime` and the like) belongs to another session and is not touched here.

## Why

[fact] Issue #1259 records two downstream measurements. The engine (`radiance`) and a WebGPU forest proof of concept each ship a page that never opens the CPU tier. The proof of concept counts shipped bytes as a goal, and it blocks the move to the Device.

[inference] Design 1 alone cannot meet the need, since the second measurement used a bundler that does not split. A compile-time decision is the only one that a non-splitting bundler can use. The compiler cannot make it alone, because `prefer` is a run-time value and a page may build a tier list at run time. Hence the option.

[inference] Design 2 is the smaller of the two options that carry a name. Design 3 needs the option as well. Design 4 puts the work on the author (OD-3).

Assumptions that the implementation must check:

- The CPU-tier form moves to a lazy module with no call of Rule 8.21 turning asynchronous. A helper, a constant and a parameter default use the host form, which stays eager.
- The first kernel call on a CPU tier waits for one fetch. The call layer already awaits on that path. The implementation checks it.
- Vite and Rollup split `import()` of a module that the plugin emits, as they split the GLSL module of 0183.
- An empty module for the CPU runtime does not break `vite dev`.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3: the compiler does the work. Design 1 adds no name. Design 2 adds one option, because the compiler cannot know a run-time `prefer`.
- OD-6: nothing is released. An internal type change owes no warning release.
- OD-9: the compiler may emit the generated form in two modules. The entry is not one-to-one with the source.
- OD-11 and OD-15: the tiers stay whole. The default keeps every tier, and a host removes the CPU tier from its own build only when it asks.
- OD-18: the bundle budgets follow it. The implementation sets each budget to the measured number.
- OD-19: the fuse planner and the baked plan are not touched. Proposal 0183 owns them.

## Questions for the owner

The orchestrating session asked these questions in Korean on 2026-12-15, with the recommendations above. It asked a fifth thing in the same message: a separate issue for `createDevice` pulling the compiler (`core/passes`, `core`) into a non-splitting bundle. The owner closed the message "이렇게 진행할까요?" and answered: "네". The orchestrating session opens that issue. This proposal does not cover it.

Each item gives the action, the reason, the risk and whether it can be undone. The recommendation is first.

1. **Add the option `tiers` to `TypeshadeViteOptions`, after design 1 ships, in alternative (c): it can leave out the CPU tier only.**
   - Action: yes. Reason: a non-splitting bundler cannot drop the CPU code any other way that adds no host-side name (design 4).
   - Risk: 0183 (Question 3) declined a `targets` option on 2026-12-11. This answer revisits it in part (OD-16), and the cost 0183 recorded stays (OD-11, OD-15).
   - Undo: remove the option in a later proposal (OD-6). Alternatives: (b) design 1 only; (a) a list that can also leave out WebGL2 (not recommended: it reverses the guard of OD-11 and OD-15).
   - **Answered (2026-12-15): yes, alternative (c).**
2. **The name.** Action: `tiers`. Reason: it matches `prefer`, `TIERS` and `Tier`, so the host learns no new word. Risk: the host keeps two lists in step. Undo: a rename before release (OD-6). Alternatives: `targets` (0183), `backends` (the name of `RhiDevice`'s list, a different list). **Answered (2026-12-15): `tiers`.**
3. **A call that only the CPU tier can run, in a build with no CPU tier.** Action: the build refuses it, with a message that names the call. Reason: OD-13 reads against silence, and the author learns it at the build. Risk: a downstream module fails to build. Undo: the alternative, a throw at run time, is a small change. Exported helpers, constants and classes are not refused (the host form stays). **Answered (2026-12-15): the build refuses it, naming the call.**
4. **A non-plugin entry (design 3).** Action: not now. Reason: the bun case of #1259 has no emitted module, so its CPU part is small (about 25 KB of 658 KB) and its large part is out of scope. Risk: that downstream gets nothing from this proposal. Undo: a later proposal adds the entry. **Answered (2026-12-15): no entry now.**

## Why the compiler cannot do it

Design 1 adds no author-facing name. Design 2 adds the option `tiers`. The compiler cannot decide it from the program: `createDevice({ prefer })` takes a list that a page may compute at run time, and a page may open a tier that no source line names. Only the host knows that its build never runs the CPU tier. A shorter form: the compiler can split the two forms with no name (design 1), and only the removal from a non-splitting build needs a word. This is an option of the plugin and not a construct of the language, so no rule changes.

## What it touches

- Rule 11.11 names the order of `createDevice({ prefer })`. It gains the sentence that a tier the build left out is skipped with the reason "not in this build".
- Rule 11.7 defines the CPU tier as the code that runs a host call, written into the module as module code. Design 1 moves part of that code to a second module. The rule is read again and its wording follows.
- Rules 8.20 and 8.21 are read again. They hold: the host form stays synchronous.
- Surface §64 (calling a module from host code): the plugin options row gains `tiers`.
- Exports: `TypeshadeViteOptions` gains `tiers`. `HostFaceOptions` gains the matching value, since the face writer omits the CPU form. Stage 1 adds `cpuModule` to `HostFaceOptions` and `cpu` to `HostFace`, the text of the second module, as `gl` is the text of the GLSL module (change 0183). Each is baked in `src/__api__/surface.md` (`bun run bake:api-surface`).
- The generated module and the face: `src/compiler/ts/host-module.ts`, `src/compiler/ts/host-face/`, `src/vite.ts`, `src/vite-planner.ts`.
- The runtime edges: `src/runtime/host/draw-runtimes.ts`, `src/runtime/host/entry-manifest.ts`, `src/runtime/host/entry-program.ts`, `src/core/host-kernel.ts`, `src/core/host-entry.ts`.
- `vite dev` and the plugin cache key (`src/vite.ts`, the `JSON.stringify([...])` key) gain the new value.
- Bundle budgets (OD-18): `typeshade/runtime` and `typeshade/vite` move. The implementation measures each number and sets each budget to it.
- Tests of both halves (`CLAUDE.md`): the option adds no program an author writes, so the language service half is unchanged. The tests assert that a face with `tiers` without `'cpu'` holds no CPU form, that a WebGPU and a WebGL2 run give the same bits as before, and that a page build has none of the CPU modules in a split and in a non-split build. A `prefer` that names a left-out tier gets the skip record.
- The user journeys (`AGENTS.md`, tests): a journey builds the packed tarball with `tiers` and checks that no `libm`, `cpu-runtime` or `rhi/cpu` module is in the output.
- Docs: `docs/use-typeshade-surface.md` §64, change 0085's text on the executors if it names the CPU form, and `reqs/` after `bun run reqs:sync`.

### Draft impact estimate

- Known: the files named above.
- Known: no manifest schema change.
- Unknown: the bytes after each stage, the number of modules that call a synchronous helper (Question 3), the time of the work. No duration or cost is estimated, since the basis does not exist before the measurement of stage 1.
- Decisions settled before acceptance: Questions 1 to 4, answered on 2026-12-15.
- Dependencies: proposal 0183 (the lazy-module mechanism of its design 1B). Proposal 0042 (the `'wasm'` tier name). Neither is changed.

### Independent review record

One independent review ran. Reviewer: an Opus agent. Date: 2026-12-15. Revision reviewed: `735c9d4`. Sixteen findings. The author of this revision answered each one.

| #   | Finding                                                                                             | Disposition                                                                                                        |
| --- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 1   | Blocker. The generated form also runs on GPU tiers (`rangesOf` and others), so it cannot all leave. | Fixed. "The problem" and design 1 split a host form and a CPU-tier form. The author checked `host-kernel.ts:1760`. |
| 2   | Blocker. A lazy host form conflicts with Rule 8.21.                                                 | Fixed. The host form stays eager. Only the CPU-tier form is lazy.                                                  |
| 3   | Question 3 would refuse exported helpers, which Rules 8.20, 8.21 and 11.7 admit.                    | Fixed. The host form stays. Question 3 names only calls that no GPU tier can run.                                  |
| 4   | Front matter and touches miss Rules 11.7, 8.20, 8.21 and the 11.11 change.                          | Fixed.                                                                                                             |
| 5   | The list of static CPU edges is incomplete and mixes heavy and light.                               | Fixed. Heavy and light edges are named.                                                                            |
| 6   | An empty module fails in Rollup.                                                                    | Fixed. A stub with the same exports.                                                                               |
| 7   | The bun case gets nothing from designs 1 and 2.                                                     | Fixed. Stated as not met. Question 4 gives the reason.                                                             |
| 8   | `tiers` without `'webgl2'` is 0183's declined option.                                               | Fixed. Design 2 says what it does. Question 1 asks as a revisit.                                                   |
| 9   | The wasm clause is inconsistent with 0042.                                                          | Fixed. Deferred to the implementation of 0042.                                                                     |
| 10  | `configure({ prefer })` and a call with no device are not covered.                                  | Fixed in design 2.                                                                                                 |
| 11  | Labels of fact and inference are wrong.                                                             | Fixed.                                                                                                             |
| 12  | The questions lack risk and undo.                                                                   | Fixed.                                                                                                             |
| 13  | The example hides the double list and the helper case.                                              | Fixed.                                                                                                             |
| 14  | Loose OD citations.                                                                                 | Fixed (OD-9, OD-13).                                                                                               |
| 15  | Design numbering and an undefined term.                                                             | Fixed.                                                                                                             |
| 16  | Some sentences exceed 25 words.                                                                     | Partly fixed. A few long sentences remain. Kept: they are lists.                                                   |

### Approval and plan record

- Decision: accepted. The owner answered Questions 1 to 4 on 2026-12-15 with "네" to the recommendations: Q1 yes, in alternative (c) (the option leaves out the CPU tier only); Q2 `tiers`; Q3 the build refuses a call that only the CPU tier can run and names the call; Q4 no non-plugin entry now. The orchestrating session relayed the answer to the author of this proposal.
- Approved revision: the revision of pull request #2340 that carries this record. The merge reference is the merge commit of #2340.
- Approved scope: design 1 (stage 1), then design 2 in alternative (c) (stage 2). Designs 3 and 4 are not approved.
- Responsibility: the orchestrating session splits the work and merges it (OD-17). Each stage is its own pull request.
- Milestones: stage 1 first, then the measurement of the host form (the `libm` question), then stage 2. No duration or cost is estimated.
- Required validation: the tests and journeys named in "What it touches", `bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts`, `bun run reqs:sync`.

### Configuration and validation record

Delivery state: stage 2 (design 2, alternative (c)) is delivered in pull request #2353 on branch `claude/impl-0195-gpu-only-build`. Stage 1 (the lazy second module for the default build) is delivered in pull request #2354 on branch `claude/impl-0195-stage1`. Pull request #2354 merged into `main` as `465be0ed`. The user journey is delivered in pull request #2355 on branch `claude/impl-0195-journey`. The proposal stays `accepted`. The check results are in the pull request bodies.

- **Delivered.** The option `tiers` and the type `TypeshadeTiers` (`src/vite.ts`, `src/compiler/ts/host-face/tiers.ts`), `HostFaceOptions.tiers`, the host form and CPU-tier form split (`src/compiler/ts/host-face/keep.ts`), the light runtime (`createHostRuntime`, `src/core/cpu-codegen-host-runtime.ts`, chosen in `src/compiler/ts/host-module.ts`), the stubs (`src/vite-cpu-stubs.ts`), the build refusal of a CPU-only kernel (`src/vite-cpu-refusal.ts`), `CPU_IN_BUILD` (`src/core/cpu-in-build.ts`) and the tier filter (`src/core/tiers.ts`, used by `createDevice`, `configure`, draws and the host WebGL2 device).
- **Delivered, stage 1.** The option `cpuModule` of `HostFaceOptions` and the member `cpu` of `HostFace`; the cut of the generated functions into the host form and the CPU-tier form (`cpuFormOf` of `src/compiler/ts/host-face/keep.ts`, `splitForms` of `src/compiler/ts/host-face/cpu-split.ts`); the second module (`src/compiler/ts/host-module-cpu.ts`); `cpuForm` and `withFullTables` of `typeshade/runtime/internal` (`src/core/cpu-form.ts`, `src/core/cpu-codegen-full-runtime.ts`); the member `load` of `GeneratedCpu` (`src/core/host-entry/generated-cpu.ts`), awaited in `src/core/host-kernel.ts`, `src/core/host-compute/run-entry.ts` and `src/runtime/host/draw-painters.ts` before the CPU tier runs; the query `typeshade-cpu` of the plugin (`src/vite-cpu-module.ts`, `src/vite.ts`), written in `vite build` only; the dynamic import of `rhi/cpu` in `src/runtime/host/draw-runtimes.ts` (`cpuRuntimeOf` is now asynchronous) and in `src/runtime/host/entry-program.ts`. Tests: `src/compiler/ts/host-face/lazy-cpu-form.test.ts`, `src/compiler/ts/host-kernel-lazy-cpu.test.ts`, `src/bundle-cpu-lazy.test.ts`. Rule 11.7 and surface §64 name the second module.
- **Measured, stage 1.** The page of `src/bundle-cpu-lazy.test.ts`, Vite 7.3.7, minified, 2026-12-16, on the commit before and after this stage. The first load (the entry chunk and the chunks it imports statically) of a splitting default build: 320,156 to 276,438 bytes, 109,914 to 92,619 gzip. Before, 23 modules of `rhi/cpu`, `cpu-runtime` and `core/libm` were in it. After, none of `rhi/cpu`, `core/libm` and `cpu-runtime/builtin-tables` is, and the build with `tiers: ['webgpu', 'webgl2']` holds 273,723 bytes. A default build that does not split: 719,457 to 721,355 bytes, the same modules in one file.
- **Measured.** A page of `createDevice`, one kernel, one helper, one constant and one fragment entry, Vite 7.3.7, minified. Split: 425,728 to 377,381 bytes. Not split: 719,927 to 671,001. No module of `rhi/cpu`, `core/libm`, `cpu-runtime/builtin-tables` or `cpu-codegen-full-runtime` remains in either build (`src/bundle-gpu-only.test.ts`).
- **Deviation 1, closed.** Stage 1 was not delivered by pull request #2353. Pull request #2354 delivers it, with the measurement above. Disposition: closed.
- **Deviation 2, open.** `core/intrinsics.ts` (48,636 bytes before minification) stays in a no-split plugin build. It comes from the fuse planner chain (0183, 0196), which this proposal does not touch. A host that wants it gone owes a separate change.
- **Deviation 3, open.** `vite dev` ignores `tiers` (Vite pre-bundles the runtime with esbuild, where no stub applies). The text of design 2 does not say so.
- **Deviation 4, open.** A call with no tier left names `cpu: not in this build` through `tierWhy`, also for an owner whose own list never named `'cpu'`. A device with no `prefer` lists the skipped CPU tier in `skipped`, after the tier it opened on is not reached. Both are cosmetic.
- **Deviation 5, open.** The build refusal reads `renderedExports`. A namespace import, library mode, `preserveModules` or `treeshake: false` lists every export, so the build can refuse a CPU-only kernel that the host never calls.
- **Deviation 6, open.** Surface §69 is not edited, since this proposal declares only §64.
- **User journey, delivered 2026-12-16.** `journeys/_host-import/tiers-build.mjs`, with the page `journeys/_host-import/src/tiers.ts` and the module `journeys/_host-import/src/tiers.shade.ts`, run by `scripts/user-journey.ts` in the packed-tarball import project. It builds the page with Vite four times: splitting and single-chunk (`inlineDynamicImports`), each with `tiers: ['webgpu', 'webgl2']` and with no `tiers`. It asserts that the builds with `tiers` hold no module of `rhi/cpu`, `core/libm`, `core/cpu-runtime/builtin-tables` or `core/cpu-codegen-full-runtime` and fewer modules than the builds with no `tiers`, and that the builds with no `tiers` hold each of them. Command: `bun run build && bun run gate:journeys`. Result: see the pull request body.
- **Review.** One independent review ran (Opus 5.5, read-only). Two findings were fixed in this pull request: `HOST_GL_TIERS` listed the CPU tier, and a build in which no stub applied gave modules without a CPU form over a runtime that still lists the CPU tier. The build now fails in that case. The other findings are Deviations 3 to 5.
- **Deviation 7, closed.** `src/runtime/device/texture-options.ts` and `src/rhi/mipmaps/generate.ts` stay static imports of `rhi/cpu/format.ts` and `rhi/cpu/mipmaps.ts`. Neither imports a heavy CPU module, so they are the light modules that design 1 item 2 allows. Disposition: closed.
- **Deviation 10, closed.** The proposal says the journey checks that no `libm`, `cpu-runtime` or `rhi/cpu` module is in the output. The journey checks `rhi/cpu`, `core/libm`, `cpu-runtime/builtin-tables` and `cpu-codegen-full-runtime`, as `src/bundle-gpu-only.test.ts` does. The value modules of `cpu-runtime` stay, since the host runtime needs them. Disposition: closed, as the same narrower check as the in-tree test. The journey page uses a module with no libm builtin in its host form (Deviation 8).
- **Deviation 8, open.** Design 1 item 3 (split the builtin tables by use) is not done. The measured page needs none: its host form calls no builtin that reads the libm. A host form that calls one, such as `sin`, runs over `createCodegenRuntime`, and the libm is in the first load (`src/compiler/ts/host-face/lazy-cpu-form.test.ts` holds this case). Disposition: open, until a host reports it.
- **Deviation 9, open.** The text of design 1 does not say what a failed load of the second module does. A kernel, entry or draw call on the CPU tier rejects with the load error, and the next call tries again (`cpuForm`). The GLSL module sends a kernel call to the next tier instead. Disposition: open, for the owner's review.
- **Doorstop.** The implementing session of stage 2 reviewed RULE-1107, RULE-1108 and RULE-1111, and cleared the suspect links of SURF-020, 023, 024, 033, 034, 048, 062, 064, 065, 066, 067, 069, 071, 072 and 074 after reading the tier statements of those sections. The implementing session of stage 1 read Rules 8.20, 8.21, 11.7 and 11.11 and the tier statements of the sections below, then reviewed RULE-0820, RULE-0821, RULE-1107 and RULE-1111, and cleared the suspect links of SURF-014, 026, 033, 034, 064, 065, 066, 067, 069, 071, 075 and 076.
- **Bundle budgets, stage 1 (OD-18).** Gzip bytes, each set to the measured number, under `scripts/bundle-ceiling.json`, which is not edited: `typeshade/fuse` 132,657 to 132,668 and split initial 18,195 to 18,200; `typeshade/algorithms` 73,414 to 73,426, 70,700 to 70,709 and 72,439 to 72,448; `typeshade/random` split initial 53,582 to 53,588 and split total 53,993 to 53,999.
- **Bundle budgets, stage 2 (OD-18).** Gzip bytes, each set to the measured number, under `scripts/bundle-ceiling.json`, which is not edited: `typeshade/runtime` split initial 70,430 to 70,554; `typeshade/fuse` 132,574 to 132,657 and split initial 18,173 to 18,195; `typeshade/algorithms` 73,064 to 73,414, 70,482 to 70,700 and 72,221 to 72,439; `typeshade/random` 54,261 to 54,508, 53,336 to 53,582 and 53,747 to 53,993.

## What it owes downstream

- `radiance`: the engine's build passes `tiers: ['webgpu', 'webgl2']`, and its size check moves to the new numbers. Expected, not searched. Responsibility is unassigned.
- `typeshade.github.io`: the plugin options page and the API reference of `TypeshadeViteOptions`, in English and in Korean. Expected, not searched.
- `vscode-typeshade`: the skill's text on the plugin options. Not searched.
- After the implementation, each downstream pin records `0195` in its `compiler-changes.md`. That work stays pending.
