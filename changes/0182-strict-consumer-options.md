---
id: '0182'
title: Every file that an export of package.json reaches type-checks under the five strict options of a consumer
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
    what: The API reference rows of the types that stage S6 widens (`x?: T` to `x?: T | undefined`). The build-script page drops its advice to use built declarations. Not searched
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0182, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                             |
| Date and attribution          | 2026-12-11, UTC. The date is the date of authorship. A Claude Code agent (Sonnet) drafted it from issue #2199 and the owner's decision of 2026-12-11. Authorship is not approval.                                     |
| Applicability / Effectivity   | `tsconfig.base.json`, `tsconfig.json`, a new consumer tsconfig, `package.json` (`exports`), `src/` (types only), the CI job `typecheck + unit`. Targets: TypeScript 5.6.3 to 6.0.3. No release is assigned (OD-6).    |
| Review baseline               | `origin/main` at `c0d330eac` (`c0d330eaceaee44420ef42931dbdd8c731db5615`). TypeScript 5.6.3, Bun 1.4.x. Every measurement below ran on this commit.                                                                   |
| Review and revision authority | Pull request: see the draft pull request of branch `claude/proposal-strict-consumer`. Git records revisions. Review and merge records establish decisions. No independent review has run yet (see the review record). |

## What changes

Today a consumer with the tsconfig of issue #2199 gets errors from TypeShade's own source. The tsconfig sets `strict` and five more options: `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax` and `isolatedModules`. Change 0179 removed the DOM errors. It left 262 errors from the five options.

This proposal sets one goal and one order of work.

**Goal.** Every file that an export of `package.json` reaches type-checks, with 0 errors, under `strict` and the five options, in the consumer setting of the issue. A CI gate holds the goal (G1 below).

**Consumer setting of the issue.** `lib: ["ESNext"]`, `types: []`, `module: ESNext`, `moduleResolution: bundler`, `skipLibCheck: true`, `noEmit`. For the entries that need the DOM (`.` and every entry that reaches `src/runtime`), `lib` adds `DOM` and `DOM.Iterable` and `types` is `["@webgpu/types"]`.

Before and after, for a consumer script (one example, as OD-4 asks):

```ts
// before: 262 errors in 97 files with the tsconfig of #2199
import { compile, reflect } from './typeshade/src/compiler.ts';

// after stage S6: the same line, 0 errors. The consumer needs no built declarations.
```

A second example, for a public type that stage S6 may widen (Questions 1 to 3):

```ts
// before, and after under the recommended answer: CompileOptions has `fileName?: string`.
// A consumer with exactOptionalPropertyTypes writes `compile(src, { fileName: undefined })`.
// before: error TS2379. after: accepted, since the type says `fileName?: string | undefined`.
```

## Facts at the baseline

Each measurement ran on 2026-12-11 on `c0d330eac` with `tsc` 5.6.3. A consumer file `export * from '<entry file>'` was checked with the tsconfig of the setting above. "Alone" means `strict` plus one option. The count is errors, then files that carry an error.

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

### Table 3. The scope as a whole

- The union of the files that carry an error, over all entries and all five options together, is 134 files. By directory: `src/core` 79, `src/compiler` 32, `src/language-service` 12, `src/runtime` 8, `src/debug` 2, `src/emit-prod.ts` 1.
- The files that carry an error, over all entries, by option alone: `eopt` 97, `npais` 33, `nuia` 24. The three sets overlap.
- The repository's own projects, with each option added on the command line (`tsc --noEmit`, errors/files). `tsconfig.json` (emitting project: `src/` without tests, and `examples/`): nuia 192/22, eopt 233/99, npais 277/33, vms 0, iso 0, all 707/142. `tsconfig.tests.json` (adds the tests and `scripts/`): nuia 469/81, eopt 342/167, npais 2040/315, vms 23/17, iso 0, all 2882/512.
- `src/runtime` and `src/rhi` need the DOM lib. The `.` entry therefore cannot pass in the setting `lib: ["ESNext"]` (change 0179). This proposal does not change that.

### Facts about the public types

- `src/__api__/surface.md` (Shapes) lists 177 exported definitions that carry at least one `?:` member (Appendix A). It lists 58 more functions with an optional parameter. An optional parameter is not touched by `exactOptionalPropertyTypes`.
- None of the 177 definitions writes `| undefined` after a `?:` member. So under `exactOptionalPropertyTypes` each of them refuses an explicit `undefined`, where the source writes `undefined` in places (the 198 errors TS2375, TS2379 and TS2322 of Table 1 show it).

