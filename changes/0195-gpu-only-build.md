---
id: '0195'
title: A build that targets only GPU tiers leaves out the CPU runtime, the intrinsics, the libm and the CPU form of each kernel and entry
status: draft
rules:
  - '11.11'
surface:
  - 64
exports:
  - TypeshadeViteOptions
  - HostFaceOptions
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

| Field                         | Record                                                                                                                                                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0195`, `status: draft`. The front matter is the lifecycle authority.                                                                                                                                                   |
| Date and attribution          | Drafted 2026-12-15 UTC by a Claude agent (Sonnet) for the orchestrating session, which approved the draft the same day. The date records authorship. It is not an approval of the proposal.                                             |
| Applicability / Effectivity   | The Vite plugin (`src/vite.ts`), the generated module (`src/compiler/ts/host-module.ts`), the host runtime edges to the CPU tier (`src/runtime/host/`, `src/core/host-kernel.ts`, `src/core/host-entry.ts`). No release version (OD-6). |
| Review baseline               | `origin/main` at `8ab96caf`, after pull request #2335 (`760a4cf2`).                                                                                                                                                                     |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. No PR number is assigned when this text is written. The need is issue #1259.                                                                                    |

## What changes

This proposal changes what a build puts in the page of a host. It adds no construct to a `"use typeshade"` file. It does not implement anything.

### The problem, measured

The measurement is the comment of 2026-12-15 on issue #1259. Compiler `8ab96caf`, Vite 7.3.7, bun 1.4.4. The page imports `createDevice`, one kernel function and one `@fragment` entry, and never opens the CPU tier.

- **[fact] A splitting bundler.** The static closure of the page is 323,611 bytes (111,385 gzip). Of its 555,966 bytes before minification, `libm` is 44,112, `rhi/cpu*` 43,037 and `cpu-runtime*` 22,752: 109,901 bytes (19.8%) serve the CPU tier.
- **[fact] `libm` and `cpu-runtime` come from the emitted module.** A build of `createDevice` alone with no `.shade` module has neither. The emitted module carries the CPU form of each kernel and entry (`generateModuleJs`, `src/compiler/ts/host-module.ts:2`). That form calls them.
- **[fact] `rhi/cpu*` is still a static edge** after #2335: `src/runtime/host/draw-runtimes.ts:5`, `src/runtime/host/entry-manifest.ts:16` and `src/runtime/host/entry-program.ts:41`.
- **[fact] A bundler that does not split** inlines every `import()`. The no-split Vite build is 716,582 bytes (234,370 gzip). The no-split bun build of `createDevice` alone is 658,624 bytes (211,942 gzip). A dynamic import gains nothing there.
- **[fact] `intrinsics.ts`** is 0 bytes in the splitting closure and 49,038 in the no-split build. It enters there with the fuse planner chain. Proposal 0183 and OD-19 own that chain. This proposal does not touch it.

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

The numbers after are unknown until the implementation measures them. The target is that the CPU groups above (about 110,000 bytes before minification in the splitting closure) leave the build, whether the bundler splits or not.

### Designs

The designs are cumulative: 1 is the base, 2 and 3 are alternatives for the part that needs a name.

**Design 1. The CPU form moves behind a lazy module (recommended, stage 1; adds no name).** Two edits, as design 1B of proposal 0183 did for GLSL.

1. The plugin writes the CPU form of a module (the `createCodegenRuntime` call and `$.F`) in a second generated module. The first module carries `() => import(...)` in its place, and the CPU tier awaits it before the first CPU call of the module. The query of the second module follows the one of 0183 (`typeshade-gl`).
2. The three static edges of `rhi/cpu*` (`draw-runtimes.ts:5`, `entry-manifest.ts:16`, `entry-program.ts:41`) become dynamic imports, as `createDevice` already does after #2335.

Gain: a splitting bundler leaves the CPU tier out of the eager closure. Limit: a bundler that does not split inlines the modules, so the bytes stay. Design 1 alone does not meet the need of #1259 for such a bundler.

**Design 2. The plugin names the tiers (recommended, stage 2; adds one name).** `TypeshadeViteOptions` gains `tiers?: readonly Tier[]`. The default is all tiers, so nothing changes for a host that omits it.

- When `'cpu'` is absent, the plugin writes no CPU form, and it resolves the CPU module of the runtime to an empty module. The bundler then has nothing to inline, so splitting and non-splitting bundlers give the same result.
- `prefer` stays a run-time list. When `prefer` names a tier that the build left out, `createDevice` skips it with the reason "not in this build". It is the same `SkippedTier` record as a tier that cannot open. A `prefer` that leaves no tier throws the error it throws today, with that reason.
- A build with `tiers` that omits `'cpu'` also omits `'wasm'` (proposal 0042), since both are CPU forms. A list that names `'wasm'` and not `'cpu'` is read as written once 0042 lands.
- A `.shade` module that calls a helper on the CPU tier by a synchronous call (Rule 8.21) is the open case: that call has no GPU form. The build refuses it with a message that names the call, unless the list names `'cpu'`. The implementation checks how many modules this reaches.

Cost: a new option (OD-14), and a host that lists tiers removes the other tiers from its build. OD-11 and OD-15 make the tiers part of TypeShade, and the default keeps all of them. Proposal 0183 (Question 3, answered 2026-12-11) declined a `targets` option for the GLSL. The owner answer there covered the GLSL and stage 1 of 0183, not this need. See Question 1.

**Design 3. A separate runtime entry.** `typeshade/runtime/gpu` exports `createDevice` with no CPU tier, and the emitted modules import it when the plugin knows the build. It needs no option for the runtime half. The emitted modules still need the plugin to omit the CPU form, so the plugin needs a value anyway. A name would exist in two places (the entry and the option). Not recommended. A bundler with no plugin, such as the bun build of the issue, would use this entry. See Question 2.

**Design 4. Build-time constants.** The runtime guards each CPU edge with a constant (`__TYPESHADE_CPU__`) that a bundler replaces. Every bundler supports a constant, and a minifier drops the dead branch. Not recommended: a host would write the constant by hand, in a form that differs from bundler to bundler, and a missing one silently keeps the bytes.

### What stays

The CPU tier stays available when asked for (OD-11): the default build has it, and `tiers` with `'cpu'` has it. The CPU oracle (`compile()`, `typeshade/emit`) is not part of a page build and is not touched. Proposal 0174 milestone 4 (removal of `createRuntime` and the like) belongs to another session and is not touched here.

## Why

[fact] Issue #1259 records two downstream measurements. The engine (`radiance`) and a WebGPU forest proof of concept each ship a page that never opens the CPU tier. The proof of concept counts shipped bytes as a goal, and it blocks the move to the Device.

[inference] Design 1 alone cannot meet the need, since the second measurement used a bundler that does not split. A compile-time decision is the only one that a non-splitting bundler can use. The compiler cannot make it alone, because `prefer` is a run-time value and a page may build a tier list at run time. Hence the option.

[inference] Design 2 is the smaller of the two options that carry a name. Design 3 needs the option as well. Design 4 puts the work on the author, against OD-3.

Assumptions that the implementation must check:

- The CPU form moves to a lazy module without changing the first CPU call of a module into an asynchronous call that the caller can see. Calls on the CPU tier are synchronous today (Rule 8.21).
- Vite and Rollup split `import()` of a module that the plugin emits, as they split the GLSL module of 0183.
- An empty module for the CPU runtime does not break `vite dev`.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3: the compiler does the work. Design 1 adds no name. Design 2 adds one option, because the compiler cannot know a run-time `prefer`.
- OD-6: nothing is released. An internal type change owes no warning release.
- OD-9: the emitted module need not hold the CPU form inline.
- OD-11 and OD-15: the tiers stay whole. The default keeps every tier, and a host removes the CPU tier from its own build only when it asks.
- OD-18: the bundle budgets follow it. The implementation sets each budget to the measured number.
- OD-19: the fuse planner and the baked plan are not touched. Proposal 0183 owns them.

## Questions for the owner

Each item asks for a decision. The recommendation is first.

1. **Add the option `tiers` to `TypeshadeViteOptions`.** Recommended: yes, after design 1 ships. Reason: a bundler that does not split cannot drop the CPU form by any other way that adds no host-side name (design 4). Risk: proposal 0183 (Question 3) declined a `targets` option on 2026-12-11. Undo: remove the option in a later proposal. Alternatives: (b) design 1 only, which leaves non-splitting bundlers with the bytes; (c) design 3 as well.
2. **The name.** Recommended: `tiers`. It matches `prefer`, `TIERS` and `Tier`, so the host learns no new word. Alternatives: `targets` (the name that 0183 discussed), `backends` (it is the name of `RhiDevice`, a different list, see proposal 0042). Undo: a rename before release (OD-6).
3. **A build with no CPU tier meets a CPU-only call.** Recommended: the build refuses a synchronous helper call that needs the CPU form, with a message that names the call. Alternative: the call throws at run time. Reason for the first: OD-13 reads against silence, and an author learns it in the build. Risk: a downstream module fails to build. Undo: the alternative is a small change.
4. **A non-plugin entry (design 3).** Recommended: not now. The bun measurement in #1259 is a bundler without the plugin, and its emitted modules have no plugin either. Say if the owner wants an entry for that case.

## Why the compiler cannot do it

Design 1 adds no author-facing name. Design 2 adds the option `tiers`. The compiler cannot decide it from the program: `createDevice({ prefer })` takes a list that a page may compute at run time, and a page may open a tier that no source line names. Only the host knows that its build never runs the CPU tier. This is an option of the plugin and not a construct of the language, so no rule changes.

## What it touches

- Rule 11.11: read again. A build that omits a tier is a host's choice. The rule's sentence on the tiers a module can run on is not changed. The implementation adds the sentence on "not in this build" if the rule's text names the tier order.
- Surface §64 (calling a module from host code): the plugin options row gains `tiers`.
- Exports: `TypeshadeViteOptions` gains `tiers`. `HostFaceOptions` gains the matching value, since the face writer omits the CPU form. Each is baked in `src/__api__/surface.md` (`bun run bake:api-surface`).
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
- Decisions to settle before acceptance: Questions 1 to 4.
- Dependencies: proposal 0183 (the lazy-module mechanism of its design 1B). Proposal 0042 (the `'wasm'` tier name). Neither is changed.

### Independent review record

Not run yet. The reviewer, the date, the revision reviewed, each finding and the answer to it go here.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's answers to the questions above, the review record and the merge of this proposal as `accepted`.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted revision, the implementing commits and pull requests, the measured size of each bundle before and after in a splitting and in a non-splitting build, and the checks that ran. Functional validation (tests, compile gate, user journeys) and document validation (`bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts`, `bun run reqs:sync`) stay separate.

## What it owes downstream

- `radiance`: the engine's build passes `tiers: ['webgpu', 'webgl2']`, and its size check moves to the new numbers. Expected, not searched. Responsibility is unassigned.
- `typeshade.github.io`: the plugin options page and the API reference of `TypeshadeViteOptions`, in English and in Korean. Expected, not searched.
- `vscode-typeshade`: the skill's text on the plugin options. Not searched.
- After the implementation, each downstream pin records `0195` in its `compiler-changes.md`. That work stays pending.
