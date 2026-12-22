# Port a branch to the TypeScript 7.1 front end

This guide is for the author of a branch written against the classic front end: `import ts from
'typescript'`, `ts.Program`, `ts.TypeChecker`, `ts.LanguageService`, `ts.*` nodes and Vitest. Change
0198 (`changes/0198-typescript-7.md`) is the record. Where this guide and the record differ, the
record holds.

Baseline of this guide: branch `claude/ts71-migration-impl` at `3ff14005a`, `typescript@7.1.2`,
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
| `ts.createLanguageService(host)`, `TypeshadeHost`                                     | `LanguageSession` (`src/language-service/session/language-session.ts`) and `request(session, (view) => ...)` (`src/language-service/session/request.ts`). `view` is a `ProgramView`.                            |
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
| `findUseTypeshadeDirective(sourceFile)`, `hasUseTypeshadeDirective(sourceFile)`       | `findUseTypeshadeDirective(text)`, `hasUseTypeshadeDirective(text)` (`src/compiler/ts/directive.ts`). `isUseTypeshadeDirective` is removed.                                                                     |
| `positionAt(sourceFile, offset)`                                                      | `positionAt(text, offset)` (`src/language-service/positions.ts`). `offsetAt`, `rangeForSpan` and `spanForRange` take text too.                                                                                  |
| `compileTsSource(text, { sourceFile })`                                               | `compileTsSource(text, { fileName })`. `CompileTsSourceOptions` has no `sourceFile`.                                                                                                                            |

## 3. Moved and split files

Source: `git diff --name-status --find-renames origin/main...HEAD -- src` at `3ff14005a`. It
gives 432 added, 656 modified, 10 deleted and 3 renamed files. Git found few renames, because most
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
| `src/compiler/ts/source-file.ts` (799 lines on `main`)                                                            | `src/compiler/ts/source-file.ts` (465 lines)                                                                                               |
| `src/compiler/ts/source-file.ts`, the linked compile                                                              | `src/compiler/ts/source-file/compile-linked.ts`                                                                                            |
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
- `src/compiler/ts/program/`: 21 files. `src/compiler/ts/link/`: 19. `src/compiler/ts/source-file/`: 7.
- `src/compiler/ts/syntax/`, `lower/function/`, `lower/class-methods/` and others: 1 to 6 files each.

To read the full list, run the command at the top of this section.

## 4. Rules for new code and tests

### Node identity and state keyed by a tree

- The 7.1 client caches a `SourceFile` by its path, its parse options and the hash of its text.
  Two snapshots with the same path and equal text get one shared `SourceFile` object.
- So a `WeakMap<SourceFile, ...>` or a `WeakMap<Node, ...>` can hold the state of an earlier compile
  of the same text. Reset that state at the start of each compile. The front end does this in
  `compileOneSource` and `compileOnePass` (`src/compiler/ts/source-file.ts`): `beginUseInference`,
  `openExpressionTable`, `resetAbstractConsts`. Other resets are `resetResultCopies` and `resetTags`.
- A new cache keyed by a tree needs the same reset, called from the same place. A test compiles the
  same text twice and expects the same result.
- Do not expect node identity across snapshots. A changed text gives new nodes. An equal text can
  give the same nodes. Compare by position or by `NodeHandle`, not by object.
- Never keep a `Node` of the checker's program, a `Symbol`, a `Type` or a `Checker` after the
  callback of `withOpenProject`, `withSourceUnit` or `request` returns. The checker of a disposed
  snapshot fails with "snapshot ... not found". Copy out spans, names and texts.
- A factory node is a local object: its `getStart()` is `-1`, it has no `parent`, and a checker
  query on it throws. Do not make one. Pass its parts.

### The transport

- On Node, `typescript/sync` starts a native child process. On Bun and in a browser, the front end
  uses the wasm reactor of `@typescript/typescript-wasip1-wasm`.
- On Bun, and on a Node host with no native binary, the wasm transport starts by itself.
- A browser host calls `await initCompiler()` from `typeshade/wasm` once. After that, `compile()` is
  synchronous. Before it, `compile()` reports `TS8081`.
- A lost native process throws `TypeScriptProcessLost`. `openOnSharedApi` retries an opening request
  once. Do not add a probe, an exit hook or a public close.
- A file name that reaches the API must be rooted. Inside the compiler, `programNameOf(hostName)`
  gives the program name, and `compileTsProgram` and `linkProgram` give the host names back.

### Tests

- Import `describe`, `it`, `expect` and `mock` from `bun:test`. `vi.mock` and `vi.doMock` are refused
  (`scripts/test-groups.test.ts`).
- A file that calls `mock.module` goes in `MOCKS` of `scripts/test-groups.ts`.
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
- A test whose point is the native transport or its child process runs under Node. List the file in
  `NODE` of `scripts/test-groups.ts`.
- A file with native cases among other cases keeps the others. Move the native cases to a
  `.native.test.ts` file beside it, for example `src/compiler/ts/program/open-project.native.test.ts`.