## Proposal

### P1. The gate

There are two ways to hold the goal. The proposal recommends the first for the work and the second as the end state.

- G1 (recommended, from the first pull request). A new file `tsconfig.consumer.json`. It has the setting of the issue, the five options, and one root file for each entry of `package.json` (`export * from` the entry file). `bun run build` runs `tsc -p tsconfig.consumer.json` after the other two projects, so the required check `typecheck + unit` holds it. It needs no new CI job and no new required check. Each stage turns its own option on in this file.
- G2 (end state, at stage S7). The options move into `tsconfig.base.json`, so every project of the repository (`tsconfig.json`, and the editor) holds them for `src/` and `examples/`. G1 stays, since only G1 has the setting `lib: ["ESNext"]` and `types: []`.

Why G1 first. The goal is a property of the files that an export reaches, in the setting of a consumer. G1 checks exactly that. G2 checks all of `src/`, including files that no export reaches, and it checks them in the DOM setting. The repository's own projects cannot show a regression of the setting `types: []`.

Why G2 at the end. A new file that an export does not yet reach would otherwise meet the options only after it is exported. G2 stops that. It costs nothing more once every stage has merged, since `src/` has 0 errors under the options by then (Table 3, `tsconfig.json` column, falls to 0).

Tests, examples and scripts (`tsconfig.tests.json`). The goal does not need them: no export reaches a test or a script. `examples/index.ts` is an export and G1 covers it. The cost to bring `tsconfig.tests.json` under the options is 2882 errors in 512 files, and `npais` alone is 2040 of them. The proposal recommends that this scope stay out (Question 4). The review of the milestone (OD-16) states the cost again.

### P2. The order of work

Seven stages. Each stage is one pull request, with one option, and turns its gate on in the same pull request. A stage that is large splits by module, and each part keeps its own gate (the gate lists the files that are clean, see "The ratchet"). The order is the cheapest option first, by the files that carry an error in Table 3.

| Stage | Option and scope                                                                                                                                     | Measured size (files with an error)                                           |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| S1    | The gate `tsconfig.consumer.json` with `strict`, `verbatimModuleSyntax` and `isolatedModules`. Fix the 5 errors of `console` and `URL` (Question 5). | 4 files (`types: []`)                                                         |
| S2    | `noPropertyAccessFromIndexSignature`                                                                                                                 | 33 files, 275 sites over all entries                                          |
| S3    | `noUncheckedIndexedAccess`                                                                                                                           | 24 files, 195 sites over all entries                                          |
| S4    | `exactOptionalPropertyTypes`, module `src/compiler` and `src/emit-prod.ts`                                                                           | 30 + 1 files                                                                  |
| S5    | `exactOptionalPropertyTypes`, module `src/core`                                                                                                      | 62 files (split in two pull requests if over 400 lines of diff per directory) |
| S6    | `exactOptionalPropertyTypes`, modules `src/runtime`, `src/language-service`, `src/debug`; the public types of Questions 1 to 3                       | 4 files, and the public types                                                 |
| S7    | G2: the five options in `tsconfig.base.json`; the text of `README.md` and `AGENTS.md`                                                                | 0 errors expected                                                             |

`exactOptionalPropertyTypes` goes last because it is the largest set (97 files) and the only one that can change a public type. The three public-type questions are asked before S4. S4 to S6 may be reordered by module if a module's fix depends on the public type of another.

**The ratchet.** A stage that does not finish a whole option (S4 and S5) cannot turn the option on for every file. `tsconfig.consumer.json` then carries the option in a second project, `tsconfig.consumer-<option>.json`, whose `files` list holds the entries whose graph is already clean. Each pull request adds files to the list. A file that is clean never leaves it. S6 merges the list into `tsconfig.consumer.json`. The list is a number that only falls, like `scripts/file-size-baseline.json`. No number is raised.

**No change of behaviour.** Each stage changes types only.

1. A fix of `noPropertyAccessFromIndexSignature` writes `o['k']` where the source writes `o.k`. The emitted code is the same.
2. A fix of `noUncheckedIndexedAccess` narrows, or asserts with `!`, where the code already holds the invariant. A fix never adds a `throw`, a default value or a branch. A new `throw` changes behaviour on a path that is wrong today, and it is outside this proposal.
3. A fix of `exactOptionalPropertyTypes` widens a type (`x?: T` to `x?: T | undefined`), or narrows a value that the code already omits. A fix never changes whether a key is present on an object. A present key with the value `undefined` differs from an absent key for `in`, `Object.keys`, `JSON.stringify` and spread, so the object shape stays as it is.

