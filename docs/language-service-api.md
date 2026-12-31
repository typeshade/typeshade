# TypeShade Language Service: API draft

Status: **draft** for review. Written against `feat/language-service-core` (PR #6) plus the
zero-based coordinate change on this branch. Nothing here is frozen. The purpose is to fix the
shape of the layer that the Playground (Monaco) and a future Language Server (LSP, VS Code)
both consume, so the two never diverge.

Related: `docs/use-typeshade-surface.md` (the language), `docs/use-typeshade-plan.md` (compiler
phases, Phase 22 "Tooling"), typeshade/typeshade#8 (authoring ergonomics survey, item A13 on the
ambient `.d.ts`).

## 0. What PR #6 first shipped

This section describes the language service as PR #6 first shipped it, before the rebuild: a
string-based, table-driven Stage 1 service with no TypeScript program behind it. It is kept here
for the record. Sections 1 through 11 describe the service as it has been rebuilt on this branch.

The PR #6 shape below still exists today, as `src/language-service.ts`, a compatibility shim over
the rebuilt service (§4). Its exported names are unchanged from what PR #6 shipped:
`TypeshadePosition`, `TypeshadeRange`, `TypeshadeDiagnostic`, `TypeshadeCompletionItem`,
`TypeshadeHover`, and the `TypeshadeLanguageService` class with its `getDiagnostics`,
`getCompletions`, `getHover`, `getPosition`, and `getOffset` methods. What changed is the
implementation behind them: each call now opens a temporary document on
`createTypeshadeLanguageService`, runs the real service, and closes the document again, rather
than analyzing the source string itself. So the sketch below is still an accurate description of
this file's public surface, with two corrections: `TypeshadeDiagnostic.range` is no longer a
guessed width-1 span, and `TypeshadeCompletionItem` is written out with its actual field types
(a previous edit of this doc reflowed that block down to bare property names):

```ts
export interface TypeshadePosition {
  readonly line: number
  readonly character: number
} // zero-based
export interface TypeshadeRange {
  readonly start: TypeshadePosition
  readonly end: TypeshadePosition
} // half-open
export interface TypeshadeTextSpan {
  readonly start: number
  readonly length: number
} // UTF-16 offsets
export interface TypeshadeDiagnostic {
  readonly message: string
  readonly category: 'error' | 'warning' | 'message'
  readonly code?: string
  readonly fileName: string
  readonly range: TypeshadeRange // from the compiler's own start/length, not width 1 anymore
  readonly span: TypeshadeTextSpan
}
export interface TypeshadeCompletionItem {
  readonly label: string
  readonly kind: 'keyword' | 'type' | 'function' | 'attribute' | 'value'
  readonly detail: string
  readonly insertText?: string
}
export interface TypeshadeHover {
  readonly contents: readonly string[]
  readonly span: TypeshadeTextSpan
  readonly range: TypeshadeRange
}

export class TypeshadeLanguageService {
  constructor(options?: { fileName?: string })
  getDiagnostics(source: string): readonly TypeshadeDiagnostic[]
  getCompletions(source: string, position: TypeshadePosition): readonly TypeshadeCompletionItem[]
  getHover(source: string, position: TypeshadePosition): TypeshadeHover | undefined
  getPosition(source: string, offset: number): TypeshadePosition
  getOffset(source: string, position: TypeshadePosition): number
}
```

Every conversion goes through the line starts of the document text (`src/language-service/positions.ts`: a line ends at `\n`, `\r\n`, `\r`, U+2028 or U+2029) with clamping, so CRLF sources
and positions past the end of the file are handled. Completion and hover are still table-driven
(no TypeScript program yet); that is what §4 and §5 change.

## 1. Layering

```
Language Core            compiler/ts front-end: parse, directive, types, structs, bindings,
                         lowering, diagnostics with source positions; tables of the vocabulary
        ↓
Language Service         this document: editor-neutral, document-based, LSP-shaped API
        ↓
   ┌────┴─────┐
 Monaco     LSP          thin adapters: coordinate +1 for Monaco, JSON-RPC for LSP
   ↓          ↓
Playground  VS Code
```

Rules that follow from the picture:

- The service lives in the compiler repository (`typeshade/typeshade`) as its own entry point,
  because everything it needs (diagnostic positions, `SUPPORTED_TYPE_NAMES`, `WgslBuiltinName`,
  attribute grammar, diagnostic codes) is compiler-internal and changes together with the
  compiler. Target location `src/language-service/`, published as the package subpath
  `./language-service`.
- The service never imports a DOM or Node API. It takes text and positions and returns data.
  It may import `typescript` (it already does) and the compiler front-end. It must not import
  the emit backends except through the one method that produces compiled output on demand.
- Adapters do coordinate conversion, debouncing, marker ownership, JSON-RPC, and nothing
  semantic. If an adapter grows logic about TypeShade, that logic belongs in the service.
- The MCP adapter is here: `src/mcp/` holds what each tool does, and `packages/mcp/` is
  `@typeshade/mcp` (change 0212, `docs/agents.md`). It bundles the compiler of its own commit.
- The tsserver plugin and the VS Code extension live in a separate repository
  (`typeshade/vscode-typeshade`). No LSP server exists yet.

## 2. Conventions

| Topic              | Convention                                                                                                | Why                                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Positions          | `{ line, character }`, both zero-based, `character` in UTF-16 code units                                  | LSP default (`positionEncoding: utf-16`); Monaco adds 1 on its side                                                |
| Ranges             | `{ start, end }`, half-open, `end` exclusive                                                              | LSP                                                                                                                |
| Offsets            | UTF-16 code unit index into the document text                                                             | matches the positions of the TypeScript 7.1 syntax tree, so no conversion layer between TypeScript and the service |
| Documents          | identified by a `uri` string; the service holds the text                                                  | needed for multi-file (`import`) and for incremental reuse                                                         |
| Versions           | optional integer per document, monotonic                                                                  | lets adapters drop stale results                                                                                   |
| Diagnostics source | every diagnostic carries `source: 'typeshade'` or `'typescript'` and a `code`                             | adapters can separate the two, and the Playground can hide TypeScript false positives                              |
| Line endings       | derived from the line starts of the text (`\n`, `\r\n`, `\r`, U+2028, U+2029), never by splitting on `\n` | CRLF sources were off by one per line in the first version                                                         |
| Markdown           | hover and completion documentation are Markdown strings                                                   | LSP `MarkupContent`, Monaco `IMarkdownString`                                                                      |

## 3. Types

The names mirror LSP so the LSP adapter is a field-for-field pass-through.

```ts
export interface TypeshadePosition {
  readonly line: number
  readonly character: number
}
export interface TypeshadeRange {
  readonly start: TypeshadePosition
  readonly end: TypeshadePosition
}
export interface TypeshadeTextSpan {
  readonly start: number
  readonly length: number
}
export interface TypeshadeLocation {
  readonly uri: string
  readonly range: TypeshadeRange
}
export interface TypeshadeTextEdit {
  readonly range: TypeshadeRange
  readonly newText: string
}

export type TypeshadeSeverity = 'error' | 'warning' | 'information' | 'hint'

export interface TypeshadeDiagnostic {
  readonly uri: string
  readonly range: TypeshadeRange
  readonly span: TypeshadeTextSpan
  readonly severity: TypeshadeSeverity
  readonly message: string
  /** Stable code: TypeShade codes are `TS8xxx` strings from `compiler/ts/codes.ts`; TypeScript codes are numbers. */
  readonly code: string | number
  readonly source: 'typeshade' | 'typescript'
  readonly relatedInformation?: readonly { location: TypeshadeLocation; message: string }[]
}

export type TypeshadeCompletionKind =
  | 'keyword'
  | 'type'
  | 'function'
  | 'attribute'
  | 'builtin'
  | 'variable'
  | 'field'
  | 'struct'
  | 'resource'
  | 'snippet'

export interface TypeshadeCompletionItem {
  readonly label: string
  readonly kind: TypeshadeCompletionKind
  readonly detail?: string
  readonly documentation?: string
  /** Plain text unless `insertTextFormat` is `'snippet'` (LSP snippet syntax, `$1`). */
  readonly insertText?: string
  readonly insertTextFormat?: 'plain' | 'snippet'
  readonly sortText?: string
  readonly filterText?: string
  /** When present, adapters apply this edit instead of inserting at the cursor. */
  readonly textEdit?: TypeshadeTextEdit
}

export interface TypeshadeHover {
  readonly contents: string
  readonly range: TypeshadeRange
}

export type TypeshadeSymbolKind =
  'function' | 'struct' | 'field' | 'resource' | 'constant' | 'variable' | 'parameter' | 'entry'

export interface TypeshadeDocumentSymbol {
  readonly name: string
  readonly kind: TypeshadeSymbolKind
  /** For entries: the stage. */
  readonly detail?: string
  readonly range: TypeshadeRange
  readonly selectionRange: TypeshadeRange
  readonly children?: readonly TypeshadeDocumentSymbol[]
}

export interface TypeshadeSignatureHelp {
  readonly signatures: readonly {
    readonly label: string
    readonly documentation?: string
    readonly parameters: readonly { label: string; documentation?: string }[]
  }[]
  readonly activeSignature: number
  readonly activeParameter: number
}

/** One token in the document's own order. Adapters encode to LSP deltas or Monaco's format. */
export interface TypeshadeSemanticToken {
  readonly line: number
  readonly character: number
  readonly length: number
  readonly type: TypeshadeSemanticTokenType
  readonly modifiers: readonly TypeshadeSemanticTokenModifier[]
}
export type TypeshadeSemanticTokenType =
  | 'type'
  | 'struct'
  | 'function'
  | 'parameter'
  | 'variable'
  | 'property'
  | 'decorator'
  | 'keyword'
  | 'number'
  | 'string'
  | 'operator'
  | 'builtin'
  | 'resource'
export type TypeshadeSemanticTokenModifier =
  'declaration' | 'readonly' | 'entry' | 'gpu' | 'defaultLibrary'

export interface TypeshadeCompiledOutput {
  readonly target: 'wgsl' | 'glsl-vertex' | 'glsl-fragment'
  readonly text: string
  readonly diagnostics: readonly TypeshadeDiagnostic[]
}
```

## 4. The service

```ts
export interface TypeshadeLanguageServiceHost {
  /** Ambient declarations for the TypeShade globals (`f32`, `vec4`, `uniform<T>`, `@vertex`, ...). Defaults to the bundled `SHADE_DTS` string. A host that writes the file passes `AMBIENT_LIB_FILE_TEXT` (§7). */
  readonly ambientLib?: string
  /** The uri of a file the adapter wrote the ambient declarations to, byte for byte the text the
   * service holds, conventionally `lib.typeshade.d.ts` (change 0143). Ambient definitions, and the
   * one declaration a reference finds there, are reported at it; `positionAt`/`offsetAt` read it
   * as the ambient lib; it is never stored as a document. Unset, ambient locations are dropped. */
  readonly ambientLibUri?: string
  /** Resolves an import from a document to another document uri, for multi-file units.
   * Default: `resolveSpecifier` (`src/compiler/ts/specifier.ts`), the rule `compile()` follows.
   * A relative specifier's `./` and `../` segments resolve against the containing uri's own
   * path, keeping that uri's scheme and authority (`file://`) or leading `/` intact; a `.js` or
   * `.mjs` specifier is rewritten to `.ts`, and a specifier with no extension at all gets `.ts`
   * appended. Any other specifier names a package, found as the first
   * `node_modules/<name>/package.json` from the document's directory up and read through its
   * `exports` under the `typeshade` condition (surface §68, change 0024). */
  readonly resolveImport?: (fromUri: string, specifier: string) => string | undefined
  /** Reads a document the adapter has not opened (an imported file), and a package's
   * `package.json`, which the default `resolveImport` reads to find a package. Return undefined
   * when unknown. */
  readonly readDocument?: (uri: string) => string | undefined
}

export function createTypeshadeLanguageService(
  host?: TypeshadeLanguageServiceHost,
): TypeshadeLanguageService

export interface TypeshadeLanguageService {
  // Documents
  openDocument(uri: string, text: string, version?: number): void
  updateDocument(uri: string, text: string, version?: number): void
  closeDocument(uri: string): void

  // Stage 1
  getDiagnostics(uri: string): readonly TypeshadeDiagnostic[]
  getCompletions(uri: string, position: TypeshadePosition): readonly TypeshadeCompletionItem[]
  getHover(uri: string, position: TypeshadePosition): TypeshadeHover | undefined

  // Stage 2
  getDefinition(uri: string, position: TypeshadePosition): readonly TypeshadeLocation[]
  getReferences(
    uri: string,
    position: TypeshadePosition,
    options?: { includeDeclaration?: boolean },
  ): readonly TypeshadeLocation[]
  getDocumentSymbols(uri: string): readonly TypeshadeDocumentSymbol[]
  getSignatureHelp(uri: string, position: TypeshadePosition): TypeshadeSignatureHelp | undefined
  prepareRename(
    uri: string,
    position: TypeshadePosition,
  ): { range: TypeshadeRange; placeholder: string } | undefined
  rename(
    uri: string,
    position: TypeshadePosition,
    newName: string,
  ): Readonly<Record<string, readonly TypeshadeTextEdit[]>>
  getSemanticTokens(uri: string, range?: TypeshadeRange): readonly TypeshadeSemanticToken[]

  // Stage 3 (TypeShade-specific)
  /** Compiles on demand for an output pane. Never called per keystroke by the service itself. */
  getCompiledOutput(
    uri: string,
    target: TypeshadeCompiledOutput['target'],
  ): TypeshadeCompiledOutput | undefined

