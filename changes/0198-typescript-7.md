---
id: '0198'
title: The repository and the package move to TypeScript 7.1 in phases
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
    what: The Playground runs `compile()` and the language service in the page. Phase 4 changes how it loads them. Phases 0 to 3 owe the pin only. Not searched.
  - repo: vscode-typeshade
    what: The extension bundles the compiler and the language service. Phase 3 changes what the editor can ask of the language service. Not searched.
  - repo: radiance
    what: Pins the compiler as a submodule. Owes the new devDependency only, in Phase 0. Not searched.
  - repo: typenn
    what: Installs the compiler from a tarball. The peer dependency changes in Phase 0. Not searched.
  - repo: typecv
    what: Installs the compiler from a tarball. The peer dependency changes in Phase 0. Not searched.
  - repo: typeaudio
    what: No compiler pin yet. Owes nothing until it sets its first pin.
---

<!-- doc-refs: skip-file — a proposal names files and modules that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0198`, `status: draft`. The front matter is the lifecycle authority.                                                                                                                                                  |
| Date and attribution          | Drafted 2026-12-21 UTC by a Claude agent for the orchestrating session. The spike facts come from the orchestrating session. The date records authorship. It records no approval.                                                      |
| Applicability / Effectivity   | `package.json`, `.github/workflows/ci.yml`, every file of `src/` that imports `typescript` (467 non-test files, 413 in `src/compiler/ts`), 95 test files, 75 files of `scripts/`, `examples/`, `journeys/`. No release version (OD-6). |
| Review baseline               | `origin/main` at `c97c081`. The spike ran on that commit.                                                                                                                                                                              |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. No PR number is assigned when this text is written.                                                                                                            |

## What changes

The owner asked on 2026-12-21 for TypeScript 7.1 "including the compiler internals, in one go if possible". The spike of the same day found that one step is not possible now. This proposal splits the work into five phases. Phases 0 and 1 are decided here. Phases 2, 3 and 4 are named, each with its open question, and each needs its own decision before work starts.

This proposal adds no construct, no rule, no name and no diagnostic code. An author writes the same `"use typeshade"` file before and after Phases 0 and 1.

### The spike facts

Date 2026-12-21. `typescript@7.1.2`, Node 22, Bun 1.4.4 and 1.5.0. The facts are the orchestrating session's measurements. This author did not repeat them.

- **[fact]** `import ts from 'typescript'` in 7.x gives `{ version, versionMajorMinor }` only. The classic API moved to `typescript/sync`, `typescript/async`, `typescript/fs`, `typescript/ast` (with `/is`, `/factory`, `/utils`, `/visitor`) and `typescript/wasm` (experimental).
- **[fact]** The sync API (`API`, `Snapshot`, `Program`, `Checker`, `LanguageService`) talks to a native Go `tsc` process over stdio. The wasm build is `@typescript/typescript-wasip1-wasm`: `tsc.wasm` is 53.7 MB, 13.6 MB gzip.
- **[fact]** The classic JavaScript API stays on npm as `@typescript/typescript6@6.0.2`.
- **[fact]** The repository holds 467 non-test files under `src/` that import `typescript` and about 10,120 `ts.X` occurrences. 95 test files and 75 files of `scripts/`, `examples/` and `journeys/` import it too. `package.json` has the peer `"typescript": ">=5.6.3 <7"` and the devDependency `5.6.3`. CI tests consumer versions 5.9.3 and 6.0.3.
- **[fact]** The 7.1 API lacks or renames what the code uses:
  - no free function `forEachChild` (it is the method `node.forEachChild`);
  - renamed guards: `isParameter` to `isParameterDeclaration`, `isClassLike` to `isClassLikeDeclaration`, `isPropertySignature` to `isPropertySignatureDeclaration`, `isMethodSignature` to `isMethodSignatureDeclaration`, `isStringLiteralLike` to `isStringLiteralLikeNode`, `isTypeAssertionExpression` to `isTypeAssertion`, and the accessor guards;
  - no `getDecorators`, `setTextRange` or `displayPartsToString`;
  - a changed `Diagnostic` shape;
  - `questionToken` is `postfixToken` on `PropertyDeclaration` (26 uses; the old name gives `undefined` with no error);
  - `TypeParameter.default` is `defaultType`;
  - the numeric values of `SyntaxKind` and `TypeFlags` differ (the repository compares by name only);
  - a node made by the factory cannot go to the checker;
  - `symbol.declarations` holds `NodeHandle` values, and each needs `.resolve()`.
- **[fact]** The 7.1 `LanguageService` has no quick info, definition, references, rename, signature help or classification.
- **[fact]** A checker call costs about 50 µs (stdio) against about 2 µs in 5.6. Batched overloads recover most of it. Program creation is 15 to 35 times faster.
- **[fact]** The native sync transport fails under Bun 1.4.4 and 1.5.0 (`stdout._handle.fd` is `undefined` at `dist/api/syncChannel.js:150`). The wasm transport and the async API work under Bun.
- **[fact]** `compile()` is synchronous and runs in the browser (`docs/roadmap.md`, Playground). The language service runs in the page too.
- **[fact]** `src/__api__/surface.md` exposes no type of `typescript`. The `source: 'typescript'` field of `CheckDiagnostic` and `TypeshadeDiagnostic` is a string literal. A consumer's TypeScript version therefore appears in no public type of this package.

### The phases

**Phase 0. The toolchain, and a pinned classic API.**

1. `package.json` devDependency `typescript` becomes `7.1.2`. The repository's own `tsc` (build, typecheck) uses it.
2. `package.json` gains a direct dependency `@typescript/typescript6` at an exact version (`6.0.2`). The compiler and the language service import the classic API from it, with `import ts from '@typescript/typescript6'`, and not from `typescript`.
3. The peer dependency on `typescript` is removed. Reason: the package no longer imports the consumer's `typescript` at run time, so the consumer's version no longer decides anything. A peer that nothing imports would also fail an install under a consumer on 7.x that has no use for it.
4. CI keeps the consumer matrix. It adds a 7.1 leg (`typecheck + unit (TypeScript 7.1)`), whose job is to show that a consumer on TypeScript 7 can import and run the package. The 5.9.3 and 6.0.3 legs stay, since a consumer may still have those and `tsc` on the consumer side reads `shade.d.ts`.
5. `tsconfig` and the type declarations that name `typescript` types are checked against `tsc` 7.1. The spike did not run this step. It is the largest unknown of Phase 0.

**Phase 1. One adapter module.**

1. An adapter module (proposed location `src/compiler/ts/api/`) exports one namespace with the shape of `ts`. It is backed by `@typescript/typescript6`.
2. Every file of `src/` that imports `typescript` imports the adapter instead. The change is mechanical: it changes an import line and nothing else.
3. A policy test fails a file of `src/` that imports `typescript` or `@typescript/typescript6` outside the adapter. Test files may keep a direct import where the test is about the adapter itself.
4. The adapter holds the 400-line limit and the no-comment rule (`CLAUDE.md`, Comments and File size). It is split into files by responsibility: nodes, guards, factory, diagnostics, program and host.

**Phase 2 (later, its own decision). The front end on the native sync API.** The adapter is re-backed by `typescript/sync` on Node. Hot checker sites use batched overloads. The pull request records the timing against Phase 1. It records each place where the 7.1 names differ (above) and each silent `undefined`. Bun fails here until its transport is fixed (see Open question 4).

**Phase 3 (owner decision pending). The language service.** 7.1 has no quick info, definition, references, rename, signature help or classification. The language service of this repository uses them. Two designs exist: rebuild each on the Checker, or move the editor to LSP. Open question 1 asks which.

**Phase 4 (owner decision pending). The browser.** The wasm build adds about 12 MB gzip per page, and it needs an asynchronous start before `compile()` can run. `compile()` is synchronous today. That is a host-facing change (OD-14). Open question 2 asks which.

## Why

The owner's direction is a full upgrade. The spike shows two things that block one step. First, the classic API that the 413 files of `src/compiler/ts` use does not exist in 7.1 under the same name. Second, the replacement is a process on stdio (native) or a 13.6 MB wasm module (browser), and the repository's `compile()` is synchronous and runs in the page.

The phases are ordered so that each one can merge alone and leaves `main` green:

- Phase 0 lets the repository use `tsc` 7.1 and lets a consumer on TypeScript 7 import the package. Without it, a consumer on TypeScript 7 gets a thrown import error (`AGENTS.md`, Dependencies).
- Phase 1 turns 10,120 occurrences into one seam. Without the seam, every later phase touches 467 files again.
- Phases 2 to 4 change behaviour that a person can see (speed, editor features, page weight). Each needs its own evidence and the owner's decision.

**Alternatives considered.**

- **One step to the 7.1 API.** Refused by the spike: the language service loses five features, the synthesized nodes of the factory cannot reach the checker, Bun cannot run the native transport, and the browser needs an asynchronous start.
- **Keep the peer dependency and widen it to `<8`.** Refused: `import ts from 'typescript'` in 7.x has no `SyntaxKind`, and the package would throw on import (`AGENTS.md`, Dependencies). A widened range would be false.
- **Keep the peer and add `@typescript/typescript6` beside it.** Refused: the peer would be an unused requirement. It would also keep the lower bound `5.6.3`, which no longer describes anything the package does.
- **Stay on TypeScript 5.6 for the compiler and move only the repository's `tsc`.** This is Phase 0 item 1 without items 2 to 4. A consumer on 7 would still fail. Kept as a fallback if Phase 0 item 5 finds a blocker.

**Assumptions.**

- **[assumption]** `@typescript/typescript6` gives the same results as the `typescript` 5.6.3 that the goldens were baked with. This is not measured. TypeScript 5.6 to 6.0 changes some diagnostics and some printed types. `src/api-surface.test.ts` and some goldens may change. Phase 0 reports each changed golden with its cause, and it bakes none blindly.
- **[assumption]** `@typescript/typescript6` stays published. Its version is `6.0.2` today. If the package is withdrawn, Phase 2 is the way out.

**Costs.** These are costs of the direction. They do not change it.

- The package carries two TypeScript compilers in a consumer's `node_modules` where the consumer has TypeScript 7 (`typescript` and `@typescript/typescript6`). The size of `@typescript/typescript6` is not measured here and is unknown.
- A consumer's own TypeScript version no longer affects the compiler. This removes the 5.9.3 and 6.0.3 differences that `unit-typescript5` and `unit-typescript6` test for. The two legs remain, but they test the consumer's `tsc` reading `shade.d.ts`, and no longer the compiler. Whether the two legs can be cheaper is open (Open question 5).
- Until Phase 2, the compiler runs on a 6.x API while the repository's `tsc` is 7.1. The two can disagree about a type of a `"use typeshade"` file only if the editor uses the repository's `tsc` for the file. The language service uses the 6.x API in both halves (`CLAUDE.md`, A test reads both halves).

## Owner's decisions

This proposal rests on these entries and reverses none.

- **OD-1.** A `"use typeshade"` file is read by TypeShade's own compiler and language service. Whether a TypeScript tool accepts a form is not a criterion for the language. Phases 0 to 4 change which TypeScript API the compiler is built on. They do not change what the compiler reads.
- **OD-3.** The compiler's work is not pushed onto the author. The adapter and the re-backing are the compiler's work. An author writes nothing new.
- **OD-4.** Open questions 1 to 5 go to the owner with their costs before the owner decides.
- **OD-6.** Nothing is released. A consumer owes no warning release for the changed peer dependency.
- **OD-12.** The language service must not lose a form that it reads today because 7.1 has no API for it. Phase 3 is where that holds. Until Phase 3, the language service stays on the 6.x API, so it loses nothing.
- **OD-14.** The browser change in Phase 4 is a host-facing change. It stays with the owner.
- **OD-16 and OD-17.** The orchestrating agent merges Phases 0 and 1 after their reviews and checks. It reports each merge.
- **OD-18.** The bundle ceilings apply. The adapter must not add bytes to a bundle that does not import it.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, rule, diagnostic code or surface form. It changes a dependency and an internal seam.

## What it touches

The front matter declares no rule, surface section, export, code, example or name. Phases 0 and 1 change these files and checks.

- `package.json`: devDependency `typescript` to `7.1.2`; new dependency `@typescript/typescript6`; the peer `typescript` removed. `bun.lock` follows.
- `scripts/publish-manifest.ts`: the manifest it derives carries the same dependency change. Its test is checked.
- `.github/workflows/ci.yml`: a 7.1 leg beside `unit-typescript5` and `unit-typescript6`. The required check names in `CLAUDE.md` (Merging) do not change. The ruleset changes only if a required check is renamed or added as required. This proposal asks for neither. The owner changes the ruleset, and an agent has no access to it.
- `scripts/typescript-tests.ts`: the list of tests that load TypeScript. After Phase 1 a test loads TypeScript through the adapter. The list must still find those tests.
- `src/compiler/ts/api/` (new, Phase 1): the adapter. A policy test beside it.
- 467 non-test files of `src/` and the test files that import `typescript`: the import line (Phase 1).
- `AGENTS.md` (the `package.json` row, Dependencies, Tests) and `src/AGENTS.md` (`compiler/ts/source-file.ts` row, the adapter row): the text on the peer dependency and the CI legs.
- `docs/language-service-api.md` (the notes on the peer dependency at lines 1266 to 1306): the same.
- `docs/roadmap.md`: the line on the Playground, only if Phase 4 is decided.

**Validation evidence that each phase owes.** These are future records. They do not apply yet.

1. Functional: `bun run build`, `bun run typecheck`, `bun run lint`, `bun run format:check`, `vitest`, the policy tests, the golden and API-surface checks (`AGENTS.md#tests`).
2. Documents: `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C` where the change reaches them.
3. Drift: each golden or diagnostic that changes between 5.6.3 and 6.0.2 is listed with its cause. None is baked without the list.
4. Both halves: the tests of `CLAUDE.md` (A test reads both halves) pass with the adapter.
5. CI: the 7.1 consumer leg is green.