Each pull request says `Change: 0182`. The check of "no behaviour change" is the test suite and the emit gates, and for S2 the emitted JavaScript is the same file (a diff of `dist/` before and after is empty, or differs only in a property access form).

### P3. Public types under `exactOptionalPropertyTypes`

The three consumers of an optional member are different, so the three questions are separate.

- Input types: a consumer writes the object and passes it to TypeShade. Examples: `CompileOptions`, `ReflectOptions`, `PackOptions`, `EmitOptions`, `DeviceOptions`, `RuntimeOptions`, `TypeshadeViteOptions`, `TypeshadeLanguageServiceOptions`.
- Output types: TypeShade writes the object and the consumer reads it. Examples: `CompileResult`, `Reflection`, `EntryInfo`, `TsCompilerDiagnostic`, `Pack`.
- IR and host-value types of `./core/ir` and `./runtime`: the node types of the IR (`Node`, `Expr`, `Stmt`, `FuncDecl`, `ModuleDecl`) and the host value constructors (`vec3f`, `mat4x4f`, `f32`).

Appendix A lists the 177 definitions by file. The exact set that a stage reshapes is the set that the stage's `surface.md` diff shows. The proposal lists the front-matter `exports` of that set in the amendment that the owner's answers allow (see "What it touches").

## Why

The issue states the need. A consumer that pins the TypeShade source as a submodule type-checks it with the consumer's own options. Change 0179 met the DOM part. The strict part stays: 262 errors in 97 files in the setting of the issue.

The owner decided on 2026-12-11. The words: "근본적으로 해결해줘요. 겉만 수정하는건 원하지않아요" (solve it at the root; I do not want a surface fix). The orchestrator had asked whether to turn the five options on in TypeShade's own configuration and to fix the source, or to ship declarations for a submodule consumer. The owner chose the first. This changes the owner's earlier answer to Question 5 of change 0179 ("no change to the source and no tsconfig change now", 2026-12-10).

### Alternatives

- A1. Ship declarations for a submodule consumer (0179, Option 2). Rejected by the owner's decision of 2026-12-11. It hides the source errors and needs `skipLibCheck`.
- A2. Document that a consumer needs `tsconfig.base.json`'s options (0179, P3). Rejected for the same reason.
- A3. Turn the options on in `tsconfig.base.json` at once, in one pull request. Not recommended. One pull request of 142 files (`tsconfig.json`: 707 errors) cannot be reviewed, and it blocks every open pull request that touches `src/`. The stages of P2 reach the same end state.
- A4. A consumer tsconfig only (G1), with no G2. Not recommended as the end state. A new file that no export reaches yet meets the options late. G2 costs nothing after S6.
- A5. Turn on type-aware lint to hold the property. Not done. `AGENTS.md` records that the lint reads syntax only. The proposal turns on no type-aware rule.

## Owner's decisions

The owner's decisions that this proposal rests on, with their dates:

- 2026-12-10, in the orchestrating session, answering Question 5 of change 0179: no change to the source and no tsconfig change now (`changes/0179-compiler-entry-for-a-node-consumer.md`, "Owner's decisions", (b)). **This answer is changed** by the next one.
- 2026-12-11, in the orchestrating session: "근본적으로 해결해줘요. 겉만 수정하는건 원하지않아요". The decision is to solve it at the root: turn on the five options and fix the source. It replaces the answer of 2026-12-10 for the strict options. It does not touch the other answers of change 0179.

