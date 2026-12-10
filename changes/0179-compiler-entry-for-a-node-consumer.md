---
id: '0179'
title: typeshade/compiler is an entry for a Node build script, so a consumer that imports compile() and reflect() type-checks without the DOM lib
status: draft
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

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0179, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                      |
| Date and attribution          | 2026-12-10, UTC (the drafting date). A Claude Code agent drafted it from issue #2199 and from measurements that the agent ran on 2026-12-10 (below). This row is attribution, not approval.                                                                                                                                                                    |
| Applicability / Effectivity   | The `exports` map of `package.json`, a new entry file at the root of `src/`, `src/api-subpaths.ts`, `src/api-surface.test.ts`, `src/api-doc-coverage.test.ts`, `src/__api__/surface.md`, `scripts/publish-manifest.ts`, `AGENTS.md`, `README.md`. Targets: a Node build script that type-checks with TypeScript 5.6.3 to 6.0.3. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `85ce52e0e4cd72407b635ffc414cb5f106d47ceb`, which issue #2199 names. Pull request #2202 (draft, head `ae08e98a7464006e30e8a7972362480bc392b059`, based on `abddb2bf18d439c70e4218ad99943ac03d94abe4`) is the second baseline of the measurements. TypeScript 5.6.3.                                                                           |
| Review and revision authority | No pull request is assigned when this text is written. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                 |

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

The `.` entry stays as it is. A consumer that runs a program on a device still imports `typeshade/runtime` or `.`.

### Facts at the baseline

Each measurement below was run on 2026-12-10 with `tsc` 5.6.3, `strict`, `module` ESNext, `moduleResolution` bundler, `target` ESNext, `lib` `["ESNext"]` (no DOM), `types` `["node"]`, `noEmit` and `skipLibCheck`. The scratch files are in the agent's scratchpad, and the proposal records the results only. "main" is `85ce52e0`. "#2202" is the head `ae08e98a`.

- F1. The consumer of issue #2199 imports `compile` and `reflect` from `src/index.ts`. The result: main 141 errors (139 `TS2304`, 2 `TS2584`). #2202: 140 errors in 41 files, with 1172 files of `src/` reached, 95 of them in `src/runtime` or `src/rhi`. The `.` entry exports `createDevice` (`src/runtime/device.ts`), `configure` (`src/core/resident.ts`) and `callDevice` (`src/core/host-entry.ts`). TypeScript checks each file that a program reaches, so two imported names check the whole runtime.
- F2. `createDevice` alone, imported from `src/runtime/device.ts`, gives 140 errors on #2202. `configure` alone gives 15. `TypeshadeLanguageService` alone gives 29. These three names are the ones that keep `.` from type-checking.
- F3. The graph of `src/compiler/ts/compile.ts` and `src/core/reflect.ts` alone gives 1 error on main (`src/core/device-info.ts`, line 145, `WebGL2RenderingContext`) and 0 errors on #2202. #2202 reaches 857 files and none of `src/runtime` or `src/rhi`.
- F4. Adding `packModule` and `packJson` (`src/compiler/ts/pack.ts`) and the types of `Pack` gives 1 error on main and 0 on #2202, with 859 files.
- F5. The set of 31 names that the front matter lists, written as one re-export file, gives 1 error on main and 0 on #2202, with 859 files. Each of these names alone also gives 0 errors on #2202: `compileTsSource`, `isTypeshadeSource`, `hasUseTypeshadeDirective`, `determinismReport`, `emitGlslModule`, `emitModule`, `compileModuleJs`. The nine names together with the set give 0 errors, 863 files.
- F6. With `types: []`, the set gives 5 errors on #2202 (`console` and `URL` in `src/core/console-print.ts`, `src/core/diagnostics/loc.ts`, `src/core/ir/builder.ts` and `src/core/device-info.ts`). A Node build script has `@types/node`, so `types: ["node"]` is the working condition of this proposal. The compiler reads the globals `console` and `URL`, which `@types/node` or the DOM lib declares.
- F7. No entry of `exports` gives a consumer `compile` except `.`: `./dev`, `./debug`, `./compute`, `./emit`, `./fuse`, `./emit-prod`, `./vite`, `./runtime` and `./language-service` do not export it, and `./core/ir` is the IR builder (Rule 11.19). So the graph of F3 to F5 is not reachable through a public path today.

- F8. A consumer that resolves the package by path, as the pilot does (./typeshade/src/index.ts), does not read `exports`. For it the new entry is the file src/compiler.ts. For a consumer that resolves `typeshade` by name, the entry is the subpath `typeshade/compiler`. The proposal serves both with one file.