### Draft impact estimate

Known:

- 467 files change an import line in Phase 1. About 10,120 `ts.X` occurrences stay as they are. The adapter exports the same names.
- The 7.1 renames above matter only in Phase 2. Phase 1 does not change them.

Unknown (not zero):

- The size of `@typescript/typescript6` in a consumer's install.
- The number of goldens and diagnostics that change from 5.6.3 to 6.0.2.
- Whether `tsc` 7.1 accepts the repository's `tsconfig` and its type declarations without change. The spike did not run it.
- The bundle effect of the adapter on `typeshade/compiler` and the other entries.
- Time and cost of Phases 2 to 4. No basis exists yet.

Decisions to resolve before acceptance of Phases 2 to 4 are Open questions 1 to 5.

### Open questions for the owner

Each question gives the facts, and the proposal names no recommendation for Questions 1 and 2. The orchestrating session puts them to the owner.

1. **Phase 3. How does the language service continue on 7.1?** Option A: rebuild quick info, definition, references, rename, signature help and classification on the 7.1 Checker. Option B: move the editor to an LSP server. Option C: keep the language service on the 6.x API for as long as it is published. Facts: Option A is the most work and keeps the in-page service. Option B changes what `typeshade/language-service` exports (a surface change, so a proposal). Option C reverses nothing and delays the question. It leaves Phase 2 free to move the compiler without the language service.
2. **Phase 4. How does the browser get `compile()`?** Option A: the wasm build, with about 12 MB gzip per page and an asynchronous start. Option B: keep the 6.x API in the browser for as long as it is published. Option C: compile on a server and send the result to the page. Facts: Option A makes `compile()` asynchronous in the page. That is a host-facing change (OD-14). Option C needs a server and cannot run offline.
3. **Phase 0. Is the peer dependency removed?** The proposal says yes (Phase 0 item 3), because nothing imports the consumer's `typescript` after item 2. The alternative is a peer `typescript: '*'` that only states that a project of this kind has TypeScript. The author found no use for it.
4. **Phase 2. Does the native transport on Bun need a fix before Phase 2?** The sync transport fails under Bun 1.4.4 and 1.5.0. The repository's scripts run under Bun. Phase 2 can run the front end on Node only, or it can wait for a Bun fix, or it can use the async API with `compile()` changed to match. The last option touches the synchronous `compile()` and so falls under Question 2.
5. **Phase 0. Do the 5.9.3 and 6.0.3 CI legs stay?** After Phase 0 they test the consumer's `tsc` on `shade.d.ts`, not the compiler. They cost two workers each run (`AGENTS.md#tests`). The proposal keeps them until the owner decides.

### Independent review record

No review has run. This record does not yet apply. The review of `README.md` (Independent review) runs before the owner decides.

### Approval and plan record

This record does not yet apply. Acceptance will require the evidence in `changes/README.md` (Evidence by lifecycle stage): the actual decision, the PR reference, the approved scope and the final impact declarations.

### Configuration and validation record

This record does not yet apply. Delivery of Phases 0 and 1 will require the evidence listed under "What it touches". No result is recorded here.

## What it owes downstream

- `typeshade.github.io`. Phases 0 to 3: the pin only. Phase 4: the Playground's loading of the compiler. Expected work. Not searched.
- `vscode-typeshade`. Phases 0 to 2: the pin only. Phase 3: the editor's features that use the language service. Expected work. Not searched.
- `radiance`. Phase 0: the devDependency. Expected work. Not searched.
- `typenn` and `typecv`. Phase 0: they install a tarball whose `dependencies` and `peerDependencies` change. Expected work. Not searched.
- `typeaudio`. Nothing until its first pin.

Each repository records proposal `0198` in its `compiler-changes.md` when it pins a compiler that carries it (`scripts/downstream-impact.ts`). No actual downstream change is recorded. Each obligation stays pending.
