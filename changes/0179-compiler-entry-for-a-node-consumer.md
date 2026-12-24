---
id: '0179'
title: typeshade/compiler is an entry for a Node build script, so a consumer that imports compile() and reflect() type-checks without the DOM lib
status: implemented
rules: []
surface: []
exports:
  - compile
  - CompileOptions
  - CompileResult
  - TsCompilerDiagnostic
  - reflect
  - Reflection
  - ReflectOptions
  - VertexAttr
  - VertexLayout
  - EntryIoField
  - EntryIo
  - EntryInfo
  - OverrideInfo
  - ExternRequirement
  - ResourceKind
  - BindEntry
  - BindGroup
  - Interpolation
  - SamplerPair
  - LayoutKind
  - FieldLayout
  - StructLayout
  - FieldShape
  - ReflectedStruct
  - packModule
  - packJson
  - Pack
  - PackBinding
  - PackEntry
  - PackGlCompute
  - PackOptions
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API reference gains one subpath, `typeshade/compiler`, in English and in Korean. The install and build-script pages say which entry a Node build script imports, and that `typeshade` needs the DOM lib. Not searched. compiler-changes.md records 0179
  - repo: vscode-typeshade
    what: The skill's text on how a build script calls `compile()` and `reflect()`. Not searched. compiler-changes.md records 0179
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0179, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                    |
| Date and attribution          | 2026-12-10, UTC. A Claude Code agent drafted it from issue #2199. A second agent (Sonnet) reviewed it. The owner decided on 2026-12-10 (Approval and plan record).                                                                                                                                                                                                                                              |
| Applicability / Effectivity   | The `exports` map of `package.json`, a new entry file at the root of `src/`, `src/api-subpaths.ts`, `src/api-surface.test.ts`, `src/api-doc-coverage.test.ts`, `src/__api__/surface.md`, `src/node-consumer-policy.test.ts`, `src/AGENTS.md`, `scripts/user-journey.ts`, `AGENTS.md`, `README.md`. Targets: a Node build script that type-checks with TypeScript 5.6.3 to 6.0.3. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `97a8e8aed` (pull request #2202 is merged in it; `src/node-consumer-policy.test.ts` exists). TypeScript 5.6.3. The first draft used `85ce52e0`, which issue #2199 names.                                                                                                                                                                                                                       |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. The implementing pull request is a separate record.                                                                                                                                                                                                                                                                                     |

## What changes

A build script that imports `compile` and `reflect` from `typeshade` cannot type-check in a Node-only program. This proposal adds one public entry, `typeshade/compiler`, whose import graph has no file that needs the DOM lib. The entry re-exports what a build script needs and adds no new function.

Before and after, for a Node build script (one example, as OD-4 asks):

```ts
// before: the `.` entry. tsc reaches src/runtime/device.ts and src/rhi/webgl2.ts.
import { compile, reflect } from './typeshade/src/index.ts';

// after: the compiler entry. tsc reaches no file of src/runtime and none of src/rhi.
import { compile, reflect } from './typeshade/src/compiler.ts';
// or, for a consumer that resolves the package: from 'typeshade/compiler'
```

What the change really adds. A consumer that resolves by path can already import the internal files (`src/compiler/ts/compile.ts` and `src/core/reflect.ts`) and gets 0 errors (F3, F8). The gain is a stable public name for that graph. The entry also becomes a promise on those 31 names: the surface gate holds them. `.` loses nothing.

The `.` entry stays as it is. A consumer that runs a program on a device still imports `typeshade/runtime` or `.`.

### Facts at the baseline

Each measurement below ran on 2026-12-10 on `origin/main` `97a8e8aed` with `tsc` 5.6.3, `strict`, `module` ESNext, `moduleResolution` bundler, `target` ESNext, `lib` `["ESNext"]` (no DOM), `types` `["node"]`, `noEmit` and `skipLibCheck`. The scratch files were in the agent's scratchpad. This record keeps the results only.

- F1. A consumer that imports `compile` and `reflect` from `src/index.ts` gives 140 errors, with 1184 files of `src/` reached, 101 of them in `src/runtime` or `src/rhi`. The `.` entry exports `createDevice` (`src/runtime/device.ts`), `configure` (`src/core/resident.ts`) and `callDevice` (`src/core/host-entry.ts`). TypeScript checks each file that a program reaches, so two imported names check the whole runtime.
- F2. `createDevice` alone gives 140 errors. `configure` alone gives 15. `TypeshadeLanguageService` (`src/language-service.ts`) alone gives 29.
- F3. The graph of `src/compiler/ts/compile.ts` and `src/core/reflect.ts` gives 0 errors, with 863 files and none of `src/runtime` or `src/rhi`. This is what `src/node-consumer-policy.test.ts` pins today.
- F4. The set of 31 names that the front matter lists, written as one re-export file, gives 0 errors, with 865 files and none of `src/runtime` or `src/rhi`.
- F5. With `types: []`, the set gives 5 errors (`console` and `URL`, in `src/core/console-print.ts`, `src/core/device-info.ts`, `src/core/diagnostics/loc.ts` and `src/core/ir/builder.ts`). A Node build script has `@types/node`, so `types: ["node"]` is the working condition of this proposal.
- F6. No entry of `exports` gives a consumer `compile` except `.`. `./dev`, `./debug`, `./compute`, `./emit`, `./fuse`, `./emit-prod`, `./vite`, `./runtime` and `./language-service` do not export it, and `./core/ir` is the IR builder (Rule 11.19).
- F7. A consumer that resolves the package by path does not read `exports`. For it the entry is the file src/compiler.ts. For a consumer that resolves `typeshade` by name, the entry is `typeshade/compiler`. One file serves both. The directory `src/compiler/` and the file src/compiler.ts stand side by side, as `src/language-service/` and `src/language-service.ts` do.

### Proposal

#### P1. The entry `typeshade/compiler`

- Add the file src/compiler.ts (a root file, like `src/index.ts`, `src/emit.ts` and `src/dev.ts`). Add `"./compiler": "./src/compiler.ts"` to `exports` in `package.json`.
- The file only re-exports. It defines nothing. It re-exports the 31 names of the front matter from the files that `.` already re-exports them from, so `compile` of the new entry and `compile` of `.` are one function.
- The set is `compile`, `CompileOptions`, `CompileResult`, `TsCompilerDiagnostic`; `reflect` and the types of its result that `src/core/reflect.ts` exports; `packModule`, `packJson` and the five types of the manifest that `.` exports beside them. It leaves out `typeLayout` and `wgslLayout` (layout helpers), and everything else that `.` exports.
- `createDevice`, `configure` and `TypeshadeLanguageService` (F2) stay out, since each gives the entry the DOM lib again.
- `.` keeps every export it has. This proposal removes nothing (`exports-removed: []`).

#### P2. A test that holds the graph

The implementing pull request changes `src/node-consumer-policy.test.ts` so that its entry is src/compiler.ts. The two internal files no longer stand in for the public path. The test has these cases:

1. The program type-checks with `lib: ["ESNext"]` and `types: ["node"]`, with 0 errors. This case catches DOM-type errors only.
2. The program reaches no file of `src/runtime` or `src/rhi`, and now no file of `src/language-service` either. This case catches a graph that leaks without a DOM-type error.
3. `package.json` maps `./compiler` to ./src/compiler.ts, and that file exists. The case pins that `./compiler` is the file and not the directory `src/compiler/`.

`typeshade/compiler` has no bundle budget (W7). The test is its guard.

#### P3. Documentation of the entry and of `.`

- `README.md` and `AGENTS.md` (the `package.json` row, the `src/index.ts` row and the entry-points row of `src/`) say which entry a build script imports.
- The same text says that `.` needs the DOM lib and the compiler options of the repository (`tsconfig.base.json`). It says that a stricter consumer uses the built declarations (`tsc --declaration --emitDeclarationOnly`, with `skipLibCheck`). See "Strict options".

### Not in this proposal

- N1. A change to the exports of `.`. Option 4 names it and the owner did not choose it.
- N2. Adoption of a strict option in the source or a change to a tsconfig (Part B). See "Strict options".
- N3. A build step or a committed `.d.ts` for a submodule consumer. Option 2 measured it.

## Strict options (part B of #2199)

Issue #2199 has two parts. Part A is the DOM lib, which P1 meets. Part B is the strict options that `tsconfig.base.json` does not set.

The owner's decision of 2026-12-10 is: no change to the source and no tsconfig change now (Question 5). The documentation says two things (P3). First, consuming the source needs the compiler options of the repository (`tsconfig.base.json`). Second, a stricter consumer uses the built declarations, with `skipLibCheck`.

Counts of errors for the set of P1 on `97a8e8aed`, with `lib` `["ESNext"]` and `types` `["node"]`, each option alone on top of `strict`: `noUncheckedIndexedAccess` 42, `exactOptionalPropertyTypes` 198, `noPropertyAccessFromIndexSignature` 15, `verbatimModuleSyntax` 0, `isolatedModules` 0. All five together: 257. So the exact `tsconfig.json` of issue #2199 still fails after P1. P1 removes the DOM errors only.

Declarations as measured in the first draft (on `85ce52e0`, not repeated): 1518 `.d.ts` files, 31 seconds to emit. A consumer with all five options and `skipLibCheck` against src/index.d.ts gave 0 errors. With `skipLibCheck: false` it gave 10 errors in `.d.ts` files, which name DOM types.

## Why

The issue states the need: a Node build script in a submodule consumer imports two functions and gets about 845 errors. The pilot kept TypeShade out of its type check by a plain `.mjs` file. That loses the types of `compile()` and `reflect()` in the build script.

The cause is the shape of `.`. It is the entry of an author-side compiler and of a run-time host, and a barrel joins the two. TypeScript checks every reached file, so no consumer can take half of it. A narrower entry is the standard way to split a barrel. This repository does it for `./emit`, `./fuse` and `./compute`.

### Alternatives

- A1. Move run-time exports out of `.` (Option 4). Rejected, see "Why the compiler cannot do it".
- A2. Make the runtime files check without the DOM lib by declaring the WebGL2 and WebGPU types in the repository. This puts a second copy of the DOM types in the tree and breaks a consumer that has the DOM lib (a duplicate global). F3 shows it is not needed for the compiler graph.
- A3. Mark the runtime of `.` as a lazy import (`import()`). TypeScript still checks the target of a dynamic import. The graph stays.
- A4. Tell the consumer to use `skipLibCheck`. It does not apply to `.ts` source.
- A5. An `exports` condition (a `types` condition or a custom condition) that gives a Node consumer a narrower `.`. Rejected. A condition selects one file for a specifier. It cannot remove names from the type graph of one module, and `src/index.ts` still reaches the runtime. A second file under a condition is the same as a second entry, with a hidden name.

## Owner's decisions

The owner decided in the orchestrating session on 2026-12-10, after seeing the example before and after and the options. The owner's word: "네" (yes), to two recommendations.

- (a) Option 1: add `typeshade/compiler` (P1 to P3), with the 31 names as listed, under the name `compiler`. The owner decided it under OD-14. Question 1 answered yes. Question 2: the 31 names. Question 3: the name `compiler`.
- (b) Part B: no change to the source and no tsconfig change now. Document the options instead (P3). Question 5 answered: not now.

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none. The agent checked it against OD-1 to OD-18.

- OD-1 (TypeShade is a language of its own). The consumer is a TypeScript build script that type-checks TypeShade's compiler source. It is not a `"use typeshade"` file. This proposal changes no form of the language.
- OD-3 (the language stays small). The proposal adds no construct and no author-facing name (`names: []`). It adds a second public spelling of `compile`: the host learns two entries. This is the host learning cost, below.
- OD-4 (show the owner what changes). The example in "What changes" and the options below serve it.
- OD-6 (nothing is released yet). A new subpath owes no warning release.
- OD-14 (what stays with the owner). A subpath is a new public name that a host reads, and `docs/language-design.md` §2.1 does not count it as an author-facing name. The owner decided it (a).
- OD-17 (the agent decides a merge). The merge of the implementing pull request follows `CLAUDE.md` (Merging), with the example above shown to the owner.
- OD-18 (a bundle ceiling per milestone). The new entry has no bundle budget (W7), so it raises none.

Host learning cost. A build-script author must choose between `.` and `typeshade/compiler`. The author must learn that `.` needs the DOM lib and the repository's compiler options. The README and `AGENTS.md` say so (P3). OD-3 and OD-14 are the hooks: the cost is one more public name, and the owner accepted it.

OD-2, OD-5, OD-7 to OD-13, OD-15 and OD-16 do not bear on this proposal.

## Why the compiler cannot do it

The compiler cannot decide which names a build script imports, since that is a package-surface decision. The reviewer asked for a test of the idea that the compiler or the package could do it without a new name. Two ways were tried.

- Option 4: make `.` itself DOM-free by moving the run-time exports. The cost is more than three moves. `createDevice`, `configure` and `callDevice` are the three names of `.` that reach the runtime, and `TypeshadeLanguageService` alone gives 29 errors (F2). Each move changes every host that imports from `.`. The owner accepted this cost by choosing Option 1.
- An export or types condition (A5). It cannot remove names from one module's type graph.

So a second entry is the least change that works.

## What it touches

### Front matter

- `rules`, `surface`, `codes`, `examples`, `names` and `exports-removed` are empty. No `**Rule N.M.**` paragraph changes. The agent read Rule 11.19 and Rule 11.20. Neither names a closed list of subpaths. A search of `docs/use-typeshade-surface.md` for `subpath` found only the package-resolution text and the common modules. It found no closed list of public subpaths.
- `exports` lists each name that the new section `./compiler` of `src/__api__/surface.md` adds. `scripts/changes.ts` reads a name as added when it is new under its subpath, so the 31 names count even though `.` already exports them.

### Work owed

- W1. Add src/compiler.ts and the `exports` row of `package.json`. The file has no comment (`CLAUDE.md`, Comments).
- W2. `src/api-subpaths.ts`: add `./compiler` to `API_SUBPATHS`. Arm A5 of `src/api-doc-coverage.test.ts` pins it against the keys of `exports` by set equality (row at line 384 of that file).
- W3. `src/api-surface.test.ts`: add a `FLOOR` row for `./compiler`. `src/api-doc-coverage.test.ts`: add an `EXPORT_FLOOR` row. Each floor is under the real count (31).
- W4. Run `bun run bake:api-surface`, so `src/__api__/surface.md` gains the section `./compiler`.
- W5. `scripts/publish-manifest.ts` derives the dist-facing `exports` from the same map (lines 24 to 27 and 79 to 84 map ./src/x.ts to `dist/src/x.js` and `.d.ts`). The row needs no edit there. The implementation runs `scripts/publish-manifest.test.ts`, the self-contained test and the user-journey gate. It does not run `bun run manifest:publish` in the working tree.
- W6. Layer policy. A root file has no layer, as `src/index.ts` has none. The implementation runs `scripts/code-shape/layer-policy.test.ts` and adds no `KNOWN` edge.
- W7. Bundle budget. `scripts/bundle-budget.json` and `scripts/bundle-boundary.ts` measure five bundles, and `typeshade/compiler` is none. The five budgets do not change. The test of P2 is the guard of this entry. The implementation runs `bun scripts/bundle-boundary.ts` to confirm it. <!-- doc-refs: skip — the budget file is gone since 2026-12-24 (OD-18) -->
- W8. The test of P2, as above.
- W9. `AGENTS.md` and `README.md` per P3. Add a `compiler.ts` row to the file table of `src/AGENTS.md` (near the `index.ts`, `dev.ts` and `emit.ts` rows). `bun run docs:impact` lists the others.
- W10. `scripts/user-journey.ts`: add a case that imports `typeshade/compiler` from the packed tarball, calls `compile` and `reflect`, and type-checks with no DOM lib.
- W11. Check that the 31 names are closed under type references. A type that `reflect()` or `compile()` returns must be nameable from the entry (for example `LayoutKind` and `FieldLayout` are in the set). The implementation does this check and adds a missing type to the set only with the owner's word, since it changes the 31 names.
- W12. Both-halves rule (`CLAUDE.md`, A test reads both halves). Nothing an author writes changes, so no language-service assertion applies.

### Draft impact estimate

- Known impact, technical. One new root file of about 35 lines, one row in `package.json`, two floors, one changed test, one journey case, a rebake of `surface.md` and documentation. No change to `src/core` or `src/compiler`.
- Known impact, compatibility. Additive. No existing import path changes.
- Known impact, dependencies. The open pull requests that edit `src/__api__/surface.md` (the rebake conflicts mechanically).
- Estimate, unknown. No effort or duration estimate is made.

### Independent review record

Reviewer: a Sonnet agent that did not write this proposal, on 2026-12-10. It measured on `97a8e8aed`: `compile.ts` and `reflect.ts` with the options above give 0 errors (the first draft gave 1 on `85ce52e0`, `src/core/device-info.ts` line 145). Findings and answers:

1. [blocking] Stale baseline: #2202 is merged. Fixed. F1 to F6 are measured again on `97a8e8aed`. Question 4, W8 (the wait) and the section "Dependency on #2202" are deleted.
2. [should-fix] Say what the change really adds. Fixed. "What changes" says that a path consumer can already import the internal files, that the gain is a stable public name, that the entry is a promise on 31 names and that `.` loses nothing.
3. [should-fix] Host learning cost. Fixed. "Owner's decisions" names the choice between `.` and `typeshade/compiler`, the DOM lib of `.`, and OD-3 and OD-14 as the hooks. Question 1 is answered.
4. [should-fix] "Why the compiler cannot do it" said only "Not applicable". Fixed. The section tests Option 4 (more than three moves, since `TypeshadeLanguageService` alone gives 29 errors) and A5 (a condition cannot remove names from one module's type graph).
5. [should-fix] Guard gap. Fixed. P2 has three cases: the type check, the reach check with `src/language-service` added to the forbidden set, and the pin that `./compiler` maps to src/compiler.ts and not to the directory `src/compiler/`. W7 says the test is the guard, since the entry has no bundle budget.
6. [note] The publish-manifest mapping is correct (`scripts/publish-manifest.ts` lines 24 to 27 and 79 to 84). Recorded in W5.
7. [note] The API surface gate rows are covered (`src/api-subpaths.ts`, `src/api-doc-coverage.test.ts` line 384). Recorded in W2.
8. [should-fix] What it touches. Fixed in part. W9 adds the `src/AGENTS.md` row. W10 adds the journey case. The search of `docs/use-typeshade-surface.md` is done (no closed list). The check that the 31 names are closed under type references is W11 and is not done here; the implementation does it, since it needs the file.
9. [note] Part B sits inside the proposal. Fixed. "Strict options" is a short note with the owner's decision (b) and the counts.

No finding stays open.

### Approval and plan record

- Decision: the owner, in the orchestrating session on 2026-12-10, "네" to two recommendations (a) and (b) (Owner's decisions). The merge of this pull request (#2204) with `status: accepted` records it.
- Approved revision and scope: this text, P1 to P3 with the 31 names of the front matter, under the name `compiler`. Part B is documentation only.
- Responsibilities: an implementing pull request, opened by an agent of the orchestrating session. The owner sees the example before and after at its merge (OD-14).
- Milestones: none assigned. No duration or cost is established.

### Configuration and validation record

Delivered by pull request #2207 (`Fixes #2199`, `Change: 0179`), which completes the work of this repository. Delivered files: src/compiler.ts, the `./compiler` row of `package.json`, `src/api-subpaths.ts`, the two floors, `src/__api__/surface.md`, `src/node-consumer-policy.test.ts`, `scripts/compiler-entry-journey.ts` (called from `scripts/user-journey.ts`), `README.md`, `AGENTS.md` and `src/AGENTS.md`. The downstream obligations below stay pending.

Deviations from the approved text:

- D1 (open, W11). The 31 names are not closed under type references. Types that the signatures of `compile()`, `reflect()` and `packModule()` name, such as `ModuleDecl`, `ConsoleSink`, `EmitOptions`, `Capability` and `PortableIr`, are not exported by the entry. They compile, since TypeScript needs no export to check a signature, and a consumer can name them through `ReturnType` and `Parameters`, or import them from `typeshade` (the DOM lib) or `typeshade/core/ir` (`ModuleDecl`). W11 says to add one only with the owner's word, since it changes the 31 names. None is added. The owner decides.
- D2 (closed). The journey case lives in `scripts/compiler-entry-journey.ts`, called from `scripts/user-journey.ts`, and not inside `user-journey.ts`, which is far above the file size limit.

Retained checks, each with its tool versions and result (head of the pull request on `origin/main` `1349450c`, TypeScript 5.6.3, Bun 1.4.4, Node 22.23.5, 2026-12-10):

1. Functional: the three cases of P2, `bun run bake:api-surface` and the tests of W2 and W3, `src/api-doc-coverage.test.ts`, `scripts/code-shape/layer-policy.test.ts`, `bun scripts/bundle-boundary.ts`, the packed-tarball journey.
2. Functional, the measurement of F4 again on the head, with the count of files.
3. Document: `bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts`.

Results of the implementing checks:

- The three cases of P2 pass. The measurement of F4 on the head: 866 files of `src/` reached, 0 diagnostics. F4 gave 865 on `97a8e8aed`. The count is one higher because the entry file src/compiler.ts is itself a file of `src/`.
- `bunx tsc --noEmit -p tsconfig.json` and `-p tsconfig.tests.json`: 0 errors. `prettier --check .` and eslint on the changed files: clean.
- `src/api-surface.test.ts`, `src/api-doc-coverage.test.ts`, `scripts/publish-manifest.test.ts` (after `bun run build`), the layer, file-size, comment, bundle-ceiling, vitest-isolation, both-halves and test-location policy tests: pass. `bun scripts/bundle-boundary.ts`: pass. `bun scripts/changes.ts`, `bun run docs:refs`, `bun run docs:impact` (0 must-fix items): pass.
- The case of the packed tarball (`compilerEntry`, `lib: ["ESNext"]`, `skipLibCheck: false`, so a DOM type in the shipped declarations fails it), run alone against a tarball packed the way `scripts/user-journey.ts` packs it: 3 of 3 pass.
- `bun run gate:journeys` as a whole: not run to the end. The container's Chromium (`/opt/pw-browsers`) does not match the Playwright version, so the browser step fails before the new case.

Checks of this proposal text, 2026-12-10: the measurements F1 to F5 and Part B on `97a8e8aed` (above). `bun scripts/changes.ts`, `bun run docs:refs` and `bun run precommit` run before the commit; see the pull request.

## What it owes downstream

- `typeshade.github.io`: a section `typeshade/compiler` in the API reference, in English and in Korean, with the 31 names. The install or build-script pages name the entry that a Node script imports, and say that `typeshade` (`.`) needs the DOM lib. Not searched. compiler-changes.md records 0179.
- `vscode-typeshade`: the skill's example of a build script imports `compile` and `reflect` from `typeshade/compiler`. Not searched. compiler-changes.md records 0179.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is known. A repository that imports `compile` from `typeshade` for a Node script may switch. Not searched.

Each undelivered obligation stays pending.

## Options for the owner

The owner chose Option 1 (a) on 2026-12-10. The options stay as the record.

1. Add `typeshade/compiler` (P1 to P3), and document `.` (chosen).
   - Reason: it fixes Part A of #2199 for a consumer that resolves by path and for one that resolves by name. It adds no function and no author-facing name (OD-3). The graph is measured clean (F4).
   - Risk: one more public path to keep. The 31 names become a promise. No bundle budget.
   - Undone: yes. Nothing is released (OD-6).
2. Ship declarations for a submodule consumer.
   - Reason: measured to work (0 errors with `skipLibCheck`).
   - Risk: a build step and `skipLibCheck` (10 errors without it). A committed `.d.ts` tree of 1518 files goes stale.
   - Undone: yes for documentation; a committed tree is harder to remove.
3. Document only.
   - Risk: a Node script still cannot type-check the source without the DOM lib.
4. Remove the run-time exports from `.`.
   - Risk: it changes `.` for every host and needs a proposal for each moved export. More than three moves (F2).
5. Take no change. Risk: each Node consumer meets the errors again.

### Questions

All answered on 2026-12-10 (Owner's decisions):

1. Is `typeshade/compiler` the owner's decision under OD-14? Yes.
2. Does the set of 31 names fit? Yes, as listed.
3. Is the name `compiler` right? Yes.
4. (Removed. #2202 is merged.)
5. Does the owner want the strict options decided now? No. Not now.
