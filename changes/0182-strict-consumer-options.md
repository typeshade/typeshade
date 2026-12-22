---
id: '0182'
title: Every file that an export of package.json reaches type-checks under the five strict options of a consumer
status: implemented
rules: []
surface: []
exports:
  - BindingDecl
  - BuildRegistryOptions
  - CheckOptions
  - CompileOptions
  - CompileResult
  - CompileTsSourceOptions
  - CompileTsSourceResult
  - ComposeOptions
  - ComputeRunnerOptions
  - ConsoleEvent
  - ConsoleSite
  - DebugBreakpoint
  - DebugSessionOptions
  - DeviceOptions
  - DiagnoseOptions
  - Diagnostic
  - EmitIdentityInput
  - EmitOptions
  - EmitPlugin
  - EntryParam
  - Expr
  - FieldSpec
  - Fp64FlavorSignals
  - Fp64LowerOptions
  - FuncDecl
  - GlslEmitOptions
  - GradCheckOptions
  - GradOptions
  - HostFaceOptions
  - LintConfig
  - LoadOptions
  - MinifyOptions
  - ModuleDecl
  - ModuleVarDecl
  - Pack
  - PackEntry
  - PackOptions
  - RawStmt
  - ReflectOptions
  - ResourceDeclaration
  - RuntimeOptions
  - SamplerOptions
  - SemanticDiffOptions
  - ShaderType
  - Stmt
  - StructField
  - TextureOptions
  - TypeShadeError
  - TypeshadeLanguageServiceOptions
  - TypeshadeSignatureHelp
  - TypeshadeViteOptions
  - compileModule
  - compileModuleJs
  - dslError
  - inline
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API reference rows of the types that stages S4 to S6 widen (`x?: T` to `x?: T | undefined`). The build-script page drops its advice to use built declarations. Not searched
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0182, `status: implemented` (accepted 2026-12-11, every question answered by the owner; implemented 2026-12-14 by stage S7). The front matter is the identity and lifecycle authority.                                                                                             |
| Date and attribution          | 2026-12-11, UTC. The date is the date of authorship. A Claude Code agent (Sonnet) drafted it from issue #2199 and the owner's decision of 2026-12-11. Revision 2 (2026-12-11, Opus 5.5 session) records the owner's answers and applies the independent review. Authorship is not approval. |
| Applicability / Effectivity   | `tsconfig.base.json`, `tsconfig.json`, a new consumer tsconfig, `package.json` (`exports`), `src/` (types only), the CI job `typecheck + unit`, `examples/`. Targets: TypeScript 5.6.3 to 6.0.3. No release is assigned (OD-6).                                                             |
| Review baseline               | `origin/main` at `c0d330eac` (`c0d330eaceaee44420ef42931dbdd8c731db5615`). TypeScript 5.6.3, Bun 1.4.x. Every measurement below ran on this commit. Revision 2 merged `origin/main` at `d4ae417` into the branch (2 files of `src/core/testing`); it re-measured nothing.                   |
| Review and revision authority | Pull request: see the draft pull request of branch `claude/proposal-strict-consumer`. Git records revisions. Review and merge records establish decisions. One independent review has run (see the review record).                                                                          |

## What changes

Today a consumer with the tsconfig of issue #2199 gets errors from TypeShade's own source. The tsconfig sets `strict` and five more options: `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax` and `isolatedModules`. Change 0179 removed the DOM errors. It left 262 errors from the five options.

This proposal sets one goal and one order of work.

**Goal.** Every file that an export of `package.json` reaches type-checks, with 0 errors, under `strict` and the five options, in the consumer setting of the issue. A CI gate holds the goal (G1 below).

**Consumer setting of the issue.** `lib: ["ESNext"]`, `types: []`, `module: ESNext`, `moduleResolution: bundler`, `skipLibCheck: true`, `noEmit`. For the entries that need the DOM (`.` and every entry that reaches `src/runtime`), `lib` adds `DOM` and `DOM.Iterable` and `types` is `["@webgpu/types"]`. One tsconfig has one `lib`, so P1 gives each export its own row.

Before and after, for a consumer script (one example, as OD-4 asks):

```ts
// before: 262 errors in 97 files with the tsconfig of #2199
import { compile, reflect } from './typeshade/src/compiler.ts';

// after stage S6 (and S1 for the entry table): the same line, 0 errors. The consumer needs no built declarations.
```

A second example, for a public type that stage S6 may widen (Questions 1 to 3):

```ts
// before, and after under the recommended answer: CompileOptions has `fileName?: string`.
// A consumer with exactOptionalPropertyTypes writes `compile(src, { fileName: undefined })`.
// before: error TS2379. after stage S6b (deviation B1): accepted, since the type says `fileName?: string | undefined`.
```

## Facts at the baseline

Each measurement ran on 2026-12-11 on `c0d330eac` with `tsc` 5.6.3. A consumer file `export * from '<entry file>'` was checked with the tsconfig of the setting above. "Alone" means `strict` plus one option. The count is errors, then files that carry an error.

Pull request #2224 (change 0181) merged on 2026-12-11 (`809cff68`), after this revision was measured. It adds optional public members (`BindEntry.textureFormat`, `samplerState`, `ResourceDeclaration`, `CompileOptions.resources`). Each stage re-measures its own scope on the tree that it starts from. S1 re-measures Table 1 on the merged tree and records the numbers in its pull request. This revision did not re-measure: #2224 had not merged on 2026-12-11.

### Table 1. The entry `typeshade/compiler` (`src/compiler.ts`), 886 files of `src/` reached

| Setting                 | base | nuia  | eopt   | npais | vms | iso | all    |
| ----------------------- | ---- | ----- | ------ | ----- | --- | --- | ------ |
| `types: []` (the issue) | 5/4  | 47/13 | 203/84 | 20/10 | 5/4 | 5/4 | 262/97 |
| `types: ["node"]`       | 0/0  | 42/10 | 198/82 | 15/7  | 0/0 | 0/0 | 257/96 |

Columns: `nuia` is `noUncheckedIndexedAccess`, `eopt` is `exactOptionalPropertyTypes`, `npais` is `noPropertyAccessFromIndexSignature`, `vms` is `verbatimModuleSyntax`, `iso` is `isolatedModules`. The 5 errors of `base` with `types: []` are `console` and `URL` (change 0179, F5). They are the only errors that `vms` and `iso` show.

The 262 errors of the issue by code: TS2375 86, TS2379 68, TS2322 40, TS2345 19, TS4111 15, TS2532 13, TS2412 8, TS2584 3, TS2538 3, TS2352 3, TS7017 1, TS2769 1, TS2552 1, TS18048 1. This matches the orchestrator's count of 262 in 97 files.

### Table 2. Every other export subpath (DOM lib, `types: ["@webgpu/types"]`), errors/files

| Export               | Entry file                      | Files reached | nuia   | eopt   | npais  | vms | iso | all     |
| -------------------- | ------------------------------- | ------------- | ------ | ------ | ------ | --- | --- | ------- |
| `.`                  | `src/index.ts`                  | 1204          | 190/21 | 224/93 | 267/28 | 0   | 0   | 685/129 |
| `./dev`              | `src/dev.ts`                    | 260           | 28/7   | 97/42  | 5/5    | 0   | 0   | 132/54  |
| `./debug`            | `src/debug.ts`                  | 888           | 42/10  | 196/81 | 17/8   | 0   | 0   | 257/96  |
| `./compute`          | `src/compute.ts`                | 283           | 41/9   | 138/50 | 5/5    | 0   | 0   | 186/62  |
| `./emit`             | `src/emit.ts`                   | 296           | 28/7   | 102/45 | 14/6   | 0   | 0   | 146/58  |
| `./fuse`             | `src/fuse.ts`                   | 361           | 28/7   | 112/48 | 20/9   | 0   | 0   | 162/63  |
| `./emit-prod`        | `src/emit-prod.ts`              | 183           | 14/5   | 86/35  | 5/5    | 0   | 0   | 107/45  |
| `./vite`             | `src/vite.ts`                   | 950           | 42/10  | 209/85 | 19/8   | 0   | 0   | 272/100 |
| `./runtime`          | `src/runtime.ts`                | 464           | 28/7   | 114/50 | 118/16 | 0   | 0   | 262/71  |
| `./runtime/internal` | `src/runtime-internal.ts`       | 477           | 28/7   | 114/50 | 117/16 | 0   | 0   | 261/71  |
| `./algorithms`       | `src/algorithms/index.ts`       | 480           | 28/7   | 114/50 | 117/16 | 0   | 0   | 261/71  |
| `./random`           | `src/random/index.ts`           | 481           | 28/7   | 114/50 | 117/16 | 0   | 0   | 261/71  |
| `./core/ir`          | `src/core/ir/index.ts`          | 32            | 12/3   | 16/4   | 1/1    | 0   | 0   | 29/6    |
| `./examples`         | `examples/index.ts`             | 1245          | 190/21 | 224/93 | 267/28 | 0   | 0   | 685/129 |
| `./language-service` | `src/language-service/index.ts` | 1046          | 183/20 | 213/88 | 162/17 | 0   | 0   | 562/114 |

Notes on Table 2:

