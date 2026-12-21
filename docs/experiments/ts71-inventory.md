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
`SyntaxKind.EndOfFileToken` (now `EndOfFile`), `NodeFlags.GlobalAugmentation`, and the factory
functions `createTrue`, `createFalse` and `createThis` (the adapter adds the three).

## Renamed, held by the adapter

`src/compiler/ts/api/guards.ts`: `forEachChild` (194 uses), `isParameter` (54), `isClassLike`
(46), `isPropertySignature` (33), `getModifiers` (22), `isStringLiteralLike` (20),
`isMethodSignature` (18), `isTypeAssertionExpression` (8), `isAccessor`, `isGetAccessor`,
`isSetAccessor`, `getDecorators` (8).

`src/compiler/ts/api/classic-types.ts`: `TypeChecker` (21, now `Checker`), `StringLiteralLike`,
`PropertySignature`, `MethodSignature`, `NamedDeclaration`, `IterationStatement`, `HasModifiers`,
`SignatureDeclarationBase`.

`src/compiler/ts/api/parse.ts`: `createSourceFile` (21, now over a shared `API` of
`typescript/sync`), `getLineAndCharacterOfPosition`, `getPositionOfLineAndCharacter`.

`src/compiler/ts/api/diagnostic.ts`: the classic `Diagnostic` shape, `fromApiDiagnostic` and
`flattenDiagnosticMessageText`.

`src/compiler/ts/api/factory.ts`: `setTextRange` (10) and the three factory functions.

Not held, for a later task: `createProgram` (4), `transpileModule`, `parseConfigFileTextToJson`,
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

- `SourceFile` and `Node`: remote nodes of one `API` process. A node has `forEachChild`,
  `getModifiers` and `childrenIter` as methods.
- A named member (`PropertyDeclaration`, `PropertySignatureDeclaration`, `MethodDeclaration`,
  `MethodSignatureDeclaration`, `PropertyAssignment`, `ShorthandPropertyAssignment`) has
  `postfixToken` in place of `questionToken` and `exclamationToken`. The old name reads
  `undefined` with no error where the type is a union or a cast. Use `ts.questionTokenOf` and
  `ts.exclamationTokenOf`. `src/compiler/ts/api/node-fields.test.ts` holds this.
- `TypeParameterDeclaration.default` is `defaultType` (`ts.typeParameterDefault`).
- `ClassElement` and `TypeElement` have no common `name` (86 type errors).
  `TypeReferenceNode` and `HeritageClauseElement` have no common `expression` (50).
- `SyntaxKind`: 366 values differ, 16 names gone. `TypeFlags`: 64 values differ. `NodeFlags`: 28
  values differ, 5 names gone. `ObjectFlags`: 18. `SymbolFlags`: 5. A comparison by name is safe.
  `ts.SyntaxKind[kind]` can give an alias (`FirstStatement` for `VariableStatement`).
- `Diagnostic` (33 uses): 7.1 gives `{ fileName, pos, end, code, category, text }`.
- `SourceFile.parseDiagnostics` (an internal field, read in `src/compiler/ts/diagnostic.ts` and
  `src/compiler/ts/semicolons.ts`) does not exist. The parse errors need a `Program`.
- `Symbol.declarations` holds `NodeHandle` values (`ts.declarationsOf`, `ts.valueDeclarationOf`).
- `Program`, `Type`, `Signature`, `Symbol`: handles of the `API` process. Each checker call goes
  over stdio.
- `factory`: a factory node cannot go to the checker.
- `createScanner`: the first parameter `languageVersion` is gone.
- `LanguageService` (16 uses): the 7.1 class has no quick info, definition, references, rename,
  signature help or classification.

The full table of the 315 members is a working file of the session that measured it. It is not
in the tree.