Neither answer is an entry of `docs/owner-decisions.md`. If the owner wants the decision of 2026-12-11 recorded as an entry, the owner says so, and an agent records it in a pull request that changes that file only (`CLAUDE.md`, The owner's decisions).

The agent checked the proposal against OD-1 to OD-18. It reverses none.

- OD-1 (TypeShade is a language of its own). The files in scope are the compiler's own TypeScript source, read by `tsc`. They are no `"use typeshade"` file. The goal serves a TypeScript build script that imports the compiler, and changes no form of the language.
- OD-3 (the language stays small). The proposal adds no construct and no author-facing name (`names: []`).
- OD-4 (show the owner what changes). The two examples in "What changes" and the questions serve it. The pull request of each stage shows the files that it changes.
- OD-6 (nothing is released yet). A widened public type owes no warning release.
- OD-14 (what stays with the owner). A change of a public type is "a choice of meaning that the entries do not answer". Questions 1 to 3 go to the owner. The other changes are types only and need no choice of meaning.
- OD-16 (the owner can correct a decision). The costs of the option stages are recorded in "Costs" below, and the milestone review repeats them.
- OD-17 (the agent decides a merge). A stage that changes no public type merges under `CLAUDE.md` (Merging): "an internal cleanup" holds for S1 to S5 (conditions below). S6 and the widening of a public type wait for the owner's answers.
- OD-18 (a bundle ceiling per milestone). See "Interactions".

OD-2, OD-5, OD-7 to OD-13 and OD-15 do not bear on this proposal. The agent applied no entry in place of a question.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, rule, diagnostic code or surface form. It changes the types of the compiler's own source and the repository's tsconfig. The compiler (TypeShade's) does not read these files at all: `tsc` reads them. The choice to ask for the options is the owner's.

## What it touches

### Front matter

- `rules`, `surface`, `codes`, `examples`, `names`, `exports-removed` are empty. No `**Rule N.M.**` paragraph, no diagnostic code, no example and no author-facing name changes.
- `exports` is empty in this draft. `scripts/changes.ts` reads a widened member as a reshaped export, so S6 (and any earlier stage that widens a public type) needs each reshaped name in `exports`. The set is known after the owner answers Questions 1 to 3 and S4 starts. The proposal is amended in its own pull request, with the names, before the first stage that widens a public type. This is an open item, not a hidden one.

### Work owed

- W1. S1: add `tsconfig.consumer.json`, the `bun run build` step, and a test that reads the entry list from `package.json` `exports`, so a new export joins the gate by itself (`AGENTS.md#gate-discipline`, one authority). The test also proves that the gate can fail: a planted file with an `x?: T` member that is assigned `undefined` must give an error (`AGENTS.md#gate-discipline`, prove the instrument).
- W2. S1: the answer to Question 5 for `console` and `URL`.
- W3. S2 to S6: the fixes. S2 to S5 change no public type, no `surface.md` line and no `exports` row.
- W4. S6: `bun run bake:api-surface` for the widened types, and the reply to Questions 1 to 3.
- W5. S7: the options in `tsconfig.base.json`. `src/tsconfig-drift.test.ts` pins every tsconfig to the base, so the test must pass. `README.md` and `AGENTS.md` (the text that 0179 P3 wrote: "a stricter consumer uses the built declarations") say that the source type-checks under the options.
- W6. `bun run docs:impact`, `bun run docs:refs` and `bun scripts/changes.ts` in every stage.
- W7. Both-halves rule (`CLAUDE.md`, A test reads both halves). Nothing an author writes in a `"use typeshade"` file changes, so no language-service assertion applies. The language service's own source (`src/language-service`) is in scope as a TypeScript file only.

### Interactions

- **File-size and comment baselines.** No number of `scripts/file-size-baseline.json` or `scripts/comment-baseline.json` rises. The fixes are mostly one-line edits. A fix that adds a line to a file at its baseline is made after a move of one responsibility out of it, in a commit of its own (`CLAUDE.md`, File size). `prettier` can reflow a line that grows: the stage runs `bun run format:check` and the file-size test. A fix adds no comment. A `Why:` comment is allowed only where the owner's rule allows it.
- **Bundle budget (OD-18).** The fixes change types, and types leave no byte. `o['k']` and `o.k` give the same minified code. A `!` leaves no byte. A fix that adds a runtime helper is not allowed (P2, "No change of behaviour"). Each stage runs `bun scripts/bundle-boundary.ts` and expects 0 bytes of change. If a budget would rise, the plain form is written and the budget follows OD-18 and the bundle rules of `CLAUDE.md`.
- **Type-aware lint.** Not turned on (A5). `noUncheckedIndexedAccess` adds many `!`. The recommended rules of `typescript-eslint` that the repository uses do not forbid a non-null assertion (checked: `eslint.config.mjs` has no `no-non-null-assertion` rule). If a later lint rule forbids it, that is a separate decision.
- **The TypeScript matrix.** CI checks 5.6.3 and newer versions (`AGENTS.md#tests`). A stage's gate runs in each leg. A newer version can report an error that 5.6.3 does not. The stage fixes it in the same pull request.
- **Open pull requests.** S2 to S5 touch many files. A conflict is mechanical. The orchestrating session sequences the stages so that no two touch the same module at once.

### Costs

- Estimate of effort, with its basis. The basis is the counts of Table 3. It is not a measurement of effort, and the effort is unknown until a stage runs. The recommended plan is 6 to 8 sessions: S1 one session, S2 one, S3 one to two, S4 one, S5 two, S6 one, S7 one. A Haiku or Sonnet session can do S2 and S3 (mechanical). S5 and S6 need a Sonnet implementation and an independent review by a stronger model, since a wrong widening changes a public type. The expected cost of one session is in the range that `CLAUDE.md` (Sessions and the usage budget) records (0.4 to 13 US dollars for one task). The total is therefore unknown, and an estimate of 6 to 8 sessions does not fix a figure.
- Cost recorded: S2 to S6 touch about 134 files of `src/`, so they conflict with every open pull request that edits those files.
- Cost recorded: after S7 a new file of `src/` must satisfy the five options. A `x?: T` member that the code assigns `undefined` needs `| undefined`. This is the cost of the goal and it is intended.
- Cost recorded: `noUncheckedIndexedAccess` adds a `!` where the code holds an invariant that the type does not show. The `!` is a claim and no test holds it. The owner's rule on comments says "hold an invariant with a test or an assert". An assert is a new `throw`. The proposal forbids it (P2), so the invariants stay unheld, as they are today.

### Draft impact estimate

- Known impact, technical. A new tsconfig, one build step, one test, and about 134 files of `src/` with type-only edits. For the public types, up to 177 definitions may reshape.
- Known impact, compatibility. A widened type accepts more. It breaks no consumer that compiles today. A narrowed type is not proposed. A consumer without `exactOptionalPropertyTypes` sees no difference.
- Known impact, dependencies. The open pull requests that edit the files of the stages. The TypeScript matrix versions.
- Estimate, unknown. Effort and duration. See Costs.
- Decisions that must be answered before acceptance: Questions 1 to 5.

### Independent review record

No independent review has run. This record does not yet apply. `changes/README.md` (Independent review) requires one before the owner decides. The orchestrating session assigns the reviewer.

### Approval and plan record

This record does not yet apply. Acceptance will require: the owner's answers to Questions 1 to 5, the pull request of this proposal merged with `status: accepted`, and the assigned responsibilities of the stages.

### Configuration and validation record

This record does not yet apply. Delivery will require, for each stage: the pull request, the commit, the tool versions, the result of `bunx tsc -p tsconfig.consumer.json`, `bun run build`, the test suite, `bun scripts/bundle-boundary.ts`, `bun run docs:impact`, `bun run docs:refs` and `bun scripts/changes.ts`.

Checks of this proposal text, 2026-12-11, on `c0d330eac`:

- The measurements of Tables 1 to 3: run with `tsc` 5.6.3. Functional.
- `bun scripts/changes.ts` and `bun run docs:refs`: see the pull request. Document.

## What it owes downstream

- `typeshade.github.io`: after S6, the API reference rows of the widened types. After S7, the build-script page no longer says to use built declarations. Not searched. `compiler-changes.md` records 0182 when the pin moves.
- `vscode-typeshade`: nothing is known. The editor reads TypeShade's ambient library and not these source types. Not searched.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is known. A repository that pins the source as a submodule may drop its workaround for the options. Not searched.

Each undelivered obligation stays pending.

## Options for the owner

1. Do the work in the order of P2 with the gate G1 first and G2 at the end (recommended).
   - Reason: it meets the owner's decision of 2026-12-11. Each stage is small and holds its own gate.
   - Risk: seven pull requests, and conflicts with open pull requests.
   - Undone: yes. Each stage is an ordinary pull request.
2. One pull request that turns all options on in `tsconfig.base.json` (A3).
   - Reason: one step.
   - Risk: 707 errors in 142 files in one review, and every open pull request conflicts.
   - Undone: yes, but costly.
3. Ship declarations (A1). Rejected by the owner on 2026-12-11.

### Questions

Each question is a choice of meaning of a public type (OD-14). The recommendation comes first. No entry of `docs/owner-decisions.md` answers them.

1. Input types (`CompileOptions`, `ReflectOptions`, `PackOptions`, `EmitOptions`, `DeviceOptions`, `RuntimeOptions`, `TypeshadeViteOptions`, `TypeshadeLanguageServiceOptions` and the other `*Options` types of Appendix A): widen each optional member to `x?: T | undefined`?
   - Recommendation: yes.
   - Reason: a caller then writes `{ fileName: maybeName }`, as in a consumer with the option off. It keeps what a caller can write today. It is the one meaning of "optional" in TypeScript before the option existed.
   - Risk: a consumer that wanted "absent, not undefined" does not get it. No code of this repository relies on it.
   - Undone: yes (nothing is released, OD-6).
2. Output types (`CompileResult`, `Reflection`, `EntryInfo`, `TsCompilerDiagnostic`, `Pack` and the others): widen each member that the producing code assigns `undefined` to `x?: T | undefined`, and keep `x?: T` where the producer omits the key?
   - Recommendation: yes, decided per member by what the producer does. Never change the producer to omit a key (P2).
   - Reason: the type then states what the object holds. A key that is present with `undefined` differs from an absent one for `in` and `Object.keys`.
   - Risk: a consumer under the option reads `x: T | undefined` where it read `x: T`. The member was optional already, so the read type was `T | undefined` already.
   - Undone: yes.
3. IR types of `./core/ir` and host value constructors of `./runtime` (`Node`, `Expr`, `Stmt`, `FuncDecl`, `ModuleDecl`, `vec3f` and the others): widen as in Questions 1 and 2, member by member, and list each one in the pull request of S6?
   - Recommendation: yes, with the same per-member rule.
   - Reason: these types are the largest set (85 definitions of `src/core`, 64 of `src/runtime`). One rule for the three classes keeps the review short.
   - Risk: the IR types are read by the passes and by `./core/ir` consumers. A widened member adds a case that a pass must already handle, since the code assigns it.
   - Undone: yes.
4. Do the tests, examples and scripts (`tsconfig.tests.json`: 2882 errors in 512 files) adopt the options?
   - Recommendation: no, not in this proposal.
   - Reason: no export reaches a test or a script, so the goal does not need them. `npais` alone is 2040 errors in the tests. The cost is large and the gain is small.
   - Risk: the tests stay looser than the source. A test can hide an `undefined` that the source refuses.
   - Undone: yes. A later proposal can add them.
5. The 5 errors of `console` and `URL` with `types: []`: how does the source stop needing the Node or DOM globals?
   - Recommendation: (a) one file of `src/core` that reads `console` and `URL` through `globalThis` with a local structural type, so a consumer with `types: []` and a consumer with the DOM or `@types/node` both check. No behaviour changes.
   - Reason: a global `declare var console` would clash with `lib.dom`. Requiring `types: ["node"]` is a rule for the consumer that the issue refused.
   - Risk: one new small file. The type-only claim holds only if the access order is the same.
   - Undone: yes. Option (b): the proposal states that `types: ["node"]` is required, and G1 uses it. It is a smaller change and it leaves the issue's tsconfig failing with 5 errors.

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
- `language-service/host.ts`: TypeshadeLanguageServiceHost
- `language-service/service/types.ts`: TypeshadeLanguageService
- `language-service/types.ts`: TypeshadeCompletionItem TypeshadeDiagnostic TypeshadeDocumentSymbol TypeshadeSignatureHelp
- `runtime/device/types.ts`: Device DeviceOptions
- `runtime/host-types.ts`: bool f32 f64 i32 mat2 mat2x2 mat2x2f mat2x3 mat2x3f mat2x4 mat2x4f mat3 mat3x2 mat3x2f mat3x3 mat3x3f mat3x4 mat3x4f mat4 mat4x2 mat4x2f mat4x3 mat4x3f mat4x4 mat4x4f u32 vec2 vec2b vec2d vec2f vec2f64 vec2i vec2u vec3 vec3b vec3d vec3f vec3f64 vec3i vec3u vec4 vec4b vec4d vec4f vec4f64 vec4i vec4u
- `runtime/program.ts`: ComputePipeline Geometry Program RenderPipeline RenderState StencilFaceState StencilState
- `runtime/resources.ts`: SamplerOptions TextureOptions
- `runtime/runtime.ts`: DepthAttachment LoadOptions PassTargets RenderPass Runtime RuntimeOptions
- `vite.ts`: TypeshadeViteOptions TypeshadeVitePlugin