### Proposal (not yet implemented)

#### P1. The entry `typeshade/compiler`

- Add the file src/compiler.ts (a root file, like `src/index.ts`, `src/emit.ts` and `src/dev.ts`). Add `"./compiler": "./src/compiler.ts"` to `exports` in `package.json`.
- The file only re-exports. It defines nothing. It re-exports the 31 names of the front matter from the files that `.` already re-exports them from, so `compile` of the new entry and `compile` of `.` are one function.
- The set is `compile`, `CompileOptions`, `CompileResult`, `TsCompilerDiagnostic`; `reflect` and the types of its result that `src/core/reflect.ts` exports; `packModule`, `packJson` and the five types of the manifest that `.` exports beside them. It leaves out `typeLayout` and `wgslLayout` (layout helpers), and everything else that `.` exports.
- The set is the minimum for a script that compiles a source, reads the WGSL and the GLSL from the result, reflects the module and writes the manifest. `CompileResult` already carries `wgsl`, `glsl`, `diagnostics` and `module`, so the script needs no backend function.
- Each name that F5 measured clean may join later with no new decision about the graph. Each name that F2 measured unclean (`createDevice`, `configure`, `TypeshadeLanguageService`) stays out, since it would give the entry the DOM lib again.
- `.` keeps every export it has. This proposal removes nothing (`exports-removed: []`).

#### P2. A test that holds the graph

The implementing pull request adds a test that type-checks the graph of src/compiler.ts with `lib: ["ESNext"]` and `types: ["node"]`, and fails on one error. Pull request #2202 adds src/node-consumer-policy.test.ts for the graph of two files. The test of this proposal takes over its program: the root file replaces the two files, so the test covers the public path and not a pair of internal files.

#### P3. Documentation of the entry and of `.`

- `README.md` and `AGENTS.md` (the `package.json` row, the `src/index.ts` row and the entry-points row of `src/`) say which entry a build script imports.
- The same text says that `.` needs the DOM lib, and that it needs the compiler options of the repository (`tsconfig.base.json`, which has `strict` and the DOM lib). Part B below measures what the other options cost.

### Not in this proposal

- N1. A change to the exports of `.`. Option 4 below names it and does not recommend it.
- N2. Adoption of a strict option in the source (Part B). It is a separate decision.
- N3. A build step or a committed `.d.ts` for a submodule consumer. Option 2 below measures it.

## Strict options (part B of #2199)

Issue #2199 has two parts. Part A is the DOM lib, which P1 meets. Part B is the strict options that the repository's `tsconfig.base.json` does not set. This section records the measurements. It does not propose that the source adopts any of them.

Counts of errors, on main, for a consumer with `lib` `["ESNext", "DOM"]` and `strict`, with each option alone on top of `strict`. The first number is the consumer of `.`. The second is the consumer of `compile` and `reflect` from their own files (the graph of F3).

| Option                               | `.` consumer | compile + reflect consumer |
| ------------------------------------ | ------------ | -------------------------- |
| `noUncheckedIndexedAccess`           | 190          | 42                         |
| `exactOptionalPropertyTypes`         | 224          | 198                        |
| `noPropertyAccessFromIndexSignature` | 267          | 15                         |
| `verbatimModuleSyntax`               | 8            | 8                          |
| `isolatedModules`                    | 0            | 0                          |

- The first run of the agent gave 267 for `noPropertyAccessFromIndexSignature` in the `.` column. An earlier measurement at `abddb2bf` gave 265. The difference follows the move of `main`.
- #2202 fixes `verbatimModuleSyntax`. The agent measured the set of P1 on #2202 with `lib` `["ESNext"]` (no DOM): `verbatimModuleSyntax` 0 and `isolatedModules` 0. The same run gave `noUncheckedIndexedAccess` 42, `exactOptionalPropertyTypes` 198 and `noPropertyAccessFromIndexSignature` 15, the same as the table. The agent did not measure the table's DOM column on #2202.
- All five options together, with `lib` `["ESNext"]` and `types` `["node"]`, on the set of P1 on #2202: 257 errors (86 `TS2375`, 68 `TS2379`, 40 `TS2322`, 19 `TS2345`, 15 `TS4111`, 13 `TS2532`, and others). So the exact `tsconfig.json` of issue #2199 still fails after P1. P1 removes the DOM errors only.
- Adopting any of these options in the source of TypeShade, or setting it for a consumer, is a separate decision of the owner. It needs its own proposal and its own count of edits. This proposal changes none of them.

