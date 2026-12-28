# Port a branch to the TypeScript 7.1 front end

This guide is for the author of a branch written against the classic front end: `import ts from
'typescript'`, `ts.Program`, `ts.TypeChecker`, `ts.LanguageService`, `ts.*` nodes and Vitest. Change
0198 (`changes/0198-typescript-7.md`) is the record. Where this guide and the record differ, the
record holds.

Baseline of this guide: branch `claude/ts71-migration-impl` at `1407d4a53`, `typescript@7.1.2`,
Bun 1.5.0 (`.bun-version`), 2026-12-22. Every identifier, path and command below exists at that
commit.

## 1. What changed

The compiler, the language service and the repository tools no longer use the classic TypeScript
API. Each file imports named names from the 7.1 subpaths: `typescript/ast`, `typescript/ast/is`,
`typescript/ast/utils`, `typescript/ast/scanner`, `typescript/sync`, `typescript/fs` and
`typescript/wasm`. The parser and the checker run in another process (native, on Node) or in a wasm
reactor (on Bun and in a browser). Each request crosses that transport. One shared `API` object
serves the whole process: `withSharedApi` (`src/compiler/ts/program/session.ts`) owns it. A
program lives in a snapshot, and its checker dies when the snapshot is disposed. The language
service is rebuilt on the 7.1 `Checker` in directories by feature. The public exports take source
text and a file name, not a `SourceFile` (Decision 8). Tests import from `bun:test`.

## 2. Changed API calls