- A test that changes the transport restores it: `src/testing/compiler-transport-defaults.ts`
  fails the file that leaves it changed. `resetCompilerTransport` restores it.
- Write no comment in `src/`, test files included. The exceptions are in `CLAUDE.md` (Comments).

## 5. Port one branch

Do these steps in a worktree of the branch. Do not port in the main checkout.

1. Run `git fetch origin`.
2. Run `git merge origin/main`.
3. In a conflict in `src/compiler/ts/program/`, `src/compiler/ts/link/` or `src/language-service/session/`, keep `main`.
4. In another conflict, keep the 7.1 code of `main`. Apply the behaviour of your branch on it again.
5. In a conflict of `scripts/comment-baseline.json` or `scripts/file-size-baseline.json`, take the lower number.
6. Find the classic API: `rg -n "from 'typescript'|import \* as ts|\bts\.[A-Za-z]" src scripts examples packages`.
7. Find node factories: `rg -n "factory\.|setTextRange|setParent|\.pos =|\.parent =" src`.
8. Find kind tests by `in`: `rg -n "'[a-zA-Z]+' in " src`.
9. Find the old optional mark: `rg -n "questionToken" src`. Keep it on a parameter only.
10. Find declarations read as nodes: `rg -n "\.declarations\b|\.exports\b|getTypeChecker|createProgram" src`.
11. Find Vitest: `rg -n "from 'vitest'|\bvi\." src scripts examples packages`.
12. Replace each hit as the table of section 2 says.
13. Move each import of a moved file to its new path (section 3).
14. Run `bun check -p tsconfig.tests.json`. It needs Bun 1.5.0.
15. Without Bun 1.5.0, run `node_modules/typescript/bin/tsc -p tsconfig.tests.json --noEmit`.
16. Run the policy tests: `bun run test src/typescript-import-policy.test.ts src/compiler/ts/synthesized-trees-policy.test.ts src/both-halves-policy.test.ts`.
17. Run the shape policies: `bun run test scripts/comment-policy.test.ts scripts/file-size-policy.test.ts scripts/test-location-policy.test.ts scripts/test-groups.test.ts`.
18. Run the tests your diff reaches: `bun scripts/affected-tests.ts --base origin/main --run`.
19. After a moved test, run `bun run bake:test-location-baseline`.
20. After a removed comment, run `bun run bake:comment-baseline`.
21. After a split of a baseline file, run `bun run bake:file-size-baseline`.
22. After a changed public export, run `bun run bake:api-surface`.
23. After an intended emit change, run `bun run bake:goldens`.
24. Never raise a number in a baseline file.
25. Run `bun run lint` and `bun run format:check`.
26. Run `bun run docs:impact`. Fix each _must fix_ item and read each _review_ item.
27. Run `bun run docs:refs`.
28. Commit with the trailer that your change record gives (`Change: NNNN` or `Change: none, <reason>`).

## 6. Known traps

| Symptom                                                                                    | Fix                                                                                                          |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| A kind test with `'body' in node` is true for every node, and a refusal stops.             | Use a guard such as `isFunctionLikeDeclaration` (commit `b0fd72bd4`).                                        |
| `Cannot create property 'pos'` when a program holds a made node.                           | Do not write into a factory node. Describe it (`src/compiler/ts/function-values/made-function.ts`).          |
| "getNodeRequestHandle requires a RemoteNode" from a checker call.                          | The node is a factory node. Ask the checker about a parsed node.                                             |
| "snapshot ... not found" after a callback returned.                                        | A checker or symbol outlived its snapshot. Read what you need inside the callback.                           |
| A second compile of the same text gives a different result.                                | A cache keyed by `SourceFile` or `Node` kept the first run. Reset it at the start of the compile.            |
| `cannot unmarshal JSON string into Go core.ScriptTarget`.                                  | Give `RawCompilerOptions` enum numbers, not strings.                                                         |
| An unrooted file name resolves against the working directory.                              | Give a rooted name, for example through `programNameOf`.                                                     |
| `implements a.B` gives a `QualifiedName`, not a `PropertyAccessExpression`.                | Read it through `heritageTarget` and test `isIdentifier`.                                                    |
| Hover text loses a member or shows `'a'` and not `"a"`.                                    | Print through `typeText` (`src/language-service/quick-info/display-text.ts`), not `typeToString`.            |
| The type printer drops the type argument of a mixin's anonymous class.                     | This is 7.1 behaviour. Pin the 7.1 text in the test (commit `3ff14005a`).                                    |
| A doc comment counts as banned by `scripts/comment-policy.ts`.                             | A 7.1 JSDoc node starts at the end of the previous token. Match the comment by its end (commit `7a42168fc`). |
| A native-transport test fails under `bun test`.                                            | Move it to a `.native.test.ts` file and list it in `NODE` of `scripts/test-groups.ts`.                       |
| A decorator on a parameter of an arrow function is not found.                              | 7.1 creates no `Decorator` node there. Read change 0198, Deviations, item 10.                                |
| A source nested about 500 levels deep gives `TS8081` on wasm and a `RangeError` on native. | Known and open (change 0198, Deviations, item 17).                                                           |