- `./shade` maps to `dist/shade.d.ts`, a generated declaration file. It is not a `.ts` source and the baseline has no `dist/`. It is outside the count. The build step that makes it (`scripts/emit-shade-dts.ts`) is outside this proposal.
- `./algorithms` and `./random` have a `typeshade` condition that names a `*.shade.ts` file. That file is a `"use typeshade"` program that the TypeShade compiler reads (OD-1). A TypeScript consumer reads the `default` condition. The table measures `default`.
- The files of `vms` and `iso` alone give 0 errors for every DOM entry. Only the `types: []` setting gives them errors (the 5 of Table 1).
- TypeScript 6.0.2 gives different numbers: 263 errors in 97 files for `typeshade/compiler` and 686 in 129 files for `.`. A few sites report TS2375 where 5.6.3 reports TS2322. The stage that fixes a site reads both versions (see "The TypeScript matrix").
- The independent review (Opus, 2026-12-11) reproduced every number of Tables 1 to 3.

### Table 3. The scope as a whole

- The union of the files that carry an error, over all entries and all five options together, is 134 files. By directory: `src/core` 79, `src/compiler` 32, `src/language-service` 12, `src/runtime` 8, `src/debug` 2, `src/emit-prod.ts` 1.
- The files that carry an error, over all entries, by option alone: `eopt` 97, `npais` 33, `nuia` 24. The three sets overlap.
- The repository's own projects, with each option added on the command line (`tsc --noEmit`, errors/files). `tsconfig.json` (emitting project: `src/` without tests, and `examples/`): nuia 192/22, eopt 233/99, npais 277/33, vms 0, iso 0, all 707/142. `tsconfig.tests.json` (adds the tests and `scripts/`): nuia 469/81, eopt 342/167, npais 2040/315, vms 23/17, iso 0, all 2882/512.
- The 134 files of the export union are not all the files of `tsconfig.json` (142 files with an error). Files that no export reaches carry the other errors, for example `src/cli/init.ts`, `src/cli/run.ts`, `src/core/testing/random-ir.ts`, `src/rhi/webgl2-fake-gl.ts`, `src/runtime/testing/fake-device.ts`, `src/testing/direct-form.ts`, `src/core/passes/lint/presets.ts` and `src/core/host-kernel-made/growing.ts` (review finding S1). Stage S7 brings them into scope (P2).
- Entries that reach no `src/runtime` still fail on DOM types under `lib: ["ESNext"]` and `types: []`. The count is errors from `src/core` and other files (review finding B1; measured under ESNext with `types: []`): `./fuse` 96, `./vite` 38, `./language-service` 37, `./compute` 11, `./dev` 2, `./emit-prod` 2, `./core/ir` 2, `./emit` 5, `./debug` 5. For `./emit` and `./debug` the 5 errors are `console`, `URL` and `navigator` only. So the entry table of P1 gives each export its own `lib` and `types`.
- `src/runtime` and `src/rhi` need the DOM lib. The `.` entry therefore cannot pass in the setting `lib: ["ESNext"]` (change 0179). This proposal does not change that.

### Facts about the public types

- `src/__api__/surface.md` (Shapes) lists 177 exported definitions that carry at least one `?:` member (Appendix A). It lists 58 more functions with an optional parameter. An optional parameter is not touched by `exactOptionalPropertyTypes`.
- None of the 177 definitions writes `| undefined` after a `?:` member. So under `exactOptionalPropertyTypes` each of them refuses an explicit `undefined`, where the source writes `undefined` in places (the 198 errors TS2375, TS2379 and TS2322 of Table 1 show it).

## Proposal

### P1. The gate

There are two ways to hold the goal. The proposal recommends the first for the work and the second as the end state.

**G1 (from the first pull request).** A new file `tsconfig.consumer.json` and a gate test.

1. The gate reads the entry list from `package.json` `exports`, so a new export joins it by itself. It skips `./shade` (`dist/shade.d.ts` is a generated declaration, not a source). For `./algorithms` and `./random` it reads the `default` condition and ignores the `typeshade` condition (a `*.shade.ts` file that the TypeShade compiler reads, OD-1).
2. The gate holds one table that gives each export its `lib` and its `types`. The test reads the table and fails when an export has no row. One tsconfig has one `lib`, so one file cannot hold every entry (review finding B1). The gate runs one program for each distinct `(lib, types)` pair.
3. The rows follow Table 2 and the DOM measurements of "Facts":

| Class                                                       | `lib`                           | `types`         | Exports                                                                                       |
| ----------------------------------------------------------- | ------------------------------- | --------------- | --------------------------------------------------------------------------------------------- |
| Reaches `src/runtime`                                       | `ESNext`, `DOM`, `DOM.Iterable` | `@webgpu/types` | `.`, `./runtime`, `./runtime/internal`, `./algorithms`, `./random`, `./examples`              |
| Reaches no `src/runtime`, and has no Node use               | `ESNext`                        | `[]`            | `./compiler`, `./core/ir`, `./emit`, `./emit-prod`, `./debug`, `./dev`, `./compute`, `./fuse` |
| Node entry (reads the file system or a Vite or editor host) | `ESNext`                        | `[]`, see below | `./vite`, `./language-service`                                                                |

The classification of each export is measured in S1 and the table is its record. The `./vite` and `./language-service` rows were an open point (review finding B1), decided by the owner on 2026-12-11 as choice (b). They are Node entries and reach DOM types from `src/core` (38 and 37 errors under `ESNext`, `types: []`). Two choices exist:

- (a) The rows get the DOM lib. The cost is that the gate does not prove that these two entries are DOM-free. A consumer that builds with `lib: ["ESNext"]` can still meet DOM errors there.
- (b) The DOM-freedom of these two entries is put in scope. Change 0179 raised the same question for `./compiler` and fixed it for that entry only. The cost is more files in S1 (the 38 and 37 errors).

This proposal recommended (b), since the owner's decision is "solve it at the root". The owner answered Question 6 with "네" on 2026-12-11: (b) holds, and the two Node entries take `lib: ["ESNext"]` and `types: []` in the entry table.

**The ratchet.** A stage that does not finish a whole option cannot turn the option on for all files. A gate of tsc `files` does not work: `tsc` checks the whole closure of an entry, and the graphs nest. The 32 files of `./core/ir` lie inside the 183 files of `./emit-prod`. The `eopt` errors of `./compiler` are in 28 files of `src/compiler` and 56 files of `src/core`. A stage on `src/compiler` alone would make no entry clean (review finding B2). The gate is a per-file ratchet instead.

1. The gate runs one program for each option, over the files of the entry table.
2. It groups the diagnostics by source file.
3. It compares the set of files with an error to a baseline list, a new baseline file of `scripts/` (S1 names it).
4. The test fails when a file has an error and is not in the list. It fails when a file is in the list and has no error (the list must shrink in the same pull request). It fails when the count of failing files rises.
5. Each stage removes the files that it fixed from the list. The count of failing files only falls. The precedent is `scripts/file-size-baseline.json`. No number is raised.
6. The list is empty after S6 and the file is deleted. The gate then fails on any error.

The test proves that the gate can fail. A planted file with an `x?: T` member that is assigned `undefined` must give an error (`AGENTS.md#gate-discipline`, prove the instrument).

`bun run build` runs the gate after the other two projects, so the required check `typecheck + unit` holds it. It needs no new CI job and no new required check.

**G2 (end state, stage S7).** The five options move into `tsconfig.base.json`, so every project of the repository holds them. Three consequences are stated here, not hidden:

- `tsconfig.tests.json` extends the base, so it would take the options too (2882 errors, 512 files). An explicit override in `tsconfig.tests.json` turns the five options off for the tests. The cost of the override is that the tests stay looser than the source (Question 4). `tsconfig.json` has `src/` without tests and `examples/`.
- The four `examples/*/tsconfig.json` files extend the base. They are in scope and take the options (Question 4, review finding S2). Host examples are files that an author copies. `examples/hosts/loop-fuse/host.ts` has 7 `noUncheckedIndexedAccess` errors from `const [ra, rb, rc] = [a, b, c].map(...)`. `examples/hosts/loop-fuse/check.ts` has 2. `examples/gallery/_reference.ts` has 10. A fix of such a line changes how an author writes an example. That waits for the owner (OD-14). S7 shows one example before and after.
- The files that no export reaches (Table 3) become errors in `tsconfig.json`. They are in scope of S7.

G1 stays after S7. Only G1 has the setting `lib: ["ESNext"]` and `types: []`.

Why G1 first. The goal is a property of the files that an export reaches, in the setting of a consumer. G1 checks exactly that. G2 checks all of `src/` in the DOM setting. The repository's own projects cannot show a regression of the setting `types: []`.

Why G2 at the end. A new file that an export does not yet reach would otherwise meet the options only after it is exported. G2 stops that.

Tests and scripts. The goal does not need them: no export reaches a test or a script. The proposal recommends that they stay out by the explicit override above (Question 4).

### P2. The order of work

Seven stages. Each stage is one pull request, with one option or one scope, and lowers the baseline of the ratchet in the same pull request. A stage that is large splits by module. The order is the cheapest option first, by the files that carry an error in Table 3.