## Why

The issue states the need: a Node build script in a submodule consumer imports two functions and gets about 845 errors. The pilot kept TypeShade out of its type check by a plain `.mjs` file. That loses the types of `compile()` and `reflect()` in the build script.

The cause is the shape of `.`. It is the entry of an author-side compiler and of a run-time host, and a barrel joins the two. TypeScript checks every reached file, so no consumer can take half of it. A narrower entry is the standard way to split a barrel (this repository already does it for `./emit`, `./fuse` and `./compute`, each of which keeps a cost away from a consumer that does not use it).

### Measured alternative: consume the built declarations

The agent emitted declarations of the whole `tsconfig.json` project on main with `tsc -p tsconfig.json --outDir <scratch> --declaration --emitDeclarationOnly --composite false --incremental false --declarationMap false`. The result: exit 0, 31 seconds, 1518 `.d.ts` files, 7.4 MB.

A consumer with the full option set of issue #2199 (`lib` `["ESNext"]`, `types: []`, `skipLibCheck: true`, all five strict options) that imports `compile` and `reflect` from the emitted src/index.d.ts gives 0 errors, with 258 files, in 1.5 seconds. The same consumer against the source of #2202 gives 834 errors. With `skipLibCheck: false` the declarations give 10 errors, all in `.d.ts` files, because the declarations of the runtime name DOM types.

So declarations work today, but only after a build, only with `skipLibCheck`, and only for a consumer that runs the build in the submodule. A submodule has no `dist/` (it is not committed), so the consumer needs `tsc` and the repository's `tsconfig.json`. The npm package ships `dist` with its `.d.ts` files, so the tarball consumer does not have this problem. The measurement shows that a `.d.ts` has no DOM cost when `skipLibCheck` is on. It does not remove the DOM names from the declarations.

### Alternatives

- A1. Move `createDevice`, `configure` and `callDevice` out of `.`. This is Option 4. The change reaches every host that imports them from `.`.
- A2. Make the runtime files check without the DOM lib, for example by declaring the WebGL2 and WebGPU types in the repository. This puts a second copy of the DOM types in the tree and breaks the consumer that has the DOM lib (a duplicate global). The measurement of #2202 shows that it is not needed for the compiler graph.
- A3. Mark the runtime of `.` as a lazy import (`import()`), so the graph is cut. TypeScript still checks the target of a dynamic import. The graph stays.
- A4. Tell the consumer to use `skipLibCheck`. It does not apply to `.ts` source (the issue says so), and the measurement above confirms it for `.d.ts` only.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none. The agent checked it against OD-1 to OD-18.

- OD-1 (TypeShade is a language of its own). The consumer here is a TypeScript build script that type-checks TypeShade's own compiler source. It is not a `"use typeshade"` file. This proposal changes no form of the language. The entry makes the compiler easier to call from the TypeScript toolchain. OD-1 says that such support is the project's work and never a reason to change the language. It is the project's work here.
- OD-3 (the language stays small). The proposal adds no construct and no author-facing name. `names: []`.
- OD-6 (nothing is released yet). A new subpath owes no warning release. The `typeshade` package on npm holds only the placeholder `0.0.0`, so no consumer reads `typeshade/compiler` as a promise yet.
- OD-14 (what stays with the owner). Two readings meet in this item, and the agent does not choose between them.
  - Reading one. `docs/language-design.md` §2.1 defines an author-facing name as a name that a `"use typeshade"` file can write and the compiler accepts. `typeshade/compiler` is a module specifier in a host file. It is not an author-facing name, and the front matter has `names: []`.
  - Reading two. OD-14 leaves "a new name or a new construct" with the owner. A subpath is a new public name that a host reads, and the implementing pull request shows an example (Merging, `CLAUDE.md`).
  - The agent shows the entry to the owner before it is accepted, so that both readings are met. Question 1 asks.
- OD-17 (the agent decides a merge). The merge of the implementing pull request follows `CLAUDE.md` (Merging), with the example above shown to the owner.
- OD-18 (a bundle ceiling per milestone). The new entry has no bundle budget today (below), so it raises no budget.
- OD-4 (show the owner what changes). The example in "What changes" and the list of options below serve it.

OD-2, OD-5, OD-7 to OD-13, OD-15 and OD-16 do not bear on this proposal.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, rule, diagnostic code or surface form. It adds a host-facing import path. Which names a build script imports is a decision about the package surface, and the compiler cannot decide it from a program.

## What it touches

### Front matter