  // Conversions (the only place offsets and positions meet)
  positionAt(uri: string, offset: number): TypeshadePosition
  offsetAt(uri: string, position: TypeshadePosition): number
}
```

Migration from the PR #6 shape (`getDiagnostics(source)`, `getCompletions(source, position)`,
`getHover(source, position)`, `getPosition(source, offset)`): rather than adding a new one-shot
`analyze` method, the PR #6 class is kept as it was, in `src/language-service.ts`, as a
compatibility shim over `createTypeshadeLanguageService`. Each call opens a temporary document
under the class's own `fileName`, runs the real service, and closes the document again, all
under PR #6's original method names (§0). The Playground still has its own reason to move onto
the document API directly (`openDocument`/`updateDocument`/`closeDocument`) in the same change
that fixes its loading bugs, because it needs `updateDocument` to stop re-parsing the whole file
twice per keystroke; the shim exists for other PR #6 callers, not for the Playground.

## 5. Where each answer comes from

The strategy's formula is _TypeScript Language Service + TypeShade semantic layer_. Concretely:

The merged list `getDiagnostics` returns is in document order: by span start, then span length,
then source. The two halves interleave by position, so an editor's problem list never jumps
backwards from a TypeShade row to an earlier TypeScript one.

The merged list reads one diagnostic per mistake (Rule 12.4). A mistake both halves see used to
be reported by both: `y = 2.` on a `const` as TypeScript's TS2588 and the compiler's `TS8005`,
`g(x)` one argument short as TS2554 and `TS8019`, `colr` as TS2304 and `TS8022`. A person reads
past the second sentence, and a coding agent fixes both. `mergeDiagnostics` drops a report by
seven rules, and only ever an error that another error already covers, and changes one report
by an eighth (the last item):

- **The same mistake.** A TypeScript error and a compiler error that its table pairs by code
  (TS2304, TS2583, TS2584, TS2591, TS2580, TS2552, TS2448 and TS2454 with the unknown-name
  codes `TS8022`, `TS8004` and `TS8002`, `Map`, `document` and `process` among them; TS2339 and
  TS2551 with `TS8022` and `TS8035`, and TS2576, a static member on a value, with the same;
  TS2717 with `TS8023`, a field that a second declaration of one struct types apart; TS2567 with `TS8014`, a `declare enum`; TS2353 and TS2561 with `TS8010`; TS2694 and TS2749 with
  `TS8002`; TS2456 on each alias of a circle, and TS2315 on such an alias, with `TS8002`; TS2349 with `TS8004`; TS7009, TS2351, TS2693, TS2511 and TS2708 with `TS8035`, a
  `new` of a function, a value, a type, an `abstract` class or a namespace of types, and TS2708
  with `TS8022` too, such a namespace read as a value; TS2684 with `TS8035` too, a static that
  builds its value with `new this()` (change 0020) called through an `abstract` class; TS7009
  and TS7017 with `TS8022`, a `new` of a name a file compiled on its own imports and cannot
  see, or of a member of `globalThis`; TS2693 with `TS8022` and `TS8004` too, a type the
  library declares read or called (`Number(x)`); TS2588 and TS2540 with `TS8005`;
  TS2391 with `TS8020`, a function with no body, on any of its signatures;
  TS2554 with `TS8019`; TS2322 with `TS8003`; TS2345 and TS2769 with `TS8003`, `TS8019` and
  `TS8036`; TS2365 and TS2367 with `TS8003`, for a comparison of a vector with a vector of
  another size or with a scalar; TS1215, TS1210 and TS1100 with `TS8068`, a declaration that
  binds `eval` or `arguments`, and with `TS8022`, a write of one nothing declares; TS1361 and
  TS1362 with `TS8022`, a value read of a type-only import), where one
  span contains the other, are one mistake. TypeScript's span is widened
  to the whole call for a code about a call, since TypeScript reports a failed overload on the
  callee (`max`) and the compiler on the argument at fault (`w`), and to the whole `new` for a
  code about its target, since the compiler refuses a `new` whole (`TS8022` on `new Date()`)
  and TypeScript names the target or a name in it (TS2304 on `Date`). The compiler's report is
  kept, always: it is what `compile()` and the build report, it names the remedy in the
  surface's words (Rule 12.1), where TypeScript's spells a brand's internals, and it is already
  the authority on what combines (TS2365 above). That holds for a misspelled name too. The
  compiler names the fix itself, at every place a name is written: TypeShade's spelling of a
  GLSL or HLSL name first (`FOREIGN_NAMES`, #218; `fmod` is the `%` operator, where
  TypeScript's guess by letters would be `mod`, which floors), then the name of the same kind
  spelled like it, by TypeScript's own spelling rule with a swap of two letters as one edit
  ("Did you mean "clamp"?"), so TypeScript's TS2552 has nothing to add. TS2741, TS2739 and
  TS2740 are TS2322 reported under the reason, members the value lacks, and are read as
  TS2322 by the table and the filters of §6. A return of the wrong type is one of these: the
  compiler reports it on the `return` it is about, as TypeScript does, not on the function's
  name, which with two returns would not say which. In a file with no `import` or `export`, a
  declaration of a type name of the library is `TS8023` (change 0217). A statement reaches the
  name when it writes it, or writes a name that such a statement declares. In those statements
  TypeScript's semantic errors (TS2xxx, TS7xxx, TS18xxx) are dropped, except the errors about a
  name or a module that is not found (TS2304, TS2305, TS2307, TS2503, TS2552, TS2724 and the
  like), which tell of another mistake. Its syntax errors and the compiler's reports stay.
  Where the compiler reports a member of an interface that carries a library type name, TS2687
  and TS2717 on that member are dropped.
  A class is paired by the member or the class a report is about. TypeScript reports a member
  on its name or on a modifier (TS1244, TS1245, TS1253, TS1267, TS1318, TS2512 and TS2676, an
  `abstract` member written where it cannot be), a name declared twice on each of its
  declarations (TS2300, TS2392 and TS2393), and a class that leaves an abstract member
  unimplemented on the class (TS2515 and TS2654). The compiler's `TS8035` names the member
  once, on one of its declarations, and the class, or the member of a base that is `abstract`
  and has a body, which each class below it inherits. A `return`, a `break`, a `continue`, a
  `with`, an `import x = require("./m")` and an `export as namespace` at the top level
  (TS1108, TS1105, TS1104, TS1101 and TS2410, TS1202, TS1315) are the compiler's `TS8014`.
- **TypeScript's own knock-on.** When TypeScript cannot type something itself, it still gives
  the value a type, and the place the value reaches reports again. A call it fails to resolve
  (TS2769, TS2345, TS2554) it types from a signature that did not match: `return max(v, w)`
  with a `vec2` `w` added a TS2322 on the `return`. A name or a member it cannot find (TS2304,
  TS2552, TS2339, TS2551, and TS2349 for a callee it cannot call) it types `any`, and an
  arithmetic operation on an `any` a `number`: after `const c = lerp(a, b, t)`, which the
  compiler refuses, `vec4(c * x, 1.)` added a TS2345. A TypeScript error about a value that
  comes from such a failure goes: directly, through a local declared with no type, through an
  operation or a member or an element of it, and through an overloaded call it was handed to,
  where TypeScript picks an overload by the `any`. TypeScript's own failure is the test, never
  a compiler error inside the value, because the compiler refuses what TypeScript types
  correctly: a function imported from another shader file is `TS8004` to the single-file
  compiler (#187), and TypeScript's TS2322 about what it returns stands.
- **A call cycle.** The compiler accepts a call cycle (Rule 8.4, change 0163). It refuses with
  `TS8031`, as not supported yet, a function in a cycle that writes no result type, and a cycle
  through a function that writes a parameter. With no written result type, TypeScript adds TS7023
  ("implicitly has return type 'any'") on each member of the cycle. It goes when a `TS8031` cycle
  the compiler refused has the declaration as a member, found by the declaration and not by the name the message shows (#1298).
- **An operation the compiler refuses.** An operator WGSL has no overload for on its operands'
  kind is the compiler's `TS8003` (Rule 7.1): `a + b` on two class instances, `a * b` on two
  bools, `-a` on a struct. TypeScript's refusal of the same operator (TS2365, TS2447, and
  TS2362 or TS2363 on an operand) goes, and so does a report about the operation's value, which
  TypeScript types from the operator alone, a `number` whatever the operands: `(a & b).x` is
  TS2339 on a `number`, `return c` for a `const c = a * b` in a function that returns a `bool`
  is TS2322, and `b[0]` for a `const b = -a` is TS7053. It goes in place, through a member or
  an element, through a local declared with no type and through a further operation, the walk
  of the rule above with the compiler's refusal of the operation as the failure.
- **A decorator the compiler refuses.** A decorator nothing reads is the compiler's `TS8028`
  (Rule 6.7), with a sentence that says what the attribute is and where its intent goes: on a
  declaration that takes none (`@group(2) declare const u: uniform<U>`, a `const` at any depth,
  an enum, an interface, a type alias, a namespace, a local function or class, a class
  expression, a `static` field), on a constructor, an overload signature, an abstract member, a
  mixin or an index signature and on a parameter of one of those, one that is not a name
  (`@N.k`), a WGSL attribute written another way here (`@size`, `@group`), and an attribute
  written where the place does not apply it (`@location` on a class, `@builtin` on a parameter
  of a function that is not an entry); and `TS8035` on a method's, at its first decorator.
  Whatever TypeScript says inside that decorator goes, or inside any decorator of that method:
  TS1206 ("Decorators are not valid here"), TS1249 (a decorator on an overload), TS1239 (a
  parameter's), TS2304 or TS2552 on a name the ambient library does not declare, and TS2318 for
  the `TypedPropertyDescriptor` TypeScript checks a method's decorator against, which carries no
  span. A malformed `builtin` argument is `TS8024` on the whole decorator; a malformed
  `location` argument is `TS8028` there. These refusals absorb TypeScript's reports inside
  that decorator too. In the attribute-type spelling, TS2344 on the first type argument
  merges into the compiler's argument-shape refusal, or its `TS8024` on the exact unknown
  builtin-name span, and TS2344 on the options argument of `location<…>` merges into the
  `TS8028`, `TS8010` or `TS8020` that the compiler gives for an option inside it. For a wrong
  option value, the editor shows the compiler's sentence and no TS2344. TS2344 stays only where
  the compiler takes the form, such as an options type of the author's own with a narrower
  constraint (`type Opt<T extends "flat">` written as `Opt<"linear">`). That name-span merge
  applies only to the attribute type, so a user-defined type named `builtin` retains its own
  constraint error. Independent value-type and option errors remain visible.
- **What the compiler refused whole.** A TypeScript error about something the compiler refused
  together with what it holds (proposal 0008) goes: one inside a refused `throw`, `await`,
  `yield`, template string or spread, inside an async function or a generator, or inside a
  statement a namespace does not hold (`export let T: array<f32, 3> = [...A, 3.]`), so
  `throw new Error("x")` is the compiler's one sentence and not also TS2304 for `Error`; one
  about a value that holds such a node, the TS2322 on a list with a spread; a global type
  TypeScript cannot find (TS2318, `Promise` for an async function) when a form that names one
  stands inside a compiler error; TS1103 on the head of a `for await` the compiler refused, and
  TS2407 on the head of a refused `for…in` over a scalar (`for (const k in 1.)`); and
  TypeScript's type of the rest element of a list the compiler refused as an assignment target.
  A `var` the compiler refused is lowered as the `let` it would have been, and TypeScript's
  TS2454 at a read of it after its block and its TS2403 on a redeclaration go too.
- **`eval` and `arguments`.** A declaration that binds one is the compiler's `TS8068` (Rule
  2.1), and the declaration still lowers. TypeScript reports each later write of the name as it
  does the binding (TS1215, `arguments = 2.`, `arguments++`), and takes a read of `arguments`
  in a function for the function's own object, `IArguments`, so `vec4(arguments)` fits no
  overload. Both go while the compiler refused the file's declaration of the name, and so does
  TypeScript's word on a read of `arguments` the compiler found no declaration of (`TS8022`).
- **A declaration read as a value.** An enum, a class or a namespace the file declares, read
  where a value is, is the compiler's `TS8022` saying what it is,
  `"E" is an enum, whose values are its members: E.A.`, and a function the compiler's `TS8099`.
  TypeScript types the read as the declaration itself (`typeof E`, `() => f32`) and reports
  where that value goes: the TS2322 of `const k: f32 = E`, the TS2362 of `TAU * 2.`, the TS2367
  of `m === Mode`, an argument's TS2345. Each goes when the value it judges holds the read.
- **A GLSL or HLSL name the compiler did not read.** The compiler reads a name where it lowers
  the construct that holds it, and it does not lower every construct it refuses: an `fmod` in a
  `try`, a `for…of` over a list, an object spread, a `typeof`, a `new Map(...)`, a labelled loop,
  or a list with no type annotation (`const w = [fmod(a, 2.), fmod(b, 2.)]`, in a body or at
  the top of the file) is read by no one but TypeScript. Its TS2304 or TS2552 for a name of
  `FOREIGN_NAMES` (#218) becomes the compiler's sentence for the name, under the code the
  compiler gives it and on the name: `TS8004` and `Unknown function "fmod".` with the remedy
  `HLSL's fmod is the % operator, which truncates like fmod; mod() floors.` Where TypeScript said
  "Did you mean 'mod'?", the one spelling that compiles and answers otherwise for a negative
  operand, and for `lerp` said nothing of the fix. It is the sentence `compile()` gives the name
  once the construct is fixed, from the same builders (`foreignNameReport`), so an agent that
  reads `typeshade check` fixes the construct and the name in one round. It changes a report only
  where a refusal of the compiler's covers the name, since with none `compile()` accepts the
  program and a `typeshade` error would say what it does not, and only for a name of the table,
  whose TypeScript sentence is otherwise the compiler's less its remedy. The base of a generic
  is such a name too, `groupshared<f32>` in a `try`, and so is one written in the arguments of a
  generic the compiler refused at its name (`shared` in `foo<shared<f32>>`: the refusal is on the
  name, and the compiler reads none of what the generic holds). An argument of a generic that
  says what it takes of one (`vec3<float>`) gets no sentence from this rule: that generic's is
  the compiler's one diagnostic for it (Rule 12.4).

`typeshade check` reads the same merged list, and adds from `compile()` only what the service
cannot compute: the backends' `TS8015` (for each entry, where `compile()` only asks which entry to
emit), and the opt-in deprecation warnings of Rule 13.10 when a
window is open (none is today). That check is exported from this
subpath as `checkDocuments(docs, options)`, and as `checkOpenDocument(service, doc, options)` for
a tool that keeps its own service and documents open across requests, such as the MCP server of
this repository (`src/mcp/`); calling it, rather than assembling the list again, is what keeps two
tools from giving two answers about one file (Rule 12.7). `FOREIGN_NAMES`, the GLSL and HLSL
names the compiler's refusals translate (#218), is exported beside it.

A test whose subject is TypeScript's own view (the ambient lib, the filters of §6) reads the two
halves unmerged, through `createTypeshadeLanguageServiceWith(host, analyze, { merge: false })`.