| Stage | Option and scope                                                                                                                                                                                                        | Measured size (files with an error)                                            |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| S1    | The gate, the entry table and the ratchet, with `strict`, `verbatimModuleSyntax` and `isolatedModules`. Fix `console`, `URL` and `navigator` (Question 5). Put `./vite` and `./language-service` in scope (Question 6). | 4 files for `./compiler` (`types: []`); the entry table has the rest           |
| S2    | `noPropertyAccessFromIndexSignature`                                                                                                                                                                                    | 33 files, 275 sites over all entries                                           |
| S3    | `noUncheckedIndexedAccess`                                                                                                                                                                                              | 24 files, 195 sites over all entries                                           |
| S4    | `exactOptionalPropertyTypes`, module `src/compiler` and `src/emit-prod.ts`                                                                                                                                              | 30 + 1 files                                                                   |
| S5    | `exactOptionalPropertyTypes`, module `src/core`                                                                                                                                                                         | 62 files (split in two pull requests if over 400 lines of diff per directory)  |
| S6    | `exactOptionalPropertyTypes`, modules `src/runtime`, `src/language-service`, `src/debug`; the public types                                                                                                              | 4 files, and the public types                                                  |
| S7    | G2: the five options in `tsconfig.base.json`, the override for the tests, the examples, and the files that no export reaches; the text of `README.md` and `AGENTS.md`                                                   | `tsconfig.json`: 142 error files (Table 3), the export union holds 134 of them |

`exactOptionalPropertyTypes` goes last because it is the largest set (97 files) and the only one that changes public types. S4 and S5 depend on the owner's answers to Questions 1 to 3 (answered, "네"): an `exactOptionalPropertyTypes` error is reported at the assignment, and the fix widens the target type. The target is mostly a public IR or surface type. Two examples: `src/compiler/ts/compile.ts:278` assigns into `CompileResult`, and `src/compiler/ts/bindings.ts:361` into `BindingDecl` (review finding B3).

So S4 and S5 are not types-only and are not an internal cleanup under OD-17. They change a public type and follow the rules of S6 (below, P3). Each of S4 to S6 re-measures on the tree that it starts from, since #2224 adds optional public members.

**No change of behaviour.** The fixes of S2 and S3 change types only. The fixes of S4 to S6 change a type, and the behaviour stays.

1. A fix of `noPropertyAccessFromIndexSignature` has two classes (review finding S3).
   - A record with known keys, for example `FUNCTION_DOCS` in `src/language-service/ambient/*.ts`. The fix is a precise key type, so a missing key becomes a compile error. This is the default.
   - A truly dynamic record, for example `src/runtime/program.ts:635-640`. The fix writes `o['k']`. The emitted code is the same.
   - S2 sorts every site into one of the two classes and lists them in its pull request.
2. A fix of `noUncheckedIndexedAccess` follows this order (review finding S4). The owner's rule is that an assert or a test holds an invariant (`CLAUDE.md`, Comments), so a bare `!` is the last choice.
   1. A precise type: a tuple, or a non-empty array type.
   2. A restructure that changes no behaviour, for example a destructuring that the type can follow.
   3. One internal assert helper (for example `defined(x, what)`) for a path that is already a bug. It adds a `throw` on a path that is wrong today, and it changes no correct path. Hot loops of the CPU oracle are measured before and after.
   4. `!` only where the guard is in the same expression.
   - The syntactic lint rule `no-non-null-assertion` may hold item 4. It reads syntax and not types, so A5 is not touched.
3. A fix of `exactOptionalPropertyTypes` widens a type (`x?: T` to `x?: T | undefined`), or narrows a value that the code already omits. A fix never changes whether a key is present on an object. A present key with the value `undefined` differs from an absent key for `in`, `Object.keys`, `JSON.stringify` and spread.
4. Each reader of a widened input option treats `undefined` as absent (review finding S6). A spread merge copies a present key with `undefined` over a default, so each merge site is read and fixed in the stage that widens its type. The sites to read: `src/core/backends/glsl.ts:102`, `src/compiler/ts/source-file.ts:534` and `:602`, `src/compiler/ts/host-face/made.ts:105`. A test per site holds the reading.

Each pull request says `Change: 0182`. The check of "no behaviour change" is the test suite and the emit gates. For S2 the emitted JavaScript is the same, or differs only in a property access form.

### P3. Public types under `exactOptionalPropertyTypes`

The three consumers of an optional member are different, so the three questions are separate. The owner answered Questions 1, 2, 3 and 5 on 2026-12-11 with "네" (yes, as recommended). The rules below are therefore decided, and they apply from S4.

- Input types: a consumer writes the object and passes it to TypeShade. Examples: `CompileOptions`, `ReflectOptions`, `PackOptions`, `EmitOptions`, `DeviceOptions`, `RuntimeOptions`, `TypeshadeViteOptions`, `TypeshadeLanguageServiceOptions`.
- Output types: TypeShade writes the object and the consumer reads it. Examples: `CompileResult`, `Reflection`, `EntryInfo`, `TsCompilerDiagnostic`, `Pack`.
- IR and host-value types of `./core/ir` and `./runtime`: the node types of the IR (`Node`, `Expr`, `Stmt`, `FuncDecl`, `ModuleDecl`) and the host value constructors (`vec3f`, `mat4x4f`, `f32`).

Appendix A lists the 177 definitions by file. The exact set that a stage reshapes is the set that the stage's `surface.md` diff shows. The proposal lists the front-matter `exports` of that set in the amendment that the owner's answers allow (see "What it touches"). Question 1 adds a duty: each reader of a widened input option treats `undefined` as absent (P2, item 4).

## Why

The issue states the need. A consumer that pins the TypeShade source as a submodule type-checks it with the consumer's own options. Change 0179 met the DOM part. The strict part stays: 262 errors in 97 files in the setting of the issue.

The owner decided on 2026-12-11. The words: "근본적으로 해결해줘요. 겉만 수정하는건 원하지않아요" (solve it at the root; I do not want a surface fix). The orchestrator had asked whether to turn the five options on in TypeShade's own configuration and to fix the source, or to ship declarations for a submodule consumer. The owner chose the first. This changes the owner's earlier answer to Question 5 of change 0179 ("no change to the source and no tsconfig change now", 2026-12-10).

### Alternatives

- A1. Ship declarations for a submodule consumer (0179, Option 2). Rejected by the owner's decision of 2026-12-11. It hides the source errors and needs `skipLibCheck`.
- A2. Document that a consumer needs `tsconfig.base.json`'s options (0179, P3). Rejected for the same reason.
- A3. Turn the options on in `tsconfig.base.json` at once, in one pull request. Not recommended. One pull request of 142 files (`tsconfig.json`: 707 errors; `tsconfig.tests.json` would add 2882 more) cannot be reviewed, and it blocks every open pull request that touches `src/`. The stages of P2 reach the same end state.
- A4. A consumer tsconfig only (G1), with no G2. Not recommended as the end state. A new file that no export reaches yet meets the options late. G2 costs nothing after S6.
- A5. Turn on type-aware lint to hold the property. Not done. `AGENTS.md` records that the lint reads syntax only. The proposal turns on no type-aware rule. A syntactic rule (`no-non-null-assertion`) is allowed (P2).

## Owner's decisions

The owner's decisions that this proposal rests on, with their dates:

- 2026-12-10, in the orchestrating session, answering Question 5 of change 0179: no change to the source and no tsconfig change now (`changes/0179-compiler-entry-for-a-node-consumer.md`, "Owner's decisions", (b)). **This answer is changed** by the next one.
- 2026-12-11, in the orchestrating session: "근본적으로 해결해줘요. 겉만 수정하는건 원하지않아요". The decision is to solve it at the root: turn on the five options and fix the source. It replaces the answer of 2026-12-10 for the strict options. It does not touch the other answers of change 0179.

- 2026-12-11, in the orchestrating session, to Questions 1, 2, 3 and 5 of this proposal: "네" (yes, as recommended). The recommendations of those questions are decided. Question 5 option (a) holds, with the corrections of the review (below).
- 2026-12-11, in the orchestrating session, to Questions 4 and 6 of this proposal: "네" (yes, as recommended). Tests and scripts stay out by an explicit override; the examples are in scope; `./vite` and `./language-service` become DOM-free (choice (b)). Every question is answered, and the proposal is accepted.