| Old (classic API)                                                                     | New (7.1, as used on the branch)                                                                                                                                                                                |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `import ts from 'typescript'`, `ts.Node`, `ts.SyntaxKind`                             | `import type { Node } from 'typescript/ast'`; `import { SyntaxKind } from 'typescript/ast'`. A namespace, default or root import fails `src/typescript-import-policy.test.ts`.                                  |
| `ts.isIdentifier(n)` and every other guard                                            | `import { isIdentifier } from 'typescript/ast/is'`.                                                                                                                                                             |
| `ts.isParameter(n)`                                                                   | `isParameterDeclaration(n)` from `typescript/ast/is`.                                                                                                                                                           |
| `ts.isClassLike(n)`                                                                   | `isClassLikeDeclaration(n)` from `typescript/ast/is`.                                                                                                                                                           |
| `ts.isPropertySignature(n)`, `ts.isMethodSignature(n)`                                | `isPropertySignatureDeclaration(n)`, `isMethodSignatureDeclaration(n)` from `typescript/ast/is`.                                                                                                                |
| `ts.forEachChild(node, cb)`                                                           | `node.forEachChild(cb)`.                                                                                                                                                                                        |
| `ts.getNameOfDeclaration(d)`                                                          | `getNameOfDeclaration(d)` from `typescript/ast/utils`. It gives `undefined` for a constructor, a static block and `;`.                                                                                          |
| `ts.getCombinedModifierFlags(d)`                                                      | `getCombinedModifierFlags(d)` from `typescript/ast/utils`.                                                                                                                                                      |
| `ts.createScanner(...)`                                                               | `createScanner` from `typescript/ast/scanner`.                                                                                                                                                                  |
| `ts.ScriptTarget`, `ts.NodeFlags`                                                     | From `typescript/ast`.                                                                                                                                                                                          |
| `ts.ModuleKind`, `ts.SymbolFlags`, `ts.TypeFlags`, `ts.TypeFormatFlags`               | From `typescript/sync`.                                                                                                                                                                                         |
| `ts.createSourceFile(name, text, ...)` for a parse                                    | `parseSourceFile(fileName, text, scriptKind?)` (`src/compiler/ts/program/source-file.ts`). It gives a tree with no checker.                                                                                     |
| `ts.createProgram(...)`, `program.getTypeChecker()`                                   | `withOpenProject(request, (project, api) => ...)` (`src/compiler/ts/program/open-project.ts`), or `withInMemoryProject(files, options, use)`. Read `project.program` and `project.checker` inside the callback. |
| A program for one compiled text                                                       | `withSourceUnit(fileName, text, (unit) => ...)` (`src/compiler/ts/program/compile-unit.ts`): `unit.sourceFile`, `unit.syntaxErrors`, `unit.project`.                                                            |
| `ts.createLanguageService(host)`, `TypeshadeHost` (`host.ts`, gone)                   | `LanguageSession` (`src/language-service/session/language-session.ts`) and `request(session, (view) => ...)` (`src/language-service/session/request.ts`). `view` is a `ProgramView`.                            |
| `new API()` anywhere                                                                  | Never. Call `withSharedApi(use)` or `openOnSharedApi(opening)` (`src/compiler/ts/program/session.ts`).                                                                                                          |
| `ts.factory.create*(...)` with `ts.setTextRange` or a write of `pos`, `end`, `parent` | Not allowed. Pass the parts, or build a reading record (`src/compiler/ts/function-values/made-function.ts`). `src/compiler/ts/synthesized-trees-policy.test.ts` fails the factory imports.                      |
| `member.questionToken` on a property or method (declaration or signature)             | `member.postfixToken`, a `QuestionToken` or an `ExclamationToken`. Use `optionalMarkOf(member)` (`src/compiler/ts/structs/optional-mark.ts`). A `ParameterDeclaration` keeps `questionToken`.                   |
| `member.name` on a union such as `ClassElement` or `TypeElement`                      | Narrow with the per-kind guard first, or call `getNameOfDeclaration(member)`. `ClassElement` and `TypeElement` carry no `name`.                                                                                 |
| `clause.types[i].expression` of a heritage clause                                     | `heritageTarget(element)` (`src/compiler/ts/syntax/heritage-target.ts`). An `implements` or an interface `extends` element is a `TypeReferenceNode`, so it has `typeName`, not `expression`.                    |
| `ts.isFunctionLike(n)` and then `n.parameters`                                        | `isCodeSignature(n)` (`src/compiler/ts/syntax/code-signature.ts`). The 7.1 `isFunctionLike` includes `JSDocSignature`.                                                                                          |
| `'body' in node`, `'name' in node` as a kind test                                     | A guard from `typescript/ast/is`. On 7.1 every node has every field as a getter, so `'x' in node` is always `true`.                                                                                             |
| `ts.getDecorators(param)`                                                             | `param.modifiers?.filter(isDecorator)`. A decorator on a parameter of an arrow function is not parsed: no `Decorator` node exists there.                                                                        |
| `symbol.declarations[i]` as a `Node`                                                  | A `NodeHandle`. Call `handle.resolve(view.project)` to read the node. `handle.kind` and `handle.path` need no round trip.                                                                                       |
| `symbol.exports`                                                                      | `symbol.getExports()`.                                                                                                                                                                                          |
| `checker.getSymbolAtLocation(node)` in a loop                                         | `checker.getSymbolAtLocation(nodes)` with an array, or `api.batch(...)` of the `.gen` forms. One batched call replaces many round trips (`src/compiler/ts/link/link-symbols.ts`).                               |
| `checker.typeToString(type)` for hover text                                           | `typeText(view, type, at)` (`src/language-service/quick-info/display-text.ts`). Give the enclosing node `at`. 7.1 `typeToString` cuts long text and quotes a string literal with single quotes.                 |
| `ts.createPrinter().printNode(...)`                                                   | `api.printer.printNode(node)` on the shared `API`.                                                                                                                                                              |
| Display parts of quick info, documentation of a signature                             | Not in 7.1. Read the `JSDoc` nodes with `getJSDocCommentsAndTags` from `typescript/ast` (`src/language-service/hover/tags-of.ts`).                                                                              |
| Compiler options as strings (`target: 'es2022'`)                                      | `RawCompilerOptions` takes enum numbers: `ScriptTarget.ES2022`, `ModuleKind.ESNext`.                                                                                                                            |
| `findUseTypeshadeDirective(sourceFile)`, `hasUseTypeshadeDirective(sourceFile)`       | `findUseTypeshadeDirective(text)`, `hasUseTypeshadeDirective(text)` (`src/compiler/ts/directive.ts`). `isUseTypeshadeDirective` is removed: compare with the span of `findUseTypeshadeDirective(text)`.         |
| `positionAt(sourceFile, offset)`                                                      | `positionAt(text, offset)` (`src/language-service/positions.ts`). `offsetAt`, `rangeForSpan` and `spanForRange` take text too.                                                                                  |
| `compileTsSource(text, { sourceFile })`                                               | `compileTsSource(text, { fileName })`. `CompileTsSourceOptions` has no `sourceFile`.                                                                                                                            |

## 3. Moved and split files

Source: `git diff --name-status --find-renames origin/main...HEAD -- src` at `1407d4a53`, with
`origin/main` at `8016759e0`. It gives 449 added, 680 modified, 10 deleted and 3 renamed files. Git found few renames, because most
modules were rewritten. The table pairs each deleted file with its successor by its exports.