| Method                                                              | TypeScript Language Service (over the ambient lib)                                                                                                                                                                                                   | TypeShade layer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getDiagnostics`                                                    | syntax and semantic diagnostics, filtered (§6)                                                                                                                                                                                                       | `compileTsSource`-style analysis of the front-end only (no emit), with `range` from `node.getStart()`/`node.getEnd()`; stage-3 checks: builtin name allow-list (`WgslBuiltinName`), builtin-to-stage compatibility, `@compute` workgroup shape, missing return annotation as an error                                                                                                                                                                                                                                                                                                                                                                      |
| `getCompletions`                                                    | user symbols in scope (functions, struct fields, resources, locals), keywords                                                                                                                                                                        | context items: after `@` the attribute list, inside `builtin<"` and the decorated `@builtin("` the `WgslBuiltinName` list filtered by the enclosing stage, in a type position `SUPPORTED_TYPE_NAMES`, snippets for `vec2/3/4(...)`, entry function templates                                                                                                                                                                                                                                                                                                                                                                                               |
| `getHover`                                                          | quick info for a symbol the document's program does not declare (a host-side one), for a member, and the documentation section of every hover                                                                                                        | the COMPILER's type for every name the front end declared in this document, read off `CompileTsSourceResult.symbols`, and for a field, a function, a module constant, a module variable, an override and a binding that another file of the document's program declares; for a constant of no fixed type, its declaration in TypeShade's words and each read at the type the compiler gave that read (change 0134 item 4); documentation table for GPU types, attributes and builtins, shared with the site's reference pages; a resource binding's address space and `@group`/`@binding` slot; the location of a user-defined input or output of an entry |
| `getDefinition`                                                     | TypeScript, then a filter by position: at a type position only the declarations of a type (an interface or a type alias), at a value position the others, and at a call the one declaration that TypeScript resolved for it (`getResolvedSignature`) | a bare decorator (`@fragment`, `@vertex`, `@compute`, `@invariant`) resolves by scope through the checker (TypeScript 5.6.3 throws at it), takes the declaration whose first parameter is the decorated target, and a string literal of `builtin<"position">` gives the declaration of the type `builtin` (change 0201)                                                                                                                                                                                                                                                                                                                                    |
| `getReferences`, `rename`, `getDocumentSymbols`, `getSignatureHelp` | TypeScript; signature help adds each `@inout` and `@out` qualifier, also for an imported function                                                                                                                                                    | symbol kinds re-labelled (`entry`, `resource`, `struct`) using the front-end's collected declarations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `getSemanticTokens`                                                 | TypeScript classifications                                                                                                                                                                                                                           | GPU types as `type`+`gpu`, entries as `function`+`entry`, resources, builtin strings inside `builtin<"...">` and the decorated `@builtin(...)`; a method, and a field that holds a function, as `function`; a name that is a type alias and a function (`f32`, `array`) as `function` at a value position and `type` at a type position                                                                                                                                                                                                                                                                                                                    |
| `getCompiledOutput`                                                 | none                                                                                                                                                                                                                                                 | `compileTsSource` / GLSL emit, on demand                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

The type in a hover's first line is the front end's, not TypeScript's. The ambient GPU scalars
brand `number` optionally (`number & { readonly [f32Tag]?: true }`), so a bare literal is
assignable to `f32` without being one, and TypeScript infers `number`: `let x = 1.` used to hover
as `let x: number` while the compiler lowered it as `f32`. The front end records every name it
declares with the `ShaderType` it gave it and the span of the declared identifier, and
`getHover` joins the two through `getDefinitionAtPosition`, so the same `let x: f32` shows at the
declaration and at every use, and two shadowing declarations of one name are told apart by the
span TypeScript resolved to. A function with no return annotation hovers as the type its body
returns (Rule 8.19), which is the one TypeScript infers too; it hovered as `void`, beside a TS8021
warning, before that rule.

A caret at the END of a name answers for that name, the rule TypeScript's own quick info
follows. The shared `nodeAtPosition` helper tests a half-open span, so one offset past `k` in
`let k = 1.` is the whitespace after it and the hover used to fall through to TypeScript —
`let k: number` where the compiler lowered an `f32`
([#56](https://github.com/typeshade/typeshade/issues/56)). `getHover` resolves through
`touchingNodeAtPosition` now: a position inside a token still belongs to that token, and only a
position that lands in no identifier looks at the one ending exactly there. The end of a name is
where an editor leaves the caret after typing it, so it is the position a reader is most often
at. `nodeAtPosition` itself is unchanged, for the callers written against its half-open rule.

A call of a generic function of the author shows the types that the compiler gives, in the hover and
in signature help (`hover/generic-call.ts`), for a function and for a method of a generic class. Both
write the line from the declared parameter types. A type parameter takes the written type argument,
or else the type of the argument. A type parameter with no known type shows as its name, and no line
holds a literal type, `number` or `boolean` for it.

The compiler lowers nothing in a file with a syntax error, in a generic declaration that nothing
uses, or beside some errors. A type parameter then takes a type only where it is certain
(`hover/checker-type.ts`, `hover/operand-type.ts`): a named or a branded type, `bool`, a numeric
literal that alone binds it, or an operator on such operands. TypeScript types an operator as
`number`, so an inferred `number` shows as the name of the type parameter. The call of a method that a base class declares follows the `extends`
clauses (`hover/receiver-types.ts`). A syntax error does not refuse a call.

Inside the type arguments of a library generic, signature help shows the names of the type parameters
and what each argument is, and no TypeScript declaration (`signature-help/ambient-type-help.ts`). A
default that is not one plain type shows as `?`. The form stays when the author writes more type
arguments than it declares. In a binding call, the group and the binding show
`i32`.

On a call that the compiler refuses, signature help lists only declared forms. It does not put the
types of the written arguments into a form. A call is refused when the compiler gives it no type and
an error lies wholly inside it: an error of an enclosing expression does not refuse it. A written
type argument of an author generic still binds its type parameter.

The hover of a type alias shows the alias as the author wrote it, on one line, with the type names in
the spelling of TypeShade (`quick-info/written-alias.ts`). Comments inside the type are not shown.

Rename of a name in `const { v } = s` or in the literal `{ v }` changes one of the two names that `v`
stands for. A rename of the local writes `v: zz`. A rename of the field writes `zz: v`
(`rename/shorthand.ts`).

One text for one name (change 0201, Rule 12.7). A hover, a signature in signature help and a
completion item's `detail` and `documentation` read one model of the name, `HoverName`
(`src/language-service/hover/name-model.ts`), and one renderer (`render-name.ts`). A hover has
four sections, in this order, with an empty line between two of them, and a section with no
content is left out:

1. the signature, a `ts` code block with one line;
2. the compiler's facts (the resource line of a binding, the paragraph of an object parameter that
   its function writes, the location lines of an entry's input or output);
3. the summary of the TSDoc of the name's declaration;
4. the tags of that TSDoc, one paragraph each, in the order they are written: ``*@param* `name` — text``,
   `*@returns* — text`, `*@see* — [text](the link)` and `*@tag* — text` for every other tag. A
   builtin's `@remarks`, which holds the specification's text, is not shown: it is for go to
   definition and the site.

The signature line of a builtin is written in the compiler's types, not TypeScript's. At a call
the compiler lowered, it is the form of the builtin that the argument types the compiler gave
select (`resolveBuiltinRow` of `src/core/builtins/resolve.ts`), with the parameter names of the
declaration: `function normalize(v: vec3): vec3`, `function mix(a: vec3, b: vec3, t: f32): vec3`,
`(method) Math.sin(x: f32): f32`. Away from a call it is the first form with the first admitted
type of each type parameter, then `(+N overloads)`. Signature help lists one signature for each
form, and the active one is the selected form. A type is spelled by the name the ambient library
declares for it (`vec3`, `vec3i`, `mat4x4`, `vec3f64`). A GPU type, an attribute and a built-in
value's id hover in the same four sections: `type vec2`, `@fragment`,
`(builtin value) "position": vec4`.

The documentation, the parameters and the links are the TSDoc of the declaration in the ambient
library. `ambient.ts` writes that block above every declaration it generates, from the tables in
`docs.ts` (`FUNCTION_DOCS`, `CONSTANT_DOCS`, `MATH_MEMBER_DOCS`, `TYPE_DOCS`, `ATTRIBUTE_DOCS`,
`BUILTIN_DOCS`) and the parameter names of `docs/parameter-names/`, so go to definition opens the
text that the hover shows. `docs.test.ts` asserts that every `declare function`, every declared
constant and every `Math` member in `SHADE_DTS` has a block, and that the key set of
`FUNCTION_DOCS` equals the set of declared function names, so a new builtin cannot land
undocumented. A host-side TypeScript symbol keeps TypeScript's own signature line. The completion
item's `detail` is the hover's signature line away from a call, and its `documentation` is
sections 3 and 4 of the hover. Per-form texts for each parameter are a later step of the change.

A name that another `"use typeshade"` file declares reads the type it has in that file. A program is
a document and the shader files it imports (Rule 3.9), and the cached analysis of a document is
the analysis of its program. This document's table holds this document's spans only, so the
hover joins by the declaration: TypeScript resolves the hovered name to a file and an offset,
and the linker's map (`LinkedProgram.map`) gives the symbol the front end declared there
(`importedSymbolOf`, `src/language-service/hover/imported-symbol.ts`).

- It serves an imported field, function, module constant, module variable, override and
  binding, read by name, through a re-export or through `import * as`. `HALF` of
  `export const HALF = 0.5` hovers as `const HALF: f32` at a read beside an `f32`, in either
  file, where TypeScript's quick info was `(alias) const HALF: 0.5`. It is a constant of no
  fixed type, so it hovers as the next paragraph says.
- A function shows the `@inout` and `@out` qualifiers of its parameters (Rule 8.25).

A constant of no fixed type (`const K = 3`, Rule 5.1) has no one type: each read takes the type
the written number takes there. Its symbol carries the type of its emitted `f32` declaration,
which is the type of an `f32` read only, so the hover reads the compile's own table of these
constants instead (`abstractConstTableOf`, `src/compiler/ts/symbols.ts`; change 0134 item 4,
decision Q3). At the declaration, and at an import that names it, the hover is the language's
own words: `const K = 3 (i32, u32, f32 or f64 where it is read)`, and for a float-written
constant `const C = 0.1 (f32 or f64 where it is read)`. At a read it is the type the compiler
gave that read: `const K: u32` in `vi * K`, `const K: f32` in `x * K`, `const K: i32` in
`xs[K]`, `const C: f64` beside an `f64`. A read in a file that imports the constant takes the
type that file's program gives it. In the declaring file nothing an importer reads decides, as
in `compile()` of that file. A function-local `const`, a member of a namespace
(`const Tone.GAMMA: f32`) and a static field that no code writes (`static Z = 4 (…)` at the
declaration, `(property) S.Z: u32` at a read) read the same way. A name an import or an export
binds is marked as an alias at the import, as TypeScript marks every such binding:
`(alias) const Q = 4 (…)` for `import { K as Q }`, and `(alias) const K = 4 (…)` for
`import { K }`. The front end records each lowering of a read with the type a retarget or a
fold gives it (`noteIntegerRead`, `noteF64Read`, `noteCastRead`, and `noteFoldedRead` for a loop
step and a `switch` label, in `src/compiler/ts/abstract-const.ts`). A lookahead lowering records
nothing (`peekingReads`), except in a function's body that it reaches, which is lowered once and
kept (`unpeekedReads`). A read whose lowerings disagree keeps the words: a generic function's body
lowered at two types, a loop counter's start lowered again at its type on `main`, and a read
inside another such constant's initializer.

Candidate construction for constant-division remedies lives in
`src/compiler/ts/remedies/candidates.ts`. The analysis supplies the constant and origin facts.
`src/compiler/ts/remedies/validate.ts` checks the module's edits together through a compiler callback.
It removes projected annotations, maps errors back to the original offsets, and owns the bounded
edited-program cache. An edit that writes a conversion which a declared function hides is not
verified, and `src/compiler/ts/hidden-casts.ts` takes it out of the sentence (Rule 9.5). The CLI and
editor share this validation path. Constant tracking and use
analysis remain in `src/compiler/ts/abstract-const.ts`.

Source spelling has a separate compilation context in `src/compiler/ts/written-context.ts`.
It owns linked-file origins, written class names and `authorTypeText`.
Linked origins and class-name tables keep independent synchronous scopes; each restores its
previous value after nested compilation or an exception. `src/compiler/ts/context.ts` re-exports
these helpers for existing lowering callers. The compiler entry point imports the scopes directly.

Function signatures and entry IO are read by `src/compiler/ts/lower/function-signature.ts`.
`lower/function.ts` coordinates declarations, specialization and body filling, and re-exports the
existing signature helpers for compatibility. Class and local-function readers use the signature
module directly. Inferred entry results are checked by the same module after their bodies settle.

The service owns analysis in `DocumentAnalyses` (`src/language-service/service/document-analyses.ts`), keyed by
the document and its import dependencies. Diagnostics, symbols, tokens, hover and output share
that result. `src/language-service/analysis-cache.test.ts` checks reuse and dependency invalidation;
this refactor does not add another cache or change diagnostic filtering.

After function bodies, inherited-body diagnostics and recursion checks are settled,
`checkEntryStageUses` in `src/compiler/ts/stage-restrictions.ts` validates entry-stage restrictions.
It retains separate walks for fragment/vertex restrictions and compute-only resources and barriers.
The walks preserve their existing order and call-resolution rules. Shared emitted-call-name
collection lives in `src/compiler/ts/function-call-graph.ts`; inherited-body diagnostics use it too.
Its last two steps are `warnClearedReads` (`src/compiler/ts/lower/optional-values/cleared-read-warning.ts`),
the `TS8083` warning, and `warnLostWrites` (`src/compiler/ts/lost-writes.ts`), the `TS8082` warning.

A function whose callers decide its result (Rule 8.19, change 0134 part 4b) hovers as the one type
they gave it, `function g(): u32`. One whose calls ask two or more types, or an exported one whose
calls ask a type other than the `f32` it keeps for the host, is lowered once for each,
so its symbol and each local of its body carry a type per copy. The hover reads the compile's own
table of copies instead (`resultCopiesAt` and `copyCallAt`, `src/compiler/ts/symbols.ts`): at the
declaration, `function g() (u32 or f32 where it is called)` (for a method
`(method) C.m() (…)`, for a getter `(getter) C.g (…)`, for an arrow function
`const f: () => (…)`); at a call, the result of the copy that call takes, `function g(): u32` in
`vi + g()`; at a local the copies type apart,
`let k (u32 or f32 where "g" is called)`. A call in a body that is itself copied, which takes two
copies, keeps the words. A call of a generic function's instance shows the call's type arguments
and the instance's parameter types, `function m<f32>(a: f32): u32` (`copyCallParamsAt`). A call of such a function, a method or an
arrow function that an imported file declares, a call through a namespace import included, shows
the copy the call takes in this document's program (`mapResultCopies`), with the call's type
arguments where it writes them.

- A binding shows its resource line, with the slot it has in the hovered document's program.
- The name is the one the hovered document writes. `bp` of `import { bump as bp }` hovers as
  `function bp(@inout v: f32): void`, as signature help shows it, and `k` of
  `import { HALF as k }` as `const k: f32`.
- A struct, in the type of a value and as the owner of a field, is named from its declaration
  (`structNamesOf`), never by a search of the text:
  1. The compiler's type carries the name the module emits. The linker's map gives the
     declaration behind it: the file and the offset where the author declared the struct, and
     its declared part as the author wrote it, the namespaces around it and its identifier
     (`Stage_VsOut`, where the module emits `lib_Stage_VsOut`).
  2. Where the hovered document imports that declaration under exactly one name, the struct
     reads by that name, wherever it stands: `(property) L.dir: vec3`, `let far: L` and
     `function lum(l: L): f32` for `import { Light as L, lum }`, and `Lamp` for
     `import { Lamp }` where another file has `export { Light as Lamp }`. Otherwise it reads by
     its declared name: a struct the document does not import by name (one it reaches through
     `import * as`, or only as the type of an imported function's parameter), and a struct it
     imports under two names.
  3. So a name the linker generated is never shown as a struct's declared part. The module
     emits a declaration under a name of its own where two files declare one name
     (`lib_Light`, `lib_Light_2`, `lib_HALF`). And a name an author wrote is never changed: a
     field's, a parameter's, the hovered symbol's own, and any identifier that holds such a name
     as a part (`lib_Light_gain`).
  4. The arguments of an instance of a generic class keep the module's spelling, since the
     table records no link from an instance to the declarations of its arguments: `Crate_f32`
     for `import { Box as Crate }`, and `Box_lib_Light` where the argument is a struct the
     linker renamed.
  - When a document imports one declaration under two or more names, the struct reads by its
    declared name (the owner's decision of 2026-11-10).
  - The names a document imports are read again whenever any document changes, since they are
    places in other files.
- A function's parameters are those of its declaration: each with its qualifier and the name
  the author wrote. The front end keeps no parameter that takes a function, so the hover
  joins the parameters it kept to the declaration by their place, not by their position.
- A call of an overloaded function reads the implementation, the declaration with a body,
  which the front end lowers: `function bump(@inout v: f32, k: f32): void`, in one file and
  across an import. Signature help lists every overload signature, as TypeScript writes each,
  with no qualifier, and TypeScript marks the active one.
- The hover has no marker of the import: TypeScript's `(alias)` and `import HALF` lines are
  not shown, so one symbol has one text.
- A field that its own file's program gives no symbol, since the front end records a field
  only where a program uses its struct, is read in the programs of the open documents that
  import the file, as its location line is, where they give it one type.
- An import that the hovered document's program does not keep, since no code uses it yet, is
  read in the declaring document's own program when that document is open. A declaration the
  hovered program keeps and the hover refuses (instances of different types, a member, the
  name of a struct) is never read there: another program's instance is not this one's type. A binding has no
  resource line then: the hovered document's program does not bind it. When the declaring
  document is not open, such an import keeps TypeScript's quick info.
- The hover asks TypeScript for one definition for each identifier of a program that links
  another file. What it reads of other documents is cached analyses, each made once for each
  version of its document:
  - a name the document's program declares reads this document's analysis alone;
  - an import the program does not keep reads the declaring document's analysis, and no other,
    and a name the program keeps (an imported type name included) reads no other analysis;
  - a field reads the analyses of the open documents that link its declaring file, as its
    location line does.
- The names a hover needs are made once: an index of a program's structs and parameters for
  each analysis, and the names a document imports for each version of the document, and only
  when a hover has a struct to name.

Six kinds of name keep TypeScript's quick info instead. One that no file of the document's
program declares (a host-side declaration) is in no table. A member is recorded under a longer
name than the hovered one (`Ray.reach` for a method, a getter and a static function, `Ray_UP`
for a static field, `Tone_map` for a member of a namespace, `Mode_Lit` for a member of an
enum), so it reads as TypeScript's quick info across an import. In the file that declares it,
it has the same name, also where the file declares a name of the member's short name. There a
constant shows TypeScript's name and the compiler's type, `const Tone.GAMMA: f32` for a file that declares a constant
`GAMMA` beside `namespace Tone`, and a function as `function Tone.map(x: f32): f32`. The
hover shows neither under its flattened name (#1221). A member that is a constant of no fixed type is no such
case: it reads as the paragraph above says, in every file. A declaration that the front end lowered as instances of different types, a generic
function or a field of a generic class with two instances in the program, has no one type: each
use keeps TypeScript's quick info, in one file and across an import. A call shows the types of
that call (`twice(x: vec3): vec3`). A field that the instances
type alike (a field of a mixin, a field of a generic class whose type is no type parameter)
keeps the compiler's type, and TypeScript's name for its owner, since no one struct owns it:
`(property) Box<f32>.n: vec2`. The name of an imported
struct, class, namespace or enum keeps TypeScript's `(alias)` and `import` lines. One
the front end could not lower is never recorded
either, so `for (let j = 0; ...)`, which the loop-induction check rejects, still hovers as
`let j: number`, and so does `let a = d * 2.` where `d: f64` and the multiplication was refused:
the front end's own diagnostic on the same line says why. And a data class name keeps
`class Vertex`, which already says what the compiler would. The documentation section of every
hover is TypeScript's too. A resource binding is the one place TypeShade adds a line of its own
under the type: its address space and `@group`/`@binding` slot, read off the front end's
collected bindings, not off TypeScript.

A user-defined input or output of a vertex or fragment entry gains one line too: what the value
is and its location, written (`location<n, T>`) or given by the compiler (Rule 6.6, change 0135).
The line is `vertex attribute at @location(1)`, `value between stages at @location(0)` or
`render target at @location(0)`, in the words of Rule 6.6's table. It shows on a field of an
entry's I/O struct, at the declaration and at every use (`v.uv`, in an entry or in a helper), and
on a bare entry parameter. A struct that stands in two places names both:
`vertex attribute and value between stages at @location(0)`. A fragment entry with a bare result
shows `returns a render target at @location(0)` under its signature. A field that writes a
location in a struct no entry uses shows `user-defined input or output at @location(n)`.

`getHover` computes no number. It reads the location off the IR of the cached analysis
(`CompileTsSourceResult.structs` and `funcs`), after the front end numbered it
(`giveEntryLocations`, `src/compiler/ts/entry-locations.ts`), with the reader `reflect()` and the
backends use (`ioAttrOf` and `retIoAttrOf`, `src/core/ir/entry-io.ts`). So the hover, the emitted
`@location(n)` and `reflect()` name one number (Rule 12.7). A value with no location in the IR
shows no line: a built-in value, a field of a struct no entry uses that writes none, and a field
or parameter the front end refused to number (`TS8010`).
`src/language-service/entry-location-hover.test.ts` and `entry-location-hover-places.test.ts` hold each case to `reflect()` on the same
source.

A field of a struct that another document declares (`v.uv`, where
`import { VsOut } from "./io.shade.ts"` brought the struct) reads the compiler's type in its
signature, as above, and gains the same line. A program is a document
and the shader files it imports (Rule 3.9), and the cached analysis of a document is the
analysis of its program. The number is the one that program has, which `compile()` and
`reflect()` of the hovered document give.

- The join is the declaration, not the name. TypeScript resolves the hovered name to a file and
  an offset. The linker kept, for every span of the linked source, the file and the offsets
  the author wrote (`LinkedProgram.map`, `src/compiler/ts/link.ts`). `linkedFieldAt`
  (`src/language-service/hover/linked-field.ts`) finds the field the front end declared there, through
  `linkedCompileOf` (`src/compiler/ts/source-file.ts`). A renamed import
  (`import { VsOut as V }`), a re-export, a namespace and a second struct of the same name in
  the importing file each reach the right field.
- A field whose struct no entry of the hovered document's program reads or returns is read in
  the programs of the other open documents that link the declaring file. This is the hover in
  the declaring file, `io.shade.ts`, whose own program has no entry. When every such program
  that uses the struct gives the field one number, the line names that number and everything
  the field is in those programs, and no file. When two programs give it two numbers, or one
  refused to number it (`TS8010`), no one number is true of the field there. The hover then
  shows one line for each program, with the file the program starts from:
  `vertex attribute at @location(1) in a.shade.ts` and
  `vertex attribute at @location(2) in b.shade.ts`. Each line is a paragraph of the hover's
  `contents`, and each says what the field is in its own program.
  - The lines stand in the order of the documents' uris, compared as strings. The order in
    which the documents were opened does not change the hover.
  - A file is named by its base name, which is what an import of it ends in. Two programs
    with one base name each take as many directories as tell them apart:
    `in lit/main.shade.ts` and `in unlit/main.shade.ts`.
  - A program that refused the field has the line `no location in b.shade.ts (TS8010)`. The
    code is read off that program's own diagnostic about the field (`refusalCode`), the one
    `compile()` of the program reports, so a field of a type that cannot cross reads
    `(TS8003)`. One open program that refuses the field gives one such line, and two give
    two. The program reports that diagnostic in the file that owns it (§8, #1186): at the
    parameter or the result that takes the struct, or on the name of the re-export that brings
    the entry in. The field is its related location. Where the field is declared beside the
    fragment entry that takes it, in a file with no vertex entry, that file owns the diagnostic
    and it is on the field (#1212).
  - A program that links the file and uses the struct in no entry has no line. A built-in
    value has none.
  - The hover in each program's own document shows that program's number, and no file. A
    document that is not open is no program to the service.
- The hover starts no analysis of its own. Each program it reads is the cache entry of an open
  document, the one that document's diagnostics, symbols and tokens read, made once for each
  version of the document and of what it imports.

`src/language-service/entry-location-hover-imports.test.ts`, `entry-location-hover-imports-programs.test.ts` and `entry-location-hover-imports-refusals.test.ts` hold each case to `reflect()` of
the linked program, and count the analyses.

Syntax errors are their own case, not part of the stage-3 checks above. `compileTsSource`,
`compileTsSources`, and `compile()` surface TypeScript's own parse errors (an unclosed
parenthesis, a missing brace) as TypeShade diagnostics carrying the code `SYNTAX` (`TS8030`), and
a file with one is not lowered or emitted at all, so `vec4(3.14` no longer produces WGSL the way
it once did. Inside the language service, `getDiagnostics` drops the compiler's `SYNTAX` copies:
the same errors already reach the editor from TypeScript's own syntactic diagnostics, under their
real `TS1005`-style codes, so a broken paren is never underlined twice.

The TypeScript program is one snapshot of the TypeScript 7.1 API (`session/program-snapshot.ts`).
Its root files are the ambient lib and the service's documents, served as a file layer over a base
snapshot that holds the ambient lib once. An edit reaches the program through `Snapshot.update`,
which keeps the syntax tree of every unchanged file. The service disposes its snapshot when its
last document closes, and a service that its host drops with documents still open disposes it
after the service is garbage collected, never during a request. A request reads one `ProgramView`
(`session/program-view.ts`) of that snapshot. The TypeShade analysis takes the document text, its
file name and its projection marks, and it does not read the program's tree.

## 6. TypeScript diagnostics that the ambient lib cannot silence

Measured on the official `hello.shade.ts` sample under `strict: true` with the current
hand-written declarations (see the Playground audit): TS2304 (`builtin` not found), TS2564
(class fields without initializers), TS2349 (`@location(0)` collides with the DOM global
`Location`), TS1206 (decorators are not valid here, for function decorators). Policy:

- The bundled ambient lib (`SHADE_DTS`, §9) declares the attributes as decorator factories and
  the GPU types as nominal branded types, so TS2304 and TS2349 disappear (the lib is compiled
  with `lib: []` so DOM globals never enter the program).
- The program is created with `strict: true`, `strictPropertyInitialization: false` and
  `experimentalDecorators: true`. A struct field needs no initializer and no `!`, so TS2564 never
  appears: an entry I/O field is filled by the stage that produces it, and a struct field is zero
  until written (change 0130, D3).
- TS1206 cannot be configured away for decorators on function declarations. The service drops it
  on a stage attribute or `@workgroup_size` on a function declared at the top level or directly
  in a namespace's body (exported or not), in every file, since that is the language's form of an
  entry (change 0130). It drops it on a decorator of such a function's parameter only in a file
  that still writes the decorated form of change 0111, while the compiler warns on it: the compiler reads every decorator there
  (`@fragment` on `namespace N`'s `fs` emits `@fragment fn N_fs`) and refuses one the place does
  not apply (`TS8028`). A decorator anywhere else is one nothing reads, which the compiler
  refuses (`TS8028`, or `TS8035` on a method), and the merge keeps its sentence alone (§5); on
  a static block, which the compiler refuses whole, TypeScript's TS1206 stays. Any other
  filtered code is listed in one table in the source with the reason, and a test asserts the
  sample produces zero TypeScript diagnostics.
- GPU scalars (`f32`, `i32`, `u32`, `f64`) are nominal too, but the brand property that keeps
  them apart is optional, not required (`ambient.ts`'s `scalarBrands`). A required brand made a
  return value, a local, or a `dot`/`length` result typed `number` fail to satisfy an
  `f32`-typed position on every ordinary program, since nothing in the authoring surface ever
  hands back a value that already carries the brand. An optional brand keeps `f32`/`i32`/`u32`/
  `f64` distinct from vector and struct types and from a bare `number` in the parameter
  positions the compiler cares about, while still letting a plain `number` widen into any of
  them; what it does not do is keep the scalar types distinct from each other, so a `u32` value
  is structurally assignable where an `f32` is expected. That is a false negative in the editor
  chosen over a false positive on valid code, and the compiler's own type checks still catch the
  scalar mixing that TypeScript's structural check lets through.
- A vector declares every swizzle the compiler takes, not only its components and the prefix
  swizzles: `v.yx`, `v.xx`, `v.zyx` and `c.bgra`, one to four picks of one family within its
  size, each typed by its length (`vec2` for two). Each vector type is an interface of its own.
  It writes out the single components, and it takes the longer picks from one mapped type over
  template-literal keys, `VecSwizzles` (change 0201, amendments 11 and 12). Measured on 2026-12-22,
  `tsc` checked the 128 example programs one by one in 16.7 to 18.1 s with that type and in 18.1 to
  20.3 s with each pick written out, on TypeScript 5.6.3; on 6.0.3 the two differ by less than
  the spread of the runs. On 7.1.2 the same check takes 12.8 to 13.1 s of processor time with that
  type and 16.6 to 17.0 s with each pick written out. A
  native vector also takes an index, a constant or a value (`v[i]`), as WGSL does. A completion
  lists the components and the prefix swizzles only, since the whole set is 680 names on a
  `vec4` (`completions/entry-filter.ts`).
- An object literal typed as a class that declares methods (`let rng: Rng = { state: 1 }`) is a
  class's value, which is its fields (Rule 6.9); TypeScript's TS2741 "Property 'next' is
  missing" (TS2739 and TS2740 for more than one) is dropped when every member it finds missing
  is a method or an accessor, and kept for a missing field.
- A storage array is writable in the editor exactly as it is in the compiler: `ambient.ts`'s
  `array<T, N>` declares a plain `[index: number]: T`, not a `readonly` one. `out[idx] = value`
  is the shape every compute kernel ends with (`examples/gallery/compute-reduction-twin/compute-reduction-twin.shade.ts`), and
  the compiler lowers it to a storage store, so the `readonly` this type first carried made
  TS2542 ("Index signature in type 'array<f32, number>' only permits reading") a false positive
  on the Playground's own compute sample. The brand and `length` stay `readonly`: neither is
  assignable in the source language, so `out.length = 2` keeps its TS2540. `length` is the size
  `N` of a sized array and `u32` on a runtime-sized one, the type the compiler reads it as
  (surface §20), so `src.length * 0.5` hovers the `u32` the compiler then refuses.
- A read of a module variable is clean in the editor on every TypeScript the package admits. A
  module variable with no initializer starts at zero on every target (surface §24): a
  per-invocation `let calls: u32`, and workgroup memory, `let tile: workgroup<array<f32, 64>>`,
  which takes no initializer, since WGSL gives a `var<workgroup>` none. A kernel writes such a
  variable through an element or a field (`tile[i] = x`), which TypeScript does not count as an
  assignment to `tile`, and `calls += 1` reads before it writes. TypeScript 5.7 and later, 7.1
  included, report a `let` that no statement assigns as used before being assigned (TS2454) in
  every function that reads it. The service drops every TS2454. A local read before its first assignment is the compiler's `TS8075` (Rule 7.6,
  proposal 0043), which reads TypeScript's rule and also counts an argument an `@out` parameter
  takes as an assignment; the editor shows that sentence in TypeScript's place.
- WGSL's phony assignment `_ = f(x)` (surface §19, §52) names `_`, which no source of the
  surface declares (`surface-names.test.ts`), so TypeScript reports TS2304 on it. The service
  drops that TS2304 on the `_` of a statement the compiler lowers as the phony assignment (the
  `_ = …` a statement is made of, or the body of an arrow that returns nothing) and nowhere
  else; the compiler then says whether the right-hand side is a call it can drop. Proposal 0008
  (§5) wrote that `_` would be declared in the ambient library; it is not, since a declaration
  would make `_` a name every position reads (Rule 2.1), and the filter gives the same answer,
  `_ = max(a, 1.)` clean in the editor, at the one place WGSL writes it.

### Vector and matrix arithmetic (issue #21)

`v * s`, `a + b`, `c.rgb * 0.5`, `m * v` and `v *= 2.` are the arithmetic a shader is written in,
and TypeScript rejects all of it. The ambient lib brands `vec2`/`vec3`/`vec4`, the `f64` vectors
and the matrices with a required unique-symbol property, and that brand is exactly what keeps a
`vec3` from satisfying a `vec2`; a branded object type is also not a `number`, which is what the
arithmetic check demands. Un-branding the vector types would take every real vector check with
them, so the service filters these diagnostics instead, deciding from the type checker rather
than from the syntax: each rule resolves the operand's TypeScript type and drops the diagnostic
only when that type carries one of `GPU_BRAND_TAGS` (`vecTag`, `matTag`), matched
structurally as the `__@<tag>@<id>` property the checker reports, never by type name, or when
the operand is itself an operation on such a type, which TypeScript has typed as a `number` or a
`boolean` and whose shape the rules restore from its own operands. Arithmetic is not the only
such operation: a comparison of two vectors is a `boolean` to TypeScript and a mask to the
compiler, and the bitwise and shift operators, `**`, `~` and `!` lose the vector the same way.
The operators are one table, `ERASING_OPERATORS` in `projection.ts`, which the projection below
reads too.

| Code     | Why it fires                                                                                                                                                                                                                                                                                                                          | Dropped when                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TS2362` | The left operand of an arithmetic operation is not `number` (`v * s`, `c.rgb * 0.5`, `v *= 2.`).                                                                                                                                                                                                                                      | The left operand's own type carries a vector or matrix brand, or the operand is an operation on one whose type TypeScript erased (`(a < b)` in `(a < b) * m`), whose shape the rules below restore. Per operand, not "either operand", so the string in `v * "x"` still reports through TS2363.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `TS2363` | The right operand is not `number` (`m * v`, `2. * v`).                                                                                                                                                                                                                                                                                | The right operand is a vector or a matrix the same way.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `TS2365` | The operator cannot be applied to the two types (`a + b` on two `vec3`).                                                                                                                                                                                                                                                              | The operator is one the front end gives its operands' own shape (arithmetic, a bitwise or shift operator, or a compound form of one; `ERASING_OPERATORS` in `projection.ts`), and either operand of the operation the code SPANS is a vector or a matrix. The spanned operation, not the innermost one starting at the same offset: a left-nested product starts where the operation it sits in starts, so asking the inner one made `n * 3. + v` report while `v + n * 3.` and `(n * 3.) + v` did not. A comparison draws TS2365 only when its operands really do not compare, a vector with a vector of another size or with a scalar, which is the compiler's `TS8003` as well, so it is not dropped here: the merge keeps the compiler's report of it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `TS2322` | An operation on a branded type is typed `number`, or `boolean` for a comparison, so the vector position it flows into (a return annotation, a local, a struct field, an assignment target, the return an arrow function's expression body stands for) looks unassignable.                                                             | The target type carries a vector or matrix brand AND the value either carries one too or applies an operator TypeScript types as a `number` or a `boolean` (`ERASING_OPERATORS`: arithmetic, the bitwise and shift operators, the comparisons, `-`, `+`, `~`, `!`) to a vector or matrix anywhere inside it (`normalize(a * 2.)` is already a `number` by the time the call is typed). `let n: f32 = v` keeps its TS2322: a scalar target is a `number` to TypeScript, so that mismatch is not the brand's doing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `TS2345` | The same `number` reaches a CALL: an argument position that wants a vector or matrix (`vec4(u.tint.rgb * k, u.tint.a)`, `normalize(v * s)`, `mix(a, b * 0.5, t)`, a user function's `f(v * s)`), or an inferred parameter a sibling argument already poisoned (`dot(a * 2., b)`, reported on the good `b`).                           | The argument applies such an operator to a vector or matrix anywhere inside it AND the SHAPE that operation would have produced (a `vec3 * f32` produces a `vec3`; `m * c` produces the vector, not the matrix; a comparison of two `vec3` the `vec3b` mask) is one the parameter at that index accepts. For an overloaded ambient constructor that matched no overload: when SOME overload accepts that shape there. Or: the parameter's type is one of the signature's own type parameters (`dot<T extends Numeric>`), the argument is branded, and another argument's arithmetic, of exactly this argument's shape, decided `T`. Either way every OTHER argument of the call has to fit its own position too, measured the same way, because TypeScript reports only the first argument that fails: a sibling in a position of the same type parameter has to have the shape that parameter settles on, and one in a position of a fixed type (`select`'s `cond`) the shape its own parameter declares. Arithmetic is required either way, so `vec4(1., c.a)`, `f(1.)` and `f(x)` with `x: f32` still report.                                                                                                                                |
| `TS2769` | No overload matches this call: the same `number` at a call whose callee is OVERLOADED. TypeScript names the parameter only when a single candidate has the arity of the call, which is why the vector constructors report TS2345 and the math functions, whose overloads share one arity, report this instead (`mix(a, b * 0.5, t)`). | The call does vector or matrix arithmetic somewhere AND some ONE overload accepts every argument once that arithmetic's shape is put back, each argument measured against that overload's own parameter and every inferred position of it settling on one shape. Asking a whole signature rather than each index against the union of all overloads is what keeps `mix(c * 0.5, vo.uv, 0.5)` reported: a `vec2` is a shape some overload takes second, but no overload takes a `vec3` first and a `vec2` second. Arithmetic is required, which is what keeps `mix(vec3i, vec3i, i32)` reporting, a call the front end lowers and Tint then rejects. The rule reads BOTH spans this code arrives on: TypeScript reports an overload failure on the ARGUMENT only when the first argument is the one that failed, and on the CALLEE identifier when a later one is, so `max(a, b * 2.)` with two `vec3` lands on `max` with no argument to ask about. The callee path drops the per-argument guard and rests on the whole-signature test alone, which is enough: the same call with a `vec2` `b` fits no overload and keeps reporting. Without that path 30 valid vector calls reported, every one of them arithmetic outside the first argument. |
| `TS2339` | A member read on a vector whose type an operation erased: `(n * 2.).xy`, `(a < b).x`, which TypeScript types `number` and `boolean`.                                                                                                                                                                                                  | The object's own TypeScript type is a `number`, a `boolean` or `any`, and the shape restored the way the rules above restore it is a vector. The front end checks every swizzle itself and names a bad one (`TS8022 .w out of range on vec3`), so a real mistake is reported once, by the compiler. A value TypeScript still types as a vector keeps its TS2339, and so does a matrix, which has no members.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `TS2447` | `&`, `\|` or `^` on two booleans: on two scalar `bool`s, `a & b`, or on two masks, `(a < b) & (c < d)`, since a comparison of vectors is a `boolean` to TypeScript, which refuses a bitwise operator on two booleans.                                                                                                                 | `&` or `\|`, whatever the operands: on two `bool`s they are WGSL's logical and and or, which do not short-circuit, and on two masks its componentwise and and or; the `&&` and `\|\|` TypeScript suggests take a scalar `bool` only. The projection (below) types a `bool` result as one, so the `number` TypeScript gave it is not a second error. `^` or a compound form only when either operand is a vector to the compiler, as the rules above measure it: WGSL has none of them on a bool or a vector of bools, the compiler refuses each (`TS8003`), and on two scalar booleans the merge keeps that sentence in place of this code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

**Arithmetic on a type parameter.** The rules above read a brand, and a value of
`T extends f32 | vec2` has none, so TypeScript reports `f * f * (3. - 2. * f)` and what it flows
into. No rule guesses which of these reports is false: the compiler decides
(`src/language-service/type-parameter-trial/`). A report is a candidate when its code is one of
TS1360, TS2322, TS2339, TS2345, TS2352, TS2356, TS2362, TS2363, TS2365, TS2367, TS2769 and
TS7053, it stands inside a generic, and the expression it is about reads a value of a type
parameter whose constraint holds numbers, vectors and matrices only. The declarations decide what
an expression reads, not the names. A generic that holds an `as`, a `<X>value` or a `satisfies` of
a type that is neither numeric nor a type parameter makes no candidate, because the compiler does
not judge each such claim. The default of a parameter of a local function makes none either
(#3494).

- When the analysis of the document lowered the body, for an instance that the program makes, the
  candidate is dropped. A mistake there has the compiler's own error.
- Otherwise the service analyses the text of the document once more, with a function added after
  each such generic. The function calls the generic once for each combination of members of the
  constraints. When the compiler lowers the body and refuses no instance, the candidate is
  dropped. When it refuses one, TypeScript's reports stay. The added text reaches no result of the
  service and no output of `compile()`.
- An instance that the compiler refuses outside the tried generics, such as one of an imported
  helper, counts against each tried generic that asks for it. When a new error belongs to no tried
  generic, the reports of each tried generic stay.

The work has a bound for each version of a document: one analysis of the text and at most one
more. The second one makes at most 64 combinations for one generic and 256 together. The generics
with the fewest combinations go first, and a generic past the bound keeps its reports.

`src/language-service/type-parameter-trial/taken-generics.test.ts`, `refused-generics.test.ts` and
`trial-programs.test.ts` in the same directory pin both halves, and `trial-bounds.test.ts` counts
the analyses.

A dropped diagnostic is not an unreported mistake. The compiler front end's own `TYPE_MISMATCH`
(`TS8003`) is the authority on which shapes combine, so `vec3(1.) + vec2(1.)` is reported once,
by the compiler, where leaving TypeScript's TS2365 in place would underline it twice.
`diagnostics-vector-arithmetic.test.ts` and `diagnostics.test.ts` pin both halves: every arithmetic shape above produces no
TypeScript-sourced diagnostic, and `v * "x"`, `1 * "x"` and `let n: f32 = v` still do.

**A name declared from such an operation.** `const lit = albedo * d` declares `lit` as the
`number` the arithmetic is typed, so by the time `lit` is used there is no arithmetic left to
recognize, and every use reported: TS2345 and TS2769 at a call, TS2322 at an assignment or a
return, TS2339 at a swizzle. The program the service builds reads the document with the
compiler's type written into such a declaration (the projection, below), so TypeScript types
`lit` as the `vec3` it is, and the filters read no type from the front end. A declaration the
projection cannot type is one the compiler refused (`const t = a * b` with a `vec3` and a
`vec2`): the compiler reports the product and says nothing more about `t` (#171), and the
filters read `t` as the operation it was declared from, so `return t`, `t.x` and `f(t)` are
measured as `return a * b` would be, and draw nothing beside the compiler's one report. A name
TypeScript typed from anything else, a call, a swizzle or a literal, is judged by TypeScript's
own type.

The TS2345 rule is narrower than the TS2322 rule it mirrors in one way, and deliberately: a
branded argument that reached a branded parameter with no arithmetic anywhere in the call is NOT
dropped. TS2322's both-branded case is covered by the compiler's `TYPE_MISMATCH`, but the ambient
math functions had no equivalent argument check in the front end when this rule was written
(`dot(vec3, vec2)` produced no compiler diagnostic at all; it is the compiler's `TS8036` since
#57), so TypeScript was the only thing reporting it, and a `vec2` still fails a `vec4` parameter
(`ambient.test.ts` pins that).

Comparing SHAPES rather than asking "is there a brand here, and arithmetic somewhere in this
call" is what keeps that guarantee once the call DOES contain arithmetic, which is the shape
almost every real line has. `dot(a * 2., b)` with two `vec3` is a false positive and is dropped;
`dot(a * 2., b)` with a `vec2` `b` is a real size mismatch and keeps its TS2345, because `vec2`
is not the `vec3` the arithmetic would have inferred for `T`. The same question is put to the
arguments TypeScript never reached (it stops at the first argument that fails a signature), so
`cross(a * 2., b)` with a `vec2` `b` is not silenced by the false positive on its first argument.
One false negative is left and is not otherwise visible: an argument AFTER the one this rule
dropped, wrong in a way that is not a vector shape (a string, a scalar of the wrong kind), is
still hidden, since TypeScript never reported it in the first place. For a user function and the
vector constructors the front end's own argument check (`TS8003`, `TS8019`) says it anyway, and
for the math builtins the front end's `TS8036` does (#57, roadmap 0.2 item 9).

What stays open, measured by running the service over every `.shade.ts` file on
`feat/porting-twins` (the corpus in issue #43, which carries the gradient twin too, and whose copy
of `hello-uniform-struct.shade.ts` is the un-annotated form). The first measurement, over the 17
files that branch then had, was 58 diagnostics: the TS2345 rule cleared 12 and the TS2365
spanned-operation fix 2 more, which took `hello-uniform-struct.shade.ts` to zero and left 44, as
two causes. 28 of them came from a product assigned to an un-annotated local, where the local is
declared `number`, the brand is gone at the declaration, and every later use reports (TS2339 on a
swizzle of it, TS2345 where it is handed to a call, TS2322 where it is assigned back); no rule
here can help with that, because by then there is no arithmetic left in the expression to
recognize, and `const col: vec3 = ...` restores the brand. (That cause is closed now, by the
projection below rather than by a rule: the program reads the document with the annotation
written in.) The other 16 were the generic math
signatures' own shape, which is not a diagnostic to filter but a declaration to fix, and they are
what the `mix` and all-scalar overloads below are for. `main`'s own `examples/` gate was already
green before any of this, because #18 annotated the one local that failed it (`const rgb: vec3 =
...`); what these rules and declarations buy is the twins, which cannot take that workaround, and
the reason #18 needed it.

Re-measured on the same branch's 19 `.shade.ts` files today, the corpus reports 16 diagnostics
across 7 files before the math declarations changed and 0 across all 19 after. Every one of the 16
was TS2345 and every one was the math signatures' shape: the un-annotated-local cause is no longer
in this corpus at all, the twins having been written with the annotation. The 16 split into the
two shapes the declarations now carry. 11 were `mix<T extends Numeric>(a: T, b: T, t: T)`
demanding a vector for the `t` that WGSL and GLSL take as a scalar, which is the line every
gradient, hillshade, ocean, tunnel, starfield, julia and domain-warp twin is written in
(`mix(u.bottom.rgb, u.top.rgb, t)`). 5 were a number literal beside an `f32` in one of the other
generic math calls: `T extends Numeric` has a primitive constraint, which is exactly the condition
under which TypeScript keeps a literal argument's literal type as an inference candidate, so
`smoothstep(0.3, 0.55, h)` on an `f32` `h` settled `T` to `0.3` and reported the perfectly good
`0.55` against it, and `step(horizon, y)` on a `const horizon = 0.58` reported `y`. Those
literal-against-literal messages read as fallout from the `mix` calls they sit inside, and they
are not: `smoothstep(0.3, 0.55, h)` alone reports the same thing. `feat/gradient-twin`'s own 10
files went from 1 to 0 over the same change.

WHAT THE LIB DECLARES for these functions, which is the half of that measurement the numbers do
not show. Since 0017, a math name's overloads are generated from Tint's overload table, one per
`core.def` row (`builtin-signatures.ts`): a row over a vector is generic in the vector it is called
with, and a row over a scalar gives each argument its own type parameter, which is what stops a
literal argument settling a type parameter to its own literal type (the job the all-scalar
`(x: number, ...): number` overload did before, and still does for a name the table does not
generate). The scalar row returns `ScalarOf<X, …>`, with one type parameter named for each argument (`X`, `Low`, `High`), the scalar of its first branded argument, or `f64` where any argument is one
(change 0063). `mix`'s rows give it `mix(vecN, vecN, vecN)`, `mix(vecN, vecN, f32)` and the scalar form.
`core.def` has no row for an emulated double. A row over an `f32` or over a vector of them takes the
double form too, where the fp64 pass lowers the name (`takesDouble`, which reads the lists of
`core/fp64/twins.ts`). What follows the generated overloads by hand is what the table has no row
for: `mix(vecN, vecN, number)` for the vectors of `f32` and of `f64`, `min`, `max` and `mod` of a
vector and a scalar, and the generic same-shape overload each name had before, last.

The vector-beside-scalar shapes deliberately NOT declared are the ones a GPU compiler refuses, and
they stay undeclared so that TypeScript is the thing reporting them: `clamp(vecN, s, s)` (Tint: `no
matching call to 'clamp(vec3<f32>, f32, f32)'`), `step(vecN, s)`, and `mix` on an `i32` or `u32` vector. The mirrored forms draw TypeScript's
TS2769 too, but do not depend on it: `mathResultType` types a call by the `core.def` row that
takes its arguments and, where none does, by its FIRST argument, so `min(s, vecN)`, `max(s,
vecN)`, `step(s, vecN)` and `smoothstep(s, s, vecN)` are already the front end's own `TS8003`.

Four shapes both GPU compilers refuse were silent in the editor until the front end's argument
check for the math builtins (#57, `TS8036`, roadmap 0.2 item 9), and nothing on the declaration
side could have closed them. `mix`'s blend factor is declared `t: number`, wider than the `f32`
WGSL and GLSL ES 3.00 require, and narrowing it to `f32` closes none of them, measured: the scalar
brands are optional (see the bullet above), so an `i32`, a `u32` and an `f64` are each assignable
to `f32` too. `mix(vec3, vec3, i32)` (Tint: `no matching call to 'mix(vec3<f32>, vec3<f32>,
i32)'`), the `u32` form, and the `f64` form therefore all passed TypeScript; so did a blend
factor whose vector brand the arithmetic already erased, `mix(a, b, c * 2.)` with a `vec2` `c`,
which types as `number`, matches the declared overload outright, and never reaches the TS2769
rule to be judged. All four are the compiler's `TS8036` now, which the service reports like any
compiler diagnostic. `ambient-vector-math.test.ts` pins each.

Two more gaps the ambient lib cannot close by itself, because both are about names the lib was
never going to declare: a misspelled attribute (`@vertx`) has no ambient declaration to resolve
against, so TypeScript says nothing about it at all, and the compiler's own `checkAttributeName`
(`builtin-check.ts`, called from both `structs.ts`'s field decorators and the entry function's
own decorator checks) reports it as `ATTRIBUTE_NAME` with a "Did you mean ...?" edit-distance
suggestion. A WGSL attribute the surface writes another way (`@workgroup_size`, `@size`,
`@group`, `@binding`, `@id`, `@must_use`) is not called unknown: the sentence says it is WGSL's
and where its intent goes (`@compute([64])` for `@workgroup_size` on an entry, `reflect()` for a
binding's slot; a kernel function takes `@workgroup_size([64])`). An attribute of the list written where the place does not apply it (`@location` on a
class or a function, `@fragment` on a field, `@builtin` on a parameter of a function that is
not an entry) is named by what it marks, and a decorator that is not a name (`@N.k`,
`@(fragment)`) as not applied. A struct field used as an entry's input or output with neither
`builtin<…>` nor `location<…>` is a user-defined value: on a vertex or a fragment entry the
compiler gives it its location (Rule 6.6, change 0135), and on a compute entry, which has no
user-defined input, the entry function's own check reports it as `STRUCT_FIELD_MISSING_ATTR`
before it reaches the backend as invalid emitted WGSL.

TypeShade's own diagnostic codes added since this document's first draft (`compiler/ts/codes.ts`;
each meaning copied from that file's own comment):

| Code     | Name                        | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TS8017` | `SWITCH_CASE`               | Invalid `switch` case: a label that is not an integer constant, does not fit the selector, or repeats another; an empty clause with no body below it to share (a trailing one, or one above `default:`); a body whose end is reachable above a clause with a body, which TypeScript would run on into and WGSL does not (Rule 7.3, #202); or `continue` in a switch no loop encloses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `TS8018` | `ASSIGN_TARGET`             | An assignment or `++`/`--` target that is not a writable name (not an identifier, unknown, or a non-writable parameter). Assigning to a known immutable binding is `CONST_ASSIGN` instead.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `TS8019` | `ARITY_MISMATCH`            | Wrong number of arguments, elements, or fields at a call or constructor site.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `TS8020` | `FUNCTION_SHAPE`            | A function declaration or parameter shape TypeShade does not support (missing name or body, optional/rest parameter, or a destructured parameter where surface §14 does not take one); a vertex entry whose bare result is written `location<…>`, which is the position or a location and never both (Rule 8.2, change 0167).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `TS8021` | `RETURN_SHAPE`              | A `return` shape problem: bare `return` where a value is required, a function that returns `undefined` and no value, or a compute entry with no return type annotation that returns a value.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `TS8022` | `UNKNOWN_NAME`              | Reference to a name TypeShade cannot resolve (identifier, struct field, or struct shape) that is not a function call (`UNKNOWN_FN`) or a type name (`UNKNOWN_TYPE`), in a body a call lowers or in one no call lowers; a name the library declares for TypeScript's own use (`Object`, `Math`, `Symbol`), or the file declares as an enum, a namespace, a class or a type, read as a value says what it is.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `TS8023` | `DUPLICATE_SYMBOL`          | The same function, binding, module constant or struct name declared twice in one scope. A struct counts whichever of the three spellings each declaration used: a class, an interface and a type alias of one name are one struct, not declarations that merge. Also, in a file with no `import` or `export`, a declaration of a type name that the ambient library declares (Rule 4.2, change 0217).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `TS8024` | `BUILTIN_NAME`              | `builtin<"...">` or the decorated `@builtin("...")` names an id outside WGSL's builtin vocabulary (`WgslBuiltinName` in `core/sot.ts`), or `@builtin(...)` has a malformed name argument.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `TS8025` | `BUILTIN_STAGE`             | A built-in value (`builtin<"...">` or the decorated `@builtin("...")`) used as the wrong stage's input or output, e.g. `frag_depth` on a vertex return, or `front_facing` on a vertex parameter.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `TS8026` | `WORKGROUP_SHAPE`           | A warning: `@compute([x, y, z])`, or `@workgroup_size([n])` on a kernel function, exceeds one of WebGPU's default compute limits (`x` and `y` 256, `z` 64, 256 invocations in all), so a device requested without raising that limit refuses the pipeline. It was the error that refused a `y` or `z` other than `1` before the backend carried all three extents.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `TS8037` | `WORKGROUP_ARG`             | `@compute(...)`, or `@workgroup_size(...)` on a kernel function, with an argument that is not an array literal of one to three whole numbers (an object, a bare number, an identifier, an empty or four-wide array). It used to default to 64 with no diagnostic (#118).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `TS8038` | `F64_ENTRY_IO`              | An emulated double (`f64`, a `vec64`) on an entry's IO boundary: a `@location` parameter, a `@location` field of an IO struct, or an entry's return (#151, surface doc §39). A varying interpolates each of the double's two `f32` words on its own; the remedy is to narrow with `f32(x)`, or read the double in the stage that needs it from a uniform or storage binding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `TS8027` | `MAT_UNSUPPORTED`           | A non-square `matCxR<f64>`, which is not supported yet: a matrix of doubles is square (`mat2<f64>`, `mat3<f64>`, `mat4<f64>`). Every `matCxR<f32>` is a type (#149), so this no longer marks `mat2`/`mat3`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `TS8028` | `ATTRIBUTE_NAME`            | A decorator identifier outside the attribute vocabulary `"use typeshade"` defines (`@vertex`, `@fragment`, `@compute`, `@builtin`, `@location`, `@interpolate`, `@invariant`, `@blend_src`), e.g. a misspelled `@vertx`; a WGSL attribute written another way here, or not borrowed (`@workgroup_size`, `@size`, `@group`, `@binding`, `@id`, `@diagnostic`, which change 0132 removed), named as WGSL's with where its intent goes; one of the list where the place does not apply it; and any decorator nothing reads. Also a malformed location argument, which requires one non-negative integer literal. Also an option value that the compiler does not read as written: `interpolate takes a type…`, the bare `blend_src` of a result, and a value of `invariant`, `interpolate` or `blend_src` that resolves to more than one literal (`boolean` for `invariant`), that is another type, or that is a form not supported yet. Also an options object that is a named type or is written in place and has no single reading: a member that is not an option name, a union of option types, an intersection that gives one option two values, or a form not supported yet (`Readonly<O>`); the editor keeps the one sentence and hides TypeScript's report of the same options (change 0171). |
| `TS8029` | `STRUCT_FIELD_MISSING_ATTR` | A user-defined input of a compute entry: a parameter, or a field of its struct, that carries no `builtin<…>`, with a `location<…>` or with no attribute. A compute entry has no user-defined input, so this is caught at the front end instead of reaching the backend as invalid emitted WGSL. On a vertex or a fragment entry a value with no attribute takes its location from the compiler (Rule 6.6, change 0135).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `TS8030` | `SYNTAX`                    | A TypeScript parse error (an unclosed parenthesis, a missing brace, an unexpected token) in a `"use typeshade"` file, carried through as a TypeShade diagnostic so a `compile()` caller sees it without running `tsc`. The language service drops these in favour of TypeScript's own syntactic diagnostics, which carry the real `TS1005`-style code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `TS8031` | `RECURSION`                 | A call cycle that is not supported yet (change 0163): a function in a cycle that writes no result type, a cycle through a function that writes a parameter, a function handed to a function in a cycle, or a generic local function that calls itself with a type made anew each time. Reported on the call that closes the cycle; a call on a value, an accessor and `new` are read as they lower (surface doc §4, §26).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `TS8032` | `UNSIZED_ARRAY_LENGTH`      | `.length` on an `array<T>` with no `N` that is not in storage: a `uniform<array<T>>`, a local or a parameter. A runtime-sized storage array reads its length as `arrayLength(&x)`; these shapes have no runtime length and need an explicit size.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `TS8033` | `MODULE_VAR`                | A module variable (a top-level `let`, per-invocation unless `workgroup<T>`) where its address space forbids: no type and no initializer, a resource type without `declare`, a `const` with a wrapper, a `workgroup` initializer, a type the space cannot hold, a non-constant initializer, or workgroup memory read from a vertex or fragment entry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `TS8034` | `BARRIER_PLACEMENT`         | `workgroupBarrier()` or `storageBarrier()` where a barrier cannot stand: in a vertex or fragment entry, which has no workgroup; or used as a value, since a barrier is a statement. A barrier under a branch is `UNIFORMITY` now (surface doc §54): what WGSL refuses is a branch on a value the invocations do not share, not a branch at all.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `TS8035` | `CLASS_MEMBER`              | A class member shape the surface does not take, or a use of a member the class rules refuse (#86, §26), and a `new` that builds no class (Rule 8.13): a static field that holds a function and that the program writes, a decorator on a method, two bodies for a method, `this` outside a method, a method called on the class or a static function on a value, a member the class lacks, a member a class that extends declares as another kind than its base, a `private`, `protected` or `#x` member named where TypeScript does not allow it, or a changing call on the copy a `return this` method hands back; a `new` of a class of statics alone, of an `abstract` class, `new this()` outside a static member, and a `new` whose target is a WGSL constructor, a function, an enum, a namespace, a type or a value.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `TS8036` | `MATH_ARGUMENT`             | A math builtin called with arguments its signature does not take (#57): two shapes that had to agree (`dot(vec3, vec2)`, `clamp(v, 0., 1.)` on a vector), an element kind it has no form for, a scalar where a vector is due, `mix`'s factor, `refract`'s eta, `ldexp`'s exponent or a bit offset of the wrong shape, or `transpose` on a non-matrix.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `TS8041` | `TEXTURE_ARGUMENT`          | A plain argument of a texture read the target has no overload for (#145): a coordinate or gradient of the wrong width for the texture's dim or of an element kind the read does not take (a sampled read is by normalised `f32`, a texel fetch by whole `i32`/`u32` texel), a layer, mip level or sample index that is not an integer or not a whole number of 0 or more, and a `level`, `bias` or `depth_ref` that is not an `f32`. Only a bare numeric literal is retargeted instead.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `TS8050` | `ENABLE_NAME`               | A file-level `"enable <extension>";` directive (surface doc §50) naming an extension outside the vocabulary the WGSL backend's capability profile carries a directive for (`clip_distances`, `dual_source_blending`, `f16`, `primitive_index`, `subgroups`). A misspelled name would otherwise be an ordinary string expression statement and silently enable nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `TS8051` | `LAYOUT`                    | A buffer binding's store type breaks one of WGSL's host-shareable rules (surface doc §51), which a struct hides from the type map: a `bool`, alone or in a vector, in a `uniform` or `storage` binding, a runtime-sized `array<T>` that is not its struct's last member, or a runtime-sized array in a uniform, whose type must be constructible.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `TS8052` | `UNIFORMITY`                | A call that needs uniform control flow (an implicit-LOD sample, a derivative, a barrier, `workgroupUniformLoad`) reached under a condition that is not uniform across the invocations that run together, or after a `return`, `break` or `continue` under one (surface doc §54). A derivative is refused only where the flow is definitely non-uniform; the others where it is not definitely uniform, but a condition the analysis cannot classify only where an old rule refused them (surface doc §48, §54).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `TS8068` | `RESERVED_NAME`             | A declaration that binds `eval` or `arguments`, which ECMAScript strict mode forbids. A name a target cannot spell is no diagnostic since change 0070: it takes a fresh spelling on that target.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `TS8070` | `KERNEL_LOOP_ON_CPU`        | A WARNING, not an error: a kernel function's loop that the independence proof refused (Rule 8.22, change 0013), on the loop, naming the line and the author's names that stop it and the remedy; on the function when its body is not the kernel call's shape. The loop runs on the CPU, and the program is correct either way.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `TS8069` | `MISPLACED_DIRECTIVE`       | A `"use typeshade"` directive after another top-level statement (Rule 3.1, #200): TypeScript reads a late one as an ordinary string, since a directive is only a leading string-literal statement. Reported on the directive; the rest of the file is still checked. Distinct from `TS8001`, which means no directive at all.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `TS8077` | `KERNEL_WORKGROUP_REDUCES`  | An error on a kernel function with `@workgroup_size([n])` that has a loop which reduces: a reduction always runs in workgroups of 256, so the attribute cannot be honored. The remedy is to remove the attribute, or to put the reduction in a function of its own.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `TS8079` | `HOST_RESERVED_FIELD`       | An error on the declaration of a field, named like a member of its host accessor, of the class of an exported binding that is a host resource (an exported class, not abstract, with the layout): `set` on the class of an exported `uniform<T>` or of an exported storage array's element and on every struct it holds, `needsUpdate` or `dispose` on the class of an exported `uniform<T>` (Rule 6.1, change 0138, Amendment A5, D3). The host reaches each field as a property of the accessor, so such a field has none; the remedy is to rename the field.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `TS8081` | `COMPILER_NOT_INITIALIZED`  | An error at the start of the file when the host has no compiler yet: a browser page, a Worker or another host with no native TypeScript binary, before `initCompiler()` of `typeshade/wasm` resolved (change 0198, Decision 4). Other sentences report a source that nests too deeply for the wasm build, a wasm build that stopped after an internal failure (it starts again by itself), and a missing or wrong wasm build on a host with no native binary. `compile()` and `getDiagnostics` report it with the same text; the other requests of the language service give no answer. The remedy is to compile at build time with `typeshade/vite`. A page that compiles at run time, such as a playground, awaits `initCompiler()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `TS8082` | `MODULE_VAR_WRITE_LOST`     | A WARNING, not an error: a write of a per-invocation module variable (a top-level `let`, or a static field that code writes) in a function that no entry reaches, where the checked file declares the variable, one of its entries reads it, no entry writes it, and no function outside the entries reaches both the write and a read (surface doc §24, OD-13). The write never reaches that entry or a later call. On each such write; the remedy is a `declare const` with `uniform<T>` or `storage<T>`, given at the call, or the sentence without one where no such spelling is taken by both halves. A kernel function counts as an entry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `TS8083` | `CLEARED_VALUE_READ`        | A WARNING, not an error: a read that takes the value of an optional with no flag, where a call since its last test or assignment may have cleared it (surface doc §76, change 0222, OD-13). One for each value and each call, on the first such read. The remedy is a test before the read, or a value for the absent case, `(k ?? 0.)`. The output does not change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `TS8099` | `UNSUPPORTED`               | Catch-all for a diagnostic whose site does not yet deserve its own code; parked past the sequential range instead of at its head. (Codes from TS8038 on are drawn from per-branch blocks, so the sequence has gaps there — `codes.ts` says why.)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### A local built by vector arithmetic (#162)

A diagnostic filter cannot help a local the arithmetic produced. `const uv = p.xy * frame.scale`
declares `uv` a `number`, and from there `uv.x` is TS2339, `tint(uv)` is TS2345, completion after
`uv.` offers nothing, and hover says `number`, all on a program the compiler accepts. The first
run of the user-journey gate (#214) found exactly this, in the editor, on the first fullscreen
shader it checked.

So the TypeScript program does not read an open document as written. `projection.ts` writes in
the type TypeScript cannot infer: a `: vec2` after the name of every `const` or `let`, a local or
a module constant, that has no annotation, is not a `for` header's, has an initializer that
applies an operator TypeScript types as a `number` or a `boolean`, and has a front-end type that
is a vector (`f32`, `i32`, `u32`, `bool`, or an emulated double, `vec3f64`) or a matrix (`f32`,
or `f64` as `mat3x3<f64>`). The operators are one table, `ERASING_OPERATORS`: arithmetic, the
bitwise and shift operators, their compound forms, and the comparisons, which give two vectors
the `bool` vector of their width, with `-`, `+`, `~` and `!`; the diagnostics filters of §6 read
the same table for an operation used in place. The type comes from the front end's own record
of what it declared (`CompileTsSourceResult.symbols`), so it is the type the compiler uses. One
operation is written into as well: `&` or `|` on two `bool`s, WGSL's logical and and or that do
not short-circuit, which TypeScript types as a `number`, so `return a & b` in a function that
returns a `bool` was TS2322. Where the front end lowered it to a `bool`
(`CompileTsSourceResult.expressions`), it is served as `((a & b) as unknown as bool)`. `host.ts` serves that text to TypeScript, and `service.ts` wraps every method:

- a position the caller passes in moves to the projected text;
- every position, range and span in the answer moves back, each through the projection of the
  document it belongs to (a location's `uri`, a rename's key);
- a semantic token on the inserted text is dropped, since the author never wrote it;
- `positionAt` and `offsetAt` convert against the document as written.

A type that the projection writes is always the library's. Where a declaration or an import of the
file hides its name (change 0217), the projection writes `globalThis.vec2` for `vec2`, which no
declaration of a module can hide, and the linker drops `globalThis.` from the inserted text before
the front end reads it. TypeScript prints the same prefix for a type of the library that the file
hides. No answer of the service holds it: `projection/shown-types.ts` writes `builtin vec2` in a
hover, a signature, a completion item and a diagnostic, and the compiler's own hover lines say the
same, so `v: vec3` of the file and `w: builtin vec3` of the library read apart. `vec3<i32>` gets the same prefix where the file hides `vec3i`, the name
that the program reads it by.

A function that writes no return type returns what its body does (Rule 8.19), and when its
`return` applies one of those operators TypeScript types it a `number` or a `boolean` the same
way: `glow(uv).x` was TS2339,
`tint(glow(uv))` TS2345, and an arrow function handed to a call whose parameter returns a `vec2`
was TS2322 on its body, beside a global `Cannot find global type 'Promise'` that TypeScript's
elaboration of that error asks for under `lib: []`. So the projection also writes the return type
the front end gave a function: `: vec2` after the parameter list of every function declaration,
method, getter, arrow function or function expression that writes none, whose `return` or
expression body applies one of those operators (`ERASING_OPERATORS`, so `return lo <= p` is a
`vec3b`), and whose type is one of the same vectors or matrices, or a scalar (`f32`, `i32`,
`u32`, `f64`), which TypeScript types `number` where the front end has a brand (0015's class B:
`get period() { return this.r * 2. }`). An arrow function's one bare parameter gets parentheses
too, `(x): vec2 => x * k`. The front end does not read an inserted return type as the author's (change 0134,
`hasNoWrittenResult`): a function declaration, an arrow function or a function expression still
infers its result, in the order `compile()` lowers it, and a method's or a getter's result still
carries a constant's origin. A method and a getter infer in the same way, an entry that writes
no result type infers it as `compile()` does (change 0136), and a class upcast and the
two-readings refusal at an exported function's `return` read the function as the author wrote it
(#1295). A class field with an initializer and no annotation, static or not, private or not,
whose front-end type is a scalar gets its type after its name: `#width: f32 =
0.05`, `static readonly MIN_WIDTH: f32 = 0.01`, which TypeScript would type `number` and the
literal `0.01`. A local keeps the vector-and-matrix rule above: hover answers for a local from
the front end's own record already. An array's `reduce` from a value, `xs.reduce((a, x) => a +
x, 0.)`, gets the front end's type of the call as its type argument, and the array's size after
it: `xs.reduce<f32, 3>(…)`. TypeScript takes the running value's type from `0.`, a `number`,
before it reads the function, so the call was a `number` where the front end has an `f32` (0015's
class C); the type comes from the front end's table of lowered expressions. The length of an array
constructor that is no number literal is read as the size the front end computed,
`new Array((A * B) as 12)`, since TypeScript types `A * B` as `number` (#2617). Where the front end
refuses such a constructor, the diagnostic keeps the sentence of the written text. A constant or an
override that names the length of a written `array<T, N>` is served as
`array<T, typeof N extends never ? 0 : 12>` (change 0215): TypeScript reads the length 12, and hover,
go-to-definition, find references and rename resolve `N` to its declaration. A class with a
`private`, a `protected` or a `#x` member on its instances gets a last member,
`; readonly [key: symbol]: never;` (#3564): `ReadView<T>` finds it with `keyof` and keeps the class as
itself, since a mapped type loses such a member. The front end passes over it, and no answer of the
service holds it. An imported file that is not open gets that one insertion and no other, so its
exports keep the types TypeScript infers. The return type comes from a
side table the front end fills as it lowers each body (`recordInferredReturn` in
`compiler/ts/symbols.ts`, keyed by the node's offset, and left empty for a node lowered to two
types, as a generic function's instances or the copies of a function that takes a function are),
so `CompileTsSourceResult` keeps its shape. With the return type written in, TypeScript checks the
body against it, and the table's TS2322 rule above takes an arrow function's expression body
as the value it returns.

An insertion never spans a line break, so the two texts have the same lines. An open document is
projected; a file pulled in through `readDocument` gets only the member of a class above. An open
document that another document imports is linked into that document's program as TypeScript
holds it, projected. The service records each file's insertion offsets beside its reader
(`markProjectedReader` in `src/compiler/ts/abstract-const/projected-readers.ts`), and the linked program reads none of the inserted
annotations as written, in an import and in the importing entry, so `compile()` and the editor
give the same answer with the import open or closed (#1299). A named edit is checked without
those annotations, as `compile()` reads the files, so the editor names the same edit with the
import open (#1319). Planning costs
one extra front-end pass per document version, skipped when a syntax scan finds no candidate
declaration and no `&` or `|`. Measured on the three largest examples: 3 to 36 ms, against 52 to 79 ms for the
whole `getDiagnostics`. `projection.test.ts` and `projection-returns-and-arrays.test.ts` pin diagnostics, hover, completion, references,
rename, semantic tokens and the offset maps.

Plain `tsc` with `typeshade/shade` has no service in front of it and still types the local, or
the function, as a `number` (README, "What it covers, and what it does not"); the annotation
remains the remedy there.

## 7. Adapter contracts

Monaco (Playground):

- `toMonaco(position) = { lineNumber: line + 1, column: character + 1 }`, and back. The only
  `+1` in the codebase lives in this adapter.
- One marker owner, `typeshade`, fed from `getDiagnostics` only. The built-in TypeScript
  worker's own diagnostics are turned off (`noSemanticValidation`, `noSyntaxValidation`), or
  the service's TypeScript diagnostics are shown and the worker's are not; never both.
- Debounce lives here (`onDidChangeModelContent` → `updateDocument` → `getDiagnostics`).
- The output pane calls `getCompiledOutput` after diagnostics report zero errors, or on an
  explicit button, so the compiler never runs twice per keystroke.
- The service runs in a web worker; the payload is the compiler plus `typescript` (about 1.2 MB
  gzipped today), which is acceptable off the main thread and unacceptable on it.

LSP (VS Code):

- Positions, ranges, diagnostics, completion items, hover, locations, text edits, symbols,
  signature help and semantic tokens map field for field; the server only encodes semantic
  tokens as deltas and rename results as a `WorkspaceEdit`.
- `textDocument/didOpen|didChange|didClose` map to the three document methods; full-text sync
  first, incremental later without an API change (the service receives the whole text either
  way).
- The server holds no TypeShade knowledge. Its size is a measure of drift.

The ambient file, for either adapter (change 0143):

- To let go-to-definition open an ambient name, write `AMBIENT_LIB_FILE_TEXT` to a file, pass the
  same text as `ambientLib` and the file's uri as `ambientLibUri` (change 0201). Write it from the
  same build as the service, so the ranges the service reports read the same text; the service
  does not check the file. Write it beside the adapter, not into a workspace a project's
  `tsconfig` could include.
- `AMBIENT_LIB_FILE_TEXT` is the line `// @ts-nocheck`, the line
  `/// <reference no-default-lib="true"/>`, a comment for a reader of the file, and `SHADE_DTS`.
  An editor opens the file outside every project, and TypeScript's server then checks it with its
  default library, which declares `Pick`, `Record`, `Math` and `console` again. With the first
  line the file shows no diagnostic. The second line turns the default library off on
  TypeScript 5. `SHADE_DTS` and `dist/shade.d.ts` hold neither line, because the second turns off
  the default library for every program that includes the file.
- The members `v.xy`, `v.rgb` and the other picks of two to four components come from one helper,
  `VecSwizzles`, so TypeScript gives no declaration for them. Go to definition on one opens the
  declaration of the vector's interface. Completion does not offer `VecSwizzles`.
- TypeScript 6.0.3 no longer reads that line. So the host also writes a `tsconfig.json` beside
  the file, with `{"compilerOptions":{"noLib":true,"types":[]},"files":["lib.typeshade.d.ts"]}`
  (the file's own name). With `noLib` and no type packages the file shows no diagnostic on
  TypeScript 5.6 and 6.0 (amendment 8 of change 0201).
- A host that reads the file from disk compares its text with `AMBIENT_LIB_FILE_TEXT` at start.
  When they are equal, it passes both options. When they differ, it passes neither and logs the
  mismatch, because a location in a file of another text lands on the wrong line.
- Convert those ranges with the service's own `positionAt`/`offsetAt`, which accept that uri.

Document versions, for either adapter:

- `openDocument` and `updateDocument` take the adapter's version, and the service does not
  rely on it: the version key of a document (`DocumentStore.versionKeyOf`,
  `src/language-service/session/document-store.ts`) is that version plus a store-wide revision
  that changes whenever the stored text changes, so a text change under a repeated version, or
  under no version at all, reaches the TypeScript program as a changed file and the caches of
  §8 alike. An unchanged text under a new version keeps its
  revision.
- A file pulled in through `readDocument` gets a version of its own, `imported.<revision>`,
  which cannot collide with an adapter's version; opening that uri in the editor replaces the
  read copy, closing it drops the copy so the next request re-reads the file.

### Keeping documents in step with a host: `DocumentSync`

A host that holds its own documents (files on disk, or an editor's snapshots) keeps the service in
step with `DocumentSync`. The two refer to each other, so the host builds them in this order: the
service reads an imported file through `sync.readDocument`, and the service exists before the sync
that needs it.

```ts
import {
  createTypeshadeLanguageService,
  DocumentSync,
  type SyncHost,
} from 'typeshade/language-service';

declare const host: SyncHost;
declare const isShader: (fileName: string, text: string) => boolean;

const service = createTypeshadeLanguageService({
  readDocument: (uri): string | undefined => sync.readDocument(uri),
});
const sync: DocumentSync = new DocumentSync(isShader, host, service);

if (sync.sync('a.shade.ts', true)) service.getDiagnostics('a.shade.ts');
```

- `sync(fileName, isTypeshade)` is called with the file a request is about, before the request.
- `getScriptFileNames` is read only when the host has `getProjectVersion`, to close a document that
  left the project.
- A file that loses its directive is closed. A file that imports it keeps its old answer until a
  call names the file again.

## 8. Incrementality and performance

- One TypeScript 7.1 program snapshot per service instance; an edit updates it and a request reads
  one `ProgramView` of it (§5).
- What is cached: one entry per document a request has asked about (`service/document-analyses.ts`),
  holding the front-end analysis of that document (`compileTsProgram` over the document text, with
  `emit: false` and `requireDirective: true`) and, once `getDiagnostics`
  has asked for them, the merged TypeScript and TypeShade diagnostics. `getDiagnostics`,
  `getDocumentSymbols`, `getSemanticTokens`, `getHover` and `getCompiledOutput` all read that
  one analysis, so an editor refresh that asks for all of them lowers the document once, not
  once per method. Where TypeScript reports arithmetic in a numeric generic that nothing calls,
  `getDiagnostics` analyses the text at most one more time for each version, with a bound on the
  calls it adds, and keeps no entry of it (§6). `getDiagnostics` and `getCompiledOutput` answer
  for open documents only;
  symbols, tokens and hover answer for any file the program holds, a file read through
  `readDocument` included, so such a file can hold an entry too, and every entry whose uri is
  not an open document is dropped whenever a document closes.
  `analysis-cache.test.ts` counts the runs through `createTypeshadeLanguageServiceWith`, a
  variant of the factory that takes the analysis function as a parameter; it is not exported
  from the subpath.
- One tree, many runs: TypeScript 7.1 hands one `SourceFile` to every snapshot that holds the
  same text under the same name, so the editor's analysis and a `compile()` of that text read
  the same tree. Each run starts from no state of an earlier run on it
  (`src/compiler/ts/source-file/run-state.ts`, emptied by `beginSourceRun`), and an entry whose
  tree another run used after its own is analysed again (`lastRunOf`), because the hover reads
  side tables keyed by the tree.
- How it invalidates: the entry is keyed by `dependencyKey(uri)`, the document's own script
  version followed by the version of every document it imports, transitively, each specifier
  resolved through the host's own import rule (`Workspace.resolveImportUri`, the method that
  also builds the program's module resolutions) over every module reference in the file: the static
  `import`/`export ... from` declarations, an `import("...")` type, a dynamic `import("...")`
  call and an `import x = require("...")`, the same references the TypeScript program
  resolves. A request whose key differs from the stored one recomputes; `openDocument`,
  `updateDocument` and `closeDocument` also drop the document's own entry directly. So editing
  or closing an imported document refreshes the importing document's diagnostics on its next
  request without that document being touched: an edited import carries a new revision (§7);
  a closed one is re-read through `readDocument` when the host has one, under a new revision
  again, and otherwise drops to the version key `'0'`; each changes the key. An
  unresolvable specifier contributes nothing to the key; TypeScript reports it from the
  importing file, whose version the key already carries. A package's `package.json` is read once
  until the store next changes, so a package installed while a document is open is found at the
  next edit, open or close; two paths to one version of a package's file resolve with one
  `packageId`, so TypeScript's program holds it once, as the linker does.
- The front-end analysis is separable from emit: `compileTsSource` takes an `emit: false`
  option that still parses, analyzes, and lowers to IR but skips `packModule`/WGSL emission, and
  the cached analysis passes it, so diagnostics never produce shader text. `getCompiledOutput`
  is the one method that emits. It first checks WGSL, even when the requested target is GLSL.
  A WGSL emit failure returns a `BACKEND` (`TS8015`) error on the file's first statement with
  `text: ''`. Once WGSL succeeds, a GLSL emit failure is a warning when the module has a render
  entry and no diagnostic otherwise (Rule 12.3). The message and span are the compiler's.
  A render+compute module's GLSL uses the declarations its render and portable compute entries
  reach, as `compile()` does. Output diagnostics also include compiler
  errors in imported shader files, with each file's own URI and range. Any error in the
  program leaves `text: ''`. The document's cached diagnostics stay unchanged;
  `getDiagnostics(uri)` remains the list located in that document and does not emit.
  An error of a program is located in one file (#1186, `src/compiler/ts/program-refusals.ts`).
  The candidates are, in order: the file that holds what the error is about, then each file
  that holds a use of it, then each file on the way of imports up to the document's own file,
  which is the last. Each candidate has a place: what the error is about, in the first file;
  else the outermost use the file writes (the parameter or the result that takes a struct, the
  call that makes an instance of a generic function, the first type that writes an instance of
  a generic class (`Box<P>`) or names a generic interface or an imported struct, a binding's
  type among them); else, where the front end records no use, its re-export of the entry
  point that holds the use (the name); else the module specifier of its import of the file
  below. The error is located in the first candidate whose own program reports the same error
  at that place, and at that place. "The same error" is the same code, the same sentence with
  each name as its file writes it, and the same span of what it is about; a sentence that
  differs only in the remedy after its claim is the same, and the owner's own sentence is shown (#1314). Two
  refusals that the vertex results make (`"n" has no location and the vertex results give "n" none`)
  are the same only when neither program has a vertex entry, or when the file's own program has one
  and each of its vertex entries is one of the program's (#1212); "at that place" is the
  same span as the place. Two spans are the same when they end together and start together or
  with only `export`, optionally `default`, and whitespace and comments between their starts,
  which the linked program can drop. A nested expression is another span. An error of a whole
  declaration starts at its `export` in every reader, in `compile()` of a file that imports it
  too (`fromExport`, #1227). So a mistake of an imported file itself is located in that
  file, and that file's document shows it. A clash between a declaration of the entry and one of an imported file (`TS8023`: a binding, an override or an entry point of one name) is located at the entry's declaration, so the entry's document shows it. A refusal that only a use makes is located in the
  first file of the chain that reports it at its place: the file that writes the use when its
  own program makes the refusal there, and a file above it shows nothing. A file whose own
  program reports the refusal at another of its calls is no owner: the next file up takes it,
  on its own use or on its import of that file. When an imported file and the document both make one refused instance of a generic
  function, the imported file's own program makes it at its own call and reports it there, and
  the document shows nothing of it until that file is fixed. The diagnostic carries what the
  error is about as `relatedInformation`, with that file's URI and range. Two refusals that land
  on one use with one sentence are one diagnostic with both places; on an import they stay two.
  A warning stays where it is written. A file that holds a fragment entry and no vertex entry
  reports that sentence on its own, because no vertex entry is there. A program that adds a vertex
  entry with no such field reports its own error (#1212), so two documents show the sentence,
  each for its own program. When no other file writes a use, that error is located where the own program
  of an imported file that does not import the document reports it, whatever its place; else in the document, on the result type of
  its vertex entry, or on its import or re-export when it writes no vertex entry. The field is the
  `relatedInformation`.
- Nothing in the service is asynchronous. Cancellation is the adapter's concern (drop results
  whose version is stale).

## 9. Packaging

- `package.json` `exports` has the `"./language-service": "./src/language-service/index.ts"`
  subpath, and it now has built `.js`/`.d.ts` behind it: `tsc --build` emits
  `dist/src/language-service/index.js` + `.d.ts`, and the manifest inside the npm tarball —
  derived from this same `exports` map by `scripts/publish-manifest.ts` — points the subpath
  there. In the repository and for a submodule consumer the subpath still resolves to source.
- `typescript` is a `dependencies` entry at `7.1.2` (change 0198). It was a required peer
  (`>=5.0.0 <6`, then `>=5.6.3 <7`) and, before the packaging work, an optional one. The optional flag
  rested on the premise that "a consumer that never touches `./language-service` installs nothing
  extra", and that premise is false: `src/compiler/ts/source-file.ts` loads the front end at module
  scope and `src/index.ts` re-exports `compile` from it, so a bare
  `import { emitModule } from 'typeshade'` loads it too. Measured on an installed tarball with no
  `typescript` present: `ERR_MODULE_NOT_FOUND: Cannot find package 'typescript' imported from
dist/src/compiler/ts/source-file.js`. A direct dependency installs the front end with the
  package and pins its version, so the package never reads the `typescript` of the consumer's
  project. The consumer's own TypeScript, 5.9, 6.0 or 7.1, changes only how that project's `tsc`
  type-checks `shade.d.ts` and the declarations; the CI job `consumer-types` checks that on 5.9.3,
  6.0.3 and 7.1.2. `AGENTS.md` no longer claims "no runtime dependencies"; the IR and the backends
  still have none, and the `"use typeshade"` front end is the exception.
- Landed since: the ambient declarations ship as a file too. `scripts/emit-shade-dts.ts` writes
  `dist/shade.d.ts` out of the `SHADE_DTS` string (`ambient.ts`, still the only authority) at
  build time, and the types-only subpath `typeshade/shade` resolves to it, so a `tsc` user
  authoring `.shade.ts` files outside the service can put `"types": ["typeshade/shade"]` in a
  `lib: []` project. Before that the string, which the service loads itself as a virtual
  library file, was the only form.
- `@typeshade/mcp` (`packages/mcp/`) is a package of its own, with its own version and a build
  that bundles `src/`. It adds no `exports` subpath to `typeshade`.
- Public exports are governed by `src/__api__/surface.md` and `api-doc-coverage.test.ts` like
  everything else.

## 10. Order of work

1. **Done: zero-based coordinates and `TypeshadeRange`** on PR #6. Adapters add 1.
2. **Done: compiler positions.** `TsCompilerDiagnostic` gained `start`/`length`/`endLine`/
   `endCharacter`, every `makeDiagnostic` call requires a `code`. The service's `span`/`range`
   come straight from these instead of a guessed width of 1.
3. **Done: document store and TypeScript host.** `createTypeshadeLanguageService`,
   `open/update/closeDocument`, the ambient lib (the `SHADE_DTS` string, shipped as
   `dist/shade.d.ts` behind `typeshade/shade` since, see §9), `positionAt`/`offsetAt`. Stage 1 methods reimplemented on
   the TypeScript service plus the front end; the PR #6 class survives as the
   `src/language-service.ts` compatibility shim (§0, §4) rather than the `analyze()`
   convenience once planned here.
4. **Done: Stage 2** methods, delegating to TypeScript with TypeShade re-labelling.
5. **Done: Stage 3** checks in the compiler front end: builtin allow-list, stage compatibility,
   workgroup shape, return annotation, plus two added during the review pass that also landed
   on this branch, a misspelled attribute (`ATTRIBUTE_NAME`) and a struct field missing
   `@builtin`/`@location` (`STRUCT_FIELD_MISSING_ATTR`, which change 0135 keeps for a compute
   entry alone); all surfaced as coded diagnostics (§6).
6. **Partly done: packaging.** The `./language-service` exports subpath, the `typescript`
   dependency, the built `dist/` and the shipped `dist/shade.d.ts` behind the
   `typeshade/shade` subpath have landed (§9). Still missing: an npm publish.
7. **Not started: Monaco adapter** in the site, replacing the Playground's inline logic; the
   Playground pins the published package or the public subpath, never a deep path.
8. **Partly done, in `typeshade/vscode-typeshade`:** a tsserver plugin and a VS Code extension.
   Not started: an LSP adapter (document sync, JSON-RPC, token encoding).
9. **Done: MCP adapter** (`src/mcp/`, `packages/mcp/`, change 0212), written in
   vscode-typeshade and moved here. The same "adapters convert, the service decides" rule as §1
   applies to it.
10. **Done: one cached front-end analysis per document** (§8), read by `getDiagnostics`,
    `getDocumentSymbols`, `getSemanticTokens`, `getHover` and `getCompiledOutput`, keyed by the
    document's version and the versions of everything it imports.
11. **Done: the minor findings from the review pass** that landed the fixes in items 3, 4 and
    5 above, one commit each with a regression test. `rename` now refuses exactly what
    `prepareRename` refuses (the `"use typeshade"` directive string, a built-in value's id, in
    `builtin<"...">` or `@builtin(...)`, an ambient name, a stage decorator), through one shared predicate; the diagnostics cache is
    keyed on imported document versions too (§8); completion context is decided from the
    syntax tree, so nothing TypeShade-specific is offered inside a comment, nothing at all
    inside a string except the builtin ids inside `builtin<"...">` and the decorated
    `@builtin("...")`, and the `vec2`/`vec3`/
    `vec4` snippets appear only where a value expression can start; `getCompiledOutput`
    reports an emit exception as a `BACKEND` diagnostic (§8); and `nodeAtPosition` is one
    exported helper in `positions.ts`.
12. **Not started: the rest.** The Monaco adapter (item 7) and the LSP adapter (item 8).

## 11. Open questions

- ~~Package name for the published service~~ — decided: the package publishes as the unscoped
  `typeshade`. Both npm placeholders (`typeshade` and `@typeshade/core`, reserved 2026-09-07 at
  `0.0.0`) belong to the project owner; `@typeshade/core` stays reserved for a later split and
  nothing is published to it.
- ~~Whether `.shade.ts` should be recognised by extension or only by the `"use typeshade"`
  directive~~ — decided by change 0009: both, for different questions. The directive says what
  a shader is, to the compiler and the language service (Rule 3.1). The name says how a host
  imports one, to the Vite plugin and the host `tsconfig`: a shader module a host imports is
  `*.shade.ts`, and a directive file under another name is refused with the rename (Rule 3.8).
- ~~Multi-file: `compileTsSources` exists in two incompatible forms~~ — resolved: one form, in
  `module.ts`, taking a list of `{ fileName, source }` with an optional `entry`. `sources.ts` is
  deleted; the statement-level semantic check and the entry's module constants, which only it
  ran, are folded in (and the constants are now collected BEFORE the function bodies are
  lowered, which neither form did — a module constant referenced inside a function was
  `TS8022 Unknown identifier` in every multi-file program). The part of this question the
  document store actually needs, structs and bindings collected across a source set, landed
  with #74. What stayed open, naming a struct in an import, was closed by change 0022: a file
  imports any declaration another exports, and every path compiles a document with the files
  it imports through one linker (`src/compiler/ts/link.ts`, Rule 3.9). The service's TypeShade
  half analyses a document as the entry of that program, reading an import as its TypeScript
  half does, and lists what is located in the document.
- Bundle strategy for the browser: worker only, or also a lexical tier without `typescript`
  for the first paint.

## 12. Generating a host face

`hostFace` and `HostFaceOptions` are exported from `typeshade/language-service`.
`hostFace(source, { fileName, origin })` accepts an optional fusion identity (change 0122).
The exact `origin` string identifies the module's fusion records; an empty string is explicit.
When omitted, the origin remains `fileName`. Distinct modules that can share a fusion scope need distinct identities.
With `fuse: false`, the override adds no fusion record.

`fileName` still resolves imports and names diagnostics, source spans, read files and generated views.
Changing `origin` does not change those paths, host types or fusion eligibility.
This option does not remove every absolute path from emitted artifacts.
The Vite plugin offers an opt-in `originNamespace` for JSON tuple identities made from a namespace and relative module path.
Its filesystem constraints and setup are in `docs/use-typeshade-surface.md` §64 and §71.
