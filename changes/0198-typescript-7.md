---
id: '0198'
title: The compiler and the language service move to TypeScript 7.1 in one migration
status: accepted
rules: []
surface: []
exports:
  - findUseTypeshadeDirective
  - hasUseTypeshadeDirective
  - CompileTsSourceOptions
  - CompileTsSourceResult
  - positionAt
  - offsetAt
  - rangeForSpan
  - spanForRange
  - initCompiler
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The Playground runs `compile()` and the language service in the page. It calls the init (Decision 4), and it loads the wasm build. A production page compiles at build time. Not searched. A search for a `ts.SourceFile` passed to the public API is owed before the implementation merges.
  - repo: vscode-typeshade
    what: The extension bundles the compiler and the language service. It owes the pin, a check of each editor feature (Decision 3) and a search for a `ts.SourceFile` passed to the public API. Not searched.
  - repo: radiance
    what: Pins the compiler as a submodule. Owes the new dependency on `typescript@7.1.2`. Not searched.
  - repo: typenn
    what: Installs the compiler from a tarball. The tarball's dependencies change (Decision 5). Not searched.
  - repo: typecv
    what: Installs the compiler from a tarball. The tarball's dependencies change (Decision 5). Not searched.
  - repo: typeaudio
    what: No compiler pin yet. Owes nothing until it sets its first pin.
---

