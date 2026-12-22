---
id: '0198'
title: The compiler and the language service move to TypeScript 7.1 in one migration
status: implemented
rules:
  - '3.6'
  - '6.6'
  - '7.10'
  - '13.4'
  - '13.9'
surface: []
exports:
  - findUseTypeshadeDirective
  - hasUseTypeshadeDirective
  - compileTsSource
  - CompileTsSourceOptions
  - CompileTsSourceResult
  - positionAt
  - offsetAt
  - rangeForSpan
  - spanForRange
  - initCompiler
  - TypeshadeVitePlugin
  - isTypeshadeSource
  - ATOMIC_INTRINSICS
  - ArithArg
  - BinOp
  - BindEntry
  - Buffer
  - CmpOp
  - ComputeRunnerOptions
  - DeterminismAccuracy
  - Device
  - DeviceInfo
  - DeviceOptions
  - DeviceStatistics
  - FnHandle
  - FnParamSpec
  - FuseReport
  - Geometry
  - Interpolation
  - Node
  - NonComposite
  - PackBinding
  - PackGlCompute
  - PassTargets
  - ReadonlyNode
  - RenderState
  - ShaderType
  - Stmt
  - TypeshadeLanguageService
  - VariantFamily
  - WorkgroupShape
  - abs
  - add
  - argMaxAxis
  - argMinAxis
  - ceil
  - clip
  - compact
  - configure
  - copy
  - cos
  - div
  - emitGlslFragment
  - emitGlslModule
  - exclusiveScan
  - exp
  - expm1
  - externVar
  - fill
  - fillUniform
  - fillWords
  - floor
  - fract
  - histogram
  - hostBlock
  - hostUniform
  - inclusiveScan
  - isVec
  - log
  - log1p
  - max
  - maxAxis
  - meanAxis
  - min
  - minAxis
  - mul
  - neg
  - prodAxis
  - profileEmit
  - relu
  - round
  - rsqrt
  - scale
  - sequence
  - sigmoid
  - sign
  - sin
  - sourceSpanOf
  - sqrt
  - stageOf
  - storageTextureLayoutAccess
  - sub
  - sum
  - sumAxis
  - tan
  - tanh
  - uniform
  - vec2
  - vec2b
  - vec2d
  - vec2f
  - vec2f64
  - vec2i
  - vec2u
  - vec3
  - vec3b
  - vec3d
  - vec3f
  - vec3f64
  - vec3i
  - vec3u
  - vec4
  - vec4b
  - vec4d
  - vec4f
  - vec4f64
  - vec4i
  - vec4u
  - workgroupShapeOf
exports-removed:
  - isUseTypeshadeDirective
codes:
  - TS8081
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Any host that compiles at run time (the Playground first) calls the init (Decision 4) and loads the wasm build. A production page compiles at build time. Read 2026-12-22, read-only: `typeshade/web` at `9ba9bace` passes no `ts.SourceFile` to the public API. Deviation 44 lists its uses. Its submodules `sources/typenn`, `sources/typecv` and `sources/typeaudio` are not read.
  - repo: vscode-typeshade
    what: The extension bundles the compiler and the language service. It owes the pin and a check of each editor feature (Decision 3). Read 2026-12-22, read-only: `typeshade/vscode-typeshade` at `2058a4cc` passes no `ts.SourceFile` to the public API. Deviation 44 lists its uses.
  - repo: radiance
    what: Pins the compiler as a submodule. Owes the new dependency on `typescript@7.1.2`. Not read.
  - repo: typenn
    what: Installs the compiler from a tarball. The tarball's dependencies change (Decision 5). Its source, `sources/typenn` of `typeshade/web`, is not read.
  - repo: typecv
    what: Installs the compiler from a tarball. The tarball's dependencies change (Decision 5). Its source, `sources/typecv` of `typeshade/web`, is not read.
  - repo: typeaudio
    what: No compiler pin yet. Owes nothing until it sets its first pin. Amendment of 2026-12-22: `apps/typeaudio` of `typeshade/web` pins a tarball (Deviation 44). Its submodule `sources/typeaudio` is not read.
---