None of these answers is an entry of `docs/owner-decisions.md`. If the owner wants the decision of 2026-12-11 recorded as an entry, the owner says so, and an agent records it in a pull request that changes that file only (`CLAUDE.md`, The owner's decisions).

The agent checked the proposal against OD-1 to OD-18. It reverses none. The answers of 2026-12-11 follow the recommendations and reverse no entry.

- OD-1 (TypeShade is a language of its own). The files in scope are the compiler's own TypeScript source, read by `tsc`. They are no `"use typeshade"` file. The goal serves a TypeScript build script that imports the compiler, and changes no form of the language.
- OD-3 (the language stays small). The proposal adds no construct and no author-facing name (`names: []`).
- OD-4 (show the owner what changes). The two examples in "What changes" and the questions serve it. The pull request of each stage shows the files that it changes.
- OD-6 (nothing is released yet). A widened public type owes no warning release.
- OD-14 (what stays with the owner). A change of a public type is "a choice of meaning that the entries do not answer". Questions 1 to 3 go to the owner. The other changes are types only and need no choice of meaning.
- OD-16 (the owner can correct a decision). The costs of the option stages are recorded in "Costs" below, and the milestone review repeats them.
- OD-17 (the agent decides a merge). S1 to S3 change no public type and merge under `CLAUDE.md` (Merging): "an internal cleanup" holds for them. S4 to S6 widen public types. The owner's answers of 2026-12-11 decide the meaning of the widening (OD-14, change 4 applies to a proposal that holds answers). Each of S4 to S6 shows its `surface.md` diff and lists each widened member, and it is not an internal cleanup. S7 changes how an author writes an example (the examples take the options), so it waits for the owner's "merge" (OD-14).
- OD-18 (a bundle ceiling per milestone). See "Interactions".

OD-2, OD-5, OD-7 to OD-13 and OD-15 do not bear on this proposal. The agent applied no entry in place of a question.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, rule, diagnostic code or surface form. It changes the types of the compiler's own source and the repository's tsconfig. The compiler (TypeShade's) does not read these files at all: `tsc` reads them. The choice to ask for the options is the owner's.

## What it touches

### Front matter

- `rules`, `surface`, `codes`, `examples`, `names`, `exports-removed` are empty. No `**Rule N.M.**` paragraph, no diagnostic code, no example and no author-facing name changes.
- `exports` lists the exported definitions that stage S4 widens (`x?: T` to `x?: T | undefined`): `BindingDecl`, `CompileResult`, `CompileTsSourceOptions`, `CompileTsSourceResult`, `ShaderType`, `Stmt`, `compileModule` and `inline`. The amendment of 2026-12-14 measured them on `76f1470` with `tsc` 5.6.3: the consumer gate lists 45 errors of `exactOptionalPropertyTypes` in 31 files of `src/compiler` and `src/emit-prod.ts`, and the fixes widen eight exported definitions (and the internal types that the same errors name). `src/__api__/surface.md` prints the types with `strict: false` (`src/api-surface.test.ts`), so a widened member does not change a line of it and `scripts/changes.ts` does not flag it. The list is therefore the record of the widening, and the stage's pull request names each widened member. S5 and S6 add the names that they widen in their own amendments.
- `exports` also lists the exported definitions that stage S5 widens: `ConsoleEvent`, `ConsoleSite`, `Diagnostic` (of `passes/lint/engine.ts`), `EmitOptions`, `EntryParam`, `Expr`, `FieldSpec`, `Fp64FlavorSignals`, `FuncDecl`, `LintConfig`, `ModuleDecl`, `ModuleVarDecl`, `Pack`, `PackEntry`, `ReflectOptions`, `StructField`, `TypeShadeError`, `compileModuleJs` and `dslError`; `Stmt` was listed for S4 and S5 widens its `span`, `init` and `expr`. The amendment of 2026-12-14 measured them on `1a9ff52` with `tsc` 5.6.3: the consumer gate lists 114 error sites of `exactOptionalPropertyTypes` in 36 files of `src/core`, and the fixes widen these definitions and the internal types that the same errors name. As for S4, `src/__api__/surface.md` does not show the widening.
- `exports` also lists the exported definitions that stage S6 widens: `DebugSessionOptions`, `Fp64FlavorSignals`, `RawStmt` and `TypeshadeSignatureHelp`. `Fp64FlavorSignals` was listed for S5, and S6 widens its `rendererString`. `RawStmt` was widened through `Stmt` in S5 and was not listed. The amendment of 2026-12-14 measured them on `92faf4a` with `tsc` 5.6.3: the consumer gate lists 4 files of `exactOptionalPropertyTypes` (`src/debug/config.ts`, `src/language-service/signature.ts`, `src/runtime/gl-draw/record-pass.ts`, `src/runtime/runtime/frame.ts`), and the fixes widen these definitions and the internal types that the same errors name (the constructor parameter of `GlPass`, `Recording.scope`). As for S4 and S5, `src/__api__/surface.md` does not show the widening. The stage's pull request names each widened member. <!-- doc-refs: skip — the file was deleted by change 0198 (LS-3); this record names it as it was -->
- `exports` also lists the exported definitions that stage S6b widens (deviation B1): `BuildRegistryOptions`, `CheckOptions`, `CompileOptions`, `ComposeOptions`, `ComputeRunnerOptions`, `DeviceOptions`, `DiagnoseOptions`, `Fp64LowerOptions`, `GlslEmitOptions`, `GradCheckOptions`, `GradOptions`, `HostFaceOptions`, `LoadOptions`, `MinifyOptions`, `PackOptions`, `RuntimeOptions`, `SamplerOptions`, `SemanticDiffOptions`, `TextureOptions`, `TypeshadeLanguageServiceOptions`, `TypeshadeViteOptions`, and `EmitIdentityInput` (it extends `EmitOptions` and is the options object of `emitIdentity`; its two members `emulateCompute` and `overrideValues` must accept what `GlslEmitOptions` accepts). The amendment of 2026-12-14 enumerated the exported input `*Options` types with the TypeScript API on `6be7c91f` (`tsc` 5.6.3, the DOM setting of the consumer gate, `exactOptionalPropertyTypes` on, every entry of `package.json` `exports`): a first enumeration, which read only the top-level and the inline object members of each type, found 107 optional members in 25 types, of which 87 members in 23 types (these 21 and `EmitOptions` and `ReflectOptions`, already listed) name no `undefined`. The delivery record of S6b gives the final enumeration, which reads more and gives larger numbers. The stage widens each of them, including the members of an inline object type (`DeviceOptions.runtime.tier`). As for S4 and S5, `src/__api__/surface.md` does not show the widening. The stage's pull request names each widened member.
- `exports` also lists the exported definitions that stage S6c widens (deviation B2): `DebugBreakpoint` (`file`), `EmitPlugin` (`identity`, `transformIR`, `transformText`) and `ResourceDeclaration` (the members of its base `Partial<SamplerState>` and `format`). `LintConfig` was listed for S5, and S6c widens its `severity`. The amendment of 2026-12-14 walked the named object types that the members of the exported `*Options` types reach (a cycle guard, types declared in `src/`, no class, no function type) on `d1936b85` with `tsc` 5.6.3: 29 named types and 83 optional members, of which 16 types and 75 members name no `undefined`. Of the 16 types, 4 are inputs that a consumer writes and S6c widens (`ResourceDeclaration`, `EmitPlugin`, `LintConfig`, `DebugBreakpoint`). The other 12 are output types or host objects, which Question 2 keeps as `x?: T` where the producer omits the key: `Pack`, `PackBinding`, `PackResource`, `PackEntry`, `PackIo`, `PackGlVertex`, `PackGlDraw`, `PackGlCompute`, `SamplerState`, `GpuVertexAttr`, `FieldLayout` and `Backend` (a backend that `DiagnoseOptions.backend` receives from the compiler, not one that a consumer writes). The consumer test of S6c holds the split: a named type that is neither widened nor on the list of outputs fails. As for S4 to S6b, `src/__api__/surface.md` does not show the widening. The stage's pull request names each widened member.

### Work owed

- W1. S1: add `tsconfig.consumer.json` (or one tsconfig for each `(lib, types)` pair of the entry table), the entry table, the per-file baseline a new baseline file of `scripts/` (S1 names it), the `bun run build` step, and a test that reads the entry list from `package.json` `exports`, so a new export joins the gate by itself (`AGENTS.md#gate-discipline`, one authority). The test excludes `./shade`, reads the `default` condition and ignores the `typeshade` condition. The test also proves that the gate can fail: a planted file with an `x?: T` member that is assigned `undefined` must give an error (`AGENTS.md#gate-discipline`, prove the instrument).
- W2. S1: the fix of Question 5 for `console`, `URL` and `navigator`.
- W3. S2 to S6: the fixes. S2 and S3 change no public type, no `surface.md` line and no `exports` row. S4 to S6 widen public types, so each of them runs `bun run bake:api-surface`, lists the reshaped names in `exports` and owes the downstream rows (review finding B3).
- W4. S4 to S6: the amendment of `exports` before the first stage that widens a public type, and the `bun run bake:api-surface` of each stage. Questions 1 to 3 are answered.
- W5. S7: the options in `tsconfig.base.json`, the override in `tsconfig.tests.json`, the examples and the files that no export reaches. `src/tsconfig-drift.test.ts` has a list `PACKAGE_TSCONFIGS`. A new tsconfig file is added to that list. The test checks that each listed file exists and does not extend outside the package. It does not require the file to extend the base, and the consumer tsconfigs need not extend it. `README.md` and `AGENTS.md` (the text that 0179 P3 wrote: "a stricter consumer uses the built declarations") say that the source type-checks under the options.
- W6. `bun run docs:impact`, `bun run docs:refs` and `bun scripts/changes.ts` in every stage.
- W7. Both-halves rule (`CLAUDE.md`, A test reads both halves). Nothing an author writes in a `"use typeshade"` file changes, so no language-service assertion applies. The language service's own source (`src/language-service`) is in scope as a TypeScript file only.

### Interactions

- **File-size and comment baselines.** No number of `scripts/file-size-baseline.json` or `scripts/comment-baseline.json` rises. The fixes are mostly one-line edits. A fix that adds a line to a file at its baseline is made after a move of one responsibility out of it, in a commit of its own (`CLAUDE.md`, File size). `prettier` can reflow a line that grows: the stage runs `bun run format:check` and the file-size test. A fix adds no comment. A `Why:` comment is allowed only where the owner's rule allows it.
- **Bundle budget (OD-18).** The fixes change types, and types leave no byte. `o['k']` and `o.k` give the same minified code. A `!` leaves no byte. A fix that adds a runtime helper is not allowed (P2, "No change of behaviour"). Each stage runs `bun scripts/bundle-boundary.ts` and expects 0 bytes of change. If a budget would rise, the plain form is written and the budget follows OD-18 and the bundle rules of `CLAUDE.md`.
- **Type-aware lint.** Not turned on (A5). `noUncheckedIndexedAccess` adds many `!` if fixed carelessly. P2 gives the order of fixes, and `!` is the last. The rule `no-non-null-assertion` of `typescript-eslint` is syntactic. `eslint.config.mjs` does not have it now. A stage may turn it on to hold item 4 of P2. That is allowed and is not type-aware lint.
- **The TypeScript matrix.** CI checks 5.6.3 and newer versions (`AGENTS.md#tests`). A stage's gate runs in each leg. A newer version can report an error that 5.6.3 does not. TypeScript 6.0.2 gives 263/97 and 686/129 (Facts), and reports TS2375 at some sites where 5.6.3 reports TS2322. The stage fixes both in the same pull request. The ratchet runs in each leg, and its baseline holds the union of the failing files of the legs.
- **Open pull requests.** S2 to S5 touch many files. A conflict is mechanical. The orchestrating session sequences the stages so that no two touch the same module at once.

### Costs

- Estimate of effort, with its basis. The basis is the counts of Table 3. It is not a measurement of effort, and the effort is unknown until a stage runs. The recommended plan is 6 to 8 sessions: S1 one session, S2 one, S3 one to two, S4 one, S5 two, S6 one, S7 one. A Haiku or Sonnet session can do S2 and S3 (mechanical). S5 and S6 need a Sonnet implementation and an independent review by a stronger model, since a wrong widening changes a public type. The expected cost of one session is in the range that `CLAUDE.md` (Sessions and the usage budget) records (0.4 to 13 US dollars for one task). The total is therefore unknown, and an estimate of 6 to 8 sessions does not fix a figure.
- Cost recorded: S2 to S7 touch about 142 files of `src/`, and S7 also the tests' override and the examples, so they conflict with every open pull request that edits those files.
- Cost recorded: after S7 a new file of `src/` must satisfy the five options. A `x?: T` member that the code assigns `undefined` needs `| undefined`. This is the cost of the goal and it is intended.
- Cost recorded: `noUncheckedIndexedAccess` needs a claim where the code holds an invariant that the type does not show. The owner's rule on comments says "hold an invariant with a test or an assert". P2 orders the fixes: a precise type, a restructure, one assert helper for a path that is already a bug, and `!` last, only with the guard in the same expression. The assert adds a `throw` on a path that is wrong today. The hot loops of the CPU oracle are measured, and the cost of the check is recorded.
- Cost recorded: the per-file ratchet needs a baseline file and a test. The baseline lists the failing files and shrinks in each stage.
- Cost recorded: the override that keeps the tests out (Question 4) leaves the tests looser than the source.

### Draft impact estimate

- Known impact, technical. Entry-table tsconfigs, one build step, one test, one baseline file, and about 142 files of `src/` with type-only edits. For the public types, up to 177 definitions may reshape.
- Known impact, compatibility. A widened type accepts more. It breaks no consumer that compiles today. A narrowed type is not proposed. A consumer without `exactOptionalPropertyTypes` sees no difference.
- Known impact, dependencies. The open pull requests that edit the files of the stages. The TypeScript matrix versions.
- Estimate, unknown. Effort and duration. See Costs.
- Decisions that must be answered before acceptance: Questions 4 and 6 (Questions 1, 2, 3 and 5 are answered).

### Independent review record

One independent review ran: an Opus review, 2026-12-11, on `c0d330eac`. It reproduced every number of Tables 1 to 3. Its findings and their disposition in revision 2:

| Finding | Subject                                                                     | Disposition                                                                       |
| ------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| B1      | One tsconfig has one `lib`; entries without runtime fail on DOM             | Applied: entry table with `lib` and `types` (P1); Question 6 for the Node entries |
| B2      | The ratchet by tsc `files` does not work; graphs nest                       | Applied: per-file ratchet with a baseline list (P1)                               |
| B3      | S4 and S5 widen public types, so they are not types-only                    | Applied: P2, W3, W4, OD-17 text                                                   |
| S1      | S7 "0 errors expected" is false; 142 files, files no export reaches         | Applied: Facts, P2 S7                                                             |
| S2      | The base reaches the tests and the four examples                            | Applied: P1 (override for tests; examples in scope), Question 4                   |
| S3      | `noPropertyAccessFromIndexSignature`: precise key type first                | Applied: P2 item 1                                                                |
| S4      | `noUncheckedIndexedAccess`: contradiction with the comment rule             | Applied: P2 item 2, Costs                                                         |
| S5      | Question 5: wrong reason; `navigator`; `console` read each call; `URL` type | Applied: Question 5                                                               |
| S6      | Readers of a widened option must treat `undefined` as absent                | Applied: P2 item 4, sites listed                                                  |
| Nits    | W5, W1, "count only falls", TypeScript 6.0.2                                | Applied: W5, W1, P1, Facts                                                        |

The agent that revised the proposal did not re-run the measurements of the review. It read the cited sites at `origin/main` `d4ae417`: the line numbers of the sites in P2 item 4 and finding B3 are those of the review and were not re-checked one by one.

### Approval and plan record

This record does not yet apply. Acceptance will require: the owner's answers to Questions 4 and 6 (Questions 1, 2, 3 and 5 are answered), the pull request of this proposal merged with `status: accepted`, and the assigned responsibilities of the stages.

### Configuration and validation record

Delivery requires, for each stage: the pull request, the commit, the tool versions, the result of `bun scripts/consumer-gate.ts`, `bun run build`, the test suite, `bun scripts/bundle-boundary.ts`, `bun run docs:impact`, `bun run docs:refs` and `bun scripts/changes.ts`.

`tsconfig.consumer.json` and `tsconfig.consumer-dom.json` are not standalone. They turn on every ratcheted option, so `bunx tsc -p tsconfig.consumer.json` gives 257 errors and `bunx tsc -p tsconfig.consumer-dom.json` gives 685. They are not the delivery check. The gate sets each option by itself, and the delivery check is `bun scripts/consumer-gate.ts`.

#### Stage S1 delivery record (pull request #2235, branch `claude/0182-s1`)

Status: S1 delivered by that pull request. S2 to S7 not started. The checks that ran are in the pull request body.

Deviations from the approved text. Each has a disposition:

1. Stale check by version. The text says the baseline holds the union of the failing files of the TypeScript legs. The gate fails a new file on every version. It fails a stale file only on the pinned version (5.6.3). Disposition: accepted, with this cost. A file that fails only on 5.9.3 or 6.0.3 cannot be baselined, so a later stage must fix it on every version.
2. More globals than Question 5 names. Question 5 names `console`, `URL` and `navigator`. Choice (b) of Question 6 also needed the WebGL types, `OffscreenCanvas`, `document`, `MessageChannel`, `setTimeout` and `ImageData`. Disposition: accepted. A type-level test (`src/core/host-globals.test.ts`) checks the local types against lib.dom.
3. Bundle budgets rose (OD-18). The text expects 0 bytes. Measured: `typeshade/runtime` bytes 198735 to 198865 and `split.initial` 64913 to 64922; `typeshade/emit` 132583 to 132634; `typeshade/fuse` bytes 129396 to 129448, `split.initial` 17839 to 17873 and `split.total` 129684 to 129977. Disposition: accepted. Each number is at or under its ceiling.
4. `EAGER_SLACK_BYTES` rose from 6192 to 6255. `scripts/bundle-ceiling.json` has no ceiling for it, so OD-18 does not bound it. Disposition: accepted as a cost. The next ceiling reset does not cover it either.
5. Moves for room. `builder.ts`, `host-kernel.ts` and `resident.ts` gave up lines so that the DOM-free types fit. No baseline number rose. Disposition: closed.
6. Gate time. The gate takes about 1 minute 29 seconds. It runs in about 12 CI job runs for each ready pull request. Disposition: accepted as a cost.

Open items: none beyond the accepted costs above.

#### Stage S2 delivery record (branch `claude/0182-s2`)

Status: S2 delivered by the pull request of that branch. S3 to S7 not started. The checks that ran are in the pull request body.

Measured on `35bd524f` with `tsc` 5.6.3: 30 files and 270 sites under `noPropertyAccessFromIndexSignature` (the text above says 33 files and 275 sites, measured on an older tree). After: 0 files, 0 sites. The list `noPropertyAccessFromIndexSignature` of the per-file baseline of the gate (deleted in S6) is empty, so the gate fails on any new error of this option.

Classes of sites (P2, item 1):

1. A record keyed by a runtime string: `limits`, `need`, `values` (`Record<string, number>`), `face` of `made.ts`, `RULES[e.fn]`, `process.env`, the image source `Record<string, unknown>`, lint rule options. The fix is `o['k']`.
2. A record with known keys whose type is a public export: `FUNCTION_DOCS`, `ATTRIBUTE_DOCS`, `BUILTIN_DOCS`, `CONSTANT_DOCS`, `MATH_MEMBER_DOCS` and the read of them in `src/language-service/docs.ts` and `src/language-service/ambient/*.ts`. A precise key type would change a line of `src/__api__/surface.md` (`Readonly<Record<string, string>>`). S2 changes no public type, so the fix is `o['k']` here too.

Deviation: no site took a precise key type. Disposition: open. A later stage that may change the public types can narrow the five documentation records, and S2 leaves `o['k']` there.

#### Stage S3 delivery record (branch `claude/0182-s3`)

Status: S3 delivered by the pull request of that branch. S4 to S7 not started. The checks that ran are in the pull request body.

Measured on `e95057b4` with `tsc` 5.6.3: 21 files and 190 sites under `noUncheckedIndexedAccess` (the text above says 24 files and 195 sites, measured on an older tree). After: 0 files, 0 sites. The list `noUncheckedIndexedAccess` of the per-file baseline of the gate (deleted in S6) is empty, so the gate fails on any new error of this option.

Classes of sites (P2, item 2):

1. A documentation record read by a literal key (139 sites, 8 files of `src/language-service`). `docOf(docs, name)` of `src/language-service/docs/doc-of.ts` returns the entry and throws a named error when it is missing.
2. A tuple or a destructuring that the type follows (the 4-lane pack builtins, `dot`, `cross`, `reflect` and `saturate` of the gradient rules, the sort key of the console events, the `[a, b = a]` of `floatCall`, `enumU32`, `matchEnum`, `when`, the type arguments of `declaredResourceText`, the single store of `portable-kernel.ts`).
3. A key type made precise: `VEC_FIELD_INDEX` of `src/core/ir/node.ts` is keyed by `'x' | 'y' | 'z' | 'w'`.
4. A named throw for a path that is wrong today: `fieldIndex(field)` of `src/core/cpu-runtime/values.ts` and `structFieldValues(decl, values)` of `src/core/struct-field-values.ts`.
5. A cast where an `in` guard stands on the previous line and the code keeps its old result: `ctx.bindings`, `ctx.privates` and `ctx.vars` reads, an array read by index and a record read of the two interpreters (`as CpuValue`). One `!` is kept, next to an existing `!` of the same expression (`args[i]!` of `oracle.ts`).

Sites that gain a throw in place of an `undefined` (the only change of behaviour):

1. `docOf`: a missing documentation entry. Before, `renderJSDoc(undefined)` crashed; the two reads of `MATH_MEMBER_DOCS` (`fround` and `atan2`) stored `undefined` without a word.
2. `when([], elseVal)` of `src/core/ir/builder.ts`: `typeshade: when needs at least one arm`. Before, `arms[0][0]` crashed.
3. `fieldIndex` at the swizzle read and write of `src/core/oracle.ts` and `src/core/debug/interp.ts`: a field that is not `x y z w r g b a`. Before, the index was `undefined` and the read gave `undefined`.
4. `structFieldValues` at both `construct` of `src/core/sot.ts`: a struct value without a field. Before, `undefined` went into `construct`.

No public type, no `surface.md` line and no `exports` row changed. Deviations:

1. The text names the assert helper `defined(x, what)`. S3 has three narrow helpers (`docOf`, `fieldIndex`, `structFieldValues`), each with its own error text. Disposition: accepted.
2. Bundle budgets rose (OD-18). The text expects 0 bytes. Measured, gzip: `typeshade/runtime` bytes 199132 to 199142; `typeshade/emit` bytes, `split.initial` and `split.total` 132650 to 132657; `typeshade/fuse` bytes 129802 to 129810 and `split.total` 130132 to 130148; `typeshade/random` `split.total` 51378 to 51391. Each is under its ceiling. Disposition: accepted.
3. `EAGER_SLACK_BYTES` held at 6255 (0 bytes over).

Checks of this proposal text, 2026-12-11, on `c0d330eac` (revision 2 on the merge with `d4ae417`):

- The measurements of Tables 1 to 3: run with `tsc` 5.6.3. Functional.
- `bun scripts/changes.ts` and `bun run docs:refs`: see the pull request. Document.

#### Stage S4 delivery record (pull requests #2260 and #2261)

Status: S4 delivered. #2260 (`1a2cae57`) amended `exports`; #2261 (`1e82ec86`) is the stage.

Measured on `76f1470` with `tsc` 5.6.3: 45 errors of `exactOptionalPropertyTypes` in 31 files of `src/compiler` and `src/emit-prod.ts`. After: 0 in those files; 55 files left the list of the gate (the 31 and 24 files of `src/core` whose errors came from the same target types). The fixes widen `x?: T` to `x?: T | undefined`. No key changes its presence. The merge sites of `source-file.ts` are held by `src/compiler/ts/source-file.undefined-options.test.ts`. `src/__api__/surface.md` did not change, because it prints with `strict: false`. No bundle budget changed.

#### Stage S5 delivery record (pull requests #2263 and #2264)

Status: S5 delivered. #2263 (`605d326e`) amended `exports`; #2264 (`92faf4af`) is the stage.

Measured on `1a9ff52` with `tsc` 5.6.3: 114 error sites of `exactOptionalPropertyTypes` in 36 files of `src/core`. After: 0; the gate listed 4 files, all outside `src/core`. The merge site `src/core/backends/glsl.ts:102` is held by `src/core/backends/glsl.undefined-options.test.ts`, and `emitModule` and `reflectModule` by `src/core/emit.undefined-options.test.ts`. Two moves kept `src/core/ir/nodes.ts` and `src/core/host-kernel.ts` under their file-size baselines. Bundle budgets rose by the measured bytes (OD-18, each under its ceiling).

#### Stage S6 delivery record (pull request #2268)

Status: S6 delivered by the pull request, and the baseline of the gate is deleted (P1, item 6). Deviation B1 below was open at delivery and S6b closed it.

Measured on `92faf4a` with `tsc` 5.6.3: 4 files of `exactOptionalPropertyTypes` (`src/debug/config.ts`, `src/language-service/signature.ts`, `src/runtime/gl-draw/record-pass.ts`, `src/runtime/runtime/frame.ts`). After: 0 files. `scripts/consumer-gate.ts` fails on any error and has no baseline. The widened members are `DebugSessionOptions`, `TypeshadeSignatureHelp`, `Fp64FlavorSignals.rendererString`, and the internal `LowerOptions`, `Recording.scope` and the constructor parameter of `GlPass`. The merge site `src/compiler/ts/host-face/made.ts:105` is held by `src/compiler/ts/host-face/made.undefined-options.test.ts`. No bundle budget changed. <!-- doc-refs: skip — the file was deleted by change 0198 (LS-3); this record names it as it was -->

Deviation B1 (open, owner: stage S6b). Question 1 (answered "yes", 2026-12-11) widens every optional member of the input `*Options` types, and "What changes" promises that `compile(src, { fileName: undefined })` is accepted after S6. It is not: `CompileOptions.fileName?: string` still refuses it (TS2379 in a consumer probe). The gate reports only what the source of this repository assigns, so S4 to S6 widened only those members. About 60 members remain: `CompileOptions` (`fileName`, `consoleSink`, `deprecations`, `console`, `resources`), `PackOptions`, `TypeshadeLanguageServiceOptions.fileName`, `DeviceOptions`, `ReflectOptions.console`, `EmitOptions.parens`, `GlslEmitOptions`, `TypeshadeViteOptions`, `LoadOptions`, `GradOptions`, `GradCheckOptions`, `DiagnoseOptions`, `ComputeRunnerOptions`, `SemanticDiffOptions`, `BuildRegistryOptions`, `MinifyOptions`, `ComposeOptions` and `Fp64LowerOptions`. S6b owes: an amendment of `exports`; one pull request that widens every optional member of every exported input `*Options` type reachable from `package.json` `exports` (listed with the TypeScript API, not by the gate); each reader and merge site read under P2 item 4, with a test for each merge site; and a consumer test that compiles a file with `exactOptionalPropertyTypes` and passes `undefined` to each widened option, so the gap cannot reopen. Disposition: closed by S6b (see the S6b delivery record).

#### Stage S6b delivery record (pull requests #2269 and the pull request of branch `claude/0182-s6b`)

Status: S6b delivered by the pull request of that branch. Deviation B1 is closed. #2269 amended `exports` (21 `*Options` types and `EmitIdentityInput`).

Measured on `6be7c91f` with `tsc` 5.6.3 and the TypeScript API (`scripts/consumer-gate/option-members.ts`). One row is one optional member of one union branch of one type, so a member that two branches share is two rows. The first enumeration (the amendment #2269) found 107 rows in 25 `*Options` types, 87 of them without `undefined`. The final enumeration also reads the members of an intersection and every union branch, and adds `EmitIdentityInput`. It finds 137 rows in 26 types; 115 rows in 24 types name no `undefined` before the stage, and 0 after it. The stage edits 92 lines of `src/`: The edits cover the members of the first enumeration, the six members of the exclusive branches of `DeviceOptions` (`prefer`, `device`, `runtime`, which stay `never` in the other branches, now `never | undefined`), `PackOptions.emit.level` and the two members of `EmitIdentityInput`. No key changes its presence; each reader treats `undefined` as absent (an audit of the readers found no site where it differs). The merge sites of `GlslEmitOptions` and `ReflectOptions` are held by `src/core/backends/glsl/lowering.undefined-options.test.ts` and `src/core/reflect/module.undefined-options.test.ts`. `scripts/consumer-gate/option-members.test.ts` fails when a member is not widened, and compiles a consumer file that passes `undefined` to each member under `exactOptionalPropertyTypes`, so the gap cannot reopen. Its scope is the types whose name ends in `Options` and `EmitIdentityInput`; an inline options parameter of a method is outside it. `src/__api__/surface.md` shows one change: the `DeviceOptions` branches print `undefined` for `never | undefined`. That line rests on Rule 11.8 (`createDevice({ prefer })`, `device` and `runtime` choose the owner of a host call); no rule changes.

Deviation B2 (closed by S6c, see its delivery record). The enumeration of S6b walks the optional members of the `*Options` types and of their anonymous object types. It does not walk the named types that those members reach, so a named input type keeps a member that refuses `undefined`. Found by the independent review of S6b: `ResourceDeclaration` (the value type of `CompileOptions.resources`; it extends `Partial<SamplerState>`, `src/core/sampler-declaration.ts:39`; `resources: { s: { magFilter: x ? 'linear' : undefined } }` is still TS2375), `EmitPlugin` (`identity`, `transformIR`, `transformText`), `LintConfig.severity` and `DebugBreakpoint.file`. B1 is closed for the `*Options` types themselves; B2 stays open. S6c owes: an amendment of `exports` with the new names; the enumeration extended to the named input types that the options reach; the widening of each such member, with the readers and merge sites read under P2 item 4; and the consumer test over the extended set.

#### Stage S6c delivery record (pull requests #2272 and the pull request of branch `claude/0182-s6c`)

Status: S6c delivered by the pull request of that branch. Deviation B2 is closed. #2272 amended `exports` (`DebugBreakpoint`, `EmitPlugin`, `ResourceDeclaration`).

Measured on `d1936b85` with `tsc` 5.6.3 and the TypeScript API (`scripts/consumer-gate/named-members.ts`): the walk from the members of the exported `*Options` types reaches 18 named object types of `src/` with 96 optional members (rows). A first walk found 17 types and 80 rows; it did not enter a lib wrapper (`Readonly`, `Partial`, `Map`) or the members of an anonymous literal inside a named type, and the independent review found that. (The amendment #2272 counted 29 types and 83 rows, because it also counted the `*Options` types that the walk reaches; the final walk leaves them out, since the `*Options` test covers them.) 13 of the 18 are output types or host objects, listed in `OUTPUT_TYPES` of that file (Question 2 keeps `x?: T` where the producer omits the key): `Pack`, `PackBinding`, `PackResource`, `PackEntry`, `PackIo`, `PackGlVertex`, `PackGlDraw`, `PackGlCompute`, `SamplerState`, `GpuVertexAttr`, `FieldLayout`, `Backend` and `CapSupport` (a member of `Backend.capProfile`). The other 5 are inputs: `ResourceDeclaration`, `EmitPlugin`, `LintConfig`, `DebugBreakpoint` and `ConsoleSite` (already widened in S5). Before the stage 4 of the 5 had members without `undefined` (`ResourceDeclaration` 11, `EmitPlugin` 3, `LintConfig` 1, `DebugBreakpoint` 1); after it, none. `ResourceDeclaration` extended `Partial<SamplerState>`, which under `exactOptionalPropertyTypes` refuses `undefined`; it extends `OptionalSamplerState` now, a mapped type that adds `| undefined`. Reading under P2 item 4: `samplerStateOf` (`src/core/reflect/sampler-state.ts`) merged `{ ...SAMPLER_DEFAULTS, ...given }`, so a present `magFilter: undefined` would have replaced a default, and `compare: undefined` would have made a key; it drops each `undefined` member before the merge, and `checkSamplerState` reads the state through it. The `Object.keys(d)` of `check.ts` (the refusal of a key that the declaration does not take) counted a key whose value is `undefined`, so `{ tex: { magFilter: undefined } }` was refused; it counts the keys whose value is not `undefined`. The other readers are value tests (`!== undefined`, `??`, `p.transformIR`, `config?.severity?.[id]`, `b.file === undefined`). Each site has a test beside its source. `scripts/consumer-gate/option-members.test.ts` fails when a named type that an option reaches is neither widened nor listed as an output, when a listed output is not reached any more, and when a consumer file that passes `undefined` to each member of a named input type does not compile. `src/__api__/surface.md` did not change. The budget of `typeshade/emit` rose from 132812 to 132834 bytes (OD-18; the ceiling is 136636), because `samplerStateOf` filters its members. Disposition of B2: closed.

#### Stage S7 delivery record (pull requests #2278 and #2279)

Status: S7 delivered. #2278 (`90335808`, 2026-12-14) is the `src/` part. #2279 (`561369b2`, 2026-12-14) moves the options and changes the examples; the owner approved it ("승인") under OD-14. Checks that ran on the merged tree of #2279 with `main` at `5087433a`: 46 tests, `tsc` for `tsconfig.json` and `tsconfig.tests.json`, the consumer gate, `bundle-boundary` (6384 over, of 6390 allowed). With S7 the stages S1 to S7 are delivered and the proposal is `implemented`. The open items are in this record: the precise key types of the documentation records (S2, deviation), the omitted keys of `completions.ts` and `capability-probes.ts` (S7, deviation 1), and the move-purity text (S7, deviation 3). The downstream rows stay pending.

Measured on `d69ade8` with `tsc` 5.6.3: with the five options together `tsconfig.json` reports 20 errors in 11 files (the gate runs each option alone, so it misses errors that arise from two options together, for example `documentation: ATTRIBUTE_DOCS[name]`, which is `string | undefined` under `noUncheckedIndexedAccess` and then refused by `exactOptionalPropertyTypes`). The files are `src/cli/init.ts`, `src/cli/run.ts`, `src/core/compute/runner-webgl2-contract-fixtures.ts`, `src/core/passes/parallel-loop/types.ts`, `src/core/testing/capability-probes.ts`, `src/language-service/completions.ts`, `src/rhi/webgl2-fake-gl.ts`, `src/runtime/testing/fake-device.ts`, `src/testing/cpu-entries.ts` and `src/testing/direct-form.ts`. The text of Table 3 (142 files) was measured on an older tree; the other files that it names were already clean. After #2278: 0. The examples gave 13 errors in `examples/gallery/_reference.ts` (10), `examples/hosts/loop-fuse/check.ts` (2) and `host.ts` (1), and 11 in `examples/*.test.ts` and `_goldens.ts`; after #2279: 0 new errors in the four example tsconfigs (their errors from missing host views are unchanged). `tsconfig.tests.json` overrides the five options to `false`; `tsc -p tsconfig.tests.json` and `tsc -p tsconfig.json` give 0 errors. <!-- doc-refs: skip — the path of a measurement taken before the file moved to src/language-service/completions/ -->

Deviations:

1. `completions.ts` and `capability-probes.ts` omit a key when the value is `undefined` (a spread), where P3 says never to change a producer to omit a key. The alternative widens `TypeshadeCompletionItem.documentation` and `ModuleParts.enables`, which the `exports` list does not name. Disposition: open. The owner or a later amendment may widen them; no consumer-visible difference exists for `toEqual` or for `module()`.
2. On the first tree, the eager runtime chunk was 1 byte over its budget with the options in the base, and `EAGER_SLACK_BYTES` rose from 6388 to 6389. After the merge with `main` (change 0050, W2: 6390) the measured number is 6384 over, so the stage keeps no rise of its own. Disposition: closed.
3. Three things that the base change reached and the text did not name (found by CI of the second pull request). Each has a disposition:
   - `src/move-purity-rules.test.ts` and `docs/structure-refactoring-plan.md` (A3) said that the repository sets no `verbatimModuleSyntax`. The base sets it now. The test accepts it in `tsconfig.base.json` only with `noUnusedLocals`, which leaves no unused value import to keep, and in a project that turns it off. The checker still models elision with `verbatimModuleSyntax: false`. Disposition: closed. The orchestrating session confirmed it on 2026-12-15: `docs/structure-refactoring-plan.md` (A3, lines 1002 and 1009) already states the new setting. With `verbatimModuleSyntax` on, a type-only import must be written `import type`, and `noUnusedLocals` refuses an unused value import, so the imports that the emit keeps are the imports that the checker keeps with `verbatimModuleSyntax: false` (`scripts/move-purity/module-links.ts:68`). `src/move-purity-rules.test.ts` holds the pair.
   - `journeys/mnist/tsconfig.json` extends the base. It is a test journey, so it turns the five options off as `tsconfig.tests.json` does (Question 4). Disposition: accepted.
   - `examples/hosts/index.ts` embeds the text of the host examples, so it is regenerated (`bun examples/hosts/_registry.ts`). Disposition: closed.
4. `examples/gallery/_reference.ts` gains a local helper `at(xs, i)` that throws on a missing element (P2, item 2, step 3). Disposition: accepted.

## What it owes downstream

- `typeshade.github.io`: after S4 to S6, the API reference rows of the widened types. After S7, the build-script page no longer says to use built declarations. Not searched. `compiler-changes.md` records 0182 when the pin moves.
- `vscode-typeshade`: nothing is known. The editor reads TypeShade's ambient library and not these source types. Not searched.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is known. A repository that pins the source as a submodule may drop its workaround for the options. Not searched.

Each undelivered obligation stays pending.

## Options for the owner

1. Do the work in the order of P2 with the gate G1 first and G2 at the end (recommended).
   - Reason: it meets the owner's decision of 2026-12-11. Each stage is small and lowers the baseline of its own ratchet.
   - Risk: seven pull requests, and conflicts with open pull requests.
   - Undone: yes. Each stage is an ordinary pull request.
2. One pull request that turns all options on in `tsconfig.base.json` (A3).
   - Reason: one step.
   - Risk: 707 errors in 142 files in one review (the tests need an override as well), and every open pull request conflicts.
   - Undone: yes, but costly.
3. Ship declarations (A1). Rejected by the owner on 2026-12-11.

### Questions

Each question is a choice of meaning of a public type or of scope (OD-14). The recommendation comes first. No entry of `docs/owner-decisions.md` answers them. Status: every question answered "네" on 2026-12-11.

1. **Answered 2026-12-11: "네".** Input types (`CompileOptions`, `ReflectOptions`, `PackOptions`, `EmitOptions`, `DeviceOptions`, `RuntimeOptions`, `TypeshadeViteOptions`, `TypeshadeLanguageServiceOptions` and the other `*Options` types of Appendix A): widen each optional member to `x?: T | undefined`?
   - Reason: a caller then writes `{ fileName: maybeName }`, as in a consumer with the option off.
   - Duty that follows: each reader of a widened input option treats `undefined` as absent (P2, item 4).
   - Undone: yes (nothing is released, OD-6).
2. **Answered 2026-12-11: "네".** Output types (`CompileResult`, `Reflection`, `EntryInfo`, `TsCompilerDiagnostic`, `Pack` and the others): widen each member that the producing code assigns `undefined` to `x?: T | undefined`, and keep `x?: T` where the producer omits the key. Never change the producer to omit a key.
3. **Answered 2026-12-11: "네".** IR types of `./core/ir` and host value constructors of `./runtime`: widen as in Questions 1 and 2, member by member, and list each one in the pull request of the stage.
4. **Answered 2026-12-11: "네".** Do the tests, the examples and the scripts adopt the options? The review (Opus, 2026-12-11) changes the recommendation of revision 1.
   1. Tests (`tsconfig.tests.json`: 2882 errors in 512 files) stay out.
      - Action: an explicit override in `tsconfig.tests.json` turns the five options off, since the base would reach it in S7.
      - Reason: no export reaches a test. `npais` alone is 2040 errors in the tests.
      - Cost recorded: the tests stay looser than the source. A test can hide an `undefined` that the source refuses. The override is a line that someone can remove later by a proposal of its own.
      - Undone: yes.
   2. The examples (`examples/` and the four `examples/*/tsconfig.json`) are in scope.
      - Action: S7 fixes the errors of the examples.
      - Reason: authors copy the host examples. `examples/hosts/loop-fuse/host.ts` has 7 errors of `noUncheckedIndexedAccess` from `const [ra, rb, rc] = [a, b, c].map(...)`. `check.ts` has 2. `examples/gallery/_reference.ts` has 10.
      - Risk: a change to how an author writes an example waits for the owner (OD-14). S7 shows one example before and after, and the owner says "merge".
      - Undone: yes.
   3. The scripts (`scripts/`) stay out with the tests.
   - Recommendation: yes to 1, 2 and 3 as written.
5. **Answered 2026-12-11: "네".** Option (a): one file of `src/core` reads `console`, `URL` and `navigator` through `globalThis` with a local structural type. The review corrects revision 1:
   - The reason against a global `declare var console` is not a clash. A `declare global { var console: Console }` merges with `lib.dom` and `@types/node` with 0 errors. Option (a) is still right because a global augmentation leaks into the consumer.
   - The file also covers `navigator` (`src/core/device-info.ts:80`, TS7017).
   - It reads `globalThis.console` at each call, not once at load, so a test or a host that replaces `console` still works.
   - `URL` gets a local constructor type.
   - Option (b) (require `types: ["node"]`) is not chosen.
6. **Answered 2026-12-11: "네" (choice (b)). New in revision 2, from review finding B1.** Do the Node entries `./vite` and `./language-service` become DOM-free (P1, choice (b)), or do their rows get the DOM lib (choice (a))?
   - Recommendation: (b).
   - Reason: the owner chose to solve it at the root. A consumer that builds with `lib: ["ESNext"]` then meets no DOM error in these two entries. Change 0179 asked the same of `./compiler`.
   - Cost: 38 and 37 more errors in S1 (Facts), in files of `src/core` that other entries share.
   - Risk: with (a) the gate does not prove DOM-freedom of the two entries.
   - Undone: yes. Choice (a) can be taken later.

## Appendix A. Exported definitions with an optional member

The list is from `src/__api__/surface.md` (Shapes), at `c0d330eac`. A member of a function parameter is not counted. The set that a stage reshapes is smaller, and it is the set that the stage's `surface.md` diff shows.

- `compiler/ts/compile.ts`: CompileOptions CompileResult
- `compiler/ts/diagnostic.ts`: TsCompilerDiagnostic
- `compiler/ts/foreign-names.ts`: ForeignName
- `compiler/ts/host-face-contracts.ts`: HostExport
- `compiler/ts/host-face/contracts.ts`: HostFace HostFaceOptions
- `compiler/ts/source-file.ts`: CompileTsSourceOptions CompileTsSourceResult
- `core/backend.ts`: Backend CapProfile CapSupport UnsupportedFeatureError
- `core/backends/glsl/options.ts`: GlslEmitOptions
- `core/backends/wgsl.ts`: emitFragment emitModule
- `core/compute/runner/types.ts`: ComputeRunner ComputeRunnerOptions
- `core/console.ts`: ConsoleEvent ConsoleSite
- `core/diagnostics/codes.ts`: ErrorCodeDef
- `core/diagnostics/error.ts`: ShaderDslError TypeShadeError
- `core/diagnostics/report.ts`: DiagnoseOptions
- `core/emit-identity.ts`: EmitIdentityInput
- `core/emit-minify.ts`: MinifyOptions
- `core/emit.ts`: EmitOptions EmitPlugin
- `core/fp64/flavor-select.ts`: Fp64FlavorSignals
- `core/fuse-plan.ts`: FuseScope
- `core/fuse-report.ts`: FuseReport
- `core/ir/builder.ts`: Builder ConstExprDecl ModuleParts Return ReturnIf SwitchChain UsesHandle
- `core/ir/node.ts`: Node ReadonlyNode
- `core/ir/nodes.ts`: ConstDecl Expr FuncDecl ModuleDecl RawPayload RawStmt Stmt
- `core/ir/nodes/entry-and-directive.ts`: EntryParam WorkgroupShape
- `core/ir/nodes/host-interface-decls.ts`: BindingDecl ExternVarDecl
- `core/ir/nodes/module-var-decl.ts`: ModuleVarDecl
- `core/ir/nodes/struct-decl.ts`: StructField
- `core/ir/types/composite-types.ts`: arrayT
- `core/ir/types/matrix-types.ts`: matT
- `core/ir/types/shader-type.ts`: ShaderType
- `core/manifest-types.ts`: Pack PackBinding PackEntry PackGlCompute
- `core/manifest.ts`: PackOptions
- `core/passes/compose.ts`: ComposeOptions
- `core/passes/determinism/types.ts`: DeterminismAccuracy DeterminismEntry
- `core/passes/fp64-lower.ts`: Fp64LowerOptions
- `core/passes/grad-check.ts`: GradCheckOptions GradCheckResult
- `core/passes/grad.ts`: GradOptions GradResult
- `core/passes/lint/engine.ts`: Diagnostic LintConfig
- `core/passes/validate.ts`: ValidationError
- `core/reflect/bind-entry.ts`: BindEntry
- `core/reflect/entry-types.ts`: EntryInfo EntryIoField ExternRequirement VertexAttr
- `core/reflect/interpolation.ts`: Interpolation
- `core/reflect/layout.ts`: FieldLayout
- `core/reflect/reflection.ts`: ReflectOptions Reflection
- `core/reflect/sampler-pairs.ts`: SamplerPair
- `core/reflect/structs.ts`: ReflectedStruct
- `core/registry.ts`: BuildRegistryOptions
- `core/semantic-diff.ts`: SemanticDiffOptions
- `core/sot.ts`: FieldSpec IoStruct PlainStruct StorageBuffer location
- `core/variant-family.ts`: VariantFamily
- `core/variant-link.ts`: VariantLinkResult VariantWgslResult WgslMessage
- `debug/config.ts`: DebugConfigError
- `debug/config/types.ts`: DebugInvocation DebugLaunchConfig
- `debug/session/types.ts`: DebugBreakpoint DebugSession DebugSessionOptions
- `debug/watch.ts`: DebugWatchError
- `language-service.ts`: TypeshadeCompletionItem TypeshadeDiagnostic TypeshadeLanguageServiceOptions
- `language-service/check.ts`: CheckOptions
- `language-service/service/types.ts`: TypeshadeLanguageService TypeshadeLanguageServiceHost
- `language-service/types.ts`: TypeshadeCompletionItem TypeshadeDiagnostic TypeshadeDocumentSymbol TypeshadeSignatureHelp
- `runtime/device/types.ts`: Device DeviceOptions
- `runtime/host-types.ts`: bool f32 f64 i32 mat2 mat2x2 mat2x2f mat2x3 mat2x3f mat2x4 mat2x4f mat3 mat3x2 mat3x2f mat3x3 mat3x3f mat3x4 mat3x4f mat4 mat4x2 mat4x2f mat4x3 mat4x3f mat4x4 mat4x4f u32 vec2 vec2b vec2d vec2f vec2f64 vec2i vec2u vec3 vec3b vec3d vec3f vec3f64 vec3i vec3u vec4 vec4b vec4d vec4f vec4f64 vec4i vec4u
- `runtime/program.ts`: ComputePipeline Geometry Program RenderPipeline RenderState StencilFaceState StencilState
- `runtime/resources.ts`: SamplerOptions TextureOptions
- `runtime/runtime.ts`: DepthAttachment LoadOptions PassTargets RenderPass Runtime RuntimeOptions
- `vite.ts`: TypeshadeViteOptions TypeshadeVitePlugin