<!-- doc-refs: skip-file — a proposal names files and modules that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0198`, `status: accepted` once its pull request merges. The front matter is the lifecycle authority.                                                                                                                                                     |
| Date and attribution          | Drafted 2026-12-21 UTC by a Claude agent for the orchestrating session. Amended the same day after the independent review and the owner's decision (Decisions). The spike facts come from the orchestrating session. The date records authorship. It records no approval. |
| Applicability / Effectivity   | `package.json`, `.github/workflows/`, every file of `src/` that imports `typescript` (467 non-test files, 413 in `src/compiler/ts`), 95 test files, 75 files of `scripts/`, `examples/` and `journeys/`. No release version (OD-6).                                       |
| Review baseline               | `origin/main` at `c97c081`. The spike ran on that commit. The independent review read branch `claude/ts71-migration-proposal` at `8ce64f8`.                                                                                                                               |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. The proposal pull request is #2364.                                                                                                                                                               |

## What changes

The compiler front end, the language service and the repository's own tools move from the classic TypeScript API to the TypeScript 7.1 API in one migration. No bridge to TypeScript 6 stays on `main` at any point.

An author writes the same `"use typeshade"` file before and after. A host sees two changes: the public functions that take a source file change (Open question 1, undecided), and one new init call for the browser (Decision 4).

### Decisions

The owner decided on 2026-12-21 in the conversation of the orchestrating session. The owner's words: "TS 7.1 정식 릴리즈 말한 거예요, 한꺼번에 가는 방식으로 해주세요" (English: "I meant the official TS 7.1 release; do it all at once"). The earlier direction of the same day: upgrade fully, the compiler internals too.

The orchestrating session relayed the seven points below. The owner's words cover the one-migration shape. The agent of the orchestrating session worded each point.

1. **One migration.** One long-lived branch, one draft pull request for the implementation. The pull request is marked ready only when every gate passes on 7.1. No `@typescript/typescript6` on `main` at any point. The earlier plan of five phases that merge alone is withdrawn.
2. **The compiler front end** uses `typescript/sync` with `typescript/ast`, `typescript/ast/is`, `typescript/ast/factory`, `typescript/ast/utils` and `typescript/ast/visitor`. Batched overloads replace the hot checker sites. The pull request records the time of `compile()` on the examples before and after.
3. **The language service** is rebuilt on the 7.1 Checker: quick info and hover, definition, references and rename, signature help and semantic tokens. There is no LSP. The tests of `src/testing/both-halves.ts` stay green with the same texts, except where the pull request lists a changed text.
4. **The browser.** `compile()` runs in the browser for the Playground only, through `typescript/wasm` with an asynchronous init. A production page compiles at build time with the Vite plugin. The init is a new host-facing construct, and it needs the owner's word "merge" (OD-14).
5. **The peer dependency is removed.** `typeshade` depends directly on `typescript@7.1.2`.
6. **Bun.** The repository moves to Bun 1.5.0 in a separate pull request. The native sync transport fails on 1.5.0 too. The transport for scripts that Bun runs is chosen in "Bun and the transport" below.
7. **The CI legs 5.9.3 and 6.0.3** are dropped when nothing reads the consumer's `typescript` any more. The reason is in "CI".

### The spike facts

Date 2026-12-21. `typescript@7.1.2`, Node 22, Bun 1.4.4 and 1.5.0. These are the orchestrating session's measurements, except where this record says otherwise.

- **[fact]** `import ts from 'typescript'` in 7.x gives `{ version, versionMajorMinor }` only. The API moved to `typescript/sync`, `typescript/async`, `typescript/fs`, `typescript/ast` (with `/is`, `/factory`, `/utils`, `/visitor`, `/scanner`, `/clone`) and `typescript/wasm`. `typescript/sync` talks to a native Go `tsc` process over stdio. The native binary comes from a per-platform optional dependency (`@typescript/typescript-linux-x64` and the others).
- **[fact]** The wasm build is `@typescript/typescript-wasip1-wasm`. `tsc.wasm` is 53.7 MB, 13.6 MB gzip.
- **[fact]** The repository holds 467 non-test files under `src/` that import `typescript` and about 10,120 `ts.X` occurrences. 95 test files and 75 files of `scripts/`, `examples/` and `journeys/` import it too. `package.json` has the peer `"typescript": ">=5.6.3 <7"` and the devDependency `5.6.3`.
- **[fact]** The 7.1 API lacks or renames what the code uses:
  - no free function `forEachChild` (the method `node.forEachChild`);
  - renamed guards: `isParameter` to `isParameterDeclaration`, `isClassLike` to `isClassLikeDeclaration`, `isPropertySignature` to `isPropertySignatureDeclaration`, `isMethodSignature` to `isMethodSignatureDeclaration`, `isStringLiteralLike` to `isStringLiteralLikeNode`, `isTypeAssertionExpression` to `isTypeAssertion`, and the accessor guards;
  - no `getDecorators`, `setTextRange` or `displayPartsToString`;
  - a changed `Diagnostic` shape;
  - `questionToken` is `postfixToken` on `PropertyDeclaration` (26 uses; the old name gives `undefined` with no error);
  - `TypeParameter.default` is `defaultType`;
  - the numeric values of `SyntaxKind` and `TypeFlags` differ (the repository compares by name only);
  - a node made by the factory cannot go to the checker;
  - `symbol.declarations` holds `NodeHandle` values, and each needs `.resolve()`.
- **[fact]** The 7.1 `LanguageService` has no quick info, definition, references, rename, signature help or classification. Decision 3 builds them on the Checker.
- **[fact]** A checker call costs about 50 µs (stdio) against about 2 µs in 5.6. Batched overloads recover most of it. Program creation is 15 to 35 times faster.
- **[fact]** The native sync transport fails under Bun 1.4.4 and 1.5.0 (`stdout._handle.fd` is `undefined` at `dist/api/syncChannel.js:150`). The wasm transport and the async API work under Bun.
- **[fact]** `compile()` is synchronous. The Playground runs it in the page (`docs/roadmap.md`).
- **[fact, measured by this agent, 2026-12-21, `typescript@7.1.2`, Node 22]** `tsc -p` with `--noEmit` reports 0 errors on the repository, with no source change. `tsconfig.json`: 1687 files, 2 s (`tsc` 6.0.3: 13 s). `tsconfig.tests.json`: 3 s. `tsconfig.consumer.json`: 1 s. A seeded type error was reported, so the check is real. `tsconfig.consumer-dom.json` was not run.
- **[fact, measured by this agent, same date]** `@typescript/typescript6@6.0.2` is 10.5 kB and depends on `@typescript/old`, an alias of `typescript@^6` (24 MB). With both `typescript@7.1.2` and `@typescript/typescript6` installed, `node_modules/.bin/tsc` points to 6.0.3. The 7.1 compiler is `node_modules/typescript/bin/tsc`. This matters only if a project installs both. After Decision 1 this repository installs one.
- **[fact, from the independent review, checked by this agent]** The public surface exposes `typescript` types. `src/__api__/surface.md` lines 1025 to 1026 (`findUseTypeshadeDirective`, `hasUseTypeshadeDirective`), 1038 to 1039 (`CompileTsSourceOptions.sourceFile` and `CompileTsSourceResult.sourceFile`) and 1617 to 1620 (`positionAt`, `offsetAt`, `rangeForSpan`, `spanForRange`) take or return a `SourceFile`. The first version of this proposal said the opposite. That sentence was wrong. The remote-node lifetime is stated in Open question 1.
- **[fact, from the independent review, checked by this agent; the npm check is this agent's]** `typescript-eslint` 8.72.1 declares the peer `typescript >=4.8.4 <6.1.0` (`bun.lock` lines 173 to 189). `bun run lint` cannot run on `typescript@7.1.2` until a `typescript-eslint` release allows it.

## Why

The owner's direction is a full upgrade, in one go. The classic API that 413 files of `src/compiler/ts` use does not exist in 7.1 under the same names. The replacement is a native process on stdio, or a 13.6 MB wasm module in the browser. `compile()` is synchronous and runs in the page today.

One migration has a cost that phases do not have: the branch is long, and it holds the whole change until every gate is green. This proposal keeps the cost down in three ways.

- The work splits by area into tasks for sub-agents (below), each committed and pushed on its own.
- Order inside the branch: the adapter first, with the classic types as its shape; then each area moves onto the 7.1 API. This touches the 467 import lines once.
- The branch merges `origin/main` often, so that the final merge is small.

**Alternatives considered.**

- **Phases that merge alone, with `@typescript/typescript6` as a bridge.** This was the first version of this proposal. The owner chose one migration. Reasons the bridge was not taken, from the review and the measurements: it rewrites the 467 import lines twice; it leaves a 5.6.3 to 6.0.2 golden drift that is measured and baked for a version that then goes; it adds a second TypeScript of 24 MB to a consumer's install; its `@typescript/old` alias moves `node_modules/.bin/tsc` to 6.0.3 when `typescript@7.1.2` is installed beside it; and it changes the public types twice.
- **Keep the peer and widen it to `<8`.** Refused. `import ts from 'typescript'` in 7.x has no `SyntaxKind`, so the package would throw on import.
- **Stay on TypeScript 5.6 or 6 for the compiler and move only the repository's `tsc`.** Not chosen by the owner. `tsc` 7.1.2 type-checks the repository with 0 errors (above), so this stays open as a fallback if the branch meets a blocker.
- **An LSP server for the editor.** Not chosen by the owner (Decision 3).

## Owner's decisions

This proposal rests on these entries and reverses none.

- **OD-1.** A `"use typeshade"` file is read by TypeShade's own compiler and language service. The migration changes which TypeScript API the compiler is built on. It does not change what the compiler reads.
- **OD-3.** The compiler's work is not pushed onto the author. Batching, the adapter and the Checker rebuild are the compiler's work.
- **OD-4.** The owner saw the open questions and decided (Decisions). The init of Decision 4 is shown again, with an example, before the implementation merges.
- **OD-6.** Nothing is released. A consumer owes no warning release for the removed peer.
- **OD-12.** This entry carries a cost of the migration. An editor that runs the repository's `tsc` 7.x and a compiler that parses with the 7.1 front end now use the same parser. Under one migration there is no window in which the compiler parses with 6.0 and the editor with 7.x, so the gap the first draft had does not exist. One cost remains: a form that the 7.1 parser refuses and TypeScript 5 or 6 accepted is now refused by the compiler too. The pull request lists each such form from the examples and the tests. Decision 3 keeps each language service feature, so no form is lost for lack of an API. Where the Checker rebuild cannot give a feature, the pull request lists it as a gap to close and not as a design.
- **OD-14.** The init of Decision 4 and the change of Open question 1 are host-facing. They stay with the owner: the implementation merges on the owner's word "merge".
- **OD-16 and OD-17.** The orchestrating agent merges this proposal when the review and the checks pass. It reports the merge.
- **OD-18.** The bundle ceilings apply. The adapter must not add bytes to a bundle that does not import it. A rise inside a bundle that does is measured and reported before the ceiling is touched.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, rule, diagnostic code or surface form for authors. It adds one host-facing init (Decision 4) and changes host-facing functions that take a source file (Open question 1). The compiler cannot start the wasm build by itself: the page must wait for it (an asynchronous start), and only the host can decide when.

## What it touches

The front matter declares no rule, surface section, code, example or name.

**Exports (Open question 1, Decision 4).** The first eight exports of the front matter are reshaped. How they are reshaped is Open question 1, and the owner has not answered it. `initCompiler` is new. Its name is a proposal of this record, and the owner sees the final name with the example below.

Before, on Node, a host calls `compile()` directly:

```ts
import { compile } from 'typeshade';
const result = compile(source);
```

After, on Node, the same call works with no init. After, in a browser page that compiles at run time (the Playground), the host waits for the init once:

```ts
import { compile, initCompiler } from 'typeshade';
await initCompiler();
const result = compile(source);
```

Whether `compile()` is synchronous after the init in the browser depends on the wasm transport. This record does not know it. The implementation measures it. If only the async API works there, the browser path gets `compileAsync`, and the owner sees that example before the merge.

**Open question 1 (the owner has not answered). What do the public functions take?** Eight exports take or return a `ts.SourceFile` today (`src/__api__/surface.md` lines 1025 to 1026, 1038 to 1039 and 1617 to 1620). In 7.1 a source file is a remote node. It belongs to one API process and one snapshot. The orchestrating session asked the owner, and it recommends option (b). This record does not decide.

- **(a) The functions take the 7.1 AST types** (`SourceFile` of `typescript/ast`). Before, a host that had parsed a file with its own `typescript` wrote:

  ```ts
  const offset = offsetAt(sourceFile, { line: 3, character: 4 });
  ```

  After, the host holds a `SourceFile` from the same API process and the same snapshot as the compiler. A source file from the host's own parse, from TypeScript 5 or 6, or from a snapshot that is closed is refused by the type or fails at run time. The host depends on the TypeScript version and on the life of a node.

- **(b) The public surface takes no TypeScript type.** The functions take the source text and the file name. Positions are plain `{ line, character }` and offsets are numbers.

  ```ts
  const offset = offsetAt(text, { line: 3, character: 4 });
  const directive = findUseTypeshadeDirective(text, fileName);
  const result = compileTsSource({ text, fileName });
  ```

  `CompileTsSourceResult.sourceFile` goes. A host that read it reads `result.text` and the diagnostics' ranges. The host does not depend on the TypeScript version. The cost: a function that needs the tree parses the text again, or the compiler caches the parse by text and file name. The implementation measures the repeat parse.

The front matter declares the eight exports for both options. Either one reshapes them. Option (a) changes the type of each. Option (b) changes the parameter list of each.

**Files and checks.**

- `package.json`: `typescript` becomes a dependency at `7.1.2`. The peer and the devDependency `5.6.3` go. `bun.lock` follows. The `typescript-eslint` peer blocks `bun run lint`: the implementation either finds a release that allows 7.x, or runs `eslint` with its own parser setup. The record of the choice goes into the pull request. Measured on 2026-12-21 with `npm view`: the latest `typescript-eslint` is 8.76.0, and its peer is still `typescript >=4.8.4 <6.1.0`. No release supports 7. The orchestrating session names a dependency: a separate session measures `bun lint`, which runs the `typescript-eslint` rules natively in Bun 1.5 and needs no `typescript` package. If its parity with `eslint` holds, lint moves to `bun lint` before or with this migration. If it does not, the fallback is a `typescript-eslint` release that supports 7, and none exists today. The migration cannot mark its pull request ready until one of the two holds.
- `scripts/publish-manifest.ts`: the manifest it derives. The review found no dependency logic in it. The implementation checks it and drops this item if it is right.
- `.github/workflows/ci.yml`, `.github/workflows/ci-unit.yml` (lines 61 to 72, which swap `typescript` with `bun add`), `.github/AGENTS.md` line 28: see "CI".
- `scripts/typescript-tests.ts` (its rationale and its rule for an import of `typescript`), and `scripts/bundle-boundary.ts` (lines 390 to 393 fail as "blind" when `src/index.ts` has no bare `typescript`).
- `scripts/move-purity/*`, `scripts/bundle-boundary.ts`, `scripts/symbol-anchors/*` and the other scripts that use the classic API: they move to the adapter, and the transport rule below applies.
- `src/compiler/ts/api/` (new): the adapter (below). A policy test beside it.
- 467 non-test files of `src/`, the 95 test files and the files of `scripts/`, `examples/` and `journeys/` that import `typescript`.
- `src/language-service/`: the rebuild of Decision 3.
- `src/__api__/surface.md` and `src/api-surface.test.ts`: the surface bake after the answer to Open question 1.
- Documents: `README.md` line 55, `AGENTS.md` lines 11, 31, 280 to 295 and 507 to 512, `src/AGENTS.md` (the `compiler/ts/source-file.ts` row and the adapter row), `docs/language-service-api.md` (the notes on the peer at lines 1266 to 1306), `docs/roadmap.md` (the Playground line).

### The adapter

- `src/compiler/ts/api/` exports one namespace named `ts`, so that the type namespace stays (`ts.SourceFile` in a type position). The first step is a single re-export file. It meets the 400-line limit and the no-comment rule.
- Every file of `src/` that imports `typescript` imports the adapter. A policy test fails a file of `src/` that imports `typescript` outside the adapter. A test of the adapter itself may import it.
- The adapter grows by area as the migration moves onto 7.1: nodes and guards (the renames above), the factory, diagnostics, the program and the host. The split follows the responsibility rule of `CLAUDE.md` (File size).
- The rewrite of the 467 import lines happens once, at the start of the branch.

### Bun and the transport

The native sync transport fails under Bun 1.4.4 and 1.5.0. Three transports exist for a script that Bun runs: the wasm transport, the async API, or running the script under Node.

- **Decision of this record, to be measured:** a script that loads the front end runs under Node. A test run by Vitest runs under Node already.
- **Cost:** a script that uses an API that only Bun has needs to be split in two: one part in Node for the front end and one in Bun. The count of such scripts is unknown. The implementation lists them.
- **If a script cannot leave Bun:** it uses the wasm transport, at 13.6 MB gzip and a start time that is not measured here. The implementation measures it and records the number.
- The browser always uses the wasm transport (Decision 4).

### CI

The legs `unit-typescript5` (5.9.3) and `unit-typescript6` (6.0.3) swap the package that the compiler imports. After Decision 5 the compiler imports its own `typescript@7.1.2`, and nothing reads the consumer's `typescript`. The legs would test nothing. They are dropped, with the aliases in `ci.yml`, and `AGENTS.md#tests` changes in the same pull request.

One thing a consumer still reads: `shade.d.ts`, which the consumer's own `tsc` checks (`tsconfig.consumer.json`). The job that checks it stays, on TypeScript 5.9.3, 6.0.3 and 7.1.2. The required check names in `CLAUDE.md` (Merging) change if a job is renamed or removed. The owner changes the ruleset, and an agent has no access to it. The implementation lists each such change as a script for the owner, in PowerShell, before the merge.

### Work plan

The work splits by area into tasks for sub-agents. At most six run at once. Each task commits and pushes to the branch.

1. Adapter and imports (the single re-export and the 467 lines).
2. Checker sites of the compiler front end, with batching.
3. AST renames and the guards (`forEachChild`, `postfixToken`, `defaultType`, `NodeHandle`).
4. The language service rebuild: hover, definition, references and rename, signature help, semantic tokens.
5. Tests: the 95 files and the both-halves tests.
6. Scripts, `examples/` and `journeys/`, and the transport rule.
7. The browser path: wasm, the init, the Playground and the Vite plugin.

The orchestrating session receives a report at each milestone with the commits and the checks.

### Draft impact estimate

Known:

- 467 files change an import line. About 10,120 `ts.X` occurrences are reviewed against the 7.1 names above.
- `tsc` 7.1.2 type-checks the repository with 0 errors today.
- `@typescript/typescript6` is not needed on `main`.

Unknown (not zero):

- The time of `compile()` on the examples after batching. Decision 2 records it.
- The golden and diagnostic texts that change between 5.6.3 and 7.1. They are measured. The pull request lists each changed golden with its cause. It bakes none blindly. This list is a condition of marking the pull request ready.
- The number of scripts that cannot run under Node (above).
- Whether `compile()` stays synchronous in the browser after the init (above).
- The bundle effect of the adapter on the entries (`scripts/bundle-ceiling.json`). `bun scripts/bundle-boundary.ts` runs on the branch.
- The size and the start time of the wasm build in the Playground.
- The effort of Decision 3. No basis exists yet.

### Open items

1. The `typescript-eslint` peer (`<6.1.0`) blocks `bun run lint` on 7.1.2. The way out is `bun lint` (a separate session measures its parity), and the fallback is a `typescript-eslint` release for 7, which does not exist at 8.76.0.
2. The transport of the scripts that cannot leave Bun (above).
3. Whether `compile()` is synchronous after the init in the browser (above).
4. The final name of the init, with the owner's word "merge".

### Independent review record

- Reviewer: an Opus sub-agent of the session that drafted this proposal. It did not write the proposal.
- Date: 2026-12-21. Revision reviewed: branch `claude/ts71-migration-proposal` at `8ce64f8`, the first draft (five phases).
- The review argued against the proposal. It found no reversal of an owner decision.

| #   | Finding                                                                   | Answer                                                                                                                                       |
| --- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | High. The public surface exposes `ts.SourceFile`. `exports: []` is false. | Fixed. The spike fact is corrected. The exports are declared. An example is given. It is Open question 1, and the owner decides it (OD-14).  |
| 2   | High. Item 1 of Phase 0 breaks `scripts/` and `bun run lint`.             | Fixed. One migration moves the scripts with the compiler. The lint peer is an open item with a named dependency (`bun lint`) and a fallback. |
| 3   | Medium. The 467 import lines change twice.                                | Fixed. The adapter comes first, and the lines change once.                                                                                   |
| 4   | Medium. The touch list is incomplete.                                     | Fixed. Each place the review named is listed. The item on `publish-manifest.ts` is to be checked.                                            |
| 5   | Medium. OD-12 is cited as support and is misapplied.                      | Fixed. OD-12 now carries a cost of the migration, in the form that the review described.                                                     |
| 6   | Medium. The drift 5.6.3 to 6.0.2 is an assumption.                        | Fixed. The bridge is gone. The list of changed goldens is a condition of ready, now for 7.1.                                                 |
| 7   | Low/medium. The adapter claim does not fit its design.                    | Fixed. One re-export first, the type namespace kept, the split by area later. Bundle boundary runs on the branch.                            |
| 8   | Low. Downstream is not searched.                                          | Kept open. The search for a `ts.SourceFile` passed to the public API is owed before the implementation merges (front matter).                |

The amended text (Decisions 1 to 7 and the rewrite) has had no second review yet. A second review by a stronger model is owed, and its record goes here before the merge. The implementation pull request gets two independent reviews before it merges.

### Approval and plan record

- Decision: the owner's words of 2026-12-21 (Decisions). The orchestrating session relayed them. The words cover the merge of this proposal, once the independent review has run and the required checks are green (OD-14, change 4).
- Merge reference: pull request #2364. The merge commit is recorded by Git, and this text does not invent its hash.
- Approved scope: Decisions 1 to 7. Open question 1 (what the public functions take) is not answered, and the implementation of the eight exports waits for the answer. The final name of `initCompiler` and the merge of the implementation stay with the owner (OD-14).
- Responsibilities: the orchestrating session decides each merge. Sub-agents do the work by area (Work plan). No schedule is agreed.

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence below. No result is recorded here.

1. Functional: `bun run build`, `bun run typecheck`, the lint, `bun run format:check`, `vitest`, the policy tests, the golden and API-surface checks, and the compile gate (`AGENTS.md#tests`), all on `typescript@7.1.2`.
2. Both halves: the tests of `CLAUDE.md` (A test reads both halves) pass with the same texts. Each changed text is listed.
3. Timing: `compile()` on the examples before and after, with the configuration (commit, tool versions).
4. Documents: `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync` and `python scripts/doorstop-check.py -C` where the change reaches them. The document audit is a separate record from the functional checks.
5. Bundles: `bun scripts/bundle-boundary.ts` and the budgets.
6. Drift: the list of changed goldens with each cause.

## What it owes downstream

- `typeshade.github.io`. The Playground calls the init and loads the wasm build. A production page compiles at build time. The search for a `ts.SourceFile` passed to the public API is owed. Expected work. Not searched.
- `vscode-typeshade`. The pin, a check of each editor feature, and the same search. Expected work. Not searched.
- `radiance`. The dependency on `typescript@7.1.2`. Expected work. Not searched.
- `typenn` and `typecv`. They install a tarball whose dependencies change. Expected work. Not searched.
- `typeaudio`. Nothing until its first pin.

Each repository records proposal `0198` in its `compiler-changes.md` when it pins a compiler that carries it (`scripts/downstream-impact.ts`). No downstream change is recorded. Each obligation stays pending.
