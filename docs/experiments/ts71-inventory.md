# TypeScript 7.1 inventory of `src/` (change 0198)

**Record.** Measured 2026-12-21 on branch `claude/ts71-migration-impl`, before the import rewrite
(base `origin/main` at `83bbadf2f`). `typescript@7.1.2`, Node 22. Method: every `ts.X` in the
467 non-test files of `src/` that imported `typescript`, matched by name against the value exports
of `typescript/ast`, `typescript/ast/is`, `typescript/ast/utils`, `typescript/ast/visitor` and
`typescript/sync`, and against the declared names of their `.d.ts` files. The enum values were
compared with `typescript@5.6.3` at run time. The classification of a member as "different" is a
judgement of the agent that measured it.

## Counts

| Class     | Members | Uses   | Meaning                                                          |
| --------- | ------- | ------ | ---------------------------------------------------------------- |
| same      | 239     | 5,981  | The same name and the same use in 7.1.                           |
| renamed   | 27      | 465    | A new name or a method in 7.1. The adapter keeps most old names. |
| missing   | 22      | 72     | No 7.1 counterpart. Most are the classic language service.       |
| different | 27      | 3,602  | The same name, with a different shape, value or lifetime.        |
| Total     | 315     | 10,120 |                                                                  |

The enum members (`ts.SyntaxKind.X` and the others): 189 distinct, all present in 7.1 except
`SyntaxKind.EndOfFileToken` (now `EndOfFile`) and `NodeFlags.GlobalAugmentation`. The factory has
no `createTrue`, `createFalse` or `createThis`: the code calls `createKeywordExpression` with the
keyword's `SyntaxKind`.

## Renamed

The import rewrite of 2026-12-21 gives each file the 7.1 name, imported from the subpath that
defines it. No module keeps the old names.

- Guards: the parameter, class-like, property-signature, method-signature, string-literal-like,
  type-assertion and accessor guards take their 7.1 names (`isParameterDeclaration`,
  `isClassLikeDeclaration`, `isPropertySignatureDeclaration`, `isMethodSignatureDeclaration`,
  `isStringLiteralLikeNode`, `isTypeAssertion`, `isAccessorDeclaration`).
- Methods of a node: `node.forEachChild(cb)` (194 uses), `node.getModifiers()` (22), and the line
  and character conversions of a `SourceFile`. A decorator list is
  `node.modifiers?.filter(isDecorator)`.
- Types: the checker is `Checker` of `typescript/sync` (21 uses); the string-literal-like, signature
  and modifier types take their 7.1 names. The front end's loop type is its own `Loop`
  (`src/compiler/ts/lower/made-array/nest.ts`), and a declaration's name is `getNameOfDeclaration`
  of `typescript/ast/utils`.
- Parsing: `parseSourceFile` of `src/compiler/ts/program/source-file.ts` parses over the session of
  `src/compiler/ts/program/session.ts` (21 uses). The parse diagnostics of a compile come from the
  `Program` of its `SourceUnit` (`src/compiler/ts/program/compile-unit.ts`), as 7.1's `Diagnostic`;
  the linker parses its own files in its own snapshot.
- The front end makes no node: a stage call and a field function are read as written, and
  `src/compiler/ts/synthesized-trees-policy.test.ts` fails a factory import or a write of a node's
  `parent`, `pos` or `end`.

Not rewritten, for a later task: `createProgram` (4), `transpileModule`, `parseConfigFileTextToJson`,
`parseJsonConfigFileContent`, `CompilerHost`. Each needs an `API` snapshot, not a rename.

## Missing

The classic language service: `createLanguageService`, `createDocumentRegistry`,
`DocumentRegistry`, `LanguageServiceHost`, `ScriptSnapshot`, `IScriptSnapshot`, `QuickInfo`,
`DefinitionInfo` (10), `ClassificationType` (6), `SemanticClassificationFormat`,
`ScriptElementKind`, `TextSpan`, `displayPartsToString` (10). Decision 3 rebuilds these on the
`Checker`.

Others: `preProcessFile` (2), `getPreEmitDiagnostics` (2), `parseJsonText`, `JsonSourceFile`,
`convertCompilerOptionsFromJson`, `Extension` (2), `ResolvedModuleWithFailedLookupLocations`.

## Different: the hazards

- `SourceFile` and `Node`: remote nodes of one `API` process. A node has its child walk, its
  modifier list and `childrenIter` as methods.
- A named member (`PropertyDeclaration`, `PropertySignatureDeclaration`, `MethodDeclaration`,
  `MethodSignatureDeclaration`, `PropertyAssignment`, `ShorthandPropertyAssignment`) has
  `postfixToken` in place of `questionToken` and `exclamationToken`. The old name reads
  `undefined` with no error where the type is a union or a cast. Read `postfixToken` and its
  `kind`.
- `TypeParameterDeclaration.default` is `defaultType`.
- `ClassElement` and `TypeElement` have no common `name` (86 type errors).
  `TypeReferenceNode` and `HeritageClauseElement` have no common `expression` (50).
- `SyntaxKind`: 366 values differ, 16 names gone. `TypeFlags`: 64 values differ. `NodeFlags`: 28
  values differ, 5 names gone. `ObjectFlags`: 18. `SymbolFlags`: 5. A comparison by name is safe.
  `ts.SyntaxKind[kind]` can give an alias (`FirstStatement` for `VariableStatement`).
- `Diagnostic` (33 uses): 7.1 gives `{ fileName, pos, end, code, category, text }`.
- `SourceFile.parseDiagnostics` (an internal field, read in `src/compiler/ts/diagnostic.ts` and
  `src/compiler/ts/semicolons.ts`) does not exist. The parse errors need a `Program`.
- `Symbol.declarations` holds `NodeHandle` values; `resolve()` gives the node.
- `Program`, `Type`, `Signature`, `Symbol`: handles of the `API` process. Each checker call goes
  over stdio.
- A node of `typescript/ast/factory` cannot go to the checker.
- `createScanner`: the first parameter `languageVersion` is gone.
- `LanguageService` (16 uses): the 7.1 class has no quick info, definition, references, rename,
  signature help or classification.

The full table of the 315 members is a working file of the session that measured it. It is not
in the tree.