<!-- doc-refs: skip-file — a proposal names files and modules that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0198`, `status: implemented` (2026-12-22). The front matter is the lifecycle authority.                                                                                                                                                                  |
| Date and attribution          | Drafted 2026-12-21 UTC by a Claude agent for the orchestrating session. Amended the same day after the independent review and the owner's decision (Decisions). The spike facts come from the orchestrating session. The date records authorship. It records no approval. |
| Applicability / Effectivity   | `package.json`, `.github/workflows/`, every file of `src/` that imports `typescript` (467 non-test files, 413 in `src/compiler/ts`), 95 test files, 75 files of `scripts/`, `examples/` and `journeys/`. No release version (OD-6).                                       |
| Review baseline               | `origin/main` at `c97c081`. The spike ran on that commit. The independent review read branch `claude/ts71-migration-proposal` at `8ce64f8`.                                                                                                                               |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. The proposal pull request is #2364.                                                                                                                                                               |

## What changes

The compiler front end, the language service and the repository's own tools move from the classic TypeScript API to the TypeScript 7.1 API in one migration. No bridge to TypeScript 6 stays on `main` at any point.

An author writes the same `"use typeshade"` file before and after. A host sees two changes: the public functions that take a source file take text instead (Decision 8), and one new init call for a browser host (Decision 4).

The scope is the whole migration: the front end, the language service with every feature, the browser, the toolchain and the performance. The record leaves no unknown to a later decision. The work resolves each unknown (Decision 11).

### Decisions

The owner decided on 2026-12-21 in the conversation of the orchestrating session.

- The owner's words on the shape: "TS 7.1 정식 릴리즈 말한 거예요, 한꺼번에 가는 방식으로 해주세요" (English: "I meant the official TS 7.1 release; do it all at once").
- The owner's words on the scope, the same day: "아니 근데 대규모 업데이트를 상정하고 진행하는건데 왜 제대로 하려 안하고 조금만 겉핥기식으로 하려해요" (English: "This is planned as a large-scale update, so why are you trying to do only a superficial part instead of doing it properly?").

- The owner's words on the quality of the implementation, the same day: "제대로 구현하라고 하세요. 클린코드로 지금 변경 보니까 너무 이상한데 특히 ts 가져오는 부분이요" (English: "Tell them to implement it properly. Clean code. Looking at the change now, it is very odd, especially the part that imports ts."). The owner said this of the first adapter, a namespace `ts` that rebuilt the classic API. The adapter was deleted. Each file now imports named names from the 7.1 subpaths.
- The owner's words on review, the same day: "왜, 제가 이런거 하나하나 다 봐야하죠? 요청한건 제대로된 구현인데" (English: "Why do I have to look at every one of these things? What I asked for is a proper implementation."). Two gates follow. A design gate: an Opus agent writes the design of each area, and a second Opus agent reviews it before any code. A code gate: an independent Opus review of each diff before it merges into the implementation branch, with each finding fixed. The owner sees only what OD-14 leaves with the owner.

The orchestrating session relayed the eleven points below. It decided the open points on the basis of the second words. The owner did not word each point. The agent of the orchestrating session worded them.

1. **One migration.** One long-lived branch, one draft pull request for the implementation. The pull request is marked ready only when every gate passes on 7.1. No `@typescript/typescript6` on `main` at any point. The implementation merges only after this proposal merges. The earlier plan of five phases that merge alone is withdrawn.
2. **The compiler front end** uses `typescript/sync` with `typescript/ast`, `typescript/ast/is`, `typescript/ast/factory`, `typescript/ast/utils` and `typescript/ast/visitor`. Batched overloads replace the hot checker sites.
3. **The language service** is rebuilt on the 7.1 Checker with full parity: hover and quick info, definition, references, rename, signature help, semantic tokens and completions. Every current test stays green. Nothing is dropped. There is no LSP. The tests of `src/testing/both-halves.ts` keep the same texts, except where the pull request lists a changed text.
4. **The browser.** `compile()` works in any browser host through `typescript/wasm` after an asynchronous init. The Vite plugin keeps compiling at build time, and that stays the production default. The init has one name and is idempotent. A call of `compile()` before the init gives a clear diagnostic. The init is a new host-facing construct. The merge of the implementation shows the owner the before and after (OD-14). The merge of this proposal does not wait for it.
5. **The peer dependency is removed.** `typeshade` depends directly on `typescript@7.1.2`.
6. **Bun.** The repository moves to Bun 1.5.0 in a separate pull request, outside this record. The native sync transport fails on 1.5.0 too. The transport rule for scripts is in "Bun and the transport".
7. **The CI legs 5.9.3 and 6.0.3** are dropped, because nothing reads the consumer's `typescript` any more. The reason and the replacement are in "CI".
8. **The public surface takes no TypeScript type.** The affected exports take source text and a file name, and the repository's own position and range types. Every caller in the repository moves in the same migration. There is no shim, no alias and no deprecation (OD-6).
9. **The toolchain moves in the same migration.** `bun check` on TypeScript 7.1 becomes the type check gate. `tsc` 7.1 does the emit in `bun run build`. Lint moves to `bun lint`. The Bun 1.5 session (`session_017fz53RTQbuKaUg2YfxNv3J`) owns the lint, format and test runner. The orchestrating session coordinates with it.
10. **Performance.** `compile()` time on the examples is measured before and after. It must not regress. A regression is fixed in this migration.
11. **Unknowns are resolved by doing the work.** The record lists them under "Unknowns to resolve in the implementation". It does not list them as later decisions.

Two further decisions of the owner, the same day, on the browser path (Decision 4). The orchestrating session put two questions with a recommendation first. The owner answered: "추찬대로" (a typo of "추천대로"; English: "as recommended").

12. **The browser cost is accepted.** In a browser, `compile()` on the TypeScript 7.1 wasm build is slower than 5.6.3 as JavaScript in the page, and Decision 10 does not hold there. The owner accepted this as a cost of Decision 4. Measured in Chromium 2026-12-21 on two examples with the same output: the warm compile goes from 7 to 15 ms (5.6.3) to 15 to 43 ms (7.1 wasm), about two times. The first compile on the main thread goes from 34 to 70 ms to 541 to 788 ms; in a Worker it takes 109 to 211 ms. The first-visit download goes from 1.55 MB to 0.74 MB plus a 13.5 MB wasm file (gzip). In Node, the native 7.1 transport is about 5 to 25 percent slower in sum than 5.6.3 on 105 examples. The Playground compiles in a Worker. The deviation from Decision 10 in the browser stays open until a later wasm release lowers the cost. The measurements are in `designs/browser-wasm.md` of the implementation record.
13. **How a host gets the wasm.** Option D. A new subpath `typeshade/wasm` exports `initCompiler`. The package `@typescript/typescript-wasip1-wasm` is an exact optional peer dependency (`7.1.2`). A page that does not import the subpath gets no wasm asset. The host writes `import { initCompiler } from 'typeshade/wasm'; await initCompiler();`. The Vite plugin adds the `optimizeDeps.exclude` entry that `vite dev` needs. A call of `compile()` before the init gives the new diagnostic `TS8081` with a sentence for "not initialized" and another for "stopped after an internal failure" (the orchestrating session worded them under OD-14, change 3). On Bun, and on a Node host with no native binary, the wasm transport starts by itself, so no init call is needed there. `compile()` stays synchronous after the init: no `compileAsync` is added. The `config()` hook of `TypeshadeVitePlugin` returns `{ optimizeDeps: { include, exclude } }`: the exclude entry is new, so the export `TypeshadeVitePlugin` changes its shape.
    Amendment of 2026-12-22. On the wasm transport the reactor reads the disk through `FileSystemCallbacks` over `node:fs`. A disk-file-system module builds the callbacks. It takes `node:fs` as an argument and imports no Node module. A browser host passes no callbacks. The compiler entry gains bytes for the module. That rise is not budgeted, and it is recorded here when it is measured. The budgeted bundles gain 0 bytes, because none of them reaches the module.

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
- **[fact, measured by this agent, 2026-12-21, `typescript@7.1.2`, Node 22]** `tsc -p` 7.1.2 with `--noEmit` reports 0 errors on the repository, with no source change. Label: this measures the 7.x checker on code that `import ts from 'typescript'` resolves to the installed 5.6.3 types. It does not measure code written against the 7.1 API, which the migration writes. `tsconfig.json`: 1687 files, 2 s (`tsc` 6.0.3: 13 s). `tsconfig.tests.json`: 3 s. `tsconfig.consumer.json`: 1 s. A seeded type error was reported, so the check is real. `tsconfig.consumer-dom.json` was not run.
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
- **OD-4.** The owner decided the shape and the scope (Decisions). The before and after of the init (Decision 4) and of the exports (Decision 8) are in this record. They are shown to the owner again before the implementation merges.
- **OD-6.** Nothing is released. A consumer owes no warning release for the removed peer.
- **OD-12.** This entry carries a cost of the migration. An editor that runs the repository's `tsc` 7.x and a compiler that parses with the 7.1 front end now use the same parser. Under one migration there is no window in which the compiler parses with 6.0 and the editor with 7.x, so the gap the first draft had does not exist. One cost remains: a form that the 7.1 parser refuses and TypeScript 5 or 6 accepted is now refused by the compiler too. The pull request lists each such form from the examples and the tests. Decision 3 keeps each language service feature, so no form is lost for lack of an API. Where the Checker rebuild cannot give a feature, the pull request lists it as a gap to close and not as a design.
- **OD-14.** The init of Decision 4 and the exports of Decision 8 are host-facing. They stay with the owner: the implementation merges on the owner's word "merge".
- **OD-16 and OD-17.** The orchestrating agent merges this proposal when the review and the checks pass. It reports the merge.
- **OD-18.** The bundle ceilings apply. The adapter must not add bytes to a bundle that does not import it. A rise inside a bundle that does is measured. A pull request never edits `scripts/bundle-ceiling.json`. When a number would pass its ceiling, the agent stops and reports to the owner.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, rule, diagnostic code or surface form for authors. It adds one host-facing init (Decision 4) and changes host-facing functions that take a source file (Decision 8). The compiler cannot start the wasm build by itself: the page must wait for it (an asynchronous start), and only the host can decide when.

## What it touches

The front matter declares no rule, surface section, code, example or name.

**Exports (Decision 8, Decision 4).** Nine exports change. Eight lose the TypeScript type. `initCompiler` is new. Its name is a proposal of this record. The owner sees the final name with the implementation.

A source file in 7.1 is a remote node tied to one API process and one snapshot. The public surface therefore takes text.

Before, a host that parsed a file with its own `typescript` wrote:

```ts
const directive = findUseTypeshadeDirective(sourceFile);
const offset = offsetAt(sourceFile, { line: 3, character: 4 });
const result = compileTsSource(source, { sourceFile });
```

After:

```ts
const directive = findUseTypeshadeDirective(text);
const offset = offsetAt(text, { line: 3, character: 4 });
const result = compileTsSource(source, { fileName });
```

Amendment of 2026-12-22. The example above reads `findUseTypeshadeDirective(text)`. The first text passed a file name too. Deviation 16 removed that argument from `findUseTypeshadeDirective`, `hasUseTypeshadeDirective` and `isTypeshadeSource`.

- `CompileTsSourceOptions.sourceFile` and `CompileTsSourceResult.sourceFile` go.
- `isUseTypeshadeDirective(node: Node)` goes. No caller in this repository uses it, and nothing is released (OD-6). Amendment of 2026-12-21: the front matter lists it under `exports-removed`. A downstream search for a caller is still owed. Closing record of 2026-12-22: the search ran and found no code outside this repository that calls it, within the limit that Deviation 44 states.
- A function that needs the tree parses the text again, or the compiler caches the parse by text and file name. The implementation measures the repeat parse.
- A policy test fails when a type of `typescript` appears in `src/__api__/surface.md`.

Before, on Node, a host calls `compile()` directly:

```ts
import { compile } from 'typeshade';
const result = compile(source);
```

After, on Node, the same call works with no init. After, in any browser host that compiles at run time, the host waits for the init once. The init is idempotent. A call of `compile()` before it gives a diagnostic that names the init.

```ts
import { compile } from 'typeshade';
import { initCompiler } from 'typeshade/wasm';
await initCompiler();
const result = compile(source);
```

Whether `compile()` is synchronous after the init in a browser depends on the wasm transport. This record does not know it. The implementation measures it. If only the async API works there, the browser path gets `compileAsync`, and the owner sees that example before the merge.

Amendment of 2026-12-22. The example above imports `initCompiler` from `typeshade/wasm` (Decision 13). The first text imported it from `typeshade`. The implementation answered the open point of the paragraph above: `compile()` stays synchronous after the init in a browser, and no `compileAsync` is added (Decision 13).

**Files and checks.**

- `package.json`: `typescript` becomes a dependency at `7.1.2`. The peer and the devDependency `5.6.3` go. `bun.lock` follows. `typescript-eslint` blocks `bun run lint` on 7.x: its latest release is 8.76.0 (`npm view`, 2026-12-21), and its peer is `typescript >=4.8.4 <6.1.0`. Decision 9 moves lint to `bun lint`. The Bun 1.5 session owns it. This migration depends on it. If `bun lint` does not reach parity with the `eslint` rules, the pull request cannot go ready. The fallback is a `typescript-eslint` release for 7, which does not exist today.
- `scripts/publish-manifest.ts`: the manifest it derives. The review found no dependency logic in it. The implementation checks it and drops this item if it is right.
- `.github/workflows/ci.yml`, `.github/workflows/ci-unit.yml` (lines 61 to 72, which swap `typescript` with `bun add`), `.github/AGENTS.md`: see "CI".
- Files that read `devDependencies.typescript` and break when it goes: `scripts/user-journey.ts` (lines 232 to 237, the required user-journeys gate), `.github/workflows/package-smoke.yml` (lines 84 and 123), `scripts/capability-sources.ts` (line 92) with its test (line 950), and `src/core/spec-conformance/capability-coverage.test.ts` (line 221).
- Other places that name the old setup: `src/core/testing/tsc-diagnostics.ts` (line 27), `.github/AGENTS.md` (lines 28, 31 and 39), `docs/kernel-array-layout.md` (line 139) and the note of change #259 in `src/api-surface.test.ts` (line 46).
- `scripts/typescript-tests.ts` (its rationale and its rule for an import of `typescript`), and `scripts/bundle-boundary.ts` (lines 390 to 393 fail as "blind" when `src/index.ts` has no bare `typescript`).
- `scripts/move-purity/*`, `scripts/bundle-boundary.ts`, `scripts/symbol-anchors/*` and the other scripts that use the classic API: they move to the adapter, and the transport rule below applies.
- `src/compiler/ts/api/` (new): the adapter (below). A policy test beside it.
- 467 non-test files of `src/`, the 95 test files and the files of `scripts/`, `examples/` and `journeys/` that import `typescript`.
- `src/language-service/`: the rebuild of Decision 3.
- `src/__api__/surface.md` and `src/api-surface.test.ts`: the surface bake after Decision 8.
- Documents: `README.md` line 55, `AGENTS.md` lines 11, 31, 280 to 295 and 507 to 512, `src/AGENTS.md` (the `compiler/ts/source-file.ts` row and the adapter row), `docs/language-service-api.md` (the notes on the peer at lines 1266 to 1306), `docs/roadmap.md` (the Playground line).

### The adapter

- `src/compiler/ts/api/` exports one namespace named `ts`, so that the type namespace stays (`ts.SourceFile` in a type position). 7.1 has no classic namespace, so the adapter builds it from `typescript/ast`, `typescript/ast/is`, `typescript/ast/factory`, `typescript/ast/utils` and `typescript/sync`.
- The adapter holds the 7.1 renames in one place: the guards, `forEachChild` as a free function, `postfixToken`, `defaultType`, `NodeHandle.resolve()` and the diagnostic shape. A rename that changes a value with no error (`questionToken`) fails a test.
- Every file of `src/` that imports `typescript` imports the adapter. A policy test fails a file of `src/` that imports `typescript` outside the adapter. A test of the adapter itself may import it.
- The adapter is split by responsibility into files of at most 400 lines each, with no comment (`CLAUDE.md`, Comments and File size): nodes and guards, the factory, diagnostics, the program and the checker, and the host.
- The rewrite of the 467 import lines happens once, at the start of the branch. The branch compiles against the adapter at each step.

### Bun and the transport

The native sync transport fails under Bun 1.4.4 and 1.5.0. Three transports exist for a script that Bun runs: the wasm transport, the async API, or running the script under Node.

This record decides the rule below. The implementation measures its cost and records the numbers.

1. A script that loads the front end runs under Node.
2. A script that uses an API that only Bun has is split in two: one part in Node for the front end and one part in Bun. The implementation lists each such script.
3. A script that cannot leave Bun uses the wasm transport (13.6 MB gzip). The implementation measures its start time.

Amendment of 2026-12-22, a correction of fact. The first text of rule 1 also said: "A test that Vitest runs already runs under Node." Since pull request #2388 that is false. The tests run under `bun test`, so they use the wasm transport. The rules for the tests are these:

4. A test runs under `bun test` on the wasm transport, unless its point is the native transport or its child process.
5. A test whose point is the native transport or its child process runs in a Node leg. The leg is the group `runner: 'node'` of `scripts/test-groups.ts`. It runs the test with `node:test` and a shim that maps `bun:test` onto it.
6. Each test runs once, in one of the two runners. No test is skipped or weakened to fit a runner.
7. The Node leg holds these whole files: `api-child-processes`, `transport-failure`, `compile-process-loss`, `link-process-loss` and `session`.
8. The Node leg also holds the native cases of `open-project`, `link-lifetime`, `session/request`, `compiler-host` and `init-compiler`. Each set moves into a file `<file>.native.test.ts` beside its source. The other cases of each file stay under `bun test`.
9. The tests of `@typeshade/prettier-plugin` run in the Node leg. The plugin opens the native API. Whether the plugin runs under Bun is an open product item, not a decision of this record.
10. `tshc init` and `withFileSystemApi` open their own reactor instance on the wasm transport. They do not share the reactor of `compile()`, because one reactor holds one session.
11. A test file that calls `resetModules` (`vi.resetModules` or `jest.resetModules` of `bun:test`) runs isolated, in `MOCKS` of `scripts/test-groups.ts`, as a file that calls `mock.module` or `jest.mock` does. `scripts/test-groups.test.ts` fails such a file that is in neither `MOCKS` nor `NODE`. Rule 11 was added by the second amendment of 2026-12-22 (Deviation 36).

The rule reaches required gates. `gate:compile`, `gate:journeys` and `gate:render` run under `bun` (`package.json` lines 92 to 96), and `scripts/render-rt-golden.ts` (line 10) imports `compile`. Each of them moves under rule 1 or 2. Each required job that changes is listed for the owner, with the check name (see "CI").

The browser always uses the wasm transport (Decision 4).

### CI

The legs `unit-typescript5` (5.9.3) and `unit-typescript6` (6.0.3) swap the package that the compiler imports. After Decision 5 the compiler imports its own `typescript@7.1.2`, and nothing reads the consumer's `typescript`. The legs would test nothing, so they go with the YAML anchors in `ci.yml` and the inputs of `ci-unit.yml`.

The aggregate checks `typecheck + unit (TypeScript 5.9.3)` and `typecheck + unit (TypeScript 6.0.3)` go too. Amendment of 2026-12-21, a correction of fact: ruleset 23876895 `main` requires only `typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)` and `user journeys (packed tarball, WebGPU)`, read through the API on 2026-12-21 by the orchestrating session. The two aggregates are not required checks, so their removal needs no ruleset change and no script for the owner. The owner asked the orchestrating session to apply any ruleset change itself. If the name of a required check changes, the orchestrating session changes the ruleset through the API at the merge of the implementation.

A consumer still reads `shade.d.ts` with its own `tsc`. Today no job checks that on three versions. `scripts/consumer-gate.ts` runs inside `bun run build` (`package.json` line 83) on the pinned version only, and the 5.9.3 and 6.0.3 coverage comes from the legs that go. The migration adds one job that runs `scripts/consumer-gate.ts` with `tsconfig.consumer.json` on TypeScript 5.9.3, 6.0.3 and 7.1.2. The new job is not required until the owner adds it to the ruleset. The same script covers that step.

### Work plan

The work splits by area into tasks for sub-agents. At most six run at once. Each task commits and pushes to the branch.

1. Adapter and imports (the 467 lines).
2. Checker sites of the compiler front end, with batching.
3. AST renames and the guards (`forEachChild`, `postfixToken`, `defaultType`, `NodeHandle`).
4. The language service rebuild: hover and quick info, definition, references and rename, signature help, semantic tokens and completions.
   - Amendment, 2026-12-21: change 0201 (pull request #2373) lands before this task where it can. It gives the hover, signature help and completion a renderer of TypeShade's own, built on Checker methods that the 7.1.2 sync API also has (`getResolvedSignature`, `getJsDocTags`, `getDocumentationComment`, `signatureToString`, `typeToString`), and a position filter of `getDefinition`. This task then ports that renderer and that filter, and keeps the texts of change 0201. It does not re-create TypeScript's quick-info texts that change 0201 removes. If this task reaches the hover first, it keeps today's texts (Decision 3), and change 0201 lands on 7.1 after it. The orchestrating session of change 0201 decided this order; change 0201's Sequencing section gives the reason.
5. Tests: the 95 files and the both-halves tests.
6. Scripts, `examples/` and `journeys/`, the transport rule and the CI changes.
7. The public surface of Decision 8 and every caller of it.
8. The browser path: wasm, the init, the Playground and the Vite plugin.

The implementation has one pull request for the whole migration, by the owner's decision (Decision 1). It opens as a draft at once. The sub-agent tasks push to its branch.

The orchestrating session receives a report at each milestone with the commits and the checks.

Expected cost: 100 to 200 US dollars for the whole migration. The orchestrating session stated this number to the owner on 2026-12-21. It is an estimate. The basis is the cost of the sessions of the structure refactoring (`CLAUDE.md`, Sessions and the usage budget): 47 to 93 US dollars for one long session of one area.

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

### Unknowns to resolve in the implementation

The work resolves each item below. None is a later decision.

1. Whether `bun lint` reaches parity with the `eslint` rules (Decision 9). The Bun 1.5 session measures it. The migration depends on the result.
2. The count of scripts that cannot leave Bun, and the start time of the wasm transport for them.
3. Whether `compile()` is synchronous after the init in a browser. The answer decides between `compile` and `compileAsync` there.
4. The cost of a repeat parse for the functions of Decision 8, and whether a cache by text and file name removes it.
5. The time of `compile()` on the examples before and after (Decision 10).
6. The goldens and diagnostics that change on 7.1, each with its cause.
7. The forms that the 7.1 parser refuses and TypeScript 5 or 6 accepted (OD-12).
8. The bundle effect of the adapter (`bun scripts/bundle-boundary.ts`).
9. The search of the downstream repositories for a `ts.SourceFile` passed to the public API. After Decision 8 each caller there moves.
10. The final name of the init, shown to the owner with the implementation.

### Independent review record

- Reviewer: an Opus sub-agent of the session that drafted this proposal. It did not write the proposal.
- Date: 2026-12-21. Revision reviewed: branch `claude/ts71-migration-proposal` at `8ce64f8`, the first draft (five phases).
- The review argued against the proposal. It found no reversal of an owner decision.

| #   | Finding                                                                   | Answer                                                                                                                                       |
| --- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | High. The public surface exposes `ts.SourceFile`. `exports: []` is false. | Fixed. The spike fact is corrected. The exports are declared. An example is given. The owner decided it as Decision 8.                       |
| 2   | High. Item 1 of Phase 0 breaks `scripts/` and `bun run lint`.             | Fixed. One migration moves the scripts with the compiler. The lint peer is an open item with a named dependency (`bun lint`) and a fallback. |
| 3   | Medium. The 467 import lines change twice.                                | Fixed. The adapter comes first, and the lines change once.                                                                                   |
| 4   | Medium. The touch list is incomplete.                                     | Fixed. Each place the review named is listed. The item on `publish-manifest.ts` is to be checked.                                            |
| 5   | Medium. OD-12 is cited as support and is misapplied.                      | Fixed. OD-12 now carries a cost of the migration, in the form that the review described.                                                     |
| 6   | Medium. The drift 5.6.3 to 6.0.2 is an assumption.                        | Fixed. The bridge is gone. The list of changed goldens is a condition of ready, now for 7.1.                                                 |
| 7   | Low/medium. The adapter claim does not fit its design.                    | Fixed. One re-export first, the type namespace kept, the split by area later. Bundle boundary runs on the branch.                            |
| 8   | Low. Downstream is not searched.                                          | Kept open. The search for a `ts.SourceFile` passed to the public API is owed before the implementation merges (front matter).                |

**Second review.**

- Reviewer: an Opus sub-agent, read-only. Date 2026-12-21. Revision reviewed: `24f6053`.
- Verdict: not ready to merge as `accepted`, on findings 1 to 3. The answers below apply to the text of the next revision.

| #   | Finding                                                                                                                        | Answer                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | High. The approval record cites OD-14 change 4, but Open question 1 was open. Agent-worded decisions were claimed as approved. | Fixed. The owner answered the scope on 2026-12-21 and Open question 1 is Decision 8. The approval record says who worded each point. |
| 2   | High. `isUseTypeshadeDirective` and `compileTsSource` were not declared. Option (b) removes a result field.                    | Fixed. Both are in the front matter. The text names the removed fields.                                                              |
| 3   | High. The CI section missed the required aggregate checks, and the consumer job that it said stays does not exist.             | Fixed. The CI section names the removed checks, a new consumer job and the owner's script.                                           |
| 4   | Medium. The touch list missed `scripts/user-journey.ts`, `package-smoke.yml`, `capability-sources.ts` and others.              | Fixed. Each file is listed.                                                                                                          |
| 5   | Medium. The Bun rule reaches the required gates.                                                                               | Fixed. The rule names `gate:compile`, `gate:journeys` and `gate:render`.                                                             |
| 6   | Medium. The browser claim narrowed a documented path (`docs/roadmap.md` lines 166 to 167).                                     | Fixed. Decision 4 now covers any browser host, with the init.                                                                        |
| 7   | Medium. The `tsc` 7.1.2 measurement was probably against the 5.6.3 types.                                                      | Fixed. The measurement is labelled as the 7.x checker on code typed against 5.6.3.                                                   |
| 8   | Low/medium. No session cost, seven tasks in one pull request, and a bundle ceiling edit.                                       | Fixed for the ceiling (OD-18 wording). Cost and pull requests: see the Work plan.                                                    |
| 9   | Low. Decision 6 is a separate change. The claim on `bun lint` was unchecked.                                                   | Kept. Decision 6 is stated as outside this record. The claim on `bun lint` is an unknown (Unknowns, item 1).                         |
| 10  | Low. Some sentences exceed 25 words.                                                                                           | Partly fixed. The new text uses short sentences. The older sentences stay.                                                           |

The amended text of this revision has had no third review. The implementation pull request gets two independent reviews before it merges.

### Approval and plan record

- Decision: the owner's two statements of 2026-12-21 (Decisions). The orchestrating session relayed them. The owner answered the questions of the first draft through them. OD-14, change 4 covers the merge of the proposal, once the reviews have run and the required checks are green. OD-17 lets the orchestrating agent decide the merge.
- Merge reference: pull request #2364. The merge commit is recorded by Git, and this text does not invent its hash.
- Approved scope: Decisions 1 to 11 as the orchestrating session worded them, and the declared exports. The final name of `initCompiler` and the merge of the implementation stay with the owner (OD-14).
- Responsibilities: the orchestrating session decides each merge. Sub-agents do the work by area (Work plan). No schedule is agreed.

**Approval of the names and of the merge (2026-12-22).** This is the orchestrating session's report of its conversation with the owner.

- Question: the orchestrating session asked the owner about two things, the final names (`initCompiler()`, `typeshade/wasm`) and the merge of #2821.
- Answer: on 2026-12-22 the owner answered "승인" (English: "approved").
- Effect: the two points that the approved scope above left with the owner are closed. Item 10 of "Unknowns to resolve in the implementation" is closed too. The final name is `initCompiler`, imported from `typeshade/wasm`.
- Limit: the answer covers no other open item. Deviation 1 and Deviation 19 stay open.

### Configuration and validation record (with the Deviations of 2026-12-21)

**Delivered configuration.**

- Accepted proposal revision: #2364 (merge commit `780f3bc71`), with its amendments. The last three are #2809 (`8016759e0`), #2816 (`dd899d7ea`) and #2823 (`26ddc2bde`).
- Implementation: #2821, head `91b0766d5`, merged on 2026-12-22 at 12:52:48 UTC as `b54d73fa9`. Its commits are `36025b2f6` (code, tests, scripts and CI), `5e4687c25` (documents and records) and `461ef31f5` (the surface line of `Buffer`).
- Removal of `isUseTypeshadeDirective`: #2849, head `d27593aa3`. It merges before the pull request of this record, #2846 (Deviation 43).
- Detailed history: branch `claude/ts71-migration-impl` at `f4d719fdb`. Its pull request #2367 is closed without a merge, and #2821 supersedes it. Its tree is the tree of `461ef31f5`, except one line of `src/__api__/surface.md`.
- Tools: `typescript@7.1.2`, Bun 1.5.0.

**Responsible actors.** The orchestrating session (a Claude Code session) led the work and decided it with the owner. Its agents wrote the code; the commits name Claude Opus 5.5 and Claude Sonnet 5.5. The merge was made through the account `Seungup`.

**CI on the head `91b0766d5`, 2026-12-22.** Each check below completed with `success`. The checks marked "required" are the four required checks of `main`.

| Check                                                                    | Result                                                               |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `typecheck + unit` (required), with its three shards                     | success; `bun test`: 29,084 pass, 0 fail; Node leg: 481 pass, 0 fail |
| `traceability (Doorstop)` (required)                                     | success                                                              |
| `compile gate (Tint + WebGL2)` (required)                                | success                                                              |
| `user journeys (packed tarball, WebGPU)` (required)                      | success                                                              |
| `source and policy checks`                                               | success                                                              |
| `consumer types (TypeScript 5.9.3, 6.0.3)`                               | success; the consumer gate passed on 7.1.2, 5.9.3 and 6.0.3          |
| `render gate (WebGPU + pixel golden)`                                    | success                                                              |
| `perf gate (instrument, SwiftShader)`                                    | success                                                              |
| `package smoke` (Windows, macOS, Ubuntu on Node 24; Ubuntu on 20 and 22) | success                                                              |
| `TypeNN candidate (build + CPU)`                                         | success                                                              |

The checks of run 51054227038 on the same head show `skipped`: the pull request became a draft again at 12:15:52 UTC. Run 51055049936 is the complete run.

**Local checks, 2026-12-22, from the body of #2821 (not repeated by this record).**

- `tsc` on `tsconfig.json` and `tsconfig.tests.json`, `bun lint`, `bun run format:check` and `bun run docs:refs` pass at `8baedd3b9`.
- The full `bun run test` gives 29,059 pass and 0 fail at `b5d6d9eb9`. At `f4d719fdb` it gives 29,083 pass and 1 fail. The commit `461ef31f5` fixes that one failure, `src/api-surface.test.ts`.
- `bun run gate:boundary` holds every bundle in its budget, measured at the sync with `main` `cf31201d2`. `scripts/bundle-ceiling.json` is unchanged.
- Documents: `doc-impact --check`, `ifchange`, `changes` and `move-purity` exit 0 at `91b0766d5`. `bun run reqs:sync` and `python scripts/doorstop-check.py -C` give no warnings.
- Timing: see "Measured costs". Changed texts and goldens: see "Deviations".

**What stays open.**

1. Deviations 1, 2, 17, 19, 26, 31 and 33.
2. Downstream: every pin and every obligation of "What it owes downstream". This status does not mean that they are complete. The submodules `sources/typenn`, `sources/typecv` and `sources/typeaudio` of `typeshade/web` are not read (Deviation 44).
3. Issues to be filed: the items of "Open issues found during the implementation", Deviations 17, 19 and 34, and the issue that Deviation 42 names.
4. The `TBD` cells of "Measured costs" that no run has filled.

**Evidence that the accepted record required.** The list is kept as it was approved.

1. Functional: `bun run build`, `bun run typecheck`, the lint, `bun run format:check`, `vitest`, the policy tests, the golden and API-surface checks, and the compile gate (`AGENTS.md#tests`), all on `typescript@7.1.2`.
2. Both halves: the tests of `CLAUDE.md` (A test reads both halves) pass with the same texts. Each changed text is listed.
3. Timing: `compile()` on the examples before and after, with the configuration (commit, tool versions).
4. Documents: `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync` and `python scripts/doorstop-check.py -C` where the change reaches them. The document audit is a separate record from the functional checks.
5. Bundles: `bun scripts/bundle-boundary.ts` and the budgets.
6. Drift: the list of changed goldens with each cause.

### Measured costs (amendment of 2026-12-22)

The orchestrating session measured these costs on 2026-12-22. Configuration: Bun 1.5.0, Node 22, `typescript@7.1.2`. The base is `main` at `cf31201d2`. The branch is `claude/ts71-migration-impl`. A full garbage collection ran before each reading. This record did not repeat the measurements. `TBD` marks a number that is not known yet.

**Host memory.**

| Case                                                 | `main`          | Branch                                                           | Reading                          |
| ---------------------------------------------------- | --------------- | ---------------------------------------------------------------- | -------------------------------- |
| `compile()` of 500 different sources, Bun            | `TBD`           | heap 95 to 99 MB, wasm 32.3 to 32.8 MB                           | Flat.                            |
| One language service, 500 edits of one document, Bun | `TBD`           | heap 159 to 161 MB, wasm 61.8 to 62.0 MB                         | Flat.                            |
| The same, Node child process                         | `TBD`           | 44.4 to 46.5 MB                                                  | Flat.                            |
| One language service, 3000 edits, Node child process | `TBD`           | 44.9 to 49.5 MB                                                  | Almost all by edit 100.          |
| Vite transform                                       | the same growth | 91 to 97 MB                                                      | The plugin's own map, as `main`. |
| Many services, one document each, never closed       | not measured    | Bun wasm 64.3 to 79.5 MB (3000 to 5000); Node 48.5 to 53.4 MB    | After the fix of Deviation 27.   |
| The same, before the fix of Deviation 27             | not measured    | Bun wasm 61.6 to 100.5 MB (5000); Node child 49.7 to 71.8 (3000) | Grew.                            |
| Fixed cost per Bun process, from the first compile   | 0 (no wasm)     | about 150 to 200 MB more RSS                                     | The wasm reactor.                |

After 3000 edits on Node, one service grows by less than 0.5 MB for each 1000 edits.

**Test worker memory (Deviation 33, open).** 149 compiler test files in one worker, Bun 1.5.0, `--no-isolate`:

| Reading               | `main`           | Branch           |
| --------------------- | ---------------- | ---------------- |
| Peak RSS, two runs    | 1.28 GB, 1.10 GB | 2.32 GB, 2.83 GB |
| After a full GC       | 489 MB           | 1080 MB          |
| 634 files, one worker | `TBD`            | 5.93 GB          |
| 634 files, batches    | not applicable   | 3.05 GB          |

- The reactor's wasm memory reaches 468 MB after the checks of `host-class` and `host-draw-bindings` against `lib.dom.d.ts`. Eight repeats level off at 261 MB.
- A 470 MB `WebAssembly.Memory` held on `main` raised the peak of `large-zero` from 918 MB to 2414 MB.
- The inherent cost is about 590 MB for each worker, plus up to about 1 GB of garbage at the peak.

**Browser (Decision 12).**

- `tsc.wasm` is 53,672,775 bytes (13.46 MB gzip).
- The init in Chromium takes 340 to 670 ms.
- The first compile on the main thread takes 541 to 788 ms, against 34 to 70 ms on 5.6.3. In a Worker it takes 109 to 211 ms.
- The warm compile is about two times slower than 5.6.3 in the page.
- `compile()` stays synchronous after the asynchronous init.
- A page's Content Security Policy must allow `'wasm-unsafe-eval'`.
- A source that nests too deeply overflows the wasm stack, and the reactor restarts. In a process that has compiled many sources, it can give a raw `RangeError` instead (Deviation 17).

**Bundles (Decision 13, OD-18).**

- The compiler entry grows by 2,047 bytes raw and 650 bytes gzip, for the disk callbacks (`src/compiler/ts/program/node-disk.ts`). That rise is not budgeted.
- The browser build of `typeshade/wasm` is byte-identical to the base: 22,897 bytes raw, 7,728 bytes gzip.
- The budgeted bundles do not change, except the eager runtime: 39,323 to 39,318 bytes gzip.

**CI.**

| Reading                                       | Before                  | After                                                 |
| --------------------------------------------- | ----------------------- | ----------------------------------------------------- |
| Wall time of one ready run                    | 22 min                  | 13 min 52 s                                           |
| Runner minutes of the TypeScript 5 and 6 legs | about 55 (legs removed) | 0                                                     |
| Runner minutes of `consumer-types`            | not applicable          | 4 min 8 s                                             |
| Runner minutes of the Node leg                | not applicable          | about 3 (sum of the group `node` in the three shards) |

The "After" figures come from the first complete ready run of the implementation pull request, run 51055049936 on `91b0766d5` (2026-12-22, 12:16:04 to 12:29:56 UTC).

Trial run, a fact: the manual run 51021710906 of the workflow `ci` on the implementation branch at `b5d6d9eb9`, on 2026-12-22 from 09:25:04 to 09:36:30 UTC, passed all 12 jobs. The job `consumer types (TypeScript 5.9.3, 6.0.3)` took 3 min 24 s. That run is not the ready run, so the table does not use it (Deviation 40).

### Deviations

Each difference between this record and the delivered work is listed with its disposition. Later deviations go into one more amendment at the end of the implementation.

1. Import assertions. Before (TypeScript 5.6.3): `export * from "./k.shade.ts" assert { type: "json" };` compiled. After (7.1.2): `compile()` reports `TS8030: Import assertions have been replaced by import attributes. Use 'with' instead of 'assert'.` and the program is fatal. `tsc` 7.1.2 reports TS2880. TypeScript 7.1 no longer parses the form, so this follows the TypeScript that reads the source and is not OD-12. The orchestrating session agreed on 2026-12-21 and shows it to the owner with the final report. The editor shows the parse error under TypeScript's own code, `typescript 2880` with the same sentence, as it shows every parse error (`src/language-service/check-invariants.test.ts`). A test in `src/compiler/ts/pure-alias.test.ts` pins both halves. Before (5.6.3) the editor gave `typescript 2318` and `compile()` gave nothing. Disposition: open, for the owner to see with the final report.
2. `LinkedFile.sourceFile.fileName` is the program name `/link/<i>/file.ts`, because the tree of a program cannot be renamed. `LinkedFile.name` and every diagnostic carry the host name. Disposition: open.
3. Each linked file is parsed twice: once in discovery and once in the link snapshot. Accepted for the timings measured (about 45 ms per linked compile, the same as on 5.6.3).
4. `isUseTypeshadeDirective` is removed (`exports-removed`). Disposition: closed by this amendment. Closing record of 2026-12-22: this item is not true of the delivered code. Deviation 43 corrects it.
5. `src/__api__/surface.md` is edited by hand for the exports of this section, because the surface reader (`src/api-surface.test.ts`) still calls the classic API and cannot run. Disposition: open, to re-bake when the language service loads. Closing record of 2026-12-22: #2821 bakes the surface (commit `461ef31f5`), and `typecheck + unit`, which runs `src/api-surface.test.ts`, is green on `91b0766d5`. Disposition: closed.
6. `Side.resolveModule` of `scripts/move-purity` resolves modules with `program.getResolvedModule`, where the design names `openResolver`. It returns the resolutions that the checker itself used and fails closed: a missed lookup is a finding, never a false "pure". Disposition: made part of the approved text by this amendment.
7. Rule 6.6 and Rule 7.10 name `src/language-service/hover.ts`. The language service rebuild replaces that file with `hover/hover-at.ts` and `hover/entry-location-lines.ts`, so the two rules change their paths only. Disposition: made part of the approved text by this amendment (2026-12-21).
8. TypeScript 7.1 sorts the members of a union of literals and reorders the members of some mapped and nested union types when it prints them, so `src/__api__/surface.md` changes in 106 rows (the same members, another order). The `exports` list names them. Disposition: made part of the approved text by this amendment (2026-12-21).
9. The package `@typeshade/prettier-plugin` parses through `typescript/sync`, so it depends directly on `typescript@7.1.2` (Decision 5) and drops its peer range `>=5.6.3 <6.1.0`, which change 0197 had approved. Disposition: made part of the approved text by this amendment (2026-12-21).
10. The plugin refuses a parameter attribute of an arrow function with its own sentence, because the 7.1 parser creates no `Decorator` node there. Disposition: made part of the approved text by this amendment.
11. A width-copy method handed as a value (`xs.map(P.scale)`, `const f = p.scale`) gets TS8035; main gave TS8003 "returns nothing" for the first and no refusal for the second. A field function that callers only use inlined emits no dead function. Field function hover reads `(p: f32) => f32` where 5.6.3 read `=> number` (Rule 12.7). Disposition: made part of the approved text by this amendment.
12. A union compound assignment, a choice of callbacks and stage calls take the same diagnostics as main (probes of 607 and 169 programs byte-equal), except the void `forEach` choice: main emitted empty bodies, now it emits the `if` and `else` of the two arms. Disposition: a fix of main, made part of the approved text.
13. Host editor tests (`src/testing/host-editor.ts`) compare the program with itself on diagnostics, and their hover arm tests TypeShade's own quick info, because the 7.1 sync `LanguageService` has no quick-info method. Disposition: a cost of the 7.1 API, accepted.
14. In `host-draw-bindings` and `pure-alias-host`, a required binding that is missing gives TS2741 where 5.6.3 gave TS2345 (the same mistake, another code). Disposition: made part of the approved text.
15. Rule 3.6 names `src/language-service/host.ts` and `lib: []`; the rebuild replaces them with `src/language-service/session/compiler-options.ts` and `noLib: true`, so the rule changes its paths only. Disposition: made part of the approved text by this amendment.
16. `findUseTypeshadeDirective`, `hasUseTypeshadeDirective` and `isTypeshadeSource` read the directive with the JavaScript scanner of `typescript/ast/scanner`. They work before `initCompiler()` and take no file name (the scan does not read it; nothing is released, OD-6). Disposition: made part of the approved text by this amendment (2026-12-21).
17. A source that nests too deeply gives `TS8081` with its own sentence, or a raw `RangeError`. The earlier text gave one limit for the wasm build: about 500 nested parentheses, or 1000 `else if` branches. The measurement of 2026-12-22 replaces it.
    - Configuration: commit `b54d73fa9`, run from source, Linux x64 with 4 CPUs, a stack limit of 8192 KB, Node 22.23.5, Bun 1.5.0, `typescript` 7.1.2. Each case ran in a process of its own.
    - "First compile" is the first `compile()` of the process. "Warm" is a `compile()` after 200 small compiles. A range "a to b" says that depth a compiled and depth b failed. The first-compile ranges hold for repeated runs. Each warm depth ran once.

    | Host and transport                | Shape       | First compile | Failure      | Warm         | Failure      |
    | --------------------------------- | ----------- | ------------- | ------------ | ------------ | ------------ |
    | Node, native                      | parentheses | 1850 to 1880  | `RangeError` | 2150 to 2153 | `RangeError` |
    | Node, native                      | `else if`   | 1800 to 1970  | `RangeError` | 2150 to 2153 | `RangeError` |
    | Node, wasm (`initCompiler(wasm)`) | parentheses | 262 to 265    | `TS8081`     | 2150 to 2153 | `RangeError` |
    | Node, wasm (`initCompiler(wasm)`) | `else if`   | 734 to 737    | `TS8081`     | 2150 to 2153 | `RangeError` |
    | Bun, wasm                         | parentheses | 345 to 353    | `TS8081`     | 6634 to 6637 | `RangeError` |
    | Bun, wasm                         | `else if`   | 1496 to 1500  | `TS8081`     | 6559 to 6562 | `RangeError` |
    - After each failure, the next `compile()` of a small source in the same process succeeded. After `TS8081` the reactor had restarted.
    - The `RangeError` reaches the caller of `compile()`. No diagnostic reports it. Most of the recorded stacks name a walk of the tree under `src/compiler/ts/`.
    - The failure of a warm wasm host can change with the depth. On Node with wasm, 2200 parentheses gave the `RangeError`, and 2400 gave `TS8081`.
    - The cause of the difference between the first and the warm compile is not analyzed. A browser page and a Worker are unverified.
    - `README.md`, `src/wasm.ts` and `docs/typescript-7-port-guide.md` still give the earlier figures. This record does not change them.
    - Disposition: open as issue #2856. The native failure is not new.

18. Import attributes. Before (TypeScript 5.6.3): for `export * from "./k.shade.ts" with { type: "json" };` the editor reported `typescript 2318: Cannot find global type 'ImportAttributes'.` and `compile()` reported nothing. After (7.1.2): both halves report nothing. 7.1 still reports TS2318, but as a global diagnostic with no file, and the editor reads only the syntactic and semantic diagnostics of the document. The halves now agree (Rule 12.7). Disposition: made part of the approved text by this amendment.
19. A class named `eval`. Before (TypeScript 5.6.3): `class eval { x: f32 = 1.; }` gave nothing in either half. After (7.1.2): TypeScript reports TS1210 on the class name, and no compiler option turns it off (`alwaysStrict: false` is removed in 7.1). The editor drops TS1210 on a class declaration's own name (`isNameOfClassDeclaration`, `src/language-service/diagnostics/ts-filters.ts`), so both halves give nothing, as on main. ECMAScript forbids that name in class code, so the owner may prefer a refusal; that is a new refusal and the owner's decision. Disposition: open, for the owner. Closing record of 2026-12-22: the owner's approval of 2026-12-22 does not cover this item. It stays open, as an issue to be filed.
20. The tests run under `bun test` on the wasm transport since pull request #2388, where the first text of "Bun and the transport" said that they run under Node. The native transport, which every Node host uses, then had no test. Rules 4 to 10 of that section add a Node leg for the tests whose point is the native transport or its process. Disposition: made part of the approved text by this amendment (2026-12-22). The Node leg itself is open until its implementation merges. Amendment of 2026-12-22, final: the implementation branch has the Node leg. It is the group `node` with `runner: 'node'` in `scripts/test-groups.ts`. Disposition of the Node leg: closed when the implementation merges. Closing record of 2026-12-22: #2821 is merged. Disposition of the Node leg: closed.

The items below are the final amendment of 2026-12-22. The implementation branch is `claude/ts71-migration-impl` at `e16da6948`. Each item gives the text before (`main`, TypeScript 5.6.3) and after (the branch, TypeScript 7.1.2). An item that this record could not check against the branch says "unverified".

21. Missing members of an object argument. Before: `level({ z: 0, k: 1 });` gave TS2345 (`src/compiler/ts/host-class.test.ts` on `main`). After: it gives TS2739. The 7.1 checker reports TS2739 for several missing members, TS2740 for "and N more" and TS2741 for one. The tests of the language service pin TS2739 and TS2740 too (`ambient-vector-constructor-forms.test.ts`, `ambient-matrix-math-forms.test.ts`). The program and the mistake are the same. Deviation 14 is one case of this item. Disposition: made part of the approved text by this amendment.
22. Rename on `this`. After: `prepareRename` and `rename` on the `this` of `this.rise(t)` give nothing, and a rename of a class edits no `this` (`src/language-service/rename/rename.test.ts`). Before: unverified; `main` has no test of this case. Disposition: made part of the approved text by this amendment.
23. Two editor pins follow the answer of 7.1. In `src/compiler/ts/mixins.test.ts` the TS2417 text says `Aged.(Anonymous class)`, where 5.6.3 said `Aged<any>.(Anonymous class)`. The rest of the chain is equal. In `src/compiler/ts/module-editor.test.ts` the editor said TS2307 "Cannot find module './math'" where `compileTsSources` resolves the sibling. On 7.1 the editor's files share one program, so both halves agree and the test holds the agreement. `compile()` is unchanged in both. Disposition: made part of the approved text by this amendment.
24. Change 0201, Deviation 8 (a host-side TypeScript symbol kept the display parts of `getQuickInfoAtPosition`, and the signature help of an author's function kept TypeScript's signature). The 7.1 sync `LanguageService` has no quick info. The branch builds the host quick info and the author's signature help from the Checker, and no file of `src/language-service/` that is not a test calls `getQuickInfoAtPosition`. Disposition: closed by this amendment. Change 0201 records the closure in its own pull request.
25. One `SourceFile` for equal text. On 7.1 the API client keeps one `SourceFile` for each path, name, script kind, parse options and content hash. Every compile of the same text under the same name, and the editor's next analysis, gets the same tree. About eighty module tables keyed by a tree or its nodes then kept the state of an earlier run. The branch resets the run state of a file when its next run begins (`beginSourceRun`, `src/compiler/ts/source-file/run-state.ts`). Before the fix: 20 differences in 103 projected programs, in a probe of 2,420 test sources and 128 examples. After: 0 differences (the orchestrating session's measurement; not repeated by this record). Disposition: made part of the approved text by this amendment.
26. The directive scan (`src/compiler/ts/directive-scan.ts`) reads the directive from tokens, before `initCompiler()` (Deviation 16). A differential test generates 30,000 variants, keeps the 7,000 with no syntax error, and compares the scan with the parse. They agree on each. In a file with a syntax error the scan can still differ from the error recovery of the parse. `compile()` reports the syntax error either way. The share of such files that differ (about 8%) is unverified. Disposition: open.
27. The language service keeps at most 4 live snapshots (`LIVE_SNAPSHOT_LIMIT` in `src/language-service/session/language-session.ts`): the ambient base and 3 sessions. The first implementation kept 16. A `FinalizationRegistry` retires the snapshot of a session that the host dropped. Cost: a host with more than 3 services in use rebuilds the snapshot of the least recently used one. The memory figures are in "Measured costs". Disposition: made part of the approved text by this amendment.
28. `tshc init` and `withFileSystemApi` under Bun open a second instance of the reactor's module, with a transport of their own over the file system callbacks (rule 10 of "Bun and the transport"). With no reactor running, they start the shared reactor from disk to get the module. The cost of the second instance is not measured (`TBD`). Disposition: made part of the approved text by this amendment.
29. Rule 13.4 and Rule 13.9 name the setup that this migration removes. Rule 13.4 says "TypeScript 5 or 6 unit shards". After the migration it says "unit shards", and the job `consumer types (TypeScript 5.9.3, 6.0.3)` (`consumer-types`, not required) replaces the legs. Rule 13.9 says "the `typescript` peer range narrows". The package has no such peer after Decision 5, so it says "the consumer-types version range narrows". The text of both rules changes on the implementation branch, in its own commit, with `doorstop review` of `RULE-1304` and `RULE-1309` and `doorstop clear` of `RULE-1309` after a reading. Disposition: made part of the approved text by this amendment. The edit of `docs/language-design.md` is open until it merges. Closing record of 2026-12-22: the edit of `docs/language-design.md` merged with #2821. Disposition: closed.
30. The consumer job. "CI" said that one new job runs `scripts/consumer-gate.ts` on TypeScript 5.9.3, 6.0.3 and 7.1.2. The job `consumer-types` runs it on 5.9.3 and 6.0.3. `bun run build` runs it on 7.1.2 (`package.json`, the `build` script). Disposition: made part of the approved text by this amendment. Third amendment of 2026-12-22: the lowest supported consumer TypeScript is 5.7. In the case of the published declarations (`scripts/consumer-gate/published.ts`), 5.7.3 and 5.8.3 give 0 errors. 5.6.3 gives 3 TS2315 errors on `Float32Array<ArrayBuffer>` in `resident.d.ts` (the orchestrating session's measurement on the implementation branch; not repeated by this record). TypeNN's own repository must depend on `typescript` exactly `7.1.2` at its next pin. Until then the job of `.github/workflows/downstream.yml` installs `typescript@7.1.2` at TypeNN's root and does not edit TypeNN's `lib`. Disposition: made part of the approved text by this amendment.
31. The review program q16 of change 0162 (D11): `const h = id(o).m; o.k = 10.; h(1.)` is refused with `TS8099`. The notes of the orchestrating session list it for this record. Its relation to this migration is unverified: D11 records it on `main` already. Disposition: open, to check.
32. The parity corpus of `src/language-service/parity-corpus/` holds the answers of the 5.6.3 service, captured from `main`. It is captured again from `main` after the last family of change 0201 batch 3. Branch `claude/ts71-gate2` does this work. Disposition: open. Closing record of 2026-12-22: the body of #2821 records the new capture from `main` at `cf31201d2` as done. Disposition: closed.
33. Memory of a test worker. A worker that runs many compiler test files holds more memory on 7.1. The figures are in "Measured costs". Cause: the wasm memory of the reactor never shrinks. It is the high-water mark of the Go heap, not a leak. Also, Bun's collector waits longer, because `heapStats` `extraMemorySize` counts the wasm memory twice. Mitigation done: `scripts/run-tests.ts` gives each worker at most 100 files (`FILES_PER_WORKER`). Second amendment of 2026-12-22: two causes in the host are ruled out. (a) One long-lived language service does not grow with edits. In a run of 3000 edits on Node, the child process went from 44.9 to 49.5 MB RSS, almost all of it by edit 100, and by less than 0.5 MB for each 1000 edits after that. The Go heap of that child went from 9.88 to 9.38 MB (the orchestrating session's reading of the heap profiles; not repeated by this record). (b) Language services that the host drops were fixed by Deviation 27, and "Measured costs" gives the figures before and after. A second run of that case before the fix gave 98.5 MB of wasm memory at 5000 services, where the table gives 100.5 MB. So the growth of a test worker comes from the compiles of its test files, not from the language service. Disposition: open. Next action:
    1. Restart the reactor between test files, or run the heaviest programs in a child process.
    2. Measure the peak RSS of one worker again.
    3. Record the result in this item.

The items below are the second amendment of 2026-12-22. The texts are checked against the implementation branch at `1407d4a53`. The programs ran on `main` at `cf31201d2` (Bun 1.4.4) and on the branch at `b5d6d9eb9` (Bun 1.5.0), through `compile()` and `createTypeshadeLanguageService`.

34. A held choice whose later member writes its object parameter. Example:

    ```ts
    "use typeshade";
    class C { x: f32 = 0.; }
    let total: f32 = 0.;
    function wV(c: C): void { c.x += 1.; }
    function kV(c: C): void { total += c.x; }
    @fragment export function fs(uv: location<0, vec2>): vec4 {
      const cs: array<C, 2> = [new C(), new C()];
      const ii = i32(uv.x * 2.);
      const h: (c: C) => void = ii > 0 ? kV : wV;
      cs.forEach(h);
      return vec4(total, 0., 0., 1.);
    }
    ```

    Before (`main`): `compile()` gives no diagnostic. The WGSL has empty bodies for `fs_f` and `array_forEach_fs_f`, and `fs` calls neither, so the write of `wV` and the read of `kV` are lost. `main` reads the diagnostics of the first member of the choice in sorted order only. With the same choice, `map` gives TS8003 ("The function "cs.map" is handed returns nothing, …"), and `reduce`, `some`, `every` and `findIndex` give TS8015 with `SD0020` (`all-paths-return`). After (the branch): all six methods give `TS8073: "wV" writes its parameter "c", the caller's object (c: C), and "callback_arg_0" is a parameter that holds a copy of its caller's value, which this function cannot hand on as a place. Copy it into a let.` (`callback_arg_1` for `reduce`). `main` gives the same TS8073 when the writing member sorts first. The tests of `src/compiler/ts/function-values/held-callback.test.ts` pin both halves with `bothRefuse` (commits `b902be1cc` and `1407d4a53`). This is a refusal beyond parity. It follows the existing TS8073 rule (OD-14, change 2). An issue for the acceptance on `main` is to be filed by the orchestrating session: "A held choice whose later member writes its object parameter compiles and loses the write". Disposition: made part of the approved text by this amendment.

35. Completion of a name that a builtin also has. Before (`main`): the completion item of a local or a parameter named like a builtin carried the builtin's `detail` and `documentation`, because `main` resolved the name at the scope of the file. Example: in `const ceil = uv.x * 2.; return vec4(cei, 0., 0., 1.);`, the item `ceil` had the detail `function ceil(x: vec2): vec2 (+1 overload)` and the documentation "Returns the smallest integer not less than `x`, componentwise over vectors. …". After (the branch): the item `ceil` has the label, the kind `variable` and the sort text only. The parity corpus has seven such labels: `ceil`, `determinant`, `distance`, `fill` and `sign` in `capsule-corp-namek-class`, and `distance` and `step` in `rt-renderer-class` (`src/language-service/parity-corpus/expected-differences.json`, commit `92a8a456e`). TypeScript 7.1 does not force this change. It is a fix of a defect of `main`. In 40 sources the detail of `random` spells the union of its parameter in another order: 5.6 ordered the members by the ids of the types that the program had made (`vec2 | f32 | vec3` where the program made `vec2` first), and the branch keeps the written order of the declaration (`f32 | vec2 | vec3`). The `random` order is from the commit message of `92a8a456e`, not run by this record. Disposition: made part of the approved text by this amendment.
36. `resetModules` and the isolated group. Before: `CLAUDE.md` (A test leaves the worker as it found it) named only `mock.module` and `jest.mock` as calls that need `MOCKS`, and "Bun and the transport" had no rule for them. Six test files under `src/core/` call `vi.resetModules()`: `host-entry-program-install`, `fuse-planner-slot`, `ir/builder-invariants`, `ir/node-invariants`, `host-kernel-gap-gl-invariants` and `host-entry`. In a worker without isolation, a later file then loaded a second copy of `wasm-reactor.ts`: a test reset the reactor of one copy and `compile()` read the other, so `compile()` answered where the test expects TS8081. After (the branch, commit `8117f2365`): `MOCKS` lists the six files, `scripts/test-groups.test.ts` treats `resetModules` as it treats `mock.module`, and `CLAUDE.md` names `resetModules` in the same sentence. Each test still runs once (rule 6). Rule 11 of "Bun and the transport" records it. Disposition: made part of the approved text by this amendment.
37. The reporter of the test of the Node leg's shim. `scripts/node/bun-test.test.ts` reads the TAP lines `# pass 1` and `# fail 1` from `node --test`. Before: it named no reporter. Node 24 (`.node-version`, CI) then writes the spec reporter (`ℹ pass 1`), and 3 tests failed in the trial CI run 51009411723. After (commit `8f29af12c`): the test passes `--test-reporter=tap`. `scripts/run-tests.ts` already names its reporters. Disposition: closed.
38. Deviation 29, completed. Rule 13.4 on the branch names the job `consumer-types` in both sentences of the moves: a `Move: comments` range "needs no compile gate, user journeys, `consumer-types` job, render gate, …", and a `Move: pure` range "needs no `consumer-types` job, render gate or perf gate" (commits `3feeaac26` and `19af3a31b`). Before, both sentences said "TypeScript 5 or 6 unit shards". `.github/workflows/ci.yml` skips `consumer-types` for both kinds of move. Disposition: made part of the approved text by this amendment. The edit of `docs/language-design.md` is open until it merges, as Deviation 29 says. Closing record of 2026-12-22: the edit merged with #2821. Disposition: closed.
39. Hover of a field function with no written return type. Example: `class K { k: f32 = 2.; twice = (p: f32) => p * this.k; }`. Before (`main`): the hover on `twice` reads `(property) K.twice: (p: f32) => number`. After (the branch): it reads `(property) K.twice: (p: f32) => f32`. With a written return type both read `=> f32`. This is one case of Deviation 11. Disposition: made part of the approved text by this amendment.
40. The trial CI run. The manual run 51021710906 on `b5d6d9eb9`, on 2026-12-22, was green on all 12 jobs: `change scope`, `source and policy checks`, `typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)`, `user journeys (packed tarball, WebGPU)`, `render gate (WebGPU + pixel golden)`, `perf gate (instrument, SwiftShader)`, `consumer types (TypeScript 5.9.3, 6.0.3)` and the three `pinned TypeScript unit shards`. The commits after `b5d6d9eb9` (`19af3a31b`, `bf325f67c`, `1407d4a53`) did not run in it. Disposition: closed for `b5d6d9eb9`. The ready run of the implementation pull request is still owed. Closing record of 2026-12-22: the ready run is run 51055049936 on `91b0766d5` ("Configuration and validation record"). Disposition: closed.

The item below is the third amendment of 2026-12-22. It is checked against the implementation branch `claude/ts71-migration-final` at `461ef31f5` (pull request #2821).

41. The member `[dispose]` of `Buffer`. Before (`main`): `Buffer` had `extends Disposable` (`src/runtime/resource.ts`), but `Disposable` was the empty global interface of that file unless the host's `lib` declared it. The type of `Buffer` in `src/__api__/surface.md` had no `[dispose]` line, and `using` on a `Buffer` needed the lib `esnext.disposable`. After (the branch): the emitted declarations start with `/// <reference lib="esnext.disposable" preserve="true" />` (`src/compiler/ts/diagnostic.ts`), so `Disposable` is real in the program. Line 1713 of `src/__api__/surface.md` gives `Buffer` the member `[dispose]: () => void`. `using` on a `Buffer` type-checks without that lib in the host's `tsconfig`. The published declarations name the lib. The consumer case of `scripts/consumer-gate/published.ts` holds it: without the reference, a consumer on TypeScript 5.9.3 or 6.0.3 with `ES2022`, `skipLibCheck: false` and no `@types/node` gets 15 TS2550 errors. The runtime is unchanged: it already has `[Symbol.dispose]()` (change 0138, Amendment A5, D4). Only the baked surface shows the member. The front matter declares the export `Buffer`. Disposition: made part of the approved text by this amendment.

The items below are the closing record of 2026-12-22. They describe the merged code, `main` at `b54d73fa9`.

42. TS2550 in a consumer's type check. This item adds to Deviation 41 what that item does not say. Before (`main` before the migration): a consumer on TypeScript 5.9.3 with `ES2022`, `skipLibCheck: false` and no `@types/node` got 0 errors (the orchestrating session's measurement; not repeated by this record). Found on the implementation branch: the same consumer got the 15 TS2550 errors (`Symbol.dispose`) of Deviation 41, on the entries `typeshade`, `typeshade/compiler`, `typeshade/language-service` and `typeshade/examples`. Cause: published declarations import `typescript/ast` or `typescript/sync`, and the declarations of TypeScript 7.1.2 use `Symbol.dispose`. On `b54d73fa9`, the entry `typeshade` reaches 13 such declaration files, and only these four entries reach any. Fix: the lib reference of Deviation 41 (commit `f4d719fdb` of the detailed history). The consumer case of `scripts/consumer-gate/published.ts` holds it on 5.9.3, 6.0.3 and 7.1.2. Disposition: closed. The cause itself stays: an issue "the public declarations should not reach TypeScript's types" is to be filed.
43. `isUseTypeshadeDirective` is still exported. Approved: "What it touches" and Deviation 4 say that the export goes, and the front matter lists it under `exports-removed`. Delivered: `src/index.ts` still exports it with a new signature, `(text: string, span: TextSpan) => boolean` in place of `(node: Node) => boolean`. So it takes no TypeScript type, and Decision 8 holds. `docs/typescript-7-port-guide.md` says that it is removed, and `CHANGELOG.md` names it as an export. `scripts/changes.ts` reported the removal as still to do on #2821. The front matter is not stale, so it stays as approved. Disposition: closed by #2849 (head `d27593aa3`), which removes the function and its two re-exports and bakes the surface. Merge order: #2849 first, then #2846, which carries this record. Until #2849 merges, `main` still exports the name. A script compared the front matter with `src/__api__/surface.md` on 2026-12-22. On `main` at `b3b6cbfa1`, `isUseTypeshadeDirective` is the only name of `exports-removed`, and it is still public. On `d27593aa3` it is gone. The front matter has no `exports-renamed` field, and each of the 119 names under `exports` is public on both. The report of `scripts/changes.ts` on #2821 also names the export `compileTsSource`. Nothing is owed there: its options and result types changed as declared, and its own signature line did not.
44. The downstream search. The front matter and finding 8 of the first review say that the search for a `ts.SourceFile` passed to the public API is owed before the implementation merges. The body of #2821 lists it as an open item, and #2821 merged without it. Two searches ran on 2026-12-22, and they cover different things.
    - Callers of `isUseTypeshadeDirective`. The orchestrating session ran GitHub code search over `org:typeshade` at 21:58 KST. The only hit outside this repository is a generated API page, `apps/typeshade/content/api/ko/isusetypeshadedirective.json` of `typeshade/web`. No code calls the function. This part is closed.
    - A `ts.SourceFile` passed to the public API. The first search does not look for it. A later search by name, by the agent that wrote this item, finds files of `typeshade/web` under `apps/typeshade` that hold a changed name. `src/scripts/playground-host-service.ts` holds `positionAt`, `offsetAt` and `SourceFile`. `src/scripts/live-shader.ts` holds `offsetAt`. `scripts/compiler-authoring.test.ts` holds `positionAt`. `src/lib/concepts-emit.ts`, `src/lib/pipeline-samples.ts`, `src/lib/target-mapping.ts`, `src/lib/typescript-lowering.ts` and `scripts/check-page-samples.ts` hold `compileTsSource`. Nobody has read these files for this record, so whether one passes a `ts.SourceFile` is not known. No hit is in `vscode-typeshade`, but a search of that repository for the word `typeshade` gives no hit either. So the search does not reach it.
    - Limit of both: code search covers the default branches that the access of the session grants. A repository outside that access gives no hit and no error.
    - Third reading, 2026-12-22, read-only: `typeshade/web` at `9ba9bacebb56a34d8591202a4b6c7415e28c6923` and `typeshade/vscode-typeshade` at `2058a4cc9c0aba88a557f77277c90296b69e739c`, against the compiler at `b54d73fa9`. It found no `ts.SourceFile` or `ts.Node` that goes to, or comes from, a typeshade function in the tracked text files of the two repositories. It found the uses in "Downstream uses at the next pin". So this reading supersedes "Nobody has read these files" above. Nothing changed in either repository.
    - Disposition: closed. The 32 rows below are owed downstream at the next pin. This does not mean that they are done. Remaining item: the submodules `sources/typenn`, `sources/typecv` and `sources/typeaudio` of `typeshade/web` are not read, because they were not checked out and the access of the session did not cover them.

#### Downstream uses at the next pin (Deviation 44)

Each row gives the evidence, whether the use breaks at the next pin, the place, the use and the fix. **[ran]** means run in a scratch copy with `b54d73fa9`. **[read]** means read from both sources and not run. **[no mark]** means that the reading gave the row no mark, so do not treat it as run.

Pins that the reading saw:

- `typeshade/web`, `apps/typeshade`: submodule `vendor/shader-dsl` at `809cff689`, TypeScript 5.9.3.
- `typeshade/web`, `apps/typeaudio`: tarball of `415b276a7`, TypeScript 5.6.3. It must equal the pin of `sources/typeaudio`.
- `typeshade/web`, `apps/typenn` and `apps/typecv`: submodules `sources/typenn` at `7ffc9fcb8` and `sources/typecv` at `7fdd13d77`, TypeScript 5.9.3.
- `typeshade/vscode-typeshade`: submodule `vendor/typeshade` at `7f4317a9f`. TypeScript 5.6.3 at the root, `>=5.0.0 <6` in `@typeshade/mcp`, peer `>=5.6.0` in the tsserver plugin.

A daily `pin-compiler` workflow in each repository opens a pull request at compiler `main`.

`typeshade/web` at `9ba9baceb`:

- W1 [ran], breaks: yes. `apps/typeshade/package.json:77`: the vendored compiler resolves TypeScript 5.9.3 and fails on `typescript/ast/is`. Fix: give it `typescript@7.1.2`, keep 5.9.3 for the site.
- W2 [ran], breaks: yes. `apps/typeshade/astro.config.mjs:203`: `resolve.dedupe: ['typescript']` forces 5.9.3 and the Vite build fails. Fix: remove the dedupe and its comment.
- W3 [no mark], breaks: no while the site stays on 5.9.3, yes on 7.1.2. `apps/typeshade` `scripts/{astro-semicolons.ts:14, playground-host-types.mjs:14}`, `src/lib/{api.ts:13, builtin-table.ts:15, error-codes.ts:31, language-examples.ts:26, language-reference.ts:28, playground-examples.ts:18, typeplot-shaders.ts:14}`, `src/scripts/{playground-host-default.ts:25, playground-host-service.ts:16}`: classic API on the site's files. Fix: keep 5.9.3 for them.
- W4 [no mark], breaks: unverified. `apps/typeshade/scripts/playground-host-types.mjs:72-90`: 5.9.3 emits declarations from the vendored source. Fix: run the build; the kept declarations import only relative files.
- W5 [ran, simulated host with no `process`], breaks: yes. `apps/typeshade/src/scripts/playground-language-worker.ts:61,94`: TS8081 and no hover before init. Fix: `await initCompiler()` before the first query, and keep the message order.
- W6 [read], breaks: yes. `apps/typeshade/src/scripts/live-shader-compile.ts:77`: `compile()` on the main thread for an edited live example. Fix: init in `loadCompiler()`, or compile in a Worker (Decision 12).
- W7 [read, no deploy run], breaks: yes. `apps/typeshade/wrangler.jsonc:17`, `apps/typeaudio/wrangler.jsonc:14`: `tsc.wasm` (53,672,775 bytes) passes the Cloudflare static asset limit of 25 MiB. Fix: serve it from R2, or ship it gzipped and pass it to `initCompiler`.
- W8 [read], breaks: no. `apps/typeshade/public/_headers:12`, `apps/typeaudio/website/public/_headers:8`: the CSP has no `script-src`. Fix: none; a later `script-src` needs `'wasm-unsafe-eval'`.
- W9 [ran, Bun 1.4.4], breaks: yes. `apps/typeshade/package.json` scripts and tests under `bun`: `compile()` gives TS8081. Fix: add `@typescript/typescript-wasip1-wasm@7.1.2`; `astro build` on Node also needs the platform package.
- W10 [read], breaks: yes for the new build. `apps/typeshade/scripts/benchmark-compiler.ts:28`: one `node_modules` serves old and new builds. Fix: choose the TypeScript for each revision.
- W11 [read], breaks: yes. `apps/typeshade/src/lib/api.ts:218,48-73`: `USE_TYPESHADE` moved to a file with no category. Fix: add the category, and add `src/wasm.ts` as an entry point.
- W12 [read], breaks: yes (`check:api-ko`). `apps/typeshade/content/api/ko/{compiletssourceoptions.json:8, compiletssourceresult.json, findusetypeshadedirective.json:5, hasusetypeshadedirective.json:5, istypeshadesource.json, isusetypeshadedirective.json}`: stale Korean text. Fix: translate, delete the last page after #2849, add `initcompiler.json`.
- W13 [no mark], breaks: no, the text becomes false. `apps/typeshade/src/i18n/en.ts:2469`, `ko.ts:2389`, `src/lib/examples.ts:249`, `playground.ts:186`: peer dependency and worker size. Fix: say the direct 7.1.2 dependency and `initCompiler` in a browser.
- W14 [no mark], breaks: no. `apps/typeshade` `check-page-samples.ts:95`, `concepts-emit.ts:10,51`, `pipeline-samples.ts:54`, `target-mapping.ts:73`, `typescript-lowering.ts:196`: `compileTsSource`, no caller passes `sourceFile`. Fix: none beyond W1 and W9.
- W15 [no mark], breaks: no for the shape. `apps/typeshade/astro.config.mjs:21`, `apps/typeaudio` `website/vite.config.ts:2`, `vitest.config.ts:2`: the `typeshade()` plugin. Fix: none; W1 and W9 apply.
- W16 [read; the Bun behaviour ran in W9], breaks: yes. `apps/typeaudio/package.json:12-15`, `website/audio-cpu-plugin.ts:5`: compile, plugin and `tshc` under Bun. Fix: add the wasm package 7.1.2 as a devDependency.
- W17 [read], breaks: yes. `apps/typeaudio/website/editor/code/language/TypeShadeSession.ts:15`, `language.worker.ts:4`: language service in a Worker. Fix: `await initCompiler(...)` before `session.query`.
- W18 [read for the classic use; `tsc` 5.6.3 unverified], breaks: no. `apps/typeaudio/package.json:31`, `scripts/prepare.mjs:25`, `website/audio-cpu-plugin.ts:6`, `scripts/editor-architecture.mjs:1`: classic TypeScript 5.6.3 beside typeshade. Fix: keep 5.6.3, move the pin with `sources/typeaudio`.
- W19 [no mark], breaks: unverified. `apps/typenn`, `apps/typecv`: the site code imports no typeshade API, `prepare-source.mjs` builds `sources/*`. Fix: search `typenn` and `typecv`.

`typeshade/vscode-typeshade` at `2058a4cc9`:

- V1 [ran], breaks: yes. `package.json:40`, `scripts/build.mjs:52-57`: the submodule resolves TypeScript 5.6.3 and `npm run build` fails. Fix: install 7.1.2 for the submodule, keep 5.6.3 at the root.
- V2 [ran], breaks: yes. `scripts/build.mjs:134-150`: `SHADE_DTS` is read through the root `require`. Fix: drop the external there, or start the `require` from the submodule.
- V3 [ran on equivalent bundles], breaks: yes. `scripts/build.mjs:118,196`, `scripts/package-extension.mjs`: inlined TypeScript gives TS8081. Fix (design decision): ship `typescript` 7.1.2 and its platform package as external, or ship `tsc.wasm` and call `initCompiler`.
- V4 [read; the no-`process` host ran in W5], breaks: yes. `packages/tsserver-plugin/src/web.ts:25`, `decorate.ts:130`, `build.mjs:177-190`: TS8081 until init in the web worker. Fix: init from the factory and refresh diagnostics; the wasm location and CSP are unverified.
- V5 [ran], breaks: yes (type check only). `packages/vscode-typeshade/src/extension.ts:66`, `src/model.ts:103`: `isTypeshadeSource(text, uri)`. Fix: remove the second argument.
- V6 [ran, `tsc`], breaks: no. `packages/vscode-typeshade/src/model.ts:257`: `compileTsSource`. Fix: none.
- V7 [ran, `tsc`], breaks: no. `tsserver-plugin` `decorate.ts:130`, `vscode-typeshade` `model.ts:136`, `mcp-server` `documents.ts:56`: `createTypeshadeLanguageService` host options. Fix: none.
- V8 [ran, `tsc`], breaks: no. `packages/tsserver-plugin/src/directive.ts:34,55,77`, `compiler.ts:16`: own directive check, imports `USE_TYPESHADE`. Fix: none in code; correct the stale comment and `docs/design.md:277`.
- V9 [ran on an equivalent bundle], breaks: yes. `packages/mcp-server/package.json:41`, `build.mjs:270`, `src/documents.ts:17`, `tools.ts:13`, `vocabulary.ts:16`: one TypeScript serves the classic API and the compiler. Fix: depend on 7.1.2, alias 5.6.3 for the classic uses or drop them.
- V10 [no mark], breaks: no. `packages/tsserver-plugin/package.json:24`: peer `>=5.6.0` admits 7.x, which has no tsserver. Fix: `>=5.6.0 <7`.
- V11 [read], breaks: no. `packages/vscode-typeshade/src/html.ts:41,81`: the webview CSP has no `wasm-unsafe-eval`, and it runs only `typeshade/runtime`. Fix: none.
- V12 [no mark], breaks: unverified. `package.json` `engines.vscode` `^1.90.0`: a host with no `process.getBuiltinModule` counts as a browser. Fix: check the minimum VS Code version, raise the engine if needed.
- V13 [no mark], breaks: no, the text becomes false. `docs/design.md` (section 2, lines 245, 477, 798), `docs/agents.md:58`, header of `scripts/build.mjs`: prose on the inlined 5.6.3. Fix: update with the pin.

Not change 0198, but it breaks at the same pin: `createRuntime`, `Runtime` and `RuntimeOptions` left `typeshade/runtime` (change 0174, commit `0d1e164f4`). Users: `typeshade/web` `src/lib/compute-runner.ts:12,59`, `src/lib/render-runtime.ts:2,21,44`, `scripts/regression-catalog.ts:140,142`; `vscode-typeshade` `src/webview/canvas.ts:20,22,285` ([ran]: TS2305).

Not read or not run:

- The submodules `sources/typenn`, `sources/typecv` and `sources/typeaudio`. The esbuild `external: ["typescript"]` of TypeNN is there, so it is unverified.
- `radiance`, `@typeshade/prettier-plugin` and `typeplot` v0.2.1.
- Most site pages, `apps/typeshade/.claude`, `public/benchmarks/artifacts`, `docs/measurements` of `vscode-typeshade` and the translations: searched by pattern, not read.
- `pnpm install`, a full `astro build`, `check:api`, `check:api-ko`, the typeaudio build, and the `vscode-typeshade` tests, electron suite and web suite: not run at the new pin. No real browser was opened, and nothing was deployed.
- Other compiler changes between the old pins and `b54d73fa9`: only import paths and imported names were compared, and for `apps/typeaudio` not even those against its own pin.
- Compiler commits after `b54d73fa9`: their diffs were not read.

### Open issues found during the implementation

These issues are not caused by this change. This record does not fix them. Each one goes to an issue of its own.

1. `lowerVoidArrowBody` drops the side effects of a local `const v = (): void => a.b() * 2.`. The bug is on `main` too.
2. Deep nesting has two separate defects (issue #2856, measured on 2026-12-22 at `b54d73fa9`, the configuration of Deviation 17).
   - A source that is too deep can give a raw `RangeError` on both transports. Deviation 17 gives the limits. Nested parentheses are not slow: 150 of them compile in about 0.1 s on Node with the native transport.
   - The time of a right-nested binary expression, such as `(a + (a + (a + 1.)))`, grows very fast with the depth. The table gives the time of one `compile()`, with a limit of 10 minutes for each run.

   | Host and transport                | 20    | 24     | 50          | 100         | 150         |
   | --------------------------------- | ----- | ------ | ----------- | ----------- | ----------- |
   | Node, native                      | 1.2 s | 16.6 s | over 10 min | over 10 min | over 10 min |
   | Node, wasm (`initCompiler(wasm)`) | 1.1 s | 16.8 s | over 10 min | over 10 min | over 10 min |
   | Bun, wasm                         | 1.0 s | 7.6 s  | over 10 min | over 10 min | over 10 min |
   - This growth is older than this change: `dd899d7ea` is as slow (measured by the orchestrating session). Its cause is `emitExpr` in `src/core/emit.ts`. The fix is a separate pull request of the orchestrating session.

3. Go to definition on `main` gives no location on the name of an interface, a type alias or a type parameter. The branch keeps that on purpose.
4. Some sentences of `README.md` may be stale: the `node10` fallback, the counts of TS2454 errors measured on 5.x, and the load of the tsserver plugin by `editor:plugin`. Unverified.

## What it owes downstream

- `typeshade.github.io`. The Playground calls the init and loads the wasm build. A production page compiles at build time. The uses at the next pin are rows W1 to W19 of "Downstream uses at the next pin" (Deviation 44). The site regenerates its API pages at its next pin: the page `isusetypeshadedirective.json` goes. Expected work.
- `vscode-typeshade`. The pin and a check of each editor feature. Expected work. Rows V1 to V13 give the uses that the reading of 2026-12-22 found.
- `radiance`. The dependency on `typescript@7.1.2`. Expected work. Not read.
- `typenn` and `typecv`. They install a tarball whose dependencies change. Expected work. Their sources are not read (Deviation 44).
- `typeaudio`. Nothing until its first pin. Amendment of 2026-12-22: `apps/typeaudio` of `typeshade/web` pins a tarball of `415b276a7` (rows W16 to W18). Its `sources/typeaudio` submodule is not read.

Each repository records proposal `0198` in its `compiler-changes.md` when it pins a compiler that carries it (`scripts/downstream-impact.ts`). No downstream change is recorded. Each obligation stays pending after the merge of #2821.