| Old path                                                                                                          | New path                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/language-service/host.ts` <!-- doc-refs: skip — deleted by change 0198 -->                                   | `src/language-service/session/language-session.ts` (`LanguageSession`)                                                                     |
| `src/language-service/host.ts` (`AMBIENT_LIB_URI`) <!-- doc-refs: skip — deleted by change 0198 -->               | `src/language-service/session/program-paths.ts` (`AMBIENT_LIB_URI`, `AMBIENT_PROGRAM_PATH`)                                                |
| `src/language-service/host.ts` (`typeshadeCompilerOptions`) <!-- doc-refs: skip — deleted by change 0198 -->      | `src/language-service/session/compiler-options.ts` (`TYPESHADE_COMPILER_OPTIONS`)                                                          |
| `src/language-service/host.test.ts` <!-- doc-refs: skip — renamed by change 0198 -->                              | `src/language-service/import-resolution.test.ts`                                                                                           |
| `src/language-service/hover.ts` <!-- doc-refs: skip — deleted by change 0198 -->                                  | `src/language-service/hover/hover-at.ts` (`getHover`)                                                                                      |
| `src/language-service/completions.ts` <!-- doc-refs: skip — deleted by change 0198 -->                            | `src/language-service/completions/typescript-completions.ts` (`getCompletions`)                                                            |
| `src/language-service/completions.ts` (TypeShade items) <!-- doc-refs: skip — deleted by change 0198 -->          | `src/language-service/completions/typeshade-items.ts`                                                                                      |
| `src/language-service/definition.ts` <!-- doc-refs: skip — deleted by change 0198 -->                             | `src/language-service/definition/definition.ts` (`getDefinition`)                                                                          |
| `src/language-service/navigation.ts` (`getReferences`) <!-- doc-refs: skip — deleted by change 0198 -->           | `src/language-service/references/references.ts`                                                                                            |
| `src/language-service/navigation.ts` (`prepareRename`, `rename`) <!-- doc-refs: skip — deleted by change 0198 --> | `src/language-service/rename/rename.ts`                                                                                                    |
| `src/language-service/navigation.ts` (`getDocumentSymbols`) <!-- doc-refs: skip — deleted by change 0198 -->      | `src/language-service/navigation/document-symbols.ts`                                                                                      |
| `src/language-service/navigation.ts` (`stageOf`) <!-- doc-refs: skip — deleted by change 0198 -->                 | `src/language-service/navigation/entry-stage.ts`                                                                                           |
| `src/language-service/signature.ts` <!-- doc-refs: skip — deleted by change 0198 -->                              | `src/language-service/signature-help/signature-help.ts` (`getSignatureHelp`)                                                               |
| `src/language-service/signature/builtin-help.ts` <!-- doc-refs: skip — renamed by change 0198 -->                 | `src/language-service/signature-help/builtin-help.ts`                                                                                      |
| `src/language-service/semantic-tokens.ts` <!-- doc-refs: skip — deleted by change 0198 -->                        | `src/language-service/semantic-tokens/semantic-tokens.ts` (`getSemanticTokens`)                                                            |
| `src/language-service/semantic-tokens.test.ts` <!-- doc-refs: skip — renamed by change 0198 -->                   | `src/language-service/semantic-tokens/semantic-tokens.test.ts`                                                                             |
| Quick info through `ts.LanguageService`                                                                           | `src/language-service/quick-info/quick-info.ts` (`quickInfoAt`), `src/language-service/quick-info/display-text.ts`                         |
| Diagnostics through `ts.LanguageService`                                                                          | `src/language-service/diagnostics/typescript-diagnostics.ts`, `src/language-service/diagnostics/document-diagnostics.ts`                   |
| `src/core/testing/tsc-diagnostics.ts` <!-- doc-refs: skip — deleted by change 0198 -->                            | `src/testing/tsc-diagnostics.ts`                                                                                                           |
| `src/compiler/ts/function-values/made-arrow.ts` <!-- doc-refs: skip — deleted by change 0198 -->                  | `src/compiler/ts/function-values/made-function.ts` (a description, not a factory node)                                                     |
| `src/compiler/ts/link.ts` (1123 lines on `main`)                                                                  | `src/compiler/ts/link.ts` (150 lines, the orchestration)                                                                                   |
| `src/compiler/ts/link.ts`, import discovery                                                                       | `src/compiler/ts/link/discovery.ts`                                                                                                        |
| `src/compiler/ts/link.ts`, the symbol table                                                                       | `src/compiler/ts/link/link-symbols.ts` (batched)                                                                                           |
| `src/compiler/ts/link.ts`, the program over linked files                                                          | `src/compiler/ts/link/link-project.ts`, `src/compiler/ts/link/link-options.ts`, `src/compiler/ts/link/virtual-files.ts`                    |
| `src/compiler/ts/link.ts`, units, exports and renames                                                             | `src/compiler/ts/link/units.ts`, `src/compiler/ts/link/entry-exports.ts`, `src/compiler/ts/link/rename-edits.ts`                           |
| `src/compiler/ts/source-file.ts` (799 lines on `main`)                                                            | `src/compiler/ts/source-file.ts` (451 lines)                                                                                               |
| `src/compiler/ts/source-file.ts`, the linked compile                                                              | `src/compiler/ts/source-file/compile-linked.ts`                                                                                            |
| State of one run keyed by a tree                                                                                  | `src/compiler/ts/source-file/run-state.ts`, `src/compiler/ts/source-file/begin-run.ts`                                                     |
| `src/compiler/ts/source-file.ts`, host names of a result                                                          | `src/compiler/ts/source-file/give-host-names.ts`, `src/compiler/ts/program/program-name.ts`                                                |
| `ts.createSourceFile` calls                                                                                       | `src/compiler/ts/program/source-file.ts` (`parseSourceFile`)                                                                               |
| `ts.createProgram` calls                                                                                          | `src/compiler/ts/program/open-project.ts`, `src/compiler/ts/program/in-memory-program.ts`, `src/compiler/ts/program/configured-project.ts` |
| One program for one compiled text                                                                                 | `src/compiler/ts/program/compile-unit.ts` (`withSourceUnit`)                                                                               |
| The shared API and its recovery                                                                                   | `src/compiler/ts/program/session.ts`, `src/compiler/ts/program/transport-failure.ts` (`TypeScriptProcessLost`)                             |
| The transport                                                                                                     | `src/compiler/ts/program/open-api.ts`, `src/compiler/ts/program/compiler-host.ts`, `src/compiler/ts/program/wasm-reactor.ts`               |
| The wasm init                                                                                                     | `src/wasm.ts` (`initCompiler`), `src/compiler/ts/program/init-compiler.ts`                                                                 |
| Directive detection                                                                                               | `src/compiler/ts/directive.ts`, `src/compiler/ts/directive-scan.ts`, `src/compiler/ts/directive-statement.ts`                              |
| `.name` of a declaration union                                                                                    | `src/compiler/ts/syntax/declared-name.ts`                                                                                                  |
| Heritage targets                                                                                                  | `src/compiler/ts/syntax/heritage-target.ts`                                                                                                |
| `isFunctionLike` without JSDoc                                                                                    | `src/compiler/ts/syntax/code-signature.ts`                                                                                                 |
| The `?` of a member                                                                                               | `src/compiler/ts/structs/optional-mark.ts`                                                                                                 |
| Test helpers for a host program                                                                                   | `src/testing/host-editor.ts`, `src/testing/ambient-program.ts`, `src/testing/diagnostic-lines.ts`, `src/testing/typescript-api-handles.ts` |

The rest, summarised by directory (added files that are not tests):

- `src/language-service/session/`: 18 files. The snapshot chain, documents, imports and the request scope.
- `src/language-service/quick-info/`: 17 files. `src/language-service/semantic-tokens/`: 12.
- `src/language-service/completions/`, `definition/`, `signature-help/`, `hover/`, `references/`,
  `service/`: 4 to 8 files each.
- `src/language-service/parity-corpus/`: 17 files and 137 data files. They hold the 5.6.3 answers
  that the 7.1 service is compared with.
- `src/compiler/ts/program/`: 21 files. `src/compiler/ts/link/`: 19. `src/compiler/ts/source-file/`: 10.
- `src/compiler/ts/syntax/`, `lower/function/`, `lower/class-methods/` and others: 1 to 6 files each.

To read the full list, run the command at the top of this section.

## 4. Rules for new code and tests

### One SourceFile for equal text

- The 7.1 API client keeps one `SourceFile` object for each path, file name, script kind, parse
  options and content hash. Change 0198, Deviations, item 25, records this.
- Two snapshots that hold the same text under the same name get the same `SourceFile` and the same
  nodes. This happens while something holds the file: an open document of the editor, or an outer
  run.
- The editor's analysis is a compile of the same text. So the editor and `compile()` can share one
  tree.
- On TypeScript 5.6 each program parsed a new tree. A table keyed by a tree then started empty in
  each run. On 7.1 it does not.

### Where to keep the state of a run

- Keep a table keyed by a `SourceFile` or by a node in a run table of
  `src/compiler/ts/source-file/run-state.ts`:
  - `fileRunTable<V>()` gives a `WeakMap<SourceFile, V>`.
  - `nodeRunTable<K, V>()` gives a table keyed by a node, with `get`, `has` and `set`.
  - `nodeRunSet<K>()` gives a set of nodes, with `add` and `has`.
- `beginSourceRun(sourceFile, options)` (`src/compiler/ts/source-file/begin-run.ts`) empties every
  run table for that file when its next run begins. It also sets the projection marks and the
  exported constants of the run from `options`. Other files keep their tables, so a nested run on
  another file does not touch the outer run.
- `compileParsed` (`src/compiler/ts/source-file.ts`) calls `beginSourceRun` before the run and
  `endSourceRun(sourceFile, result)` after it.
- `lastRunOf(sourceFile)` gives the result of the latest run on a tree. The editor reads it
  (`src/language-service/service/document-analyses.ts`). It analyses a document again when another
  run used its tree last.
- Some tables have their own reset in each pass: `beginUseInference`, `openExpressionTable` and
  `resetAbstractConsts`, called from `compileOneSource` and `compileOnePass`
  (`src/compiler/ts/source-file.ts`), and `resetResultCopies`. Do not add a table to these resets.
  Make it a run table.
- `resetTags` (`src/compiler/ts/tagged/state.ts`) exists, and nothing calls it. Its tables are run
  tables.

### Never key run state by a tree without a run table

- Do not write `new WeakMap<SourceFile, ...>`, `new WeakMap<Node, ...>` or a module-level `Map` or
  `Set` of nodes for state that a run writes.
- A table is safe outside a run table only when its value is a function of the text or the shape
  alone, or when its key is not shared: an IR object, a diagnostic, a result, a checker.
- A memo can read more than the text. `src/compiler/ts/local-numeric-inference.ts` read the written annotations,
  and the editor's answer reached a later compile. Make a memo of the tree a run table.
- A table that a reader uses after the run (hover reads `abstractConstTableOf`, `resultCopiesAt`,
  `inferredReturnAt`) is safe only because the editor checks `lastRunOf`. A new reader of that kind
  checks it too.
- Do not expect node identity across snapshots. A changed text gives new nodes. An equal text can
  give the same nodes. Compare by position or by `NodeHandle`, not by object.

### Test the state of a run

Each new table keyed by a tree gets a case in `src/compiler/ts/source-file/begin-run.test.ts`, or a
test of the same shape beside its file.

1. Compile the same text twice under the same name. Expect the same diagnostics and the same emit.
2. Open the text in the editor (`createTypeshadeLanguageService`, `openDocument`).
3. Compile the same text while the document is open. Expect the result of a fresh compile.
4. Read the editor's diagnostics and hover again. Expect the answer of step 2.
5. Compile one text under two import contexts. Expect each context to give its own answer.
6. Close each document in a `finally`.

`src/compiler/ts/source-file/run-state.test.ts` tests the tables themselves: `forgetRunState` on one
file empties that file's tables and keeps the tables of the other file.

### The checker and its snapshot

- Never keep a `Node` of the checker's program, a `Symbol`, a `Type` or a `Checker` after the
  callback of `withOpenProject`, `withSourceUnit` or `request` returns. The checker of a disposed
  snapshot fails with "snapshot ... not found". Copy out spans, names and texts.
- A factory node is a local object: its `getStart()` is `-1`, it has no `parent`, and a checker
  query on it throws. Do not make one. Pass its parts.

### 7.1 nodes

- On 7.1 every node has every field as a getter. So `'x' in node` is always `true`. Test a kind
  with a guard from `typescript/ast/is`, never with `in`.
- `symbol.declarations` and `signature.declaration` give a `NodeHandle`, not a `Node`. Call
  `handle.resolve(view.project)` to read the node, for example in
  `src/language-service/quick-info/quick-info.ts`. The result can be `undefined`.
- `handle.kind` and `handle.path` need no round trip.

### Port defects found in the final sync

The port of a path to a new form can drop a check that `main` runs on the old form. The final sync
found these classes. Look for each one in a port of your own.

- A pre-lowered argument list. `lowerHeldCall` (`src/compiler/ts/function-values/value.ts`) lowers
  one value for each parameter of the signature. A member can take fewer. Cut the list to the
  member's `takes` when the shape is elastic, as `takenArguments`
  (`src/compiler/ts/lower/omitted-arguments.ts`) does for written arguments. `lowerUserCall`
  (`src/compiler/ts/lower/expression-misc.ts`) and `heldMemberCalls` do this (commit `b0c65ea24`).
- A short call of a rest parameter on the pre-lowered path. Call `refuseShortRestCall`
  (`src/compiler/ts/lower/omitted-arguments.ts`) with the count of the passed arguments, from the
  lowered list or from the written call (commit `b902be1cc`).
- A copied place on the pre-lowered path. A held function that writes its object parameter is
  refused by `refuseCopiedPlaces` (`src/compiler/ts/function-values/copied-places.ts`). Its text
  comes from `copiedPlaceRefusal` (`src/compiler/ts/lower/references.ts`), the same function that
  `lowerReferenceArgument` uses.
- A member after the first that lowers into a throwaway list. Hand its diagnostics on, or its
  refusal is lost.

Test each such path with `bothTake` and `bothRefuse` on the forms of `main`, as
`src/compiler/ts/function-values/held-callback.test.ts` does. Expect the code and the text of
`main`.

### The transport

- On Node, `typescript/sync` starts a native child process. On Bun and in a browser, the front end
  uses the wasm reactor of `@typescript/typescript-wasip1-wasm`.
- On Bun, and on a Node host with no native binary, the wasm transport starts by itself.
- A site compiles at build time (OD-21). A page that compiles at run time, such as a playground,
  calls `await initCompiler()` from `typeshade/wasm` once. After that, `compile()` is synchronous.
  Before it, `compile()` reports `TS8081`.
- A lost native process throws `TypeScriptProcessLost`. `openOnSharedApi` retries an opening request
  once. Do not add a probe, an exit hook or a public close.
- A wasm reactor that a trap poisons starts again. Where it starts synchronously, `againAfterRestart`
  runs the stopped request once more, and `TS8081` is reported when the second run stops too. A
  source that nests too deeply does not run again.
- A file name that reaches the API must be rooted. Inside the compiler, `programNameOf(hostName)`
  gives the program name, and `compileTsProgram` and `linkProgram` give the host names back.

### The language service

- The shared pool keeps at most 4 live snapshots: `LIVE_SNAPSHOT_LIMIT` in
  `src/language-service/session/language-session.ts`. That is the ambient base and 3 sessions
  (change 0198, Deviations, item 27).
- A `FinalizationRegistry` in `language-session.ts` retires the snapshot of a `LanguageSession` that
  its host abandons. The pool disposes it when no request holds a snapshot.
- Do not rely on that registry. The garbage collector decides when it runs.
- Close each document that you open: call `closeDocument(uri)`. When the last document closes, the
  session releases its snapshot.
- In a test, open the documents in a `try` and close them in its `finally`.

### Tests

- Import `describe`, `it`, `expect` and `mock` from `bun:test`. `vi.mock` and `vi.doMock` are refused
  (`scripts/test-groups.test.ts`).
- A file that calls `mock.module`, `jest.mock` or `resetModules` goes in `MOCKS` of
  `scripts/test-groups.ts`, or in `NODE` when its point is the native transport.
  `scripts/test-groups.test.ts` fails a file that is in neither.
- A test of what an author writes reads both halves. Use `bothTake(source)` or
  `bothRefuse(source, code, sentences)` from `src/testing/both-halves.ts`.
- For a host program with the editor, use `withHostEditor(request, use)` from
  `src/testing/host-editor.ts`.
- For a source in the ambient program, use `inAmbientProgram(source, uri, use)` from
  `src/testing/ambient-program.ts`. Use `withBareLibrary` for a program with no library.
- For the pre-emit diagnostics of a project, use `preEmitDiagnostics(project)` from
  `src/testing/diagnostic-lines.ts`, or `preEmitDiagnosticTexts(project, fileName)`.
- To count round trips or held snapshots, use `countRequests`, `heldSnapshots` and
  `heldSourceFiles` from `src/testing/typescript-api-handles.ts`.
- A test that changes the transport restores it: `src/testing/compiler-transport-defaults.ts`
  fails the file that leaves it changed. `resetCompilerTransport` restores it.
- Write no comment in `src/`, test files included. The exceptions are in `CLAUDE.md` (Comments).

### The test runner

- `bun run test` runs `scripts/run-tests.ts`. It runs each group of `scripts/test-groups.ts` with
  `bun test`.
- One `bun test` takes at most `FILES_PER_WORKER` (100) files for each worker. A larger group runs
  as several `bun test` processes, one after another. A worker keeps the modules of each file it
  ran, and the batch bounds its memory.
- `TYPESHADE_TEST_PARALLEL=N` sets the number of workers. Without it, the runner gives one worker
  for each 4 GiB of memory, at most one for each CPU.
- The Node leg runs each file of `NODE` in a `node --test` process of its own. A file whose point
  is the native transport or its child process goes there. Change 0198, "Bun and the transport",
  rules 4 to 10, is the record.
- A file with native cases among other cases keeps the others. Move the native cases to a
  `.native.test.ts` file beside it, for example `src/compiler/ts/program/open-project.native.test.ts`.
- `scripts/node/bun-test-shim.mjs` maps `bun:test` to the shim `scripts/node/bun-test.mjs` under
  Node. The shim refuses `expect.assertions()`, `expect.hasAssertions()` and a test function that
  takes a `done` callback. Assert the values, and return a promise.
- If the container sets `BUN_OPTIONS` or `NODE_OPTIONS`, run the tests without them:
  `env -u BUN_OPTIONS -u NODE_OPTIONS bun run test <file>`.

## 5. Merge `main` into a branch

Do these steps in a worktree of the branch. Do not merge in the main checkout.

**Warning:** Do not edit `scripts/bundle-ceiling.json`. If a bundle passes its ceiling, stop and
report to the owner (`CLAUDE.md`, Merging).

1. Run `git fetch origin`.
2. Run `git merge origin/main`.
3. Expect conflicts in the files of `src/compiler/ts/` that the branch wrote against the classic API.
4. In each such conflict, keep the 7.1 code of `main`.
5. Port the behaviour of the branch onto that code. Do not copy the old lines.
6. Keep every test of both sides. Port each test of the branch to `bun:test` and the 7.1 API.
7. In a conflict of a baseline, `src/__api__/surface.md` or a golden, do not merge by hand.
8. Take the file of `main`: `git checkout origin/main -- <file>`. Step 22 bakes it again.
9. Find the classic API: `rg -n "from 'typescript'|import \* as ts|\bts\.[A-Za-z]" src scripts examples packages`.
10. Find node factories: `rg -n "factory\.|setTextRange|setParent|\.pos =|\.parent =" src`.
11. Find kind tests by `in`: `rg -n "'[a-zA-Z]+' in " src`.
12. Find the old optional mark: `rg -n "questionToken" src`. Keep it on a parameter only.
13. Find declarations read as nodes: `rg -n "\.declarations\b|\.exports\b|getTypeChecker|createProgram" src`.
14. Find tables keyed by a tree: `rg -n "new WeakMap<(SourceFile|Node)" src`. Make each run table a
    `fileRunTable` or a `nodeRunTable` (section 4).
15. Find Vitest: `rg -n "from 'vitest'|\bvi\." src scripts examples packages`.
16. Replace each hit as the table of section 2 says.
17. Move each import of a moved file to its new path (section 3).
18. Run `bun check -p tsconfig.tests.json`. It needs Bun 1.5.0.
19. Without Bun 1.5.0, run `node_modules/typescript/bin/tsc -p tsconfig.tests.json --noEmit`.
20. Run the policy tests: `bun run test src/typescript-import-policy.test.ts src/compiler/ts/synthesized-trees-policy.test.ts src/both-halves-policy.test.ts`.
21. Run the shape policies: `bun run test scripts/comment-policy.test.ts scripts/file-size-policy.test.ts scripts/test-location-policy.test.ts scripts/test-groups.test.ts`.
22. Bake each file that step 8 took, and each file that the merge changed:
    - `bun run bake:comment-baseline`
    - `bun run bake:file-size-baseline`
    - `bun run bake:test-location-baseline`
    - `bun run bake:api-surface`
    - `bun run bake:author-names`
    - `bun run bake:goldens`, only for an intended emit change.
23. Read the diff of each baseline. A bake must raise no number. If it does, move one
    responsibility out of the file first (`CLAUDE.md`, File size).
24. Run the tests your diff reaches: `bun scripts/affected-tests.ts --base origin/main --run`.
25. Run `bun run lint` and `bun run format:check`.
26. Run `bun run reqs:sync` and `python scripts/doorstop-check.py -C`. Work through what they flag
    (`reqs/README.md`).
27. Run `bun run docs:impact`. Fix each _must fix_ item and read each _review_ item.
28. Run `bun run docs:refs`.
29. Commit with the trailer that your change record gives (`Change: NNNN` or `Change: none, <reason>`).

## 6. Known traps

| Symptom                                                                                               | Fix                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A kind test with `'body' in node` is true for every node, and a refusal stops.                        | Use a guard such as `isFunctionLikeDeclaration` (commit `b0fd72bd4`).                                                                                                                                                                                                                                                       |
| `Cannot create property 'pos'` when a program holds a made node.                                      | Do not write into a factory node. Describe it (`src/compiler/ts/function-values/made-function.ts`).                                                                                                                                                                                                                         |
| "getNodeRequestHandle requires a RemoteNode" from a checker call.                                     | The node is a factory node. Ask the checker about a parsed node.                                                                                                                                                                                                                                                            |
| "snapshot ... not found" after a callback returned.                                                   | A checker or symbol outlived its snapshot. Read what you need inside the callback.                                                                                                                                                                                                                                          |
| A second compile of the same text gives a different result.                                           | A table keyed by a tree kept the first run. Make it a run table (`src/compiler/ts/source-file/run-state.ts`).                                                                                                                                                                                                               |
| A compile gives another result while the editor holds the same text.                                  | The same cause: a `WeakMap` keyed by a `SourceFile` kept the reading of the editor. Use `fileRunTable`. Add a case to `src/compiler/ts/source-file/begin-run.test.ts` where the shown text and the compiled text differ by a written type.                                                                                  |
| A member of a held call is refused with TS8019 "expects 1 argument(s), got 1".                        | Cut the pre-lowered list to the member's `takes` (commit `b0c65ea24`).                                                                                                                                                                                                                                                      |
| A held call with a rest parameter gives no diagnostic, and the loop is dropped.                       | Call `refuseShortRestCall` on the pre-lowered path (commit `b902be1cc`).                                                                                                                                                                                                                                                    |
| A held function that writes its object parameter is accepted.                                         | Call `refuseCopiedPlaces` on the pre-lowered path (commit `b902be1cc`).                                                                                                                                                                                                                                                     |
| A hover or a label shows a qualified name (`o.k` and not `k`).                                        | The 7.1 `symbolToString` reads a missing `meaning` as one that includes Value, so the name climbs to the variable. TypeScript 5 read it as none. Pass `SymbolFlags.None`, as `nameText` does (`src/language-service/quick-info/display-text.ts`, commit `bf325f67c`).                                                       |
| `cannot unmarshal JSON string into Go core.ScriptTarget`.                                             | Give `RawCompilerOptions` enum numbers, not strings.                                                                                                                                                                                                                                                                        |
| An unrooted file name resolves against the working directory.                                         | Give a rooted name, for example through `programNameOf`.                                                                                                                                                                                                                                                                    |
| `implements a.B` gives a `QualifiedName`, not a `PropertyAccessExpression`.                           | Read it through `heritageTarget` and test `isIdentifier`.                                                                                                                                                                                                                                                                   |
| Hover text loses a member or shows `'a'` and not `"a"`.                                               | Print through `typeText` (`src/language-service/quick-info/display-text.ts`), not `typeToString`.                                                                                                                                                                                                                           |
| The type printer drops the type argument of a mixin's anonymous class.                                | This is 7.1 behaviour. Pin the 7.1 text in the test (commit `3ff14005a`).                                                                                                                                                                                                                                                   |
| A doc comment counts as banned by `scripts/comment-policy.ts`.                                        | A 7.1 JSDoc node starts at the end of the previous token. Match the comment by its end (commit `7a42168fc`).                                                                                                                                                                                                                |
| A native-transport test fails under `bun test`.                                                       | Move it to a `.native.test.ts` file and list it in `NODE` of `scripts/test-groups.ts`.                                                                                                                                                                                                                                      |
| A test of the Node leg fails with "is not counted under node --test".                                 | Do not use `expect.assertions()`. Assert the values.                                                                                                                                                                                                                                                                        |
| A test worker grows to several GB.                                                                    | Keep the group in batches of `FILES_PER_WORKER` files (`scripts/run-tests.ts`).                                                                                                                                                                                                                                             |
| A decorator on a parameter of an arrow function is not found.                                         | 7.1 creates no `Decorator` node there. Read change 0198, Deviations, item 10.                                                                                                                                                                                                                                               |
| A deeply nested source gives `TS8081` or a raw `RangeError`.                                          | Known and open (change 0198, Deviations, item 17). The limit depends on the stack of the host. In Node 22 on wasm, a first compile gives `TS8081` near 263 nested parentheses or 735 chained `else if`. A warm host can give the `RangeError` near 2150 levels. Node on the native binary gives the `RangeError` near 1850. |
| A name lookup throws or misses a name after a hole in an array pattern (`const [, b] = xs`).          | A hole is a `BindingElement` with no `name`, not an `OmittedExpression`. Test `el.name === undefined`, as `binderOf` does (`src/compiler/ts/lower/closures.ts`).                                                                                                                                                            |
| `Property 'name' does not exist on type 'SpreadAssignment'` over the properties of an object literal. | Test `isSpreadAssignment(prop)` before you read `prop.name`.                                                                                                                                                                                                                                                                |
| `isStringLiteralLike` or the type `NamedDeclaration` is not exported.                                 | The guard is `isStringLiteralLikeNode` in 7.1. For the type, compare `parent.name` after a guard for each kind.                                                                                                                                                                                                             |
| `ts.getModifiers(node)` has no function of that name.                                                 | Call `node.getModifiers()` after `canHaveModifiers(node)`.                                                                                                                                                                                                                                                                  |
| A test calls `ts.transpileModule`.                                                                    | Call `withSharedApi((api) => api.transpileModule(text, options))`. `ModuleKind` comes from `typescript/sync`.                                                                                                                                                                                                               |
| A made type reference needs a place in the tree, for a lookup from that place.                        | Hold the written `Identifier` and look up from it. Do not write `pos` or `parent` into a factory node.                                                                                                                                                                                                                      |
| A ported file near 400 lines passes the limit.                                                        | The named import lists add 20 to 30 lines. Move one responsibility out, in a commit of its own.                                                                                                                                                                                                                             |
| The diff of a ported file is full of changed line breaks.                                             | Format with `bun fmt`, never with plain Prettier. `bun fmt` keeps the objects that Prettier expanded.                                                                                                                                                                                                                       |
| The commit hook refuses a merge with `unreviewed changes` or `suspect link`.                          | A merged test with a `Verifies:` tag changes a requirement item. Read the item and the test, then review it (`reqs/README.md`).                                                                                                                                                                                             |
| `gate:compile` stops with `Executable doesn't exist` in a container.                                  | The installed browser is another build than Playwright expects. The gate did not run. Point `PLAYWRIGHT_BROWSERS_PATH` at a directory that links the expected name to the installed build.                                                                                                                                  |
| `typecheck + unit` is a failure right after a push.                                                   | The push cancelled the earlier run, and that check fails when its dependencies are cancelled. Read the conclusion of the run first.                                                                                                                                                                                         |