- `rules`, `surface`, `codes`, `examples`, `names` and `exports-removed` are empty. No `**Rule N.M.**` paragraph changes. The agent read Rule 11.19 (the root exports no IR builder) and Rule 11.20 (common modules). Neither names a closed list of subpaths that a new subpath would break. A search of `docs/use-typeshade-surface.md` for a section that lists the subpaths was not done. The implementation does it first.
- `exports` lists each name that the new section `./compiler` of `src/__api__/surface.md` adds. `scripts/changes.ts` reads a name as added when it is new under its subpath, so the 31 names count even though `.` already exports them.

### Work owed

- W1. Add src/compiler.ts and the `exports` row of `package.json`. The file has no comment (`CLAUDE.md`, Comments).
- W2. `src/api-subpaths.ts`: add `./compiler` to `API_SUBPATHS`. Arm A5 of `src/api-doc-coverage.test.ts` pins `API_SUBPATHS` and `NOT_API_SUBPATHS` against the keys of `exports` by set equality, so a missing row fails that test.
- W3. `src/api-surface.test.ts`: add a `FLOOR` row for `./compiler`. `src/api-doc-coverage.test.ts`: add an `EXPORT_FLOOR` row. Each floor is under the real count (31).
- W4. Run `bun run bake:api-surface`, so `src/__api__/surface.md` gains the section `./compiler` and its count. The doc comment of each re-exported definition stays at its definition site, so no new doc comment is owed.
- W5. `scripts/publish-manifest.ts` derives the dist-facing `exports` from the same map, so the new row needs no edit there. Its verification (`self-contained.test.ts` and the journey of the packed tarball) must find `dist/src/compiler.js` and `dist/src/compiler.d.ts`. The implementation runs `scripts/publish-manifest.test.ts`, the self-contained test and the user-journey gate, and records the result. It does not run `bun run manifest:publish` in the working tree, since that command rewrites `package.json` to the publish shape.

- W6. Layer policy. `scripts/code-shape/layer-policy.test.ts` reads a file by the first segment of its path. A root file has no layer, as `src/index.ts` has none, and the test pins that `index.ts` may import from `compiler/`. The implementation runs the test and adds no `KNOWN` edge. The directory `src/compiler/` and the file src/compiler.ts can stand side by side, as `src/language-service/` and `src/language-service.ts` do.
- W7. Bundle budget. `scripts/bundle-budget.json` and `scripts/bundle-boundary.ts` measure five bundles: `typeshade/runtime`, `typeshade/emit`, `typeshade/fuse`, `typeshade/algorithms` and `typeshade/random`. `typeshade/compiler` is no such bundle, and no measured bundle imports the new file, so the five budgets do not change. The implementation runs `bun scripts/bundle-boundary.ts` to confirm it. If the owner wants a budget for the compiler bundle, that is a separate decision.

- W8. The test of P2 (the graph of src/compiler.ts without the DOM lib). It depends on #2202 or on an equal change, since main has the 1 error of F3.
- W9. `AGENTS.md`, `src/AGENTS.md` and `README.md` per P3. `bun run docs:impact` lists the others.
- W10. Both-halves rule (`CLAUDE.md`, A test reads both halves). Nothing an author writes changes, so no language-service assertion applies.

### Dependency on #2202

The measurements of F3 to F5 show 1 error on main and 0 on #2202. P1 therefore needs #2202, or an equal change, to merge first. If #2202 does not merge, the implementation must remove the one `WebGL2RenderingContext` reference of `src/core/device-info.ts` itself. The agent does not know the final shape of #2202.

### Draft impact estimate

- Known impact, technical. One new root file of about 35 lines, one row in `package.json`, two floors, one test, a rebake of `surface.md` and documentation. No change to `src/core` or `src/compiler`.
- Known impact, compatibility. Additive. No existing import path changes.
- Known impact, dependencies. #2202, and the open pull requests that edit `src/__api__/surface.md` (the rebake conflicts mechanically).
- Estimate, unknown. No effort or duration estimate is made. The basis would be the first run of the gates in the implementing pull request.
- Decisions to resolve before acceptance: Questions 1 to 5 below.

### Independent review record

Not yet applicable: no review has run. Acceptance needs one review by an agent or a person that did not write this proposal (`changes/README.md`, Independent review). The review argues against the proposal, answers the five questions of that section with file and line evidence, and records each finding here with the author's answer.

### Approval and plan record

This record does not yet apply. Acceptance will require the actual decision and its pull request reference, the approved revision and scope, assigned responsibilities and agreed milestones. None is assigned. No duration or cost is established.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted revision, the implementing commits and pull requests, and these retained checks, each with its tool versions and result:

1. Functional: the test of P2 (zero errors for the graph of src/compiler.ts), `bun run bake:api-surface` and the tests of W2 and W3, `src/api-doc-coverage.test.ts`, `scripts/code-shape/layer-policy.test.ts`, `bun scripts/bundle-boundary.ts`, the packed-tarball journey.
2. Functional, the measurement of F5 again on the head, with the count of files.
3. Document: `bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts`.

## What it owes downstream

- `typeshade.github.io`: a section `typeshade/compiler` in the API reference, in English and in Korean, with the 31 names. The install or build-script pages name the entry that a Node script imports, and say that `typeshade` (`.`) needs the DOM lib. Not searched. The page of `compile()` and the page of `reflect()` keep their text. compiler-changes.md records 0179.
- `vscode-typeshade`: the skill's example of a build script imports `compile` and `reflect` from `typeshade/compiler`. Not searched. compiler-changes.md records 0179.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is known. A repository that imports `compile` from `typeshade` for a Node script may switch. Not searched.

In the draft, this is expected work. At acceptance, the agreed responsibilities are recorded here. Each undelivered obligation stays pending.

## Options for the owner

The recommendation is first. Option 1 includes the text of Option 3.

1. Add `typeshade/compiler` (P1 to P3), and document `.` (recommended).
   - Action: implement P1, P2 and P3 after #2202 merges.
   - Reason: it fixes Part A of #2199 for a consumer that resolves the package by path and for one that resolves it by name. It adds no function and no author-facing name (OD-3). The graph is measured clean (F5).
   - Risk: one more public path to keep. The set of 31 names becomes a promise (the surface gate holds it). `typeshade/compiler` has no bundle budget.
   - Undone: yes. Nothing is released (OD-6), so the path can be removed with no warning release.
2. Ship declarations for a submodule consumer.
   - Action: add a documented build step (`tsc --declaration --emitDeclarationOnly`) to the submodule procedure, or commit generated `.d.ts` files.
   - Reason: measured to work today (0 errors, 31 seconds to build, 1.5 seconds to check).
   - Risk: the consumer needs `skipLibCheck` (10 errors without it) and a build step. A committed `.d.ts` tree of 1518 files and 7.4 MB is a generated tree in the repository, which goes stale. The consumer still imports `.`, so a later change of `.` reaches it.
   - Undone: yes for the documentation. A committed tree is harder to remove.
3. Document only (P3 alone).
   - Action: write that `.` needs the DOM lib and the options of `tsconfig.base.json`, and that a Node script uses `skipLibCheck` with declarations.
   - Reason: no change to the exports.
   - Risk: the issue stays open in substance. A Node script cannot type-check the source without the DOM lib. The pilot's `.mjs` workaround stays.
   - Undone: yes.
4. Remove the run-time exports from `.`.
   - Action: move `createDevice`, `configure` and `callDevice` to `./runtime` and its neighbours, so `.` has no DOM graph.
   - Reason: it makes `.` itself clean. It needs no new path.
   - Risk: it changes `.` for every host. It needs a proposal for each moved export and a downstream sweep (`exports-removed`). F2 shows that the names to move may be more than these three. `TypeshadeLanguageService` also reaches the DOM lib.
   - Undone: partly. A moved export can return, and each consumer must follow twice.
5. Take no change.
   - Action: close #2199 with the pilot's workaround.
   - Reason: nothing is released (OD-6).
   - Risk: each Node consumer meets the 845 errors again.
   - Undone: yes.

### Questions

1. Is `typeshade/compiler` a decision that stays with the owner under OD-14 (a new public name that a host reads), as the agent shows it? Recommended: yes, the owner decides it. The agent shows it, and the merge waits for the answer. Undone: yes.
2. Does the set of 31 names fit? Recommended: yes, as listed. The alternative is `compile`, `reflect` and the types of `CompileResult` and `Reflection` only. It cuts the entry to 12 names and sends a user of `packModule` back to `.`.
3. Is the name `compiler` right? The entry is the compile and reflect front. The alternative names are `typeshade/build` and `typeshade/node`. Recommended: `compiler`, as `src/compiler/` is the directory of the same code.
4. May the implementation wait for #2202, or must it carry its own fix of `src/core/device-info.ts`? Recommended: wait.
5. Does the owner want the strict options of Part B decided now, in a proposal of their own? Recommended: not now. The issue's own `tsconfig.json` sets all five, and the count above shows 257 errors with them, so the decision is large and needs its own measurement of edits.
