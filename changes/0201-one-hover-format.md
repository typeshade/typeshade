---
id: '0201'
title: A hover and go to definition show one signature, its TSDoc and a reference link
status: implemented
rules:
  - '9.6'
  - '12.7'
surface:
  - 49
exports:
  - AMBIENT_LIB_FILE_TEXT
exports-removed: []
codes: []
examples: []
names:
  - VecSwizzles
downstream:
  - repo: typeshade.github.io
    what: The reference pages (/reference/<kind>/<name>/) parse SHADE_DTS. After the pin, their Syntax and Parameters sections show the new parameter names (Question 2), and they can read the @param, @returns and @see tags that SHADE_DTS now carries. Every link that a declaration gives must have a page. The Playground registers AMBIENT_LIB_FILE_TEXT as a read-only model, under a language id that Monaco's TypeScript worker does not take into its program, and passes its uri as ambientLibUri, so that go to definition opens it. Its hover, signature help and completion change with the pin. The Playground's bundle carries text of the WGSL specification, so the site carries the W3C notice where it serves that bundle, and on a reference page that shows a @remarks. compiler-changes.md records 0201. Not searched beyond src/lib/language-reference.ts.
  - repo: vscode-typeshade
    what: The build writes AMBIENT_LIB_FILE_TEXT beside the tsserver plugin as lib.typeshade.d.ts, with a tsconfig.json beside it (noLib true, types []), since TypeScript 6 ignores the no-default-lib line. packages/tsserver-plugin/src/decorate.ts reads it at start and passes ambientLib and ambientLibUri when it equals AMBIENT_LIB_FILE_TEXT, and logs a mismatch. The plugin creates its TypeShade service on the first TypeShade file. The web build's go to definition is an open item that vscode-typeshade measures first (packages/tsserver-plugin/src/web.ts). The extension's bundle carries text of the WGSL specification (the @remarks of AMBIENT_LIB_FILE_TEXT and the generated descriptions), so the extension's third-party notice names it with the W3C notice. It owes tests that F12 on a builtin opens the file and that the opened file has 0 diagnostics, a check of the Markdown of the hover, a search for tests and skill references that quote a0, a1 or a TypeScript generic hover, and the pin. compiler-changes.md records 0201. Read at db3f417 for this draft: decorate.ts, web.ts, model.ts, package.json and docs/design.md.
---

<!-- doc-refs: skip-file — a proposal names the files and modules that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0201`, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Date and attribution          | Drafted 2026-12-21 UTC by a Claude agent (Opus 5.5) for the orchestrating session. Amendment 1, the same day, applied independent review 1. Amendment 2, the same day, applied the owner's new priority (TSDoc and go to definition) and recorded the owner's answers to Questions 1 and 2. Amendment 3, the same day, applied independent review 2, cited OD-20 as merged and re-opened Question 3. Amendment 4, the same day (`824a4a2`), recorded the owner's answer B to Question 3 and cited the correction of OD-20 (#2385). Amendment 5, the same day (`4d0057e`), applied independent review 3 and recorded the orchestrating session's decisions on the extraction of the specification's text. Amendment 6, the same day, applied the follow-up check of review 3. Amendment 7, the same day, recorded the measured composition time of batch 1 (#2391) as a cost of OD-20. Amendment 8, the same day, added the `tsconfig.json` beside the opened file, since TypeScript 6 ignores the no-default-lib line. Amendment 9, the same day, recorded the measurement of the web build's go to definition and chose candidate (b). Amendment 10, the same day, recorded the delivery of batches 1 and 2 and their deviations. Amendment 11, 2026-12-22, added the text of the opened file. Amendment 12, the same day, named its helper type `VecSwizzles`. Amendment 13, the same day, recorded the delivery of batch 3 and of #2736, the results of the verification plan and a disposition for each deviation. Amendment 14, 2026-12-24 (KST), checked the open deviations again and recorded #3034 and typeshade/web#102. Amendment 15, the same day, gave each open deviation its disposition, added the list of changed texts and set the status. The owner's question, priority and answers come from the conversation of the orchestrating session on that date. The sequencing decision is the orchestrating session's (Sequencing). The date records authorship. It records no approval. |
| Applicability / Effectivity   | The language service: `src/language-service/hover.ts`, `src/language-service/hover/`, `src/language-service/signature.ts`, `src/language-service/completions.ts`, `src/language-service/navigation.ts`, `src/language-service/docs/` (with `ATTRIBUTE_TYPE_DOCS` of `src/language-service/docs.ts`), `src/language-service/ambient/` (`renderJSDoc`, `withTypeDocs`, `withGeneratedBuiltins`, `MATH_OBJECT_DTS`), `src/language-service/builtin-signatures.ts`. The text of `SHADE_DTS`, the new export `AMBIENT_LIB_FILE_TEXT` and of the package file `dist/shade.d.ts` (export `typeshade/shade`). The builtin resolver `src/core/builtins/resolve.ts`. The generated modules this change adds under `src/language-service/wgsl-spec/` (the anchors, the descriptions and the notice) and their baker `scripts/bake-wgsl-names.ts`. The tables this change adds under `src/language-service/docs/`: the form table (D5) and the parameter names (D4). `src/language-service/index.ts`, which re-exports `AMBIENT_LIB_FILE_TEXT`, and `src/__api__/surface.md`. The package's `NOTICE`. `.prettierignore`. `scripts/bake-coredef.ts` is read and not changed. `scripts/editor-plugin.ts`, which writes `lib.typeshade.d.ts` for the local editor build. `docs/language-design.md` Rule 12.7, surface §49, `docs/language-service-api.md`, `src/AGENTS.md`. No release version is assigned (OD-6).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review baseline               | `origin/main` at `780f3bc`. Every "today" claim was read from that commit or measured on it on 2026-12-21, with Bun 1.4.4 and `typescript` 5.6.3, through `bothHalves` of `src/testing/both-halves.ts` and `createTypeshadeLanguageService`. Change 0198's implementation, pull request #2367, was a draft at head `741ec96` on that date. vscode-typeshade was read at `db3f417` by the orchestrating session. Independent review 1 read this proposal at `714dda7`. Amendment 1 is at `5ecccb8`, amendment 2 at `0c265b8`, and the record of the answer to Question 3 at `b4df5a5`. Independent review 2 read the proposal at `0c265b8`. Amendment 3 is at `a9c8466` and amendment 4 at `824a4a2`. Independent review 3 read the proposal at `824a4a2`. vscode-typeshade was read again at `db3f417` for amendment 3. OD-20 merged on `main` as `709b4b8` (#2375).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Review and revision authority | Draft pull request [#2373](https://github.com/typeshade/typeshade/pull/2373). Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## What changes

A `"use typeshade"` file reads like a file that uses `lib.dom.d.ts`, in the hover and in go to definition (F12).

- The ambient library, `SHADE_DTS`, is the one source of the documentation of each builtin. It is the file `lib.typeshade.d.ts` that an editor opens, and the package file `dist/shade.d.ts`. Each declaration in it carries TSDoc: a summary, one `@param` for each parameter, `@returns`, `@see` links to the WGSL specification and to the TypeShade reference, and `@example` where a use is not obvious. Its parameter names and signatures are readable.
- F12 on a builtin function, a constructor, a GPU type, an attribute type, `Math` or a member of `Math` opens that declaration, in every editor that the project ships: the desktop extension, its web build and the Playground.
- A hover shows one signature with real parameter names. Under it come the compiler's facts and the TSDoc of the declaration: its summary, one entry for each parameter, the result and the links.

The change is in the editor and in the text of the ambient library. The compiler's diagnostics, its emit and the CPU oracle do not change. An author writes the same program before and after. The editor accepts and refuses the same programs before and after (Verification plan, item 3).

**The orchestrating session's reading of the owner's priority.** The owner said on 2026-12-21: "그래서 tsdoc 형태로 깔끔하게 작성되어있는지, f12 누르면 실제 명세 내부를 볼 수 있는지가 더 중요해요" (English: "So what matters more is whether it is written cleanly in TSDoc form, and whether pressing F12 shows the inside of the actual specification"). The orchestrating session reads this as follows, and this amendment follows that reading:

- `SHADE_DTS`, served as `lib.typeshade.d.ts` through `ambientLibUri` (change 0143) and shipped as `dist/shade.d.ts`, must read like `lib.dom.d.ts`.
- Each declaration carries clean TSDoc: a summary, `@param` for each parameter, `@returns`, `@see` to the WGSL specification's section and to the reference page, and `@example` where useful.
- Parameter names and signatures are readable.
- F12 on a builtin, a type, an attribute type or `Math` opens that declaration.
- The hover is the rendering of that TSDoc, with TypeShade's facts lines.

The owner's priority is OD-20 of `docs/owner-decisions.md`, as corrected by pull request #2385 (head `f3283eb`): "The hover's documentation, parameters and links are that TSDoc. Its signature line is written in the compiler's types, since TypeScript's own line shows the internal emulation." This design does that. The documentation, `@param`, `@returns`, other tags and `@see` sections of the hover are the TSDoc of the declaration, as TypeScript parses it (`getDocumentationComment`, `getJsDocTags`), rendered in the Markdown that Visual Studio Code's TypeScript extension uses (section 7). The signature line is built from the compiler's types (D2).

"The inside of the actual specification" is read as the declaration with its full TSDoc, the specification's own description of the builtin in a labelled `@remarks`, and `@see` opening the WGSL specification's section. The owner chose this reading in answer B of Question 3.

### Today, measured at `780f3bc`

The program. Both halves take it with no diagnostic (`bothHalves`, 2026-12-21):

```ts
"use typeshade";
function shade(c: vec3<f32>): vec3<f32> { return normalize(c); }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const n = normalize(vec3(uv, 1.));
  const d = dot(n, n);
  const s = Math.sin(d);
  const k = clamp(d, 0., 1.);
  return vec4(shade(n) * s * k, 1.);
}
```

The hover at each name gave these first lines:

| Hovered          | First line today                                                       | Documentation today |
| ---------------- | ---------------------------------------------------------------------- | ------------------- |
| `normalize`      | `function normalize<vec3>(a0: vec3): vec3 (+1 overload)`               | one sentence        |
| `vec3` (a call)  | `function vec3<f32>(v: vec2, z: number): vec3 (+11 overloads)`         | one sentence        |
| `dot`            | `function dot<vec3>(a0: vec3, a1: vec3): f32 (+1 overload)`            | one sentence        |
| `clamp`          | `function clamp<f32, 0, 1>(a0: f32, a1: 0, a2: 1): f32 (+2 overloads)` | one sentence        |
| `shade` (a call) | `function shade(c: vec3<f32>): vec3<f32>`                              | none                |
| `Math`           | `const Math: MathObject`                                               | none                |
| `sin`            | `(method) MathObject.sin(x: number): number`                           | one sentence        |
| `vec2` (a type)  | `` `vec2` — A two-component vector of `f32`. `` (no code block)        | in the same line    |
| `@fragment`      | `` `@fragment` — Marks the pipeline's … `` (no code block)             | in the same line    |
| `n` (a local)    | `const n: vec3<f32>`                                                   | none                |

`Math.sin` returns `number` to the editor. So `atan2(d, s)` on its result hovers as `function atan2<f32, number>(a0: f32, a1: number): f32 (+2 overloads)`.

These are the defects:

1. **Parameter names.** `paramName` of `src/language-service/builtin-signatures.ts` takes the name of the `COREDEF` row when that name is not `p0`, `p1`, …. Otherwise it takes the name of the second list `NAMED`, or `a0`, `a1`, ….
   - Rows of `src/core/builtins/coredef.ts` by kind: `fn` 498 (263 name every parameter, 231 have a `pN` name, 4 have no parameter); `ctor` 69 (11, 38, 20); `conv` 43 (all `pN`); `op` 63 (all `pN`).
   - The `SUPPORTED` `fn` rows: 203. Of these, 165 have a `pN` name, 34 name every parameter (the subgroup functions) and 4 have no parameter.
   - So the math builtins hover `a0`. The texture, subgroup, `getResource` and constructor rows already carry names of `core.def` (`texture`, `coords`, `sampler`, `xy`, `z`, `value`).
   - `NAMED` gives the atomics `location` and `value`. Its `arrayLength` entry is inert: no declaration is generated for `arrayLength` (change 0112).
   - The hand-written declarations of `src/language-service/ambient/` use their own names: `a`, `b`, `t` and `a0` for math, `tex`, `smp` and `uv` for `textureSample`.
2. **TypeScript's emulation shows.** The ambient library emulates a WGSL overload with TypeScript generics and overloads. An example is `normalize<T extends Numeric | Vec64Any>(a: T): T` at `src/language-service/ambient/math-functions.ts:59`. TypeScript's quick info prints the instance (`<vec3>`, `<f32, 0, 1>`), literal types (`a1: 0`), `number` and a count of the emulation's overloads. Signature help prints the helper types `Numeric`, `Vec64Any`, `VecFor3` and `ScalarOf`.
3. **The documentation is one sentence.** `renderJSDoc` (`src/language-service/ambient/type-docs.ts`) writes one prose sentence from `FUNCTION_DOCS`. There is no `@param`, no `@returns` and no link. The sentence names arguments that the signature does not name. The `clamp` sentence says "`x` to the range [low, high]" over `a0`, `a1`, `a2`.
4. **Two formats.** `getHover` of `src/language-service/hover.ts` returns early for a type name, an attribute and a built-in value's id, as `` `name` — text ``. Every other hover is a `ts` code block and a documentation paragraph.
5. **Two spellings of one type.** `spellShaderType` (`src/language-service/hover/spell-type.ts`) spells a name that the front end declares, and gives `vec3<f32>`. The ambient declaration spells a builtin and a class member, and gives `vec3`. One type has two spellings in one file.
6. **The author's own tags are dropped.** `getHover` reads `quickInfo.documentation` and never `quickInfo.tags`. A user function with `@param c the base colour` and `@returns the shaded colour` hovers with its summary only. A hover on the parameter `c` already shows `the base colour` today. Measured on the same commit.
7. **Completion has no detail.** `tsCompletions` of `src/language-service/completions.ts` gives a TypeScript entry a label, a kind and a sort text only. `docs/language-service-api.md` says "a completion item's detail carries the same text". At `780f3bc` that sentence is false for every builtin function.
8. **Go to definition finds nothing in the shipped editor.** `getDefinition` of `src/language-service/navigation.ts` drops a location in the ambient library unless the host sets `ambientLibUri` (change 0143). `docs/language-service-api.md` says so: "Unset, ambient locations are dropped." The orchestrating session read vscode-typeshade at `db3f417`. Its tsserver plugin sets none: `packages/tsserver-plugin/src/decorate.ts` (about line 126) calls `createTypeshadeLanguageService` without it. Go to definition in the extension goes through that plugin only. `packages/vscode-typeshade/src/model.ts` is the preview panel's service, which serves no definition. Measured on the example program, 2026-12-21:

   | F12 at                       | Locations, no `ambientLibUri` | Locations, `ambientLibUri` set                  |
   | ---------------------------- | ----------------------------- | ----------------------------------------------- |
   | `normalize`, `mix`, `clamp`  | 0                             | 1 each                                          |
   | `vec3` (a call)              | 0                             | 1                                               |
   | `Math`, `Math.sin`           | 0                             | 1 each                                          |
   | `vec2` written as a type     | 0                             | 11: ten constructor overloads and the interface |
   | `location` written as a type | 0                             | 2: the decorator function and the type          |

   Where F12 lands, the declaration has one summary sentence and parameter names such as `a0` (defects 1 and 3).

### After this change

Every hover has the same sections, in this order. Two sections are separated by one empty line (`\n\n`), as today.

1. **Signature.** A `ts` code block with one line: the declaration of the name.
2. **Facts.** The lines TypeShade adds today, unchanged: the resource line of a binding, the paragraph of an object parameter that its function writes (Rule 8.25), the location lines of an entry's input or output (Rule 6.6).
3. **Documentation.** The summary of the TSDoc of the name's declaration. For a builtin, the declaration is in `SHADE_DTS` (D7). For a name of the author or of a host file, it is the author's JSDoc.
4. **Tags.** One paragraph for each tag of the TSDoc, in the order the TSDoc writes them, as Visual Studio Code's previewer renders them:
   - `@param`: ``*@param* `name` — text``;
   - `@returns`: `*@returns* — text`;
   - `@see {@link url | text}`: `*@see* — [text](url)`;
   - every other tag (`@typeParam`, `@example`, the author's own tags): `*@tag* — text`. A text of more than one line follows the label on its own line.

   A builtin's `@remarks`, which holds the specification's text, is left out (D11). D9 rule 5 fixes the order of a builtin's tags, so its hover shows `@typeParam`, `@param`, `@returns`, `@example` and `@see`, in that order. An author's tags show in the author's order.

A section with no content is left out. Section 4 uses the Markdown that Visual Studio Code's TypeScript extension writes for JSDoc tags (`previewer.ts`): a label `*@tag*`, an em dash and the text, one paragraph for each tag, and `[text](url)` for a link. So a TypeShade hover and a DOM hover look alike, and the hover shows what F12 shows. The test of Verification plan item 1 pins each text. vscode-typeshade checks the Markdown against the version of Visual Studio Code that it tests.

#### Forms

A **form** of a builtin is one way to call it.

- For a name that `COREDEF` types, a form is one `SUPPORTED` row of `OVERLAID_COREDEF`, in table order.
- After those come the forms that TypeShade adds: an `f64` form of `F64_VEC_TWINS`, and a scalar broadcast of `min`, `max` and `mod`.
- For a name that `COREDEF` does not type, each ambient declaration is a form. These names are the textures, the §9.3 extensions (`random`, `fill`, `zip`, `TAU`, …), the call forms of a binding (`uniform`, `storage`), `array`, `f64` and `bitcast`.

A form is shown **instantiated**: each type parameter is replaced by one TypeShade type. The forms of some names, counted from `OVERLAID_COREDEF` on 2026-12-21, before the forms that TypeShade adds:

| Name                         | Forms | Instances if each admitted type were its own overload |
| ---------------------------- | ----- | ----------------------------------------------------- |
| `normalize`                  | 1     | 3                                                     |
| `dot`                        | 1     | 9                                                     |
| `atan2`, `smoothstep`        | 2     | 4                                                     |
| `clamp`, `min`, `max`, `abs` | 2     | 12                                                    |
| `mix`                        | 3     | 7                                                     |
| `select`                     | 3     | 28                                                    |
| `vec3`                       | 6     | 24                                                    |
| `vec4`                       | 10    | 40                                                    |

The second column is why the list is grouped by form. One entry for each instance would give `vec4` 40 entries in signature help.

#### The signature line of each kind of name

| Kind of name                                                                        | Signature line                                                                                                                                             |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Builtin function, at a call that the compiler lowered                               | `function name(p: T, …): R`, the selected form, instantiated with the compiler's types (Resolution)                                                        |
| Builtin function, away from a call                                                  | the first form, instantiated with the first admitted type of each type parameter, then a space and `(+N overloads)`, with `N` the number of forms less one |
| Vector or matrix constructor                                                        | as a builtin function                                                                                                                                      |
| `Math` member                                                                       | `(method) Math.name(p: T, …): R`, resolved as a builtin function                                                                                           |
| `Math` constant                                                                     | `(property) Math.PI: f32`                                                                                                                                  |
| `Math`                                                                              | `const Math: MathObject`                                                                                                                                   |
| GPU type of the ambient library                                                     | `type name`, with no right-hand side                                                                                                                       |
| Attribute                                                                           | `@name`                                                                                                                                                    |
| Built-in value's id                                                                 | `(builtin value) "name": T`, with `T` from `WGSL_BUILTIN_TYPES`                                                                                            |
| Language constant (`TAU`)                                                           | `const TAU: f32`                                                                                                                                           |
| §9.3 extension, call form of a binding, `array`, `fill`, `random`, `f64`, `bitcast` | the form's ambient declaration in TypeShade types, with each helper type resolved at the call                                                              |
| Name the front end declared                                                         | today's line (`function`, `(parameter)`, `let`, `const`, `(property)`, `(method)`), in the spelling of Question 1                                          |
| Host-side TypeScript symbol                                                         | the text that TypeScript's quick info gives today, rebuilt from Checker methods (Sequencing)                                                               |

A type argument that the author writes stays as written: `storage<array<f32>, "read_write">()`, `bitcast<u32>(x)`, `vec3<u32>(1, 2, 3)`.

No other signature line holds `number`, a literal type, an instance after the name (`<vec3>`), or a helper type of the ambient library (`Numeric`, `Vec64Any`, `VecFor3`, `ScalarOf`, `ReadView`). A host-side TypeScript symbol keeps its `number`, which is the host's type.

#### Resolution

At a call, the hover selects the form from the argument types that the compiler gave the call.

1. The front end records a `ShaderType` for each lowered expression, by span (`CompileTsSourceResult.expressions`). It records no row.
2. The hover reads the types of the arguments there.
3. It selects the first form whose parameters bind those types. The binding is the one of `builtinResultType` in `src/core/builtins/resolve.ts`, which walks `supportedRows(name)`. That module gains a function that returns the row and its binding, not only the result type.
4. It instantiates the form with that binding.

The fallbacks:

- **A span with two types.** A function that its callers copy (Rule 8.19) can give one call two types. No one type is true, so the hover shows the line away from a call. This follows the rule that a read whose lowerings give it two types keeps the words (Rule 12.7).
- **A refused call, or a call the compiler did not lower.** The front end recorded no type. The hover takes the signature that TypeScript's Checker resolved (`getResolvedSignature`) and maps it to its form. It spells each argument type as a TypeShade type. A `number` is spelled `f32`, the compiler's type where no use decides (OD-7). When the Checker resolves no signature either, the hover shows the line away from a call.
- **A name that `COREDEF` does not type** (an emulated double, a matrix). `builtinResultType` gives no row, and the form is the ambient declaration that the Checker resolved.

At a call whose numeric arguments are all literals, the compiler chose the type (OD-7). So `clamp(0.5, 0., 1.)` shows `f32`. The type that the editor's checker gives the expression stays `number`, as Rule 12.7 allows. The hover reads the compiler.

#### The `@see` tags of a declaration

The generator of `SHADE_DTS` writes these `@see` tags on each declaration of a builtin. The hover renders them (section 4).

| Source of the name (Rule 2.1)                          | `@see` tags                                                                                                                                               |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) WGSL                                               | `@see {@link https://gpuweb.github.io/gpuweb/wgsl/#<anchor> \| WGSL specification}`, then `@see {@link <page> \| TypeShade reference}`                    |
| (b) ECMAScript (`Math`, a member of `Math`)            | `@see {@link https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math/<member> \| ECMAScript (MDN)}`, then the TypeShade reference |
| (c) A TypeShade extension of §9.3 (`random`, `TAU`, …) | the TypeShade reference only                                                                                                                              |

TypeScript 5.6.3 reads `{@link url | text}` in a `@see` tag as a link with its text. Measured 2026-12-21:

- `getQuickInfoAtPosition` gives the tag as a `link` part and a `linkText` part. The `linkText` is the url, a space and the text: TypeScript drops the `|`. The renderer splits it at the first white space.
- `getJsDocTags` of the Checker keeps the raw comment, `{@link url | text}`. The renderer reads the `JSDocLink` node and drops a leading `|` of its text.
- Both readings give `[text](url)`. A test holds each (Verification plan, item 12).

**The link and the drift of the specification.** The link goes to the Editor's Draft, `https://gpuweb.github.io/gpuweb/wgsl/`, which changes. The anchors are checked at `358eebc` by the bake (D3). No rendered copy of the specification for that commit is published. The published W3C version, `https://www.w3.org/TR/WGSL/`, is of another date. So an anchor can stop existing in the Editor's Draft after the bake. On 2026-12-21 the 15 anchors this record cites exist in the live Editor's Draft (measured: `normalize-builtin`, `clamp`, `dot-builtin`, `mix-builtin`, `vec3-builtin`, `texturesample`, `atomic-add`, `location-attr`, `fragment-attr`, `position-builtin-value`, `vertex-index-builtin-value`, `vector-types`, `matrix-types`, `floating-point-types`, `builtin-value-names`). A link check that does not gate reads the live Editor's Draft and lists each anchor of `src/language-service/wgsl-spec/anchors.ts` that it lacks (Verification plan, item 14). A missing anchor is fixed by the next bake. The risk is recorded: between the change of the Editor's Draft and the next bake, a link can land at the top of the page.

`<anchor>` is the section id of the WGSL specification at the commit of `src/core/spec-conformance/fixtures/wgsl-names.json` (`358eebc`). It is not computed from the name. The specification gives `clamp` the id `clamp` and `normalize` the id `normalize-builtin`.

- A type of the ambient library links its section (`vector-types`, `matrix-types`, `floating-point-types`).
- An attribute links `<name>-attr` (`fragment-attr`).
- A built-in value links `<name>-builtin-value` (`position-builtin-value`, `vertex-index-builtin-value`).

`<page>` is the page of the site's language reference, `https://typeshade.dev/reference/<kind>/<name>/`. `<kind>` is the route segment of the table that documents the name. `LANGUAGE_SLUGS` of the site's `src/lib/language-reference.ts` gives the segments: `types`, `attributes`, `builtin-values`, `functions`, `constants` and `math`. `Math` itself links the index `https://typeshade.dev/reference/math/`. The text is in English, so the link is the English page.

#### Before and after, one example each

The text below uses the owner's answers of 2026-12-21: A of Question 1 and B of Question 2. Each hover's documentation is the TSDoc of the declaration in "The declaration file, before and after".

The prose of `@param` and `@returns` is this proposal's proposed text. The implementation pins each text with a test. A better word may replace a word there. The merge report shows the texts.

**`normalize` at the call `normalize(vec3(uv, 1.))`.** Before:

````md
```ts
function normalize<vec3>(a0: vec3): vec3 (+1 overload)
```

Returns a unit vector in the same direction as the input, computed by dividing each component by the vector's length. For the zero vector the GPU result is undefined, and the CPU oracle returns NaN in each component. Also accepts `f64` operands.
````

After:

````md
```ts
function normalize(v: vec3): vec3
```

Returns a unit vector in the same direction as `v`, computed by dividing each component by the length of `v`. For the zero vector the GPU result is undefined, and the CPU oracle returns NaN in each component. Also accepts `f64` operands.

*@param* `v` — The vector to scale to length 1. WGSL names it `e`.

*@returns* — A vector of length 1, of the type of `v`.

*@see* — [WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#normalize-builtin)

*@see* — [TypeShade reference](https://typeshade.dev/reference/functions/normalize/)
````

**`vec3` at the call `vec3(uv, 1.)`.** Before: `function vec3<f32>(v: vec2, z: number): vec3 (+11 overloads)`. After:

````md
```ts
function vec3(xy: vec2, z: f32): vec3
```

Builds a `vec3` from `xy` and `z`.

*@param* `xy` — The first two components. WGSL names it `v1`.

*@param* `z` — The third component, a scalar of the component type. WGSL names it `e1`.

*@returns* — The vector `(xy.x, xy.y, z)`.

*@typeParam* `T` — The component type: `f32` (the default), `i32`, `u32`, `f64` or `bool`.

*@see* — [WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#vec3-builtin)

*@see* — [TypeShade reference](https://typeshade.dev/reference/functions/vec3/)
````

The names `xy` and `z` are the names of this row of `core.def`. The summary and the `@param` texts belong to this form only (D5). In the form `vec3(x, yz)` the first parameter is the first component.

**`dot` at the call `dot(n, n)`.** Before: `function dot<vec3>(a0: vec3, a1: vec3): f32 (+1 overload)`. After:

````md
```ts
function dot(a: vec3, b: vec3): f32
```

Returns the dot product of `a` and `b`: the sum of the products of their components.

*@param* `a` — The first vector. WGSL names it `e1`.

*@param* `b` — The second vector, of the type of `a`. WGSL names it `e2`.

*@returns* — A scalar of the component type of `a`.

*@see* — [WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#dot-builtin)

*@see* — [TypeShade reference](https://typeshade.dev/reference/functions/dot/)
````

**`clamp` at the call `clamp(d, 0., 1.)`.** Before: `function clamp<f32, 0, 1>(a0: f32, a1: 0, a2: 1): f32 (+2 overloads)`. After, first line: `function clamp(x: f32, low: f32, high: f32): f32`. These are the names its summary already uses. The documentation is the TSDoc of its declaration, and the first link is `#clamp`.

**`shade`, a function of the author, at the call `shade(n)`.** Before: `function shade(c: vec3<f32>): vec3<f32>`. After (answer A of Question 1): `function shade(c: vec3): vec3`. The function has no JSDoc, so the hover has the signature section only.

**A function of the author with a JSDoc.** The source:

```ts
/**
 * Shades a colour.
 * @param c the base colour
 * @returns the shaded colour
 */
function shade(c: vec3): vec3 { return c * 0.5; }
```

Before: the signature and `Shades a colour.` After:

````md
```ts
function shade(c: vec3): vec3
```

Shades a colour.

*@param* `c` — the base colour

*@returns* — the shaded colour
````

The hover on the parameter `c` keeps what it shows today: `(parameter) c: vec3` and `the base colour`.

**`Math`.** Before: `const Math: MathObject`, with no documentation. After:

````md
```ts
const Math: MathObject
```

The ECMAScript `Math` object. Each member takes and returns scalars, and lowers to the WGSL builtin of the same meaning.

*@see* — [ECMAScript (MDN)](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math)

*@see* — [TypeShade reference](https://typeshade.dev/reference/math/)
````

The sentence and the links are the TSDoc of `declare const Math` in `MATH_OBJECT_DTS` (`src/language-service/ambient/math-object.ts`). The sentence is not a row of `CONSTANT_DOCS`. A row there would give the site a second page, `/reference/constants/Math/`, beside the index that the hover links.

**`Math.sin` at the call `Math.sin(d)`.** Before: `(method) MathObject.sin(x: number): number`. After:

````md
```ts
(method) Math.sin(x: f32): f32
```

Returns the sine of `x`, an angle in radians. Also accepts `f64` operands.

*@param* `x` — An angle in radians.

*@returns* — The sine of `x`, of the type of `x`.

*@see* — [ECMAScript (MDN)](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math/sin)

*@see* — [TypeShade reference](https://typeshade.dev/reference/math/sin/)
````

**`vec2` written as a type.** Before: `` `vec2` — A two-component vector of `f32`. ``. After:

````md
```ts
type vec2
```

A two-component vector of `f32`.

*@see* — [WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#vector-types)

*@see* — [TypeShade reference](https://typeshade.dev/reference/types/vec2/)
````

**`@fragment`.** Before: `` `@fragment` — Marks the pipeline's fragment-stage entry point, … ``. After:

````md
```ts
@fragment
```

Marks the pipeline's fragment-stage entry point, on the function declaration: `@fragment export function fs(…) { … }`. The entry takes the function's name.

*@see* — [WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#fragment-attr)

*@see* — [TypeShade reference](https://typeshade.dev/reference/attributes/fragment/)
````

**`"position"` in `builtin<"position">`.** Before: `` `position` — The vertex's clip-space position … ``. After: the signature `(builtin value) "position": vec4`, the same sentence, and the `@see` links `#position-builtin-value` and `https://typeshade.dev/reference/builtin-values/position/`.

**`TAU`.** After: `const TAU: f32`, the sentence of `CONSTANT_DOCS.TAU`, and the link `https://typeshade.dev/reference/constants/TAU/` only. `TAU` is a TypeShade extension (Rule 2.1 (c)), so it has no link to a specification.

**`n`, a local.** Before: `const n: vec3<f32>`. After (answer A of Question 1): `const n: vec3`.

### The declaration file, before and after

This is what F12 opens. Each "Before" is the text of `SHADE_DTS` at `780f3bc`, with its line number, counted from 1. Each "After" is the proposed text, with the owner's answers to Questions 1 and 2. The prose of each tag is this proposal's proposed text, as for the hovers. Long summaries are cut with `…` here only.

These rules make a declaration readable (D9):

1. Each parameter has its name of Question 2. No `a0`, `a1`, ….
2. A type parameter is named for its parameter (`X`, `Low`, `High`) or for its role (`V` for a vector, `T` for a component type). No `P0`, `P1`, ….
3. No redundant parentheses: `t: f32`, not `a2: (f32)`.
4. A type longer than one line is written over several lines, as Prettier formats a `.d.ts` file at 100 columns.
5. Each declaration has its TSDoc block directly above it, in this order: the summary, an empty line, `@typeParam`, `@param`, `@returns`, `@remarks` (D11), `@example`, `@see`.
6. A `@param` and a `@typeParam` have no hyphen after the name: `@param v The vector`, as TypeScript's own `lib.es5.d.ts` writes them. Measured on TypeScript 5.6.3: with a hyphen, signature help shows the parameter's text as `- The vector`, and quick info as `v - The vector`. With no hyphen, each shows `The vector`, and `getJsDocTags` gives `The vector`.
7. A declaration keeps every type that TypeScript needs to check a call as the compiler does: `number` where a literal must be accepted, a type parameter, and the helper types `ScalarOf`, `VecFor2`, `VecFor3`, `VecFor4`, `Numeric` and `Vec64Any`. Each helper type gets a TSDoc block that names the TypeShade types it stands for. The change adds no helper type name.

**`normalize`** (lines 7871 and 7875). Before:

```ts
/**
 * Returns a unit vector in the same direction as the input, computed by dividing each component by the vector's length. … Also accepts `f64` operands.
 */
declare function normalize<V extends vec2 | vec3 | vec4>(a0: V): V
/**
 * Returns a unit vector in the same direction as the input, … Also accepts `f64` operands.
 */
declare function normalize<T extends Numeric | Vec64Any>(a: T): T
```

After:

```ts
/**
 * Returns a unit vector in the same direction as `v`, computed by dividing each component by the
 * length of `v`. For the zero vector the GPU result is undefined, and the CPU oracle returns NaN
 * in each component. Also accepts `f64` operands.
 *
 * @param v The vector to scale to length 1. WGSL names it `e`.
 * @returns A vector of length 1, of the type of `v`.
 * @see {@link https://gpuweb.github.io/gpuweb/wgsl/#normalize-builtin | WGSL specification}
 * @see {@link https://typeshade.dev/reference/functions/normalize/ | TypeShade reference}
 */
declare function normalize<V extends vec2 | vec3 | vec4>(v: V): V
/** (the same block) */
declare function normalize<T extends Numeric | Vec64Any>(v: T): T
```

"(the same block)" stands for the full block, repeated. TypeScript shows the TSDoc of the overload it resolved, so each overload carries the full block (D7).

**`clamp`** (lines 7783 to 7791, three overloads). Before, the second:

```ts
declare function clamp<P0 extends number, P1 extends number, P2 extends number>(a0: P0, a1: P1, a2: P2): ScalarOf<P0, P1, P2>
```

After, the same overload:

```ts
/**
 * Clamps `x` to the range [`low`, `high`], computed as `min(max(x, low), high)`, componentwise
 * over vectors.
 *
 * @param x The value to clamp.
 * @param low The lower bound, of the type of `x`.
 * @param high The upper bound, of the type of `x`. The result is undefined when `low` is
 * greater than `high`.
 * @returns `x` limited to [`low`, `high`], of the type of `x`.
 * @see {@link https://gpuweb.github.io/gpuweb/wgsl/#clamp | WGSL specification}
 * @see {@link https://typeshade.dev/reference/functions/clamp/ | TypeShade reference}
 */
declare function clamp<X extends number, Low extends number, High extends number>(
  x: X,
  low: Low,
  high: High,
): ScalarOf<X, Low, High>
```

`ScalarOf` stays. It gives the call `clamp(0.5, 0., 1.)` the type `number` and a call with an `f32` argument the type `f32`, as Rule 12.7 records. One declaration with `f32` in its place would check less. Its TSDoc after:

```ts
/**
 * The scalar result of a builtin whose arguments are scalars: the first of `A`, `B` and `C` that
 * is `f32`, `f16`, `i32`, `u32` or `f64`, or `number` when every argument is a literal
 * (Rule 12.7).
 */
type ScalarOf<A, B = unknown, C = unknown> = …
```

**`mix`** (lines 7795 to 7831, ten overloads). Before, the first:

```ts
declare function mix<V extends vec2 | vec3 | vec4>(a0: V, a1: V, a2: (f32)): V
```

After:

```ts
/**
 * Returns `a * (1 - t) + b * t`, the linear blend of `a` and `b` by `t`.
 *
 * @param a The value at `t = 0`. WGSL names it `e1`.
 * @param b The value at `t = 1`, of the type of `a`. WGSL names it `e2`.
 * @param t The blend factor, one scalar for every component. WGSL names it `e3`.
 * @returns The blend, of the type of `a`.
 * @see {@link https://gpuweb.github.io/gpuweb/wgsl/#mix-builtin | WGSL specification}
 * @see {@link https://typeshade.dev/reference/functions/mix/ | TypeShade reference}
 */
declare function mix<V extends vec2 | vec3 | vec4>(a: V, b: V, t: f32): V
```

The `@param t` text is the text of this form (D5). In the form `mix(a, b, t)` with `t` of the type of `a`, it reads "The blend factor of each component".

**`vec3`** (lines 6223 to 6267, twelve overloads). Before, the third:

```ts
declare function vec3<T = f32>(v: vec2, z: number): VecFor3<T>
```

After:

```ts
/**
 * Builds a `vec3` from `xy` and `z`.
 *
 * @typeParam T The component type: `f32` (the default), `i32`, `u32`, `f64` or `bool`.
 * @param xy The first two components. WGSL names it `v1`.
 * @param z The third component, a scalar of the component type. WGSL names it `e1`.
 * @returns The vector `(xy.x, xy.y, z)`.
 * @see {@link https://gpuweb.github.io/gpuweb/wgsl/#vec3-builtin | WGSL specification}
 * @see {@link https://typeshade.dev/reference/functions/vec3/ | TypeShade reference}
 */
declare function vec3<T = f32>(xy: vec2, z: number): VecFor3<T>
```

The summary is the summary of this form. A form's summary is the name's summary when one sentence covers every form, and the form's own sentence otherwise (D5). `z` stays `number`, so the literal in `vec3(uv, 1.)` checks. The hover at that call shows `z: f32`, the compiler's type (Resolution). `VecFor3` gets the TSDoc "The `vec3` type whose component type is `T`: `vec3u` for `u32`, `vec3i` for `i32`, `vec3f64` for `f64`, `vec3b` for `bool`, and `vec3` otherwise."

**`textureSample`** (line 5703, the first of six overloads). Before:

```ts
/**
 * Samples a float texture through the sampler `smp` with the implicit level of detail, in the fragment stage only: at `uv` on a `texture_2d`, …
 */
declare function textureSample(tex: texture_2d<f32>, smp: sampler, uv: vec2): vec4
```

After:

````ts
/**
 * Samples `texture` through `sampler` at `coords`, with the implicit level of detail. In the
 * fragment stage only.
 *
 * @param texture The texture to read.
 * @param sampler The sampler that filters and addresses the texture.
 * @param coords The texture coordinates, from 0 to 1 on each axis.
 * @returns The filtered texel, a `vec4`.
 * @example
 * ```ts
 * const c = textureSample(albedo, linear, uv);
 * ```
 * @see {@link https://gpuweb.github.io/gpuweb/wgsl/#texturesample | WGSL specification}
 * @see {@link https://typeshade.dev/reference/functions/textureSample/ | TypeShade reference}
 */
declare function textureSample(texture: texture_2d<f32>, sampler: sampler, coords: vec2): vec4
````

`texture`, `sampler` and `coords` are the names of this row of `core.def`.

**`atomicAdd`** (line 8647). Before:

```ts
/**
 * Adds `value` to the atomic location as one indivisible step and returns the value it held before (`atomicAdd(bins[i], 1)`). …
 */
declare function atomicAdd<T extends u32 | i32>(location: atomic<T>, value: T): T
```

After:

````ts
/**
 * Adds `value` to `location` as one indivisible step, and returns the value that `location`
 * held before. Wraps at 32 bits.
 *
 * @typeParam T The type of the atomic: `u32` or `i32`.
 * @param location The atomic to change: an element or a field of a `storage` or `workgroup`
 * binding. Write it without `&`. WGSL names it `atomic_ptr`.
 * @param value The value to add. WGSL names it `v`.
 * @returns The value of `location` before the addition.
 * @example
 * ```ts
 * atomicAdd(bins[i], 1);
 * ```
 * @see {@link https://gpuweb.github.io/gpuweb/wgsl/#atomic-add | WGSL specification}
 * @see {@link https://typeshade.dev/reference/functions/atomicAdd/ | TypeShade reference}
 */
declare function atomicAdd<T extends u32 | i32>(location: atomic<T>, value: T): T
````

**The type `vec3`** (line 108). Before:

```ts
/** A three-component vector of `f32`. */
interface vec3 {
```

After:

```ts
/**
 * A three-component vector of `f32`. Write `vec3<f32>` for the same type.
 *
 * @see {@link https://gpuweb.github.io/gpuweb/wgsl/#vector-types | WGSL specification}
 * @see {@link https://typeshade.dev/reference/types/vec3/ | TypeShade reference}
 */
interface vec3 {
```

**The attribute type `location`** (line 8513). Before, one line of 291 characters:

```ts
type location<I extends number, T, O extends { readonly invariant?: boolean; readonly interpolate?: 'perspective' | 'linear' | 'flat' | readonly [type: 'perspective' | 'linear' | 'flat', sampling: 'center' | 'centroid' | 'sample' | 'first' | 'either']; readonly blend_src?: 0 | 1 } = {}> = T
```

After:

````ts
/**
 * A shader IO location of type `T`, at the number `I`. An input or output that writes none
 * takes its location from the compiler.
 *
 * @typeParam I The location number, a literal: `0`, `1`, ….
 * @typeParam T The type of the input or output.
 * @typeParam O The options, each optional: `invariant`, `interpolate`, `blend_src`.
 * @example
 * ```ts
 * @fragment export function fs(uv: location<0, vec2>): location<0, vec4> { … }
 * ```
 * @see {@link https://gpuweb.github.io/gpuweb/wgsl/#location-attr | WGSL specification}
 * @see {@link https://typeshade.dev/reference/attributes/location/ | TypeShade reference}
 */
type location<
  I extends number,
  T,
  O extends {
    readonly invariant?: boolean
    readonly interpolate?:
      | 'perspective'
      | 'linear'
      | 'flat'
      | readonly [
          type: 'perspective' | 'linear' | 'flat',
          sampling: 'center' | 'centroid' | 'sample' | 'first' | 'either',
        ]
    readonly blend_src?: 0 | 1
  } = {},
> = T
````

The decorator `declare function location(n: number)` (line 8493) keeps its own block. F12 at `location<` in a type lands on the type only (D10).

**`Math.sin`** (line 8418, a member of `interface MathObject`). Before:

```ts
  /** Returns the sine of `x` (in radians). Also accepts `f64` operands. */
  sin(x: number): number
```

After:

```ts
  /**
   * Returns the sine of `x`, an angle in radians. Also accepts `f64` operands.
   *
   * @param x An angle in radians.
   * @returns The sine of `x`, of the type of `x`.
   * @see {@link https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math/sin | ECMAScript (MDN)}
   * @see {@link https://typeshade.dev/reference/math/sin/ | TypeShade reference}
   */
  sin(x: number): number
```

`x` stays `number`: a `Math` member takes ECMAScript's types, and the compiler gives the call its type (Rule 12.7, OD-7). `declare const Math: MathObject` (line 8484) gets the TSDoc of the `Math` hover in "Before and after".

#### The cost: the size of the declaration file

TypeScript shows the TSDoc of the resolved overload only. So each overload carries its full block, and the file grows with each overload. Measured and estimated on 2026-12-21, at `780f3bc`, with Bun 1.4.4 and TypeScript 5.6.3. "gzip -9" is the command-line tool GNU gzip 1.12 at level 9.

| Quantity                                                   | Value                                                                                                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SHADE_DTS` today, measured                                | 335,933 characters (336,200 bytes), 8,859 lines; 43,330 bytes after gzip -9                                                                       |
| JSDoc today, measured                                      | 188,088 characters (56 %)                                                                                                                         |
| Declarations, measured                                     | 761 `declare function` declarations of 192 names, 711 of them on one line (with 1,178 parameters); 59 members of `MathObject`, with 78 parameters |
| Overloads of one name, measured, largest                   | `max` and `min` 18, `vec4` 16, `vec4f` 14, `vec3`, `mat2x2` and `transpose` 12                                                                    |
| After, estimate: tags merged into the existing blocks      | about 603,800 characters (+80 %), about 12,400 lines (+3,566)                                                                                     |
| After, simulation: a block of tags before each declaration | 607,458 characters (+81 %), 13,965 lines; 56,563 bytes after gzip -9 (+30.5 %)                                                                    |
| After, with the specification's text (D11), simulation     | 793,646 characters (+136 %), 17,738 lines; 69,955 bytes after gzip -9 (+61 %)                                                                     |

The estimate counts one `@param` of about 45 characters of text for each parameter, one `@returns` and two `@see` lines for each declaration. The simulation wrote such tags, with no hyphen after a parameter name (D9) and with text that varies by name. Neither counts `@typeParam` or `@example`. The last row adds, to 511 of the 761 declarations, one `@remarks` with the label, the signature line, a parameterization line and the whole Description cell converted to Markdown (D11, measured with the converter that D11 defines), and the notice block once. It takes the first cell of each name, not the cell of the matching overload. The implementation measures the real text.

- No bundle budget covers the language service. `scripts/bundle-budget.json` lists `typeshade/runtime`, `typeshade/emit`, `typeshade/fuse`, `typeshade/algorithms` and `typeshade/random` (read 2026-12-21). So the growth stops no check.
- **Parse and check time, measured.** `ts.createSourceFile` on the text: 32.2 ms today, 51.6 ms for the simulation (median of 7 runs). A program of the library and one call of `mix`, checked: 36 ms today, 47 ms for the simulation (median of 5 runs).
- **Generation time, measured.** `SHADE_DTS` is built when `src/language-service/ambient.ts` loads (line 51). After its dependencies are loaded, that composition takes 4 to 5 ms (three runs). The import of the dependencies takes 231 to 294 ms, and most of it is the tables and `COREDEF`, which the change does not grow. So the text stays generated at load (D7). A pre-baked text is not an option: a generated `.ts` module of about 17,700 lines is a new file of `src/` above the limit of 400 lines (`CLAUDE.md`, File size). The implementation measured the composition with the text of D11 before and after (batch 1, #2391, 2026-12-21). Before: 2.2 to 3.2 ms cold. After: 42 to 67 ms cold and 17 to 34 ms warm. The `@remarks` text takes 17 to 25 ms of it, and the composition without it takes 25 to 27 ms. The text grows from 338,153 to 663,012 characters (gzip 43,536 to 60,777 bytes), and `createSourceFile` from 31 to 49 ms to 63 to 75 ms. Amendment 7 replaced the earlier stop at 20 ms with this record. The cost is paid once for each process that loads the language service. It is a cost of OD-20, which asks for full TSDoc on each declaration, so it is recorded here and does not change the design (`CLAUDE.md`, The owner's decisions). A bake cannot remove it: a baked text is a `.ts` file of `src/` above 400 lines, and a non-`.ts` file to avoid that rule would defeat the rule. The implementation may make the composition faster without a change of its output, and records the final figures on its pull request. A later change record may make the text lazy, since that changes the API's shape.
- The growth reaches the extension's package and the Playground's download.
- **Cost accepted.** OD-20 accepts this cost. It is recorded here and not hidden (`CLAUDE.md`, The owner's decisions).

**Merging overloads of one form.** The implementation may merge the declarations that serve one form into fewer declarations, to cut the repetition. For example, `mix` has six hand-written declarations for `vec2`, `vec3`, `vec4` and their `f64` twins. A merge changes which overload TypeScript resolves. So it can change the text of a forwarded `TS2769`, the target of F12 and the TSDoc that F12 shows. It is the step of this change with the most risk. A merge is allowed only where all of these stay equal, or where the pull request lists each change:

- every verdict of the tests of Verification plan item 3;
- the text of every `TS2769` that a test pins (`src/language-service/ambient-select-composite.test.ts` pins one);
- the declaration that F12 and the hover reach for each witness of `src/core/spec-conformance/coredef-overloads.test.ts`.

Each merge lists the declarations before and after in its pull request. A merge that changes one verdict is not made.

### Go to definition (F12)

**Requirement.** F12 on each of these opens its declaration in `lib.typeshade.d.ts`, with its full TSDoc: a builtin function, a constructor, a GPU type, an attribute type, a decorator, a language constant, `Math` and each member of `Math`. It holds in every editor that the project ships (OD-20): the desktop extension of vscode-typeshade, its web build, and the Playground. At a type position, F12 lands on the type's declaration only. At a call, it lands on exactly one declaration: the one that TypeScript resolved for the call. The opened file shows no diagnostic.

A built-in value's id (`"position"` in `builtin<"position">`) is a string, not a declaration. F12 on it opens the declaration of the type `builtin`, whose TSDoc names each value and links its section. Reason: a declaration of its own for each value would add a name to the ambient library. Today F12 on it returns nothing, measured.

**Design in this repository.**

1. **The text of the file.** A new export, `AMBIENT_LIB_FILE_TEXT`, is the text an editor writes and opens: the line `/// <reference no-default-lib="true"/>`, then `SHADE_DTS`. A host passes it as `ambientLib` and writes it at the uri it passes as `ambientLibUri`. So the ranges that the service reports read the file.
   - The host also writes a `tsconfig.json` beside the file: `{"compilerOptions": {"noLib": true, "types": []}, "files": ["lib.typeshade.d.ts"]}`. The TypeScript server then checks the opened file in that configured project, with no default library and no type packages. Reason (amendment 8): TypeScript 6 ignores the line. Measured on 2026-12-21: `ts.createSourceFile` with the line first gives `hasNoDefaultLib` true on 5.6.3 and false on 6.0.2 (the parser of 6.0 sets it to false and reads no pragma for it), and CI's `TypeScript 6 unit shards` showed the 30 errors on #2391. A program with `noLib: true` and `"types": []` gives 0 diagnostics on 5.6.3 and on 6.0.2. The line stays first in `AMBIENT_LIB_FILE_TEXT`, for a host on TypeScript 5 that writes no `tsconfig.json`. Change 0198 moves to TypeScript 7, so the `tsconfig.json` is the means that holds.
   - Reason for the line: Visual Studio Code's TypeScript server puts a file that it opens outside every project into an inferred project of its own, with the default library. Measured with `tsc --noEmit --target es2020` on `SHADE_DTS`: 30 errors, 18 of them in the file (duplicate `Pick`, `Record`, `length`, `location`; `Math` and `console` redeclared). With the line first: 0 errors. `lib.dom.d.ts` and TypeScript's other library files start with the same line.
   - Reason that `SHADE_DTS` and `dist/shade.d.ts` do not get the line: the line turns off the default library for the whole program that includes the file. A project that reads `typeshade/shade` through `"types"` would lose `lib.es*.d.ts`.
   - Reason for one export and not a line that each host writes: four writers must agree byte for byte (the plugin's build, the plugin's check at start, the Playground, `scripts/editor-plugin.ts`). One constant leaves no room for drift.
   - Measured: the service with `ambientLib` set to that text gives the same diagnostics, hovers and definitions on the example program as with `SHADE_DTS`. The ranges move by one line.
2. **The decorator.** `getDefinition` of `src/language-service/navigation.ts` returns `[]` early on a bare decorator of a function declaration (`@fragment`, `@vertex`, `@compute`) and on a bare decorator of a parameter (`@invariant`), through `isDecoratorOnFunctionDeclarationAt` (lines 19 to 38), because TypeScript 5.6.3's `getDefinitionAtPosition` throws "Debug Failure" there (measured for `@fragment`, `@compute` and `@invariant`). At such a decorator the service asks the Checker for the symbol of the decorator's identifier (`getSymbolAtLocation`), follows an alias (`getAliasedSymbol`), and returns that symbol's declarations. So a decorator of a library (OD-8) or a name that shadows a builtin resolves by scope, not by name. Measured: `getSymbolAtLocation` answers at each of the three without throwing. Where the symbol has two declarations, the service picks by form. A bare decorator takes the declaration whose first parameter is the decorated target: for `@compute`, `declare function compute(target: Function, context?: unknown): void` (line 8529), not the call form `compute(workgroupSize: …)` (line 8525). A decorator written as a call (`@compute([8])`) does not reach the guard; TypeScript resolves it. The ambient library declares each attribute (`declare function fragment`, line 8521). The tests "does not throw, and returns an empty result, on every offset inside @vertex" and "… inside @fragment" of `src/language-service/navigation.test.ts` change: no offset throws, and each offset on the name returns the declaration.
3. **The built-in value.** At a string literal that is the type argument of `builtin<…>`, the service returns the declaration of the type `builtin`.
4. **The position.** `getDefinition` filters by the position. At a type position it keeps the declarations of a type (an interface or a type alias). At a value position it keeps the others, and at a call the one that TypeScript resolved (`getResolvedSignature`). Measured today with `ambientLibUri` set: `vec2` in a type gives 11 locations, and `location<` gives 2. After: 1 each.
5. **The file of the local editor build.** `scripts/editor-plugin.ts` already writes `lib.typeshade.d.ts` beside the plugin that it builds (line 84). It writes `AMBIENT_LIB_FILE_TEXT` in place of `SHADE_DTS`.
6. **The documentation.** `docs/language-service-api.md` drops the stale words "§9: not yet a shipped `shade.d.ts` file". Its section "The ambient file, for either adapter" names `AMBIENT_LIB_FILE_TEXT`, states the reason for its first line and states the host's check of item 7.

**What a host does (What it owes downstream).**

7. **The tsserver plugin, desktop.** `packages/tsserver-plugin/src/decorate.ts` calls `createTypeshadeLanguageService` without `ambientLib` or `ambientLibUri` at `db3f417`. The extension's build writes `AMBIENT_LIB_FILE_TEXT` of its bundled compiler beside the plugin as `lib.typeshade.d.ts`. At start, the plugin reads that path through its host. It passes `ambientLib: AMBIENT_LIB_FILE_TEXT` and the path as `ambientLibUri` only if the text read equals `AMBIENT_LIB_FILE_TEXT`. Otherwise it passes neither and logs the mismatch. Reason: the service does not check the file, and a location in a file of another text lands on the wrong line.
8. **The second service.** Opening the file makes the TypeScript server build an inferred project for it. The extension's plugin is a global plugin (`typescriptServerPlugins` of `packages/vscode-typeshade/package.json`), so it decorates that project too. At `db3f417`, `decorate` (`packages/tsserver-plugin/src/decorate.ts`, lines 115 to 127) creates its TypeShade service when it decorates. vscode-typeshade's own measurement puts the fixed cost of one service at 15.5 MB (the header of `packages/vscode-typeshade/src/model.ts`). That cost is not measured for this case. The downstream change: the plugin creates its service on the first request about a TypeShade file, so a project that holds only `lib.typeshade.d.ts` builds none.
9. **The web build.** It is an open item of this proposal. The web build of the extension (`"browser"` of `packages/vscode-typeshade/package.json`) runs the plugin in the web TypeScript server, which reads files through `serverHost` (`packages/tsserver-plugin/src/web.ts`). The measurement of `docs/measurements/web-plugin-load/` of vscode-typeshade found that `serverHost.readFile` answers only on a cross-origin isolated page. No measurement shows how VS Code for the Web opens a location outside the workspace. The two candidates are: (a) the plugin answers `readFile` and `fileExists` for the ambient path from memory, at a path under the web TypeScript server's in-memory root; (b) `packages/vscode-typeshade/src/extension.web.ts` registers a file system provider for a scheme of its own, and the plugin returns a path that maps to it. vscode-typeshade measures both in a browser and records the result before the web part is implemented. Until then, the requirement holds and this item stays open in the Configuration and validation record. The change is not done until the web part lands. If both candidates fail in the browser, the agent stops and asks the owner, as `CLAUDE.md` asks for two principles that point different ways (OD-20 against what the web host allows). Acceptance of this proposal does not wait for the measurement.
   - Measured (amendment 9, vscode-typeshade#72 at `5fe4c38`, 2026-12-21; VS Code for the Web 1.151.1, TypeScript 6.0.3). Candidate (a) fails: the TypeScript server accepts the file and returns the location, but the workbench has no provider for its uri, and the editor opens nothing or an empty file. Candidate (b) works: F12 lands in `typeshade-ambient:/lib.typeshade.d.ts` at the right line, and the hover in that file shows the TSDoc. The plugin returns the path `/<scheme>/ts-nul-authority/lib.typeshade.d.ts`, and the TypeScript server reads the file through the provider, with no `readFile` override. The web build uses (b). The opened file shows no diagnostic, because the TypeScript extension reports no semantic diagnostic for a scheme that is not a workspace scheme. The provider also serves the `tsconfig.json` of item 1. Not measured: vscode.dev and github.dev, a key press in the user interface, TypeScript 7 and the full text.
10. **The opened file.** The file is not a `"use typeshade"` file, so the plugin passes its requests to TypeScript. The `tsconfig.json` beside it gives it 0 diagnostics there on TypeScript 5 and 6, and its first line does so on TypeScript 5 without the `tsconfig.json` (item 1). The result depends on the environment. Measured: from this repository's root, `tsc` on the file gives 29 errors, because `@types/node` brings the `lib.es*` files in through `/// <reference lib>`; with `"types": []` it gives 0. The extension owes a test that measures the real inferred project, with the file at its installed path, and asserts 0 diagnostics. The risk is recorded: a TypeScript server that adds type packages to an inferred project can show errors in the file.
11. **The Playground.** It registers `AMBIENT_LIB_FILE_TEXT` as a read-only model at a fixed uri and passes that uri as `ambientLibUri`. Monaco's TypeScript worker takes every model of the language `typescript` into its program. So the model is registered under another language id with TypeScript's highlighting, or the Playground turns off the built-in TypeScript worker, or the ambient declarations would be declared twice.

**The text of the opened file (amendment 11).**

12. **No diagnostic in the opened file (amendment 11).** The first line of `AMBIENT_LIB_FILE_TEXT` is `// @ts-nocheck`, and the `no-default-lib` line follows it. Reason: the `tsconfig.json` of item 1 protects the file only where it lies beside the file. The owner opened the file without it on 2026-12-22 and saw `Pick`, `Record` and `length` as duplicate identifiers, `length` against `lib.dom.d.ts`.
    - Measured on 2026-12-22 with TypeScript 6.0.3, as an editor reads one open file with the default library: 16 diagnostics in the file without the line, 0 with it. The line does not turn off the checks of an author's file: a program that reads the library still refuses a component out of range, a mix of the two letter families, and a vector of another element or width.
    - `SHADE_DTS` and `dist/shade.d.ts` do not get the line. The `tsconfig.json` of item 1 stays, because it also stops the default library's declarations from merging with the file's.
    - A comment under the line tells a reader what the file is, that no one edits it, and what the `tsconfig.json` of item 1 is for: without it, TypeScript 6 also loads its default library beside the file (amendment 12; the file itself shows no diagnostic). The owner asked for this on 2026-12-22: "이런건 좀 알려줘야할 것 같은데 설명이라던가 그런게 아예 없나?" (English: "It seems this should be told to people; is there no explanation at all?"). `README.md` and `AGENTS.md` say the same.
    - A test opens the file alone with the default library and expects 0 diagnostics.
13. **The swizzles are one type (amendments 11 and 12).** Today each of the 15 vector interfaces lists each pick of one to four letters, 4,900 lines in all. One helper type states the rule:

    ```ts
    type VecSwizzles<L extends string, V2, V3, V4> = { [K in `${L}${L}`]: V2 } & {
      [K in `${L}${L}${L}`]: V3
    } & { [K in `${L}${L}${L}${L}`]: V4 }

    interface vec3
      extends
        VecSwizzles<'x' | 'y' | 'z', vec2, vec3, vec4>,
        VecSwizzles<'r' | 'g' | 'b', vec2, vec3, vec4> {
      readonly [vecTag]: readonly ['f32', 3]
      [index: number]: f32
      x: f32
      y: f32
      z: f32
      r: f32
      g: f32
      b: f32
    }
    ```

    - The single letters stay written out, so F12 and the hover of `v.x` do not change.
    - The set of names and their types does not change. Measured with a prototype on 2026-12-22, on TypeScript 5.6.3 and 6.0.3: the same programs pass and fail, and completion after `a.` on a `vec3` gives 240 entries before and after.
    - The file goes from 20,517 lines (869,194 bytes) to 15,755 lines (805,128 bytes), and from 78,333 to 67,124 bytes after gzip -9. Measured on the draft implementation (#2736, `8b032b655`) on 2026-12-22. About 13,500 of the lines left are comments: the TSDoc and the specification's text that OD-20 asks for.
    - The hover of `v.xy` stays `(property) vec3.xy: vec2`. TypeScript's own text loses the name of the vector, and the renderer of D2 puts it back.
    - Rename and semantic tokens of `v.xy` stay as they are. A mapped member has no declaration, so both need code of their own, and a test holds each.
    - TypeScript gives no declaration for a member of a mapped type, so F12 on `v.xy` would open nothing. `getDefinition` returns the declaration of the vector interface there. A test holds it for each element kind.
    - `VecSwizzles` is a helper of the library, as `VecElemOf` is. Completion leaves it out, and the compiler refuses it as a shader type (`TS8002`).
    - The name is `VecSwizzles` and not `Swizzle` (amendment 12). A file with no `import` and no `export` shares its top-level names with the library. An author's own `type Swizzle` in such a file showed `TS2300` in the editor, while `compile()` took it. An author's own `type VecSwizzles` still shows it, as `VecElemOf` does today. A test holds that an author's `type Swizzle` shows no diagnostic.
    - Find references on `v.xy` lists the vector interface as the declaration, in place of the line of the component.
    - A read-only view of a vector, the value of `uniform<T>` and of `storage<T, "read">`, is a mapped type. F12, the semantic token, references and the refusal of rename work there as on the vector itself, and a test holds each. The hover names the vector and not the members of the view (Rule 12.7).
    - Costs. An indexed type such as `vec3["yz"]`, a `Pick<vec3, "xy">` and a mapped type of an author such as `Partial` of a vector open nothing on F12. The hover of `yz` in `vec3["yz"]` loses the name of the vector. The compiler refuses each of these types (`TS8002`). TypeScript's list of missing properties names the components in another order.
    - Cost. In a file with no `import` and no `export`, an author's `interface vec3 { xy: f32 }` merges with the library's. The editor showed `TS2717` there and now shows nothing, while `compile()` takes the program on both and reads `v.xy` as `vec2`. An inherited member may be declared again, so TypeScript reports nothing. An author's interface that adds another name behaves as before.

**Why this design.** It uses the host option of change 0143 that every host already has, it adds one constant and no host option, and the file that F12 opens is the library the service checks with. These were considered and not chosen:

- **Default `ambientLibUri` to `AMBIENT_LIB_URI` (`typeshade:shade.d.ts`) in the service.** Not chosen. Visual Studio Code cannot open a `typeshade:` uri without a provider, and the desktop TypeScript server opens files by path.
- **The line `/// <reference no-default-lib="true"/>` in `SHADE_DTS`.** Not chosen (item 1).
- **The plugin hides the TypeScript diagnostics of the opened file, with no first line.** Not chosen. The file's own hover and its references would still read the default library, and they would show the duplicates.
- **The service writes the file.** Not chosen. The service does no file I/O. It runs in the browser for the Playground.

### Signature help and completion use the same text

One module builds the sections of a name once. The hover, the signature help and the completion read it. No caller formats a signature of its own. The documentation in each comes from the TSDoc of the declaration (D7).

- **Signature help** lists one signature for each form, in the order of the forms. The label of each is its signature line with no `function` keyword. The active signature is the selected form, instantiated with the call's types (Resolution). Each other form is instantiated with the first admitted type of each type parameter. The documentation of a signature is the summary, a line that names the admitted types, the result and the `@see` links. An example of that line: "`T` is `f32`, `i32` or `u32`." The documentation of a parameter is its `@param` text for that form.
- **Completion** gives `detail` and `documentation` for a builtin function, a constructor, a `Math` member, a GPU type, an attribute and a built-in value's id. `detail` is the signature line that the hover gives away from a call. `documentation` is sections 3 and 4 of that hover. The attribute and the built-in value keep their snippets and their labels.
- The text of a section is the same string in the three places. A test holds that (Verification plan).

### Rule 12.7, proposed text

This sentence is added to Rule 12.7 of `docs/language-design.md`, after the sentence on an expression's type. It writes the owner's answers to Questions 1 and 2 (2026-12-21):

> A hover, a signature in signature help and a completion item's detail show one text for one name: its signature, the compiler's facts, its documentation, its parameters and its references (`docs/language-service-api.md`). The documentation of a builtin is the TSDoc of its declaration in the ambient library, and go to definition opens that declaration. At a call that the compiler lowered, the signature is the form of the builtin that the argument types the compiler gave select. A builtin function's parameters carry the names of `core.def` where it gives one, and otherwise the names of TypeShade's table of parameter names; the documentation of each parameter names the specification's name. A type in that text is spelled by the name the ambient library declares for it: `vec3`, `vec3i`, `mat4x4`, `vec3f64`.

## Why

The owner asked on 2026-12-21 why a hover in a `"use typeshade"` file is not clean like a hover on a well-known DOM element: "호버 했을 때 설명이 잘 알려진 dom element 처럼 깔끔하게 안뜨는데 이유가 뭐예요?". After the causes were shown, the owner said: "저는 진짜 제대로 하고싶은데" (English: "I want to do this truly properly"). Later the same day the owner set the priority: "그래서 tsdoc 형태로 깔끔하게 작성되어있는지, f12 누르면 실제 명세 내부를 볼 수 있는지가 더 중요해요" (English: "So what matters more is whether it is written cleanly in TSDoc form, and whether pressing F12 shows the inside of the actual specification").

A hover is where an author reads the language, and F12 is where the author reads its definition. The ambient library is TypeScript's emulation of WGSL, and today both show the emulation. The author sees `a0`, `<f32, 0, 1>` and `number`, a one-sentence comment, and in the shipped editor no definition at all. A DOM hover shows names a reader can understand, a sentence for each parameter and the page that defines the name, and F12 opens `lib.dom.d.ts` with the same text. Each defect above is one reason the two differ.

### Decisions this proposal makes

Each decision names what it rests on. The owner answered Questions 1, 2 and 3 on 2026-12-21: A, B and B.

- **D1. One format.** Every kind of name has the four sections, in one order. Reason: the two paths of `getHover` give two formats for one feature (defect 4).
- **D2. A selected form at a call, and a count away from it.** The hover selects the form from the compiler's argument types (Resolution). Reason: Rule 12.7 says the type in the editor is the compiler's. Away from a call, the hover shows the first form and `(+N overloads)`, as TypeScript and `lib.dom.d.ts` do. Signature help lists the forms.
- **D3. One bake of the specification.** `scripts/bake-wgsl-names.ts` writes the fixture `wgsl-names.json` and the generated modules of `src/language-service/wgsl-spec/`, in one run from one checkout of the specification.
  - `src/language-service/wgsl-spec/anchors.ts` holds the specification commit and the section id of each documented name of source (a). The generator of `SHADE_DTS` reads it to write each `@see` tag. The same run writes the specification's descriptions and the notice (D11).
  - The modules are generated and never edited by hand. `.prettierignore` lists them, as it lists `src/core/builtins/coredef.ts`, so a re-bake diffs by line.
  - Where they live: their only reader is the generator of `SHADE_DTS` in `src/language-service/`. No module of `src/core/`, `src/compiler/` or `src/runtime/` reads an anchor, a description or a parameter name (searched 2026-12-21: the compiler's diagnostics for a builtin name no parameter). So they live in `src/language-service/`, and the data does not reach a bundle of the runtime (`bun scripts/bundle-boundary.ts`, Verification plan item 15). Amendment 4 had put them in `src/core/builtins/`; the readers decide against it.
  - Reason for a generated module: the fixture is left out of the package (`"!**/spec-conformance/fixtures"` in `package.json`), and `SHADE_DTS` is built when its module loads. The specification's ids follow no one pattern (`#clamp`, `#normalize-builtin`, `#atomic-add`, `#texturesample`), so an anchor cannot be computed.
  - Today the baker records one section id for each list of the fixture. It must also read the id of each name's own section, for functions, attributes, built-in values and the type sections. It matches a section to a name by the name only.
  - `scripts/bake-coredef.ts` does not change. `COREDEF` keeps its one provenance (`source`, `sha256`). The 13 `fn` names of `COREDEF` that the specification does not declare are not `SUPPORTED`: `addSat`, `getResource`, `hasResource`, `inputAttachmentLoad`, `mulSat`, `print` and seven `subgroupMatrix*` names (measured 2026-12-21).
- **D4. Parameter names come from one place.** The owner chose answer B of Question 2. A parameter takes the name of its `core.def` row where the row gives one, and otherwise the name of a table of names, `src/language-service/docs/parameter-names.ts`, keyed by form. `NAMED` and the `a${i}` fallback of `builtin-signatures.ts` are deleted. The generated and the hand-written declarations of `src/language-service/ambient/` take their names through one function beside that table. The table lives in `src/language-service/` because its readers do: `builtin-signatures.ts` and the declarations of `src/language-service/ambient/`. No module of `src/core/` or `src/compiler/` reads a parameter name (searched 2026-12-21). Amendment 3 had put it in `src/core/builtins/` to keep it beside `COREDEF`; the readers decide against it. The table may split by family into a directory `src/language-service/docs/parameter-names/`, as the form table does. A `Math` member keeps ECMAScript's names (`x`, `y`), since Rule 2.1 (b) takes the member from ECMAScript. A §9.3 extension keeps the names its declaration writes.
- **D5. The parameter documentation is keyed by form.** A new table of `src/language-service/docs/` holds one entry for each form.
  - The key of a form is its `COREDEF` `signature` when the form is a `COREDEF` row. Otherwise the key is the ambient declaration's parameter list, `name(type, …)`.
  - An entry holds a text for each parameter, by its index, and a text for the result. It holds no parameter name: the name is in the table of parameter names (D4), keyed by the same form. A test holds the two tables to the same set of forms. It may hold a summary of its own, where one sentence of the name does not fit every form, and an `@example`.
  - Reason: one name of the specification means different things in different forms. In `vec3(e1, e2, e3)` and `vec3(e1, v1)`, `e1` is the first component. In `vec3(v1, e1)` it is the third. `e` is the scalar of a splat in one form and the source vector of a conversion in another. A table keyed by name could not tell them apart.
  - The table is not exported. Each summary sentence of the tables is edited to name an argument by its parameter name. The table is split by family into files of 400 lines or fewer (`CLAUDE.md`, File size).
- **D6. One source for the hover, signature help, completion, F12 and the site.** Reason: TypeScript's quick info feeds signature help and completion today, so three texts drift. The site parses `SHADE_DTS` too.
- **D7. The declaration file is the one source of documentation.** This reverses D7 of amendment 1 ("the renderer reads the tables, and `SHADE_DTS` gains no tags").
  - The tables (`FUNCTION_DOCS`, `MATH_MEMBER_DOCS`, `TYPE_DOCS`, `ATTRIBUTE_DOCS`, `ATTRIBUTE_TYPE_DOCS`, `BUILTIN_DOCS`, `CONSTANT_DOCS` and the form table of D5) stay the authored source. The generators that write JSDoc into `SHADE_DTS` today (`renderJSDoc`, `withTypeDocs`, `withGeneratedBuiltins`, and `MATH_OBJECT_DTS` of `src/language-service/ambient/math-object.ts`) write the full TSDoc of each declaration from them.
  - Each overload carries its full block, because TypeScript shows the TSDoc of the overload it resolved.
  - Each declaration maps to the forms it serves. A test computes the map: it resolves each witness of `src/core/spec-conformance/coredef-overloads.test.ts` and each row of the parity tests through the Checker (`getResolvedSignature`), and records the declaration that each form reaches. Measured on 2026-12-21: `clamp<T extends Numeric>` (line 7791) and `mix<T extends Numeric>` (line 7831) admit a vector form and a scalar form, and `mix(n, n, 0.5)` on a `vec3` resolves to the hand-written `mix(a: vec3, b: vec3, t: number): vec3` (line 7811), not to the generated form.
  - A declaration that serves one form carries that form's text. A declaration that serves more than one form carries text that is true of each of them, written at the level of the name, or it is split into one declaration for each form where the tests of Verification plan item 3 keep their verdicts. A declaration that no witness reaches carries the name's text, and the test lists it.
  - The hover reads the TSDoc of the declaration that the generator wrote for the selected form alone, through the Checker (`getDocumentationComment`, `getJsDocTags`). F12 lands on the declaration that TypeScript resolved, which carries text true of the form it serves.
  - Reason: the owner's priority (Why). F12 then shows the text the hover shows, and the site reads the same tags.
  - Cost: the file grows by about 81 % with TypeShade's tags, and by about 136 % with the specification's text of D11 (The cost: the size of the declaration file). The owner's priority accepts the cost, and this record shows it.
- **D8. The owner of a `Math` member reads `Math`.** The hover writes `(method) Math.sin`, not `MathObject.sin`. `Math` is the name the author writes. `MathObject` stays the type of `Math` (`const Math: MathObject`), since the change renames no declaration.
- **D9. The declaration file is readable.** The rules of "The declaration file, before and after" hold for every declaration. The editor's verdicts do not change: a declaration is renamed and documented, and a type in it changes only where a test of the parity rows holds the verdicts (Verification plan, item 3). Reason: F12 opens this file, so its text is what the author reads.
- **D10. F12 works in every editor that the project ships.** The design of "Go to definition (F12)": the export `AMBIENT_LIB_FILE_TEXT`, the decorator and the built-in value, the filter by position, and what each host does. The web build is an open item until vscode-typeshade measures it. Reason: defect 8 and OD-20.
- **D11. The declarations quote the specification's description, under its licence.** The owner chose answer B of Question 3, trimmed. The record of Question 3 holds the words. The points marked "decision of the orchestrating session" were decided by the orchestrating session on 2026-12-21, after independent review 3; each carries its reason.
  - **Order.** Each block is TypeShade's summary, `@typeParam`, `@param` and `@returns` first. Then one `@remarks`. Then `@example` and the `@see` tags.
  - **What the `@remarks` holds.** In this order:
    1. the label "WGSL specification, § `<name>`, adapted (parameter names):", or "WGSL specification, § `<name>`:" where the names are not adapted (below);
    2. the signature of the specification's overload, as a code span, with its parameters renamed and its type metavariables kept as the specification writes them (`T`, `T2`, `S`, `N`, `I`). So `mix(a, b, T2(t))` in the text is defined by the line above it: `` `fn mix(a: T2, b: T2, t: T) -> T2` `` (decision of the orchestrating session; reason: a metavariable of the text has no meaning without its signature);
    3. the overload's Parameterization cell, converted, with the specification's text macros expanded (`[ALLFLOATINGDECL]` becomes "S is AbstractFloat, f32, or f16, T is S or vecN<S>");
    4. the whole Description cell of the overload, converted to Markdown.
  - **The whole cell, not the first paragraph.** Measured by independent review 3 over 140 Description cells: whole cells 47,542 characters (median 238, longest 2,667), first paragraphs 20,206 (median 120, longest 508). Measured by the author with the converter below over the 136 cells of the sections of a function: 39,029 characters (median 193, longest 2,231). The whole cell is chosen: the later paragraphs hold the specification's error conditions and domains (`ldexp`, `smoothstep`, `clamp`), which are "the inside of the specification" that the owner asked for. The size is in the cost table (+136 % over today).
  - **Sections with no Description cell.** The sections of the textures and of the atomics describe a builtin in prose before their tables. There the extraction takes the prose paragraphs of the section before its first table, example or code block, converted the same way.
  - **The conversion to Markdown.** The baker converts each cell by these rules, in this order:
    - an HTML comment (`<!-- … -->`) is dropped;
    - `<xmp highlight=wgsl>…</xmp>` becomes a fenced `wgsl` code block, and a code fence stays;
    - `<sup>x</sup>` becomes `^(x)`, and `<sub>x</sub>` becomes `_(x)`: `` `e1 * 2`<sup>`e2`</sup> `` becomes `` `e1 * 2`^(`e2`) ``;
    - `<br>` becomes a line break;
    - `<ul>` and `<ol>` with `<li>` become Markdown lists, and a Markdown list of the specification stays;
    - `<blockquote>` becomes `> ` lines;
    - `<em>`, `<i>` become `*…*`; `<b>`, `<strong>` become `**…**`; `<code>`, `<var>` become a code span; `<p>` becomes a paragraph break; `<div>` and `<span>` are dropped with their content kept;
    - `[=term|text=]` becomes `text`, and `[=type/term=]` becomes `term`;
    - `[[#id|text]]` becomes `[text](https://gpuweb.github.io/gpuweb/wgsl/#id)`, `[[#id]]` becomes `[§ id](…#id)`, and a bibliography reference `[[!IEEE-754|IEEE-754]]` becomes its text;
    - `|name|` becomes `` `name` ``;
    - a named or numeric entity becomes its Unicode character (`&gt;` `>`, `&le;` `≤`, `&times;` `×`, `&equals;` `=`, `&div;` `÷`, …). An entity that the table does not hold fails the bake;
    - `*/` becomes `*\/`, so the text cannot end the comment.
    - Measured on 2026-12-21 over the 136 cells: after these rules, no cell holds an HTML tag, an entity, Bikeshed markup or `*/`. Two cells hold `vec4<i32>` and `vec4<u32>` from `&lt;`/`&gt;`, which is the correct text.
  - **Golden texts.** The test pins these, measured with the rules above:
    - `sign`: "Result is:" then the list "- 1 when `e` > 0", "- 0 when `e` = 0", "- -1 when `e` < 0", then "Component-wise when `T` is a vector.";
    - `unpack4xI8`: "`e` is interpreted as a vector with four 8-bit signed integer components. Unpack `e` into a vec4<i32> with sign extension.";
    - `ldexp`: it starts "Returns `e1 * 2`^(`e2`), except:", then a nested list that holds `` `e2` + *bias* ≤ 0 `` and ``If `e2` > *bias* + 1``, and "> x = ldexp(frexp(x).fract, frexp(x).exp)". The converter writes the specification's `<em>` as `*…*`; the texts here are in code spans, so this document's formatter does not change them to `_…_`;
    - `clamp`, renamed: "Restricts the value of `x` within a range.", then "If `T` is an integer type, then the result is `min(max(x, low), high)`.", and it keeps `low` and `high`.
  - **Match between a form and an overload** (decision of the orchestrating session). A form is a `SUPPORTED` row of `COREDEF` (Tint's `core.def`, baked 2026-09-24). An overload is a table of the specification at `358eebc`. The two lists are not one to one. The shape of a parameter is its class: scalar, `vecN`, `matCxR`, pointer, atomic, the kind of a texture, or sampler, with the class of its element type: a concrete type, or the class of a metavariable as the specification's parameterization admits it (`T` that "is S or vecN<S>" admits a scalar and a vector). A form matches an overload when the name, the number of parameters and the shape of each parameter agree, and a metavariable binds to one shape across the parameters. A form that matches no overload, or more than one, gets no `@remarks` and is listed in the pinned list of forms with no description. The bake never guesses.
  - **A declaration that serves two overloads** (decision of the orchestrating session). A declaration that serves two forms whose overloads differ, such as `mix<T extends Numeric>` (line 7831) or `clamp<T extends Numeric>` (line 7791), quotes in its `@remarks` the description of each matching overload, each after that overload's signature line. Splitting the declaration is preferred only where the tests of Verification plan item 3 keep their verdicts (D7).
  - **Forms that TypeShade adds** (decision of the orchestrating session). An `f64` form of `F64_VEC_TWINS`, the scalar broadcast of `min`, `max` and `mod`, and a §9.3 extension get no `@remarks`. TypeShade's own summary covers them. They are in the pinned list of forms with no description.
  - **Renaming** (decision of the orchestrating session). The parameters of the specification are renamed to the declaration's names (D4) inside code spans only, at word boundaries, all at once, so that one rename cannot feed another. The bake refuses the rename of a form when a target name already occurs as an identifier in that text and is not itself a source name of the same rename: `smoothstep` uses a local `t` in its Description, so a target name `t` would collide. A name that the rename maps to itself, or that the same rename moves away, is no collision: `clamp` is `fn clamp(e: T, low: T, high: T) -> T` in the specification (`index.bs` line 16371) and `clamp(x, low, high)` in TypeShade, so `low` and `high` map to themselves and the rename is done. A refused form keeps the specification's names, and its label drops "adapted (parameter names)".
  - **Where the text lives.** `scripts/bake-wgsl-names.ts` writes `src/language-service/wgsl-spec/descriptions.ts`: the specification commit, the notice constant `WGSL_SPEC_NOTICE`, and for each name each overload's signature, parameterization and converted Description. One text is one line (a string with escaped line breaks), so the module stays under 400 lines: about 170 texts, the 136 Description cells of 120 names and the prose of the 33 other names with text (the textures and the atomics). If one module would pass 400 lines, it splits by family into files of the directory `src/language-service/wgsl-spec/descriptions/` (decision of the orchestrating session). `.prettierignore` lists the generated files. The modules are generated and never edited by hand.
  - **Test.** `src/language-service/wgsl-spec/descriptions.test.ts`:
    - holds the module's commit equal to the `specCommit` of `wgsl-names.json`;
    - asserts that no text matches an HTML tag (`/<\/?(?:a|b|i|p|br|em|li|ol|ul|td|tr|sub|sup|xmp|var|code|span|div|table|strong|blockquote)\b[^>]*>/`), an entity (`/&[A-Za-z]+;|&#\d+;/`), Bikeshed markup (`[=`, `=]`, `[[`, `]]`) or `*/`;
    - pins the golden texts of `ldexp`, `sign`, `unpack4xI8` and `clamp`;
    - holds each `SUPPORTED` form to at most one overload, and each adapted text to no parameter name of the specification left in a code span;
    - pins the list of forms with no description, with the reason of each (no overload, more than one overload, added by TypeShade), and fails when that list changes without a change of the test;
    - pins, as a separate list, the forms whose rename the bake refused. They have a description with the specification's names, and the list fails when it changes without a change of the test.
  - **Names with no description.** At `358eebc`, 37 of the 190 names of `FUNCTION_DOCS` have no specification text. Their forms are in the pinned list. They are the constructors (`vec2f`, `vec3f`, `vec4f`, `vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u`, `vec4u`, `vec2b`, `vec3b`, `vec4b`, `mat2`, `mat3`, `mat4`, `mat2x2f`, `mat2x3f`, `mat2x4f`, `mat3x2f`, `mat3x3f`, `mat3x4f`, `mat4x2f`, `mat4x3f`, `mat4x4f`), which the specification describes in one shared section; the TypeShade extensions and the `f64` family (`random`, `fill`, `zip`, `uniform`, `storage`, `structuredClone`, `f64`, `vec2f64`, `vec3f64`, `vec4f64`); `mod`, which is not a WGSL builtin; and `firstLeadingBit` and `extractBits`, whose sections have a heading of another form. The implementation reads the last two again and adds their text if the extraction finds it. The members of `Math` take the description of the WGSL builtin they lower to, where one exists.
  - **Licence: every copy carries the notice** (decision of the orchestrating session). The W3C Software and Document License, 2023, grants permission "provided that you include the following on ALL copies of the work or portions thereof, including modifications". The copies are: `src/language-service/wgsl-spec/descriptions.ts` (the package ships `src`), `SHADE_DTS`, `AMBIENT_LIB_FILE_TEXT` and `dist/shade.d.ts`, the JavaScript under `dist/`, the extension's bundle and the Playground's bundle.
    - The generated module holds the notice as the string constant `WGSL_SPEC_NOTICE`, and the object that holds the texts holds a reference to it. So a bundle that keeps the texts keeps the notice. A header comment is not used: `scripts/comment-policy.test.ts` forbids it in `src/`.
    - `SHADE_DTS` starts with the notice block, built from `WGSL_SPEC_NOTICE`. The block is a plain `/* … */` comment, not `/** … */`. Measured with TypeScript 5.6.3: a `/** … */` block before a declaration with no TSDoc becomes its documentation, and `SHADE_DTS` starts with `declare const f32Tag: unique symbol`, which has none. A test asserts that `f32Tag` has no documentation. `AMBIENT_LIB_FILE_TEXT` starts with the reference line and then `SHADE_DTS`, so the notice comes second there.
    - The package's `NOTICE` gains an entry in the form of its `fdlibm` entry: the derived files by path (`src/language-service/wgsl-spec/descriptions.ts` and what the build makes of it under `dist/`, and `dist/shade.d.ts`), the notice of changes, the specification's own notice ("Copyright © 2026 World Wide Web Consortium. W3C® liability, trademark and permissive document license rules apply.") and the full NOTICE text of the licence. The `NOTICE` entry lands in the same pull request that first adds text of the specification to `src/`.
    - vscode-typeshade (the third-party notice of its package) and the site (the Playground's bundle, and a reference page that shows a `@remarks`) owe the notice (What it owes downstream).
  - **Where it shows.** The hover, signature help and completion leave out the `@remarks`, so the copied text shows in the file that F12 opens. The site shows it only on a page that carries the notice.
  - Answer A, the link only, was not chosen (Question 3).

### Alternatives considered

- **Rewrite the ambient library so that TypeScript's own quick info looks clean, and show it as it is.** Not chosen. The emulation needs generics and `number` for TypeScript to check a call. TypeScript types a literal as `number`, and Rule 12.7 records that exception. A declaration that prints cleanly checks less. So the declaration file becomes readable within what checking needs (D9), and the hover's signature line still comes from the compiler (D2).
- **One overload for each instance.** Not chosen. `vec4` would have 40 and `select` 28 (Forms).
- **Keep `a0` and document each parameter in prose.** Not chosen. A reader cannot connect the prose to `a0`.
- **A `Math` row in `CONSTANT_DOCS`.** Not chosen. It gives the site a page `/reference/constants/Math/` beside the index `/reference/math/`.
- **The renderer reads the tables, and `SHADE_DTS` gains no tags (D7 of amendment 1).** Not chosen after the owner's priority. F12 would open a file with one sentence and no `@param`, and the site would not get the parameter texts.
- **TSDoc on one overload of each name only.** Not chosen. TypeScript shows the TSDoc of the resolved overload, so every other overload would show nothing.

### Question 1, for the owner: how a vector or a matrix type is spelled in the editor

**Answered: A.** The orchestrating session asked on 2026-12-21: "Q1과 Q2를 추천안(Q1은 A: `vec3`, Q2는 B: `mix(a, b, t)`)으로 확정해도 될까요?" (English: "May I settle Q1 and Q2 as recommended, A for Q1 (`vec3`) and B for Q2 (`mix(a, b, t)`)?"). The owner answered the same day: "네 추천대로 진행해주세요" (English: "Yes, please go ahead as recommended"). The answers B and C stay below as the alternatives considered.

No rule and no entry of `docs/owner-decisions.md` decided the spelling. The repository uses both spellings today.

- `spellShaderType` gives `vec3<f32>` for every name the front end declared. `docs/language-service-api.md` writes `(property) L.dir: vec3<f32>`.
- The ambient library declares `vec3`, `vec3i` and `mat4x4`. A builtin, a class member (surface §26: `(method) Ray.at(t: f32): vec3`), a type hover and every `TYPE_DOCS` row use them.
- Surface §1 says a remedy names a vector "`vec4` … and not by the compiler's internal key (`vec4<f32>`)".
- Change 0155 made `vec3<f32>` a spelling an author may write. The owner chose its reading A on 2026-12-01 ("승인"). Its reading B, that `vec3<f32>` is an internal key, was not chosen. So both spellings are the author's. Change 0155 did not decide which one the editor shows.

The declaration file already writes the short names (`interface vec3`, `normalize<V extends vec2 | vec3 | vec4>`). So Question 1 changes the declaration file in no line. It decides the hover of the author's own names, where `spellShaderType` spells the type. An `f64` matrix is `mat4x4<f64>` in the file today, and stays so.

The example is one line that an author writes and hovers:

```ts
function shade(c: vec3<f32>): vec3 { return normalize(c); }
```

1. **Chosen: A. The ambient library's names everywhere.**
   - Action: `spellShaderType` gives the ambient name. Hover on `shade`: `function shade(c: vec3): vec3`. Hover on `normalize`: `function normalize(v: vec3): vec3`. `vec3<i32>` reads `vec3i`. `mat4x4<f32>` reads `mat4x4`. `vec3<f64>` reads `vec3f64`.
   - Reason: one spelling in the hover, the completion, the type hover, the declaration file, `TYPE_DOCS`, the remedies of the diagnostics and the reference pages. It is the shorter spelling. 157 files under `examples/` write the short names, and 14 write a `vecN<f32>` spelling (a search, 2026-12-21).
   - Risk: an author who wrote `vec3<f32>` reads `vec3`. Both name one type (change 0155). The ambient library has no short name for an `f64` matrix. So an `f64` matrix reads `mat4x4<f64>` beside `vec3f64`, and that case keeps two styles.
   - Cost: about 69 expected texts in about 26 test files change. This is an estimate from a search at `780f3bc`, and the implementation measures the list.
   - Undo: a later change of the spelling function.
2. **Not chosen: B. WGSL's type-generator everywhere.**
   - Action: the hover spells every vector and matrix as a generator. Hover on `shade`: `function shade(c: vec3<f32>): vec3<f32>`. Hover on `normalize`: `function normalize(v: vec3<f32>): vec3<f32>`.
   - Reason: the form of the WGSL specification and of the emitted WGSL.
   - Risk: the remedies of the diagnostics, the type rows and the declaration file still say `vec3`. So they disagree unless they change too (surface §1, surface §26, `TYPE_DOCS`, the hover tests of class members and builtins).
   - Undo: as for A.
3. **Not chosen: C. As the declaration writes it.**
   - Action: the hover on `shade` gives `function shade(c: vec3<f32>): vec3`. The hover on `normalize` gives `function normalize(v: vec3): vec3`.
   - Risk: one type has two spellings in one file. That is defect 5, which this change removes.
   - Undo: as for A.

### Question 2, for the owner: where the parameter names of a builtin come from

**Answered: B.** The owner answered on 2026-12-21, in the words quoted under Question 1. Answer A stays below as the alternative considered.

No rule decided the names. A parameter name is not an author-facing name, since §2.1 lists a type, a type generator, a function, a decorator, a constant and a member. Rule 2.1 therefore does not decide it. The answer decides what the hover shows and also what the declaration file shows, since F12 opens that file.

The examples are two calls that an author writes:

```ts
const m = mix(a, b, 0.5);
atomicAdd(bins[i], 1);
```

1. **Chosen: B. Descriptive names.**
   - Action: a parameter takes the name of its `core.def` row where the row gives one (`texture`, `sampler`, `coords`, `xy`, `z`, `value`). Where the row gives `pN`, it takes a descriptive name from the table of parameter names (D4), keyed by form: the name that the summary already uses where it uses one. The `@param` text names the specification's name when it differs. The atomics keep `location` and `value`, which `NAMED` gives today.
   - Declaration lines: `declare function mix<V extends vec2 | vec3 | vec4>(a: V, b: V, t: f32): V` and `declare function atomicAdd<T extends u32 | i32>(location: atomic<T>, value: T): T`.
   - Hover: `function mix(a: vec3, b: vec3, t: f32): vec3`, with the paragraph ``*@param* `t` — The blend factor, one scalar for every component. WGSL names it `e3`.`` And `function atomicAdd(location: atomic<u32>, value: u32): u32`.
   - Reason: the names say what each argument is. `atomicAdd(bins[i], 1)` passes no pointer (surface §49), so `atomic_ptr` would describe something the author does not write. The summaries already use `a`, `b`, `t`, `x`, `low` and `high`. The declarations of `textureSample`, `vec3(xy, z)` and the atomics already use names of `core.def` or close to them.
   - Risk: the specification that `@see` opens uses other names. The `@param` text names them, so a reader can connect the two. The form table is a second source of names for the rows where `core.def` gives none.
   - Undo: a later change of the form table.
2. **Not chosen: A. The specification's names everywhere.**
   - Action: every parameter of a builtin takes the name of the specification's declaration. The generated specification module (D3) would also hold the parameter names, and each `SUPPORTED` row would be matched to one declaration of the specification by its name, its number of parameters and the shape of each parameter type.
   - Declaration lines: `declare function mix<V extends vec2 | vec3 | vec4>(e1: V, e2: V, e3: f32): V` and `declare function atomicAdd<T extends u32 | i32>(atomic_ptr: atomic<T>, v: T): T`.
   - Reason: one source for every name, and the link lands on the same names.
   - Risk: several declarations read worse than today. `textureSample(texture, sampler, coords)` becomes `textureSample(t, s, coords)`. `atomicAdd(location, value)` becomes `atomicAdd(atomic_ptr, v)`, though the author passes no pointer. `mix` becomes `e1`, `e2`, `e3`, though its summary says `a`, `b`, `t`. `dot` becomes `e1`, `e2`. `vec3(xy, z)` becomes `vec3(v1, e1)`, though `core.def` names that row `xy` and `z`. `e1` means a different component in different forms of `vec3` (D5).
   - Undo: a later change of the source of names.

Neither answer changes what a program means.

### Question 3, for the owner: whether a declaration copies the specification's text

**Answered: B, trimmed.** The orchestrating session asked on 2026-12-21, after it showed the owner `mix` under A and under B, the size table and the risks: "Q3은 B(명세 원문 포함)로 하고, OD-20 문구는 위와 같이 고쳐도 될까요?" (English: "May Q3 be B (with the specification's text), and may the wording of OD-20 be corrected as above?"). The owner answered the same day: "추천안대로" (English: "As recommended"). The owner had first answered A on 2026-12-21 ("Q3을 추천안 A(설명과 링크만)로 진행할까요?" — "추천대로", `b4df5a5`). The orchestrating session re-opened the question the same day, because the question showed no example of B, did not measure B's size, and stated the licence's conditions incompletely (independent review 2). This section is the corrected question that the owner answered. D11 is the design. Answer A stays below as not chosen.

The owner's words were "f12 누르면 실제 명세 내부를 볼 수 있는지" (English: "whether pressing F12 shows the inside of the actual specification"). Read literally, they ask for the specification's content in the file that F12 opens. Answer A reads them as the declaration with TypeShade's TSDoc and a link to the specification's section. Answer B reads them literally.

**The licence.** The `LICENSE.md` of `gpuweb/gpuweb` at `358eebc` says: "All documents in this Repository are licensed by contributors under the W3C Software and Document license", the 2023 text. The licence says: "Permission to copy, modify, and distribute this work, with or without modification, for any purpose and without fee or royalty is hereby granted, provided that you include the following on ALL copies of the work or portions thereof, including modifications:". The three items are:

1. the full text of the licence's NOTICE, in a location viewable to users of the redistributed or derivative work;
2. every pre-existing notice of the document. The rendered specification carries "Copyright © 2026 World Wide Web Consortium. W3C® liability, trademark and permissive document license rules apply.";
3. a notice of changes: "This software or document includes material copied from or derived from [title and URI of the W3C document]. Copyright © [$year-of-document] World Wide Web Consortium. https://www.w3.org/copyright/software-license-2023/".

The package is Apache-2.0 and has a `NOTICE` file. Under B, the package holds material under two licences.

**`mix` under each answer.** The form is `mix(a, b, t)` with a vector `a` and `b` and a scalar `t`. These are the texts that the declaration file holds under each answer, in the form of D11.

Under A:

```ts
/**
 * Returns `a * (1 - t) + b * t`, the linear blend of `a` and `b` by `t`.
 *
 * @param a The value at `t = 0`. WGSL names it `e1`.
 * @param b The value at `t = 1`, of the type of `a`. WGSL names it `e2`.
 * @param t The blend factor, one scalar for every component. WGSL names it `e3`.
 * @returns The blend, of the type of `a`.
 * @see {@link https://gpuweb.github.io/gpuweb/wgsl/#mix-builtin | WGSL specification}
 * @see {@link https://typeshade.dev/reference/functions/mix/ | TypeShade reference}
 */
declare function mix<V extends vec2 | vec3 | vec4>(a: V, b: V, t: f32): V
```

Under B, the same block with one `@remarks` before the `@see` tags:

```ts
/**
 * Returns `a * (1 - t) + b * t`, the linear blend of `a` and `b` by `t`.
 *
 * @param a The value at `t = 0`. WGSL names it `e1`.
 * @param b The value at `t = 1`, of the type of `a`. WGSL names it `e2`.
 * @param t The blend factor, one scalar for every component. WGSL names it `e3`.
 * @returns The blend, of the type of `a`.
 * @remarks WGSL specification, § `mix`, adapted (parameter names):
 * `fn mix(a: T2, b: T2, t: T) -> T2`
 *
 * S is AbstractFloat, f32, or f16. T is S. T2 is vecN<S>.
 *
 * Returns the component-wise linear blend of `a` and `b`, using scalar blending factor `t` for
 * each component. Same as `mix(a, b, T2(t))`.
 * @see {@link https://gpuweb.github.io/gpuweb/wgsl/#mix-builtin | WGSL specification}
 * @see {@link https://typeshade.dev/reference/functions/mix/ | TypeShade reference}
 */
declare function mix<V extends vec2 | vec3 | vec4>(a: V, b: V, t: f32): V
```

The specification's own text of that overload, at `358eebc`: "Returns the component-wise linear blend of `e1` and `e2`, using scalar blending factor `e3` for each component. Same as `mix(e1, e2, T2(e3))`." B renames the parameters to TypeShade's names (Question 2) and changes nothing else. The example of B was updated in amendment 6 to the D11 form: the signature line and the parameterization line come before the text. The owner saw the earlier example, which had the label and the text only. The parameterization line here is the expected output of D11's conversion, not measured.

Under B, the file starts with one block, before every declaration:

```ts
/*
 * This file includes material copied from or derived from "WebGPU Shading Language",
 * https://gpuweb.github.io/gpuweb/wgsl/ (commit 358eebc). Copyright © 2026 World Wide Web
 * Consortium. https://www.w3.org/copyright/software-license-2023/
 *
 * The specification's own notice: Copyright © 2026 World Wide Web Consortium. W3C® liability,
 * trademark and permissive document license rules apply.
 *
 * (the full text of the W3C Software and Document License, 2023; the measured block of 2,061
 * characters held the first paragraph and this text)
 */
```

**B's size, measured on 2026-12-21.** The specification at `358eebc` was read with a script. It takes the Description cell of each overload table of a function's section, and the first paragraphs of the section where it has no such cell (the textures and the atomics). It strips the markup. It found text for 153 of the 190 names of `FUNCTION_DOCS`, which cover 511 of the 761 `declare function` declarations. The 37 names with no text are the constructors (`vec3f`, `mat4x4f`, …), which the specification describes in one shared section, the TypeShade extensions (`random`, `fill`, `zip`, `uniform`, `storage`, `structuredClone`, `f64` and its vectors), `mod`, `firstLeadingBit` and `extractBits`. The members of `Math` were not counted. The script added the text to the simulation of A as above, one `@remarks` for each declaration, and the notice block once.

| File                                                                                        | Characters       | Lines  | gzip -9 bytes  |
| ------------------------------------------------------------------------------------------- | ---------------- | ------ | -------------- |
| `SHADE_DTS` today                                                                           | 335,933          | 8,859  | 43,330         |
| A, simulation                                                                               | 607,458 (+81 %)  | 13,965 | 56,563 (+31 %) |
| B, one description for each declaration                                                     | 744,605 (+122 %) | 16,315 | 68,445 (+58 %) |
| B, all descriptions of the name on each declaration (bound)                                 | 786,279 (+134 %) | 16,991 | 69,727 (+61 %) |
| B as D11 defines it (amendment 5): signature, parameterization and the whole cell converted | 793,646 (+136 %) | 17,738 | 69,955 (+61 %) |

The first three B rows were measured before amendment 5, with markup stripped and no signature line. The last row is B as D11 defines it: about 186,000 characters and 13,400 gzip bytes more than A. Before it, B added about 137,000 characters and about 11,900 gzip bytes to A, measured with the first description of each name. The amendment-3 extraction, which stripped the markup and took the first paragraph, found 174 texts (cells and section prose); of those, 17 say "indeterminate", 14 "shader-creation error" and 10 "pipeline-creation error", which are WGSL's words, the median had 122 characters and the longest 874. D11 replaced that extraction. D11's whole cells measure median 193 and longest 2,231 characters (136 cells), and the module holds about 170 texts (D11, Where the text lives).

1. **Chosen: B, trimmed.**
   - Action: the baker extracts the Description of each overload from the specification at the pinned commit, with the commit and the section id it already reads (D3). The generator writes it after TypeShade's `@returns`, in one `@remarks` that starts "WGSL specification, § `<name>`, adapted (parameter names):". It renames the parameters to TypeShade's names and changes nothing else. D11 holds the design as amendment 5 completed it: the signature line, the conversion, the match and the licence. Where the specification has no text for the form, the declaration has no `@remarks`. The file starts with the notice block above. The package's `NOTICE` gains the entry that D11 states, with the full notice text of the licence. The hover leaves out the `@remarks`, so the copied text is only in the file that carries the notice; signature help and completion leave it out too. The site shows it only on a page that carries the notice.
   - Reason: it does what the owner's words say. F12 shows TypeShade's meaning first and the specification's text under a label that says whose text it is. The cost over A is measured and moderate. The three conditions of the licence are met in each copy, as D11 lists the copies.
   - Risk: a reader can read two meanings where TypeShade differs from WGSL, for example the CPU oracle's NaN for the zero vector of `normalize`, against the specification's "The domain is all vectors except the zero vector." The label separates them. 37 names have no specification text, so the file is not uniform. Each copy of the file (the package, the extension, the Playground) carries the notice. The hover and F12 differ by the `@remarks` (S9 of review 2 asked for one rendering).
   - Undo: a later change removes the `@remarks` blocks and the notice.
2. **Not chosen: A. Link only.**
   - Action: each TSDoc block is TypeShade's own text. `@see` opens the section of the specification.
   - Reason: one meaning in each block, a smaller file, no licence notice in the package.
   - Risk: the specification's own text is one click and a network connection away. The owner's words read literally ask for more.
   - Undo: a later change adds the text.

The author's view after the measurement was B, trimmed, and independent review 2 recommended it too. The owner chose it. D11 holds the full design.

## Sequencing

The orchestrating session decided on 2026-12-21 that this change lands first, before the language service rebuild of change 0198.

- Reason: #2367 at `741ec96` holds the adapter and the import rewrites only. Decision 3 of change 0198 would otherwise re-create TypeScript's quick-info texts on 7.1 (`a0`, `<vec3>`, `(+1 overload)`), and this change would then delete them.
- After amendment 2, most of the work is the generated text of the declaration file: the names, the TSDoc and the layout of `SHADE_DTS`. Change 0198 does not touch that text. So the overlap of the two changes is smaller than in amendment 1. It is the renderer of the hover, the signature help and the completion, and the filter of `getDefinition`.
- The renderer lands on the current TypeScript 5.6. It reads no display parts of `getQuickInfoAtPosition` or `getSignatureHelpItems`. It uses only Checker methods that the 7.1.2 sync API also has: `getResolvedSignature`, `getJsDocTags`, `getDocumentationComment`, `signatureToString` and `typeToString`. The orchestrating session checked that these exist in 7.1.2. The renderer goes through the import boundary that #2367 introduces, where one exists when it lands.
- This also holds for the lines that keep TypeScript's text today: a host-side symbol, a member and the instance of a generic function of the author. The renderer builds each from Checker methods. Each text that then differs from today's is listed in the pull request.
- The completion list keeps its entries from the language service until change 0198 rebuilds it. Its `detail` and `documentation` come from the renderer.
- Change 0198's rebuild then ports TypeShade's renderer and the filter of `getDefinition` to 7.1, and keeps 0201's texts. This change owns every text change of the hover, the signature help, the completion and the declaration file.
- The record of change 0198 owes an amendment of its sequencing, in its own pull request. The orchestrating session opens it.

## Owner's decisions

This proposal rests on these entries and reverses none.

- **The owner's words of 2026-12-21.** The question and the wish under "Why", and the priority: "그래서 tsdoc 형태로 깔끔하게 작성되어있는지, f12 누르면 실제 명세 내부를 볼 수 있는지가 더 중요해요". D7, D9, D10 and D11 rest on it.
- **OD-20.** "The editor's declarations read as clean TSDoc, and go-to-definition opens them", merged on `main` as `709b4b8` (#2375), and corrected by pull request #2385 (head `f3283eb`), which the owner approved on 2026-12-21 ("추천안대로"). It records the owner's priority of 2026-12-21. D7, D9, D10 and D11 rest on it, and it accepts the cost of the size. Its "What it means" says that F12 works "in every editor that the project ships", which is the requirement of D10. As corrected, it says: "The hover's documentation, parameters and links are that TSDoc. Its signature line is written in the compiler's types, since TypeScript's own line shows the internal emulation." That is D2 and D7. Until #2385 merges, `main` holds the first text, "The hover is TypeScript's rendering of that TSDoc, with the facts that the compiler adds."
- **OD-1.** A `"use typeshade"` file is read by TypeShade's own compiler and language service. What TypeScript's quick info prints for the emulation is not a criterion. The hover shows the language.
- **OD-3.** The change adds no construct, and no name that an author writes (`VecSwizzles` is a helper of the library, amendment 12). It removes what the author had to decode (`a0`, `<f32, 0, 1>`, `number`). Hiding the emulation is the compiler's work.
- **OD-4 and OD-14.** This record shows each before and after. Questions 1 and 2 went to the owner before the implementation, and the owner answered them. Question 3 went to the owner too. The owner answered A, the orchestrating session re-opened it the same day, and the owner then answered B (Question 3). The other decisions follow from Rule 12.7, the owner's priority and the operating rules of `CLAUDE.md`, and the agent reports them after the merge.
- **OD-6.** Nothing is released. A hover text and the declaration file change with no warning release.
- **OD-7.** At a call of literals, and in the fallback for an unlowered call, the hover shows `f32`, the compiler's type where no use decides.
- **OD-14, change 4.** The owner's answers to Questions 1 and 2, and the owner's answer B to Question 3 (2026-12-21, "추천안대로"), cover the merge of this proposal once the reviews and the required checks pass.
- **OD-17.** The orchestrating agent merges the implementation when its checks are green.

## Why the compiler cannot do it

An author writes nothing new. The proposal adds one sentence to Rule 12.7, which states what the editor shows, and it adds no diagnostic code and no surface form. The compiler's output does not change.

The baked set of names gains one, `VecSwizzles` (amendment 12). That set lists every type that the ambient library declares, also a helper that no author writes. TypeScript, not the TypeShade compiler, reads the declarations of the vectors, and it gives no way to state "each pick of two to four letters" on an interface except a type with a name or the full list. The compiler already reads the picks by a rule of its own (`parseSwizzle`), so there is no work that it could take over.

## What it touches

- **Rule 12.7** (`docs/language-design.md`): the sentence of "Rule 12.7, proposed text". Its "Enforced by" list gains the tests below. `bun run reqs:sync` and `python scripts/doorstop-check.py -C` run after the edit.
- **Rule 9.6** (`docs/language-design.md`, amendment 12): one row of type machinery, `VecSwizzles`, "the picks of two to four components of one letter family". The rule lists each name that the ambient library declares and that is neither WGSL nor ECMAScript. `TYPESHADE_EXTENSIONS` of `src/core/spec-conformance/surface-names.test.ts` gains the same row. The precedent is `ScalarOf` (change 0063).
- **Surface §49** (`docs/use-typeshade-surface.md`): the sentence that quotes the hover of `atan2(a, b)` on two `f32` values. Its quoted text already differs from today's output: measured, the hover is `function atan2<f32, f32>(a0: f32, a1: f32): f32 (+2 overloads)`. The same paragraph says that a row over a scalar "returns `ScalarOf<P0, …>`" and quotes the declaration `atan2<P0 extends number, P1 extends number>(a0: P0, a1: P1): ScalarOf<P0, P1>`. Both change with the names of D9. The new sentences quote the measured hover and declaration of the implementation, not a text written by hand.
- **Other surface sections that quote a hover, checked against answer A of Question 1:** §3 (`vi: u32`, `vs(vi: builtin<"vertex_index">): VsOut`, the location lines), §10 (no quoted text), §14 (`function g(): u32` and the copy lines), §18 (`const stops: array<f32, 3>`, `const a: array<u32, 3>`), §63 (`const weights: array<f32, 16>`) and §64 (the library view, which writes no hover text of the editor). None of them quotes a vector or a matrix spelled `vecN<f32>`, or a builtin's parameter. So none changes, and the front matter lists §49 only. Read on 2026-12-21.
- **Not a criterion, changed in the same pull requests:** `docs/language-service-api.md` (the `getHover` and `getDefinition` rows, the paragraphs on the documentation and on spelling, the false sentence of defect 7, the stale words on `shade.d.ts` in the comment of `ambientLib`, and "The ambient file, for either adapter", which names `AMBIENT_LIB_FILE_TEXT`, its first line and the host's check); `src/AGENTS.md` where it describes hover and the ambient library.
- **Exports:** one added, `AMBIENT_LIB_FILE_TEXT`, defined in `src/language-service/ambient.ts` beside `SHADE_DTS` and re-exported from `src/language-service/index.ts` (the subpath `typeshade/language-service`), as `SHADE_DTS` and `AMBIENT_LIB_URI` (defined in `src/language-service/host.ts`) are (D10, Go to definition, item 1). `WGSL_SPEC_NOTICE` is not exported. `AMBIENT_LIB_FILE_TEXT` is a `string`. It is not an author-facing name (§2.1): a host reads it, and a `"use typeshade"` file cannot name it. `src/__api__/surface.md` gains its row. `TypeshadeHover`, `TypeshadeCompletionItem`, `TypeshadeSignatureHelp` and the host options keep their shapes. `ambientLibUri` exists (change 0143). `FUNCTION_DOCS` and the other tables keep their type. The form table is not exported. `SHADE_DTS` stays a string, and the export `typeshade/shade` stays its file. Their text changes: the parameter names, the TSDoc and the layout.
- **The package's `NOTICE`:** gains the notice of the material from the WGSL specification and its licence (D11).
- **Names:** `VecSwizzles` (amendment 12), in `src/__api__/author-names.md`. No author writes it. The snapshot lists it because it lists every type of `SHADE_DTS`, helper types included. A type parameter and a parameter are not in it.
- **A policy test (amendment 12):** `src/escape-hatch-policy.test.ts` counts a marker such as `@ts-nocheck` in comments only. Item 12 of Go to definition puts that marker in a string that the module emits, which turns off no check of `src/`. A test holds that a marker in a comment still counts.
- **Codes and examples:** none.

### Implementation, in this order

1. Build the one model of a name and its renderer under `src/language-service/hover/`, on TypeScript 5.6, with the constraints of Sequencing (D1, D2, D6). `hover.ts` is at 367 lines, so the new code goes into files of its own. The renderer reads the TSDoc of the declaration (D7). Move signature help and the completion's `detail` and `documentation` onto it. Add the function of `src/core/builtins/resolve.ts` that returns the row and its binding. Add `AMBIENT_LIB_FILE_TEXT`, its row of `src/__api__/surface.md` (`bun run bake:api-surface`, held by `src/api-surface.test.ts`), the definition of a decorator and of a built-in value, and the filter of `getDefinition` (D10). Change `scripts/editor-plugin.ts` to write `AMBIENT_LIB_FILE_TEXT`.
2. Extend `scripts/bake-wgsl-names.ts` to write the modules of `src/language-service/wgsl-spec/` (D3, D11): the anchors, the descriptions with `WGSL_SPEC_NOTICE`, and their entries in `.prettierignore`. The same pull request adds the entry of the package's `NOTICE`, since it is the first that puts text of the specification into `src/`. Apply answer B of Question 2 (D4): delete `NAMED`, write the table of parameter names (one file, or a directory split by family), and give the declarations their names and type parameter names (D9).
3. Change the generators of `SHADE_DTS` to write the full TSDoc of each declaration and the layout of D9, from the tables (D7), with the `@remarks` of D11 and the notice block at the head of `SHADE_DTS`. Give the helper types their TSDoc. Measure the size and the composition time (The cost), and record them in the pull request.
4. Write the form table: the parameter and result texts for each form of 190 functions and 41 `Math` members (D5). Edit each summary to name its parameters. One pull request for each family of the site's `LANGUAGE_FAMILIES` is the expected split.
5. Apply answer A of Question 1 in `spellShaderType`.
6. Edit Rule 12.7, surface §49 and `docs/language-service-api.md`.
7. Merge overloads of one form, only on the conditions of "Merging overloads of one form". Optional. It is the step with the most risk: it changes which overload TypeScript resolves, so it can change a forwarded `TS2769` text, the target of F12 and the TSDoc that F12 shows.

### Draft impact estimate

- **Known.** 89 test files read a hover. The texts that change by format are in `src/language-service/docs-shared.test.ts`, `hover-linked-names.test.ts`, `hover-spelling.test.ts`, `navigation.test.ts`, `ambient-parity-math-object.test.ts`, `ambient-matrix-math-forms.test.ts`, `signature.test.ts`, `builtin-signatures.test.ts` and `builtin-signatures-invariants.test.ts`.
- **Estimate.** Under answer A of Question 1, the hover texts with `vecN<f32>`, `matNxM<f32>` or `vecN<f64>` change too. A search at `780f3bc` found candidates in 26 files. The largest are `src/compiler/ts/lower/return-location.test.ts`, `src/compiler/ts/function-shadowing.test.ts` and `src/compiler/ts/lower/expression-call/args.test.ts`. The search also counts lines that are not hover texts. Each pull request lists every changed text with its cause and bakes none blindly.
- **Known.** The documentation work is one entry for each form of 190 functions and 41 `Math` members, and 231 summaries to read for parameter names. The number of forms is not counted yet. The table under Forms gives the counts of some names.
- **Cost recorded (D7).** `SHADE_DTS` grows from 335,933 characters to about 603,800 to 607,500 (+80 % to +81 %), and from 43,330 to about 56,600 bytes after gzip -9 (+30.5 %, simulation). Parsing it takes about 52 ms in place of 32 ms. No bundle budget covers it. OD-20 accepts the cost. Answer B of Question 3, which the owner chose, as D11 defines it, adds about 186,000 characters more: about 793,600 characters (+136 %), 17,700 lines and 70,000 bytes after gzip -9 (+61 %) in all, measured by simulation (Question 3).
- **Known (TypeScript's texts).** A parameter's name reaches an author in a diagnostic only through a forwarded TypeScript text. Measured on 2026-12-21: a call of `clamp`, `mix` or `normalize` with too few arguments gives the compiler's `TS8019` ("clamp expects 3 argument(s), got 2."), a wrong type gives `TS8036`, and `textureSample` with no texture gives `TS8003`. None names a parameter. `TS2769` is forwarded for some calls; the text that `src/language-service/ambient-select-composite.test.ts` pins names no parameter. The implementation searches the pinned diagnostic texts for `a0`, `a1`, `a2` and `P0`, and lists each change.
- **Cost recorded (the second service).** Opening `lib.typeshade.d.ts` in the desktop editor builds an inferred project, which the global plugin decorates. Unless the plugin creates its service lazily, that is a second TypeShade service, about 15.5 MB by vscode-typeshade's measurement of one service (not measured for this case). Go to definition, item 8.
- **Cost recorded (Forms).** Signature help of `vec4` lists 10 forms, and each instantiates its type parameters with the first admitted type. The other admitted types are named in a line of the signature's documentation, not in the label.
- **Cost recorded (D9).** F12 shows `number` where a literal must check, and the hover shows the compiler's `f32`. Rule 12.7 records that exception, and each such `@param` names the TypeShade type.
- **Estimate.** Six to eight pull requests: the renderer and the filter, the specification module and the names, the generators of the TSDoc, the spelling, and the documentation in two to four batches. The cost of each session is unknown. The basis for a range is `CLAUDE.md` (Sessions and the usage budget): a session of one task cost 0.4 to 13 US dollars, and a long session 47 to 93. The documentation batches are the largest part.
- **Dependency.** Change 0198 ports the renderer and the filter (Sequencing). The record of change 0198 owes an amendment. vscode-typeshade and the site owe the copy of the ambient file (What it owes downstream).
- **Decisions before acceptance.** Questions 1, 2 and 3 are answered (2026-12-21): A, B and B.

### Verification plan

These are required evidence for the implementation. None has run.

1. **Both halves (Rule 12.7, `CLAUDE.md` "A test reads both halves").** A new test file, `src/language-service/hover-format.test.ts`, reads the example program of this record with `bothTake`. So `compile()` and the editor take it with no diagnostic. It then asserts each hover text of "Before and after" exactly.
2. **The selected form is the compiler's.** For each `SUPPORTED` row's witness of `src/core/spec-conformance/coredef-overloads.test.ts`, a test hovers the callee. It asserts that the line is that row's form, with the row's parameter names. It asserts that each parameter type and the result type are `spellShaderType` of the types that `CompileTsSourceResult.expressions` records for the arguments and the call. A second test covers each fallback of Resolution with one example.
3. **The editor's verdicts do not change (Rule 12.7).** `src/language-service/ambient-parity.test.ts`, `src/language-service/ambient-same-or-scalar-parity.test.ts`, `src/language-service/ambient-parity-math-object.test.ts`, `src/language-service/editor-parity.test.ts`, `src/language-service/expression-parity.test.ts`, `src/core/spec-conformance/coredef-overloads.test.ts` and `src/core/spec-conformance/coredef-texture-overloads.test.ts` pass with no change of an expected verdict, in each pull request that changes a declaration. A pull request that changes an expected verdict there is out of this proposal's scope.
4. **No emulation shows in the hover.** For every key of `FUNCTION_DOCS` and `MATH_MEMBER_DOCS`, at a call and away from one, the signature line holds none of these: `number`, a literal type, `Numeric`, `Vec64Any`, `VecFor3`, `ScalarOf`, `ReadView`, or a match of `/\ba\d+\b/`. The line holds no `<…>` after the function's name, except a type argument that the author wrote in the call and the type parameters of a type-generator call (`storage<…>()`, `bitcast<…>`, `vec3<u32>(…)`).
5. **One text in three places.** For every key of `FUNCTION_DOCS`, the hover's signature line at a call equals the active signature's label of signature help at the same call, with `function ` before it. The completion item's `detail` equals the hover's signature line away from a call. Its `documentation` equals sections 3 and 4 of that hover.
6. **The parameters, by form.** For every form of every documented function and `Math` member, the form table has exactly one entry, and no entry belongs to no form. The `@param` entries of a hover are the selected form's parameters, in order. A name in the table equals the `core.def` name of the row where the row gives one. A `SUPPORTED` row whose parameter keeps a `pN` name fails `builtin-signatures-invariants.test.ts`. The declarations of one form carry equal TSDoc.
7. **The specification module.** A unit test holds the `specCommit` of `src/language-service/wgsl-spec/anchors.ts` equal to the `specCommit` of `wgsl-names.json`. It holds each anchor's name to a name of the fixture's lists. Every documented name of source (a) has an anchor. Every page link is `https://typeshade.dev/reference/<kind>/<name>/` for a key of the table of `<kind>`, or the index `https://typeshade.dev/reference/math/`.
8. **The declaration file is complete and readable.** An extension of `src/language-service/docs.test.ts` parses `SHADE_DTS` with TypeScript's parser. Every `declare function`, every member of `MathObject`, every type of `TYPE_DOCS` and every attribute type has a TSDoc block with a summary, one `@param` for each parameter with the parameter's name, `@returns` for a function that returns a value, and at least one `@see` with a link. No parameter is named `a` and a digit, and no type parameter is named `P` and a digit. No line of a declaration's signature is longer than 100 columns.
9. **F12 lands on the TSDoc.** A new test file, `src/language-service/ambient-definition.test.ts`, creates the service with `ambientLibUri` set. It calls `getDefinition` at `normalize(` of a call, at `mix(n, n, 0.5)`, at `vec3` written as a type, at `location<` written as a type, at `@fragment`, at a bare `@compute` (which lands on the bare form), at a bare `@invariant` on a parameter, at a decorator imported from a library module and at a local function that shadows a decorator's name (each lands on its own declaration), at `"position"` in `builtin<"position">`, at `Math` and at `Math.sin`. It asserts exactly one location for each, in the ambient file, except the library and shadowing cases, which land in their own module, and that the location at a call is the declaration that `getResolvedSignature` gives. It reads the declaration at that location with TypeScript's JSDoc functions, and asserts a summary, one `@param` for each parameter, and a `@see`. No offset of `@vertex`, `@fragment` or `@invariant` throws. A second test runs TypeScript's checks on `AMBIENT_LIB_FILE_TEXT` as a file, with the options of the `tsconfig.json` of Go to definition item 1 (`noLib: true`, `"types": []`), and asserts 0 diagnostics on every TypeScript version that CI runs. It fixes the type packages, since `@types/node` in this repository brings in `lib.es*` and gives 29 errors (measured). Amendment 8 replaced the earlier second test, which used the default library and so depended on the line that TypeScript 6 ignores. A third asserts that `AMBIENT_LIB_FILE_TEXT` is the line `/// <reference no-default-lib="true"/>` and `SHADE_DTS`, and that `SHADE_DTS` and `dist/shade.d.ts` do not hold that line.
10. **The author's tags.** A user function with `@param`, `@returns` and `@see` shows each, as in "Before and after".
11. **One form for each declaration.** The test of D7 computes the map from each declaration to the forms it serves, from the witnesses and the parity rows. It fails a declaration that serves two forms and carries the text of one of them. It lists each declaration that no witness reaches.
12. **TypeScript's readings of a tag.** For one declaration, the test reads the `@param`, `@see` and `@typeParam` tags through `getQuickInfoAtPosition`, `getSignatureHelpItems` and `getJsDocTags`. It asserts that no text starts with `-`, and that each `@see` gives the same url and text, through the `linkText` part and through the `JSDocLink` node.
13. **The specification's descriptions (D11).** `src/language-service/wgsl-spec/descriptions.test.ts` as D11 states. A test of the declaration file asserts that `SHADE_DTS` starts with the notice block, that `AMBIENT_LIB_FILE_TEXT` starts with the reference line and then that block, that the object of the descriptions holds `WGSL_SPEC_NOTICE`, that the notice block opens with `/*` and not `/**`, that `f32Tag` has no documentation, that each `@remarks` starts with its label and follows `@returns`, and that no hover, signature help or completion text holds a `@remarks`.
14. **The links, not gating.** A script reads the live Editor's Draft and lists each anchor of `src/language-service/wgsl-spec/anchors.ts` that it does not hold. It runs on demand and on the bake, and it gates nothing, because the Editor's Draft changes outside this repository.
15. **The gates.** The gates of `AGENTS.md#tests` that the change reaches, `scripts/publish-manifest.test.ts` (its check D5, that `dist/shade.d.ts` equals `SHADE_DTS`), `src/api-surface.test.ts` after `bun run bake:api-surface`, `scripts/comment-policy.test.ts`, `scripts/file-size-policy.test.ts`, the layer tests of `scripts/code-shape/` (`layer-policy.test.ts`, `layer-lint.test.ts`), `bun scripts/bundle-boundary.ts` (the new data reaches no bundle of `typeshade/runtime`), `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C` and `bun scripts/changes.ts --base origin/main`.

### Independent review record

**Independent review 1.** 2026-12-21. A Claude Opus 5.5 subagent that did not write the proposal. It read the proposal at `714dda7`. The orchestrating session relayed the findings. The author checked each finding against the repository at `780f3bc`, the specification at `358eebc` and #2367 at `741ec96` before the answer.

| Id  | Finding                                                                                                                                                                    | Disposition                                                                                                                                                                                                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | A parameter table keyed by name cannot document a name whose meaning depends on the form (`vec3`: `e1` first in two forms, third in one; `e` a splat or a source vector).  | Fixed. Checked in the specification. D5 keys the table by form, and verification 6 holds it by form.                                                                                                       |
| B2  | No rule decides the specification's names. They make several hovers worse (`textureSample`, `atomicAdd`, `mix`, `dot`, `vec3(xy, z)`). `core.def` already names many rows. | Fixed. Checked in `SHADE_DTS` and `COREDEF`. D3 became Question 2, with B recommended. Defect 1 gives the counts of named rows. The owner chose B.                                                         |
| S1  | The example program was refused (`TS8010` on `uv`).                                                                                                                        | Fixed. The program writes `uv: location<0, vec2>`. Both halves take it, and the table was measured again. The texts did not change.                                                                        |
| S2  | Defect 1 was partly false.                                                                                                                                                 | Fixed with the counts of rows by kind. The `arrayLength` entry of `NAMED` is recorded as inert.                                                                                                            |
| S3  | A bake of names into `COREDEF` would stop on rows that the specification does not declare. It would add a second provenance to `bake-coredef.ts`.                          | Fixed. `bake-coredef.ts` does not change (D3), and the 13 undeclared names are listed.                                                                                                                     |
| S4  | `CompileTsSourceResult.expressions` records a type by span, not a row.                                                                                                     | Fixed. Resolution names `supportedRows` and `builtinResultType` of `src/core/builtins/resolve.ts` and states each fallback.                                                                                |
| S5  | The overload counts were not measured.                                                                                                                                     | Fixed. Measured from `OVERLAID_COREDEF`. Signature help groups by form. The cost is recorded.                                                                                                              |
| S6  | Tags in `SHADE_DTS` would grow it with each overload.                                                                                                                      | Fixed in amendment 1 by D7 (no tags). Reversed in amendment 2 by the owner's priority: D7 now puts the tags in `SHADE_DTS`. The growth is measured again and recorded as a cost that the priority accepts. |
| S7  | Sequencing: the renderer lands first, on TypeScript 5.6.                                                                                                                   | Recorded as the orchestrating session's decision, with its reason and constraints (Sequencing). The amendment of change 0198 is owed in its own pull request.                                              |
| S8  | The anchors would be a third artifact that CI does not check. The baker records one section for each list.                                                                 | Fixed. One generated module (D3), a unit test of its commit and names (verification 7). The overstatement is corrected.                                                                                    |
| S9  | Answer A of Question 1 has no short name for an `f64` matrix.                                                                                                              | Fixed. Checked: no `mat4x4f64` in `SHADE_DTS`. Added to A's risk.                                                                                                                                          |
| S10 | Verification 3 forbade type arguments that an author writes. Several names have no WGSL declaration.                                                                       | Fixed. The signature-line table has a row for these names. Verification 4 excludes written type arguments and type-generator calls.                                                                        |
| S11 | Document control lacked the pull request, files and the review record.                                                                                                     | Fixed.                                                                                                                                                                                                     |
| N1  | A `Math` row of `CONSTANT_DOCS` makes a second page.                                                                                                                       | Fixed. The sentence is the TSDoc of `declare const Math`. `docs.test.ts` checks only that `TAU` is in `CONSTANT_DOCS`, so neither choice fails it.                                                         |
| N2  | The parameter's own documentation already shows today.                                                                                                                     | Fixed. Measured, and stated in defect 6.                                                                                                                                                                   |
| N3  | D1 cited a writing rule as its reason.                                                                                                                                     | Fixed. Defect 4 is the reason.                                                                                                                                                                             |
| N4  | The new text of surface §49 must be measured.                                                                                                                              | Fixed. The quoted text today already differs from the output, and the new text quotes the measured hover.                                                                                                  |
| N6  | The title was long, and two sentences held more than one topic.                                                                                                            | Fixed.                                                                                                                                                                                                     |

**Amendment 2.** 2026-12-21, at `0c265b8`. It applied the owner's priority (D7 reversed; D9, D10 and D11 added; the declaration file before and after; F12; Question 3) and recorded the owner's answers to Questions 1 and 2. `b4df5a5` recorded the owner's answer A to Question 3.

**Independent review 2.** 2026-12-21. A Claude Opus 5.5 subagent that did not write the proposal. It read the proposal at `0c265b8`. The orchestrating session relayed the findings. The author checked each finding against the repository at `780f3bc`, vscode-typeshade at `db3f417`, the specification at `358eebc` and the live Editor's Draft before the answer. Amendment 3 holds the answers.

| Id     | Finding                                                                                                                | Disposition                                                                                                                                                                                                                                                                                                                                                      |
| ------ | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1     | F12 opens a file full of errors: the TypeScript server checks it in an inferred project with the default library.      | Fixed. Measured: 30 errors with the default library, 0 with the no-default-lib line on TypeScript 5. TypeScript 6 ignores the line, so amendment 8 adds a `tsconfig.json` with `noLib` beside the file (0 errors on 5 and 6). `AMBIENT_LIB_FILE_TEXT` is that line and `SHADE_DTS`, a new export; `SHADE_DTS` and `dist/shade.d.ts` do not change (F12, item 1). |
| B2     | The web build reads files through `serverHost`, where a file beside the adapter does not exist.                        | Recorded as an open item with its reason and two candidates (F12, item 9). Checked in vscode-typeshade's `web.ts` and its measurement of the web plugin.                                                                                                                                                                                                         |
| B3     | F12 on a decorator and on a built-in value returns nothing.                                                            | Fixed. Measured: TypeScript 5.6.3 throws on a decorator of a function, and the ambient library declares each decorator. The service resolves it by name (amendment 5 replaced this with resolution of the symbol, review 3 S1). A built-in value opens the type `builtin` (F12, items 2 and 3).                                                                  |
| S1     | A declaration can serve more than one form.                                                                            | Fixed. Measured with `getResolvedSignature` (`clamp<T extends Numeric>`, `mix(n, n, 0.5)` to line 7811). D7 maps each declaration to its forms by a test (verification 11).                                                                                                                                                                                      |
| S2     | TypeScript keeps the hyphen of `@param v - text`, and drops the `\|` of a link's text.                                 | Fixed. Measured both. D9 rule 6 writes no hyphen. The `@see` section states how each reading is handled. Verification 12.                                                                                                                                                                                                                                        |
| S3     | `src/core/` cannot import `src/language-service/`.                                                                     | Fixed. Checked in `scripts/code-shape/layer-order.json`. The names are in `src/core/builtins/parameter-names.ts`, the texts in `src/language-service/docs/` (D4, D5). Amendment 5 moved the names to `src/language-service/docs/`, beside their readers (review 3, K3).                                                                                          |
| S4     | `packages/vscode-typeshade/src/model.ts` serves no definition.                                                         | Fixed. Checked: it is the preview panel's service. Removed from the design and the front matter.                                                                                                                                                                                                                                                                 |
| S5     | The extension bundles the compiler; `scripts/editor-plugin.ts` already writes the file; the service does not check it. | Fixed. The plugin checks the file at start (F12, item 7). `scripts/editor-plugin.ts` writes `AMBIENT_LIB_FILE_TEXT` (item 5) and is under Applicability.                                                                                                                                                                                                         |
| S6     | Monaco's TypeScript worker takes every `typescript` model.                                                             | Fixed. The requirement is stated for the site (F12, item 11, and What it owes downstream).                                                                                                                                                                                                                                                                       |
| S7     | The links go to the live Editor's Draft, and the anchors are checked at `358eebc`.                                     | Fixed. No snapshot exists for that commit. The 15 cited anchors were found in the live Editor's Draft on 2026-12-21. A link check that does not gate is added (verification 13, now item 14), and the risk is recorded.                                                                                                                                          |
| S8     | `SHADE_DTS` is built at load, so the growth costs time in every host.                                                  | Measured: the composition takes 4 to 5 ms, parsing 32 to 52 ms. The text stays generated at load. A pre-bake would add a file of about 14,000 lines to `src/`. Amendment 5 removed the bake as a fallback. Amendment 7 recorded the measured cost (42 to 67 ms cold) as a cost of OD-20 in place of the stop at 20 ms (The cost).                                |
| S9     | One line of links separated by `·` is not how Visual Studio Code renders `@see`.                                       | Fixed. Section 7 (section 4 since amendment 5) is one paragraph for each `@see`, as the TypeScript extension renders tags, and every example changed.                                                                                                                                                                                                            |
| S10    | Stale text on Question 3 and the records.                                                                              | Fixed. Question 3 is re-opened, and the records name `0c265b8` and `b4df5a5`.                                                                                                                                                                                                                                                                                    |
| Item 4 | Verification 3 lacks three tests. Merging overloads is the real risk.                                                  | Fixed. The three tests are named with their paths. The merge has its conditions and is marked as the step with the most risk.                                                                                                                                                                                                                                    |
| N1     | The `location` line has 291 characters, not 330.                                                                       | Fixed. Measured 291.                                                                                                                                                                                                                                                                                                                                             |
| N2     | The gzip tool is not named.                                                                                            | Fixed. Every gzip size is GNU gzip 1.12 at level 9 (43,330 today).                                                                                                                                                                                                                                                                                               |
| N3     | "the function's declarations" at a call.                                                                               | Fixed: exactly one, the resolved one.                                                                                                                                                                                                                                                                                                                            |
| N4     | Surface §49 also quotes `ScalarOf<P0, …>`, and other sections quote hovers.                                            | Fixed. §49's quotes are listed. §3, §10, §14, §18, §63 and §64 were read; none changes under answer A of Question 1.                                                                                                                                                                                                                                             |
| N5     | Parameter renames change TypeScript's related texts.                                                                   | Measured: the editor gives the compiler's `TS8019`, `TS8036` and `TS8003` for those calls, which name no parameter. The implementation lists any pinned text that changes (Draft impact estimate).                                                                                                                                                               |
| N6     | Opening the file builds a second decorated service.                                                                    | Recorded with vscode-typeshade's figure of 15.5 MB, not measured for this case. The plugin creates its service lazily (F12, item 8); amendment 5 states this as a downstream change (review 3, N4).                                                                                                                                                              |
| Q3     | The framing of Question 3 was unfair: no example of B, no size, an incomplete licence.                                 | Question 3 is rewritten and re-opened: `mix` under A and B, B's size measured from the specification, the three conditions of the licence. The author now recommends B, trimmed.                                                                                                                                                                                 |

Amendments 3 and 4 had no independent review before review 3.

**Amendment 4.** 2026-12-21. It recorded the owner's answer B to Question 3 and made B the design (D11, with the extraction, its module and its test, and the 37 names with no text). It cited the correction of OD-20 in pull request #2385.

**Independent review 3.** 2026-12-21, a Claude agent (Opus 5.5), on the proposal at `824a4a2`, which holds amendments 3 (`a9c8466`) and 4. Its findings and their dispositions:

| ID   | Finding                                                                                                                                                                  | Disposition                                                                                                                                                                                                                                                                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1   | The extraction stripped HTML and changed meaning: `ldexp`'s `<sup>` exponent, `e &gt; 0` read as `e  0`, `vec4&lt;i32&gt;` read as `vec4i32`.                            | Verified on `index.bs` at `358eebc`. Fixed: D11 takes the whole Description cell and defines the conversion to Markdown. Measured: 136 cells, no tag, entity, Bikeshed markup or `*/` left. The test pins the golden texts of `ldexp`, `sign` and `unpack4xI8`. The B row of the size table is measured again (793,646 characters, +136 %). |
| K2   | The licence asks for the notice on all copies, which include `src`, `dist`, the extension's bundle and the Playground's bundle. A header comment is forbidden in `src/`. | Verified in the licence text and `scripts/comment-policy.test.ts`. Fixed: the constant `WGSL_SPEC_NOTICE` beside the texts, printed at the head of `SHADE_DTS`; a `NOTICE` entry in the form of `fdlibm`, in the same pull request as the first text; notices owed by vscode-typeshade and the site (front matter).                         |
| K3 a | A declaration that serves two overloads.                                                                                                                                 | Recorded as the orchestrating session's decision in D11: each overload's description under its own signature line.                                                                                                                                                                                                                          |
| K3 b | Forms that TypeShade adds.                                                                                                                                               | Recorded in D11: no `@remarks`, listed in the pinned list.                                                                                                                                                                                                                                                                                  |
| K3 c | "Shape" was not defined, and D3 matches by name only.                                                                                                                    | Fixed: D11 defines the shape and the match of a `SUPPORTED` row to an overload; zero or more than one match gives no `@remarks`. D3 says it matches by name only.                                                                                                                                                                           |
| K3 d | The metavariables of the text had no definition, and a rename can collide.                                                                                               | Fixed: the signature line with metavariables, the parameterization line, the simultaneous rename inside code spans, the refusal (`smoothstep`'s `t`) and its label.                                                                                                                                                                         |
| K3 e | The 20 ms fallback to a pre-bake needs a file above 400 lines.                                                                                                           | Fixed: no bake. Amendment 7 replaced the stop at 20 ms with the measured cost, recorded as a cost of OD-20 (The cost).                                                                                                                                                                                                                      |
| K3 f | The generated module and the limit of 400 lines.                                                                                                                         | Fixed: `.prettierignore`, one text per line, a split by family into a directory when it passes 400 lines.                                                                                                                                                                                                                                   |
| K3 g | Where the module lives.                                                                                                                                                  | Verified: the anchors, descriptions and parameter names have readers only in `src/language-service/`. Fixed: all three move there (D3, D4).                                                                                                                                                                                                 |
| S1   | F12 on a decorator resolved by name, not by scope; parameter decorators and the bare form of `@compute` were not covered.                                                | Verified with TypeScript 5.6.3: `getSymbolAtLocation` answers at `@fragment` (line 8521), `@compute` (8525, 8529) and `@invariant` (8501). Fixed: item 2 and Verification plan item 9. The wrong line 8522 is corrected.                                                                                                                    |
| S2   | "0 diagnostics" depends on the environment.                                                                                                                              | Verified: 29 errors from the root of this repository, 0 with `"types": []`. Fixed: item 10, Verification plan item 9, and the risk recorded.                                                                                                                                                                                                |
| S3   | Stale texts.                                                                                                                                                             | Fixed: the item numbers, Rule 12.7's text, Question 2's action, the cost numbers, the counts of declarations, Applicability, the place of `AMBIENT_LIB_URI` and the re-export, Verification plan items 13 and 15.                                                                                                                           |
| S4   | Missing gates and commands.                                                                                                                                              | Fixed: `bun run bake:api-surface`, `src/api-surface.test.ts`, the comment, file size and layer policies, `bun scripts/bundle-boundary.ts`.                                                                                                                                                                                                  |
| S5   | The implementation order missed the `@remarks`, the notice and `NOTICE`.                                                                                                 | Fixed: steps 2 and 3.                                                                                                                                                                                                                                                                                                                       |
| S6   | The web F12 had no stop.                                                                                                                                                 | Fixed: the change is not done until the web part lands; if both candidates fail, the agent asks the owner.                                                                                                                                                                                                                                  |
| S7   | Acceptance waits for #2385.                                                                                                                                              | Fixed: an open item of the Approval record.                                                                                                                                                                                                                                                                                                 |
| N1   | The order of the tags in the hover.                                                                                                                                      | Fixed: the hover shows the tags in the order written, as the previewer does (After this change, section 4).                                                                                                                                                                                                                                 |
| N2   | The licence was paraphrased.                                                                                                                                             | Fixed: quoted.                                                                                                                                                                                                                                                                                                                              |
| N3   | The test pinned names, not forms.                                                                                                                                        | Fixed: the forms, with their reasons.                                                                                                                                                                                                                                                                                                       |
| N4   | Lazy creation is not the plugin's behaviour at `db3f417`.                                                                                                                | Fixed: item 8 states it as the downstream change.                                                                                                                                                                                                                                                                                           |
| N5   | "this repository measures first".                                                                                                                                        | Fixed: "vscode-typeshade measures first".                                                                                                                                                                                                                                                                                                   |

**Amendment 5.** 2026-12-21. It applied independent review 3 and recorded the orchestrating session's decisions of that day on the extraction (D11). Its follow-up check is below.

**Review 3, follow-up check.** 2026-12-21, on the proposal at `4d0057e`. No blocking finding. Its findings and their dispositions:

| ID   | Finding                                                                                           | Disposition                                                                                                                                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S-1  | The rename refusal refused `clamp`, whose `low` and `high` map to themselves.                     | Verified at `index.bs` line 16371. Fixed: a name the rename maps to itself or moves away is no collision. `clamp` is a golden text.                                                                                           |
| S-2  | Verification 9 put the library and shadowing cases in the ambient file.                           | Fixed: they land in their own module.                                                                                                                                                                                         |
| S-3  | A `/** … */` notice becomes the documentation of `f32Tag`.                                        | Verified with TypeScript 5.6.3. Fixed: a plain `/* … */` block, in D11 and the example, and a test that `f32Tag` has no documentation.                                                                                        |
| S-4  | Question 3's texts were older than D11.                                                           | Fixed: the `mix` example of B in the D11 form, marked as updated after the owner saw it; the old extraction's figures labelled; the `NOTICE` and copy sentences aligned with D11. The owner's answer and words are unchanged. |
| S-5  | Section numbers after the hover has four sections.                                                | Fixed: D1, the `@see` paragraph, completion and Verification plan item 5.                                                                                                                                                     |
| S-6  | What it owes downstream lacked the two notices.                                                   | Fixed: vscode-typeshade and typeshade.github.io.                                                                                                                                                                              |
| S-7  | Review 2 rows B3, S7, S9 were stale.                                                              | Each row keeps its text and gains a note.                                                                                                                                                                                     |
| Nits | `_bias_`, refused renames in the same list, the subject at the Exports item, the counts of texts. | Fixed: code spans keep `*bias*`; a separate pinned list; `AMBIENT_LIB_FILE_TEXT` named; 136 cells, about 170 texts and 174 (amendment 3) each say what they count.                                                            |

**Amendment 6.** 2026-12-21. It applied the follow-up check of review 3. It changed text only and took no new design decision. The orchestrating session read its whole diff against the follow-up findings on 2026-12-21 and found each finding carried out. It had no further independent review.

**Amendment 7.** 2026-12-21. Batch 1 (#2391) stopped under the limit of 20 ms and reported its measurements. The orchestrating session decided to record the measured cost as a cost of OD-20 and to remove the stop, since OD-20 asks for the text and a bake would break the limit of 400 lines. It took no other design decision. It also confirmed two choices of batch 1 inside the approved text: the second parameter of `vec4(T, vec3<T>)` is named `yzw` (the source's `zyw` is a typo), and the hand-written declarations of `mix`, `clamp` and `normalize` carry `@remarks` like the generated ones (D7).

**Amendment 8.** 2026-12-21. Batch 1 (#2391) found that TypeScript 6 ignores `/// <reference no-default-lib="true"/>`, so the file opened by F12 showed 30 errors on `TypeScript 6 unit shards`. The orchestrating session reproduced it (`hasNoDefaultLib` true on 5.6.3, false on 6.0.2) and measured the replacement (`noLib: true`, `"types": []`: 0 diagnostics on both). It changed Go to definition items 1 and 10, the second test of Verification item 9 and the work owed by vscode-typeshade: the host writes a `tsconfig.json` beside the file. No export, name or rule changes. The line stays in `AMBIENT_LIB_FILE_TEXT` for hosts on TypeScript 5.

**Amendment 9.** 2026-12-21. vscode-typeshade measured the two candidates of Go to definition item 9 in VS Code for the Web (vscode-typeshade#72, head `5fe4c38`). Candidate (a) failed, and candidate (b) worked. The orchestrating session chose (b), as item 9 said it would once the measurement was done. It changed item 9, the open item of the Configuration and validation record and the work owed by vscode-typeshade. No export, name or rule changes.

**Amendment 10.** 2026-12-21. It recorded the delivery of batches 1 (#2391) and 2 (#2406) in the Configuration and validation record, and their deviations in Deviations, with a disposition for each. It took no new design decision. Deviation 16 records the cost of the first completion as a cost of D6.

**Amendment 11.** 2026-12-22. The owner opened the file and reported two defects: "Pick, Record 같은게 오류나있고, 특히 원소들 xx, xy 이런거 너무 길게 모든 타입마다 쭉 나열되어있어서 엄청나게 기네" (English: "things like `Pick` and `Record` show errors, and the components such as `xx` and `xy` are listed at length for every type, so it is enormously long"). The orchestrating session measured both, and showed the owner the two fixes, the changed hover of `v.xy` and the length that stays. The owner approved the fixes and their order after #2367 on the same day: "네 추천대로 진행해주세요" (English: "Yes, please go ahead as recommended"). It added items 12 and 13 to Go to definition. No rule, export or author-facing name changes. (Amendment 12 corrects the last sentence.)

**Amendment 12.** 2026-12-22. The implementation (#2736) showed two things that amendment 11 had wrong. The helper type is a row of Rule 9.6 and a name of `src/__api__/author-names.md`, since both list every type of the ambient library. And the name `Swizzle` meets an author's own type of that name in a file with no `import` or `export`. The orchestrating session showed the owner the measured result, the collision and the name `VecSwizzles`, and asked whether to rename the helper and to open this amendment. The owner answered the same day: "네 추천대로 진행해주세요" (English: "Yes, please go ahead as recommended"). It declares Rule 9.6 and the name, sets the measured numbers of item 13, and records the change of the policy test. Three independent reviews of #2736 (2026-12-22) found the read-only views, the references and the costs of item 13, and the amendment records them.

**Amendment 13.** 2026-12-22. It recorded the delivery of batch 3, of #2736 and of #2888 in the Configuration and validation record. It recorded the result of each item of the Verification plan and of each implementation step. It gave each deviation a disposition from the code at `8b3029e9e` and at `3c7b2add8`, and added deviations 19 to 36. It took no design decision and changed no approved text. It leaves `status: accepted`, for the reasons under "Why the status stays `accepted`".

**Amendment 14.** 2026-12-24 (KST). It read each open deviation (5, 15, 19, 29 and 34) again on `main` at `b7632011`, with Bun 1.5.0 on 2026-12-23 UTC, and added the result to each. It recorded the merge of #3034 and of typeshade/web#102. It took no design decision and changed no approved text. It left `status: accepted`.

**Amendment 15.** 2026-12-24 (KST). It recorded the last deliveries: #3193 (deviation 5), #3223 (deviation 15) and the names of the specification for 26 more forms (deviation 19). It moved deviation 29 to change 0217. It added the list of the changed texts (deviation 34). It took no design decision and changed no approved text. It sets `status: implemented`: each deviation has a disposition, and the open work is downstream or is owned by change 0217.

### Approval and plan record

This record does not yet apply in full.

- **Recorded.** The owner answered Questions 1 and 2 on 2026-12-21: A and B. The orchestrating session's question and the owner's words are under Question 1.
- **Recorded.** The owner answered Question 3 with A on 2026-12-21 ("추천대로", `b4df5a5`). The orchestrating session re-opened it the same day. The orchestrating session asked on 2026-12-21, after it showed the owner `mix` under A and under B, the size table and the risks: "Q3은 B(명세 원문 포함)로 하고, OD-20 문구는 위와 같이 고쳐도 될까요?" (English: "May Q3 be B (with the specification's text), and may the wording of OD-20 be corrected as above?"). The owner answered the same day: "추천안대로" (English: "As recommended"). So the answer is B, trimmed (D11).
- **Recorded.** Under OD-14, change 4, the owner's answers cover the merge of this proposal once the reviews and the required checks pass. No separate "merge" is needed.
- **Closed before acceptance.** #2385 merged on 2026-12-21 as `a8031db`, so `main` holds the corrected OD-20. The orchestrating session read amendment 6 against the follow-up findings. The status is `accepted` from the merge of #2373, by the owner's answers to Questions 1, 2 and 3 (OD-14, change 4).
- **Closed.** #2373 merged on 2026-12-21 as `96b2e13c8`. Amendment 12 merged on 2026-12-22 as `b3b6cbfa1` (#2751). That is the accepted revision for the delivery below.
- **Closed.** The web-build F12 item (vscode-typeshade#83) and the open items of Deviations (amendment 15). The downstream work that is not checked is under What it owes downstream.

### Configuration and validation record

Delivered so far (amendment 10):

- Batch 1: #2391, merged as `38857a6` on 2026-12-21, head `8024ffc`. Steps 1 (part), 2 and 3. CI on the head: 28 check runs, all success, the four required checks among them (TypeScript 5.6.3 pinned, 5.9.3 and 6.0.3). An independent review (Opus) of head `0197351` found four defects, fixed in `8024ffc`. `SHADE_DTS`: 338,153 to 713,341 characters, 19,373 lines.
- Batch 2: #2406, merged as `b80d385` on 2026-12-21, head `1b2f485`. Steps 1 (rest), 5 and 6. CI on the head: 28 check runs, all success. `main` had moved (#2404, #2421, #2423), so the orchestrating session merged `origin/main` into the head in a scratch worktree and ran `tsc -p tsconfig.tests.json`, the tests of `src/language-service` and `src/frontend` and the policy tests (134 files, 2,390 passed, 1 skipped) and `bun scripts/bundle-boundary.ts` (pass). An independent review (Opus) of head `0bbac6d` found two blocking defects (the components of `vecNi` and `vecNu` were spelled `f32`; the `bool` forms of `vec2` to `vec4` lost their type argument) and three others, all fixed by `1b2f485`.
- vscode-typeshade#72, merged as `a2ca64c`: the measurement of Go to definition item 9 (amendment 9).

- Batch 3 (step 4, the form table of D5): five pull requests into `main`, each with the commits `Change: 0201`. Each head had 28 check runs, all success, the required checks among them.
  - #2430 (the table and the atomic family): merged as `941563010` on 2026-12-21, head `52a778662`. Its body says that changes followed a review. It names no reviewer.
  - #2443 (packing): merged as `323cc4840` on 2026-12-21, head `2109eb49c`. No independent review is recorded on the pull request.
  - #2442 (subgroup): merged as `a961c5446` on 2026-12-22, head `fc5e8b458`. The commit `b05029d7b` fixes texts after a review. The body names no reviewer.
  - #2444 (extension): merged as `45ec27357` on 2026-12-22, head `69a3bf4c9`. A review by the orchestrator's model fixed the `mod` type parameter and the `storage` summary.
  - #2516 (math, texture, constructor, specification builtin): merged as `26432d64f` on 2026-12-22, head `9c272bffa`. It holds the branches of #2449, #2431, #2445 and #2446, which closed unmerged. Its body records one review for each of the four. They fixed texts that claimed more than the compiler accepts (the probe of #2445: 9 of 120 claims; of #2446: 6 of 419) and texts of `abs`, `max`, `min`, `sign`, `round`, `pow`, `fround`, coordinates and levels.
  - `SHADE_DTS`: 714,940 characters after batch 2, 718,472 after #2430 and 868,044 after #2516.
- #2448 (`Change: none, Rule 12.7`), merged as `da7152f58` on 2026-12-22, head `f64fa3f7e`: the multisampled depth texture takes no `level`. `SHADE_DTS`: 868,624 characters.
- Items 12 and 13 of Go to definition (amendments 11 and 12): #2736, merged as `09f1b30d8`, head `8b3029e9e`. The amendments themselves are #2532 (`24481ab6e`) and #2751 (`b3b6cbfa1`).
  - CI on the head: the four required checks passed.
  - Three independent reviews ran before the port to TypeScript 7.1: two on `e4addea24`, one on `b81f41fcf`. Each finding is fixed or is a cost in amendment 12. A fourth review read the port (`006b70f21`). No finding held the merge. It found one wrong CHANGELOG sentence, which is fixed, and two facts (deviations 28 and 29).
  - `SHADE_DTS`: 868,624 to 804,175 characters. At `8b3029e9e` it has 15,758 lines, 805,286 bytes and 67,182 bytes after gzip level 9. `AMBIENT_LIB_FILE_TEXT` has 804,597 characters, 15,764 lines and 805,708 bytes. Item 13 states 15,755 lines and 805,128 bytes, measured before #2448.
- The rest of the defects that amendment 13 measured, and item 14 of the Verification plan: #2888, merged as `20489defd` on 2026-12-23 KST, head `3c7b2add8`. The four required checks passed on the head. One independent review read `f495ade34` and found nothing that holds the merge.
- Related changes with `Change: none`: #2613 (`a96ed74a7`, `Math.fround(x)` is `f32(x)`), #2811 (`7305bb2a5`, the hover of a written `f64` parameter) and #2448 above. #2750 (`01cbed1dd`, the closed range [0, 1] of `random` and `fract`).
- Change 0198 (#2821, `b54d73fa9`) ported the renderer and the filter to TypeScript 7.1.2.
- The lists of changed hover, signature help, completion and declaration texts are in the bodies of the pull requests above. The one list is under Changed texts (amendment 15).

Configuration of the checks below, except where a row names #2888: `8b3029e9e` (`main` at `9d21443f8` with #2736), Bun 1.5.0, TypeScript 7.1.2, specification commit `358eebc`, run on 2026-12-22 UTC.

**Implementation steps.**

| Step                                                        | State                                | Evidence                                                                                                                         |
| ----------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| 1. Model, renderer, signature help, completion, export, F12 | Done, with the open deviations below | #2391, #2406                                                                                                                     |
| 2. Bake of the specification, parameter names               | Done                                 | #2391. `NAMED` is not in `src/`. The bake writes its ignore entries to `bunfig.toml`, since `.prettierignore` does not exist now |
| 3. TSDoc and layout of `SHADE_DTS`                          | Done                                 | #2391. The size is above. The composition time is a cost (amendment 7)                                                           |
| 4. Form table                                               | Done                                 | Batch 3. `form-texts.test.ts` passes                                                                                             |
| 5. Short type names                                         | Done                                 | #2406                                                                                                                            |
| 6. Rule 12.7, surface §49, `docs/language-service-api.md`   | Done                                 | #2406, batch 3. The hover and the declaration that §49 quotes for `atan2` match the output                                       |
| 7. Merge of overloads                                       | Optional, not taken                  | `mix` keeps one declaration for each vector size                                                                                 |

**What it touches.** Each item is delivered: Rule 12.7, the Rule 9.6 row and the `TYPESHADE_EXTENSIONS` row, surface §49, `docs/language-service-api.md`, `src/AGENTS.md`, `AMBIENT_LIB_FILE_TEXT` with its row of `src/__api__/surface.md`, `VecSwizzles` in `src/__api__/author-names.md`, `NOTICE`, the policy test and `scripts/editor-plugin.ts`.

**Verification plan.** The test files named ran in three `bun test --parallel=1` runs: 116 pass and 1 skip, 408 pass and 2 skip, 164 pass, 0 fail.

| Item                                  | Result                                                                                                    | Evidence                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Both halves                        | Passed                                                                                                    | `hover-format.test.ts`                                                                                                                                                                                                                                                                                                                                                                      |
| 2. The compiler's form                | Passed. The lane of `subgroupBroadcast` since #2888 (deviation 14)                                        | `hover-forms.test.ts`                                                                                                                                                                                                                                                                                                                                                                       |
| 3. The verdicts do not change         | Passed                                                                                                    | the five parity files and the two `coredef` overload files                                                                                                                                                                                                                                                                                                                                  |
| 4. No emulation in the signature line | Passed                                                                                                    | `hover-forms.test.ts` (away from a call), and a probe at a call (deviation 13)                                                                                                                                                                                                                                                                                                              |
| 5. One text in three places           | Passed since #2888. Before it, `array(1., 2.)` failed (deviation 31)                                      | `hover-three-places.test.ts` passes. It reads a call for the witnessed rows only                                                                                                                                                                                                                                                                                                            |
| 6. Parameters by form                 | Passed                                                                                                    | `form-texts.test.ts`, `builtin-signatures-invariants.test.ts`                                                                                                                                                                                                                                                                                                                               |
| 7. The specification module           | Passed                                                                                                    | `wgsl-spec/anchors.test.ts`                                                                                                                                                                                                                                                                                                                                                                 |
| 8. The declaration file               | Passed                                                                                                    | `docs.test.ts`, `ambient-tsdoc.test.ts`, `ambient-function-tsdoc.test.ts`                                                                                                                                                                                                                                                                                                                   |
| 9. F12 lands on the TSDoc             | Passed                                                                                                    | `ambient-definition.test.ts`                                                                                                                                                                                                                                                                                                                                                                |
| 10. The author's tags                 | Passed                                                                                                    | `hover-format.test.ts`                                                                                                                                                                                                                                                                                                                                                                      |
| 11. One form for each declaration     | Passed. The test pins the unreached declarations as counts by family (469 of 752), not as a list of names | `declaration-forms-served.test.ts`                                                                                                                                                                                                                                                                                                                                                          |
| 12. TypeScript's readings of a tag    | Passed. TypeScript 7.1 has no quick info, so the test reads the JSDoc nodes and the Checker's tags        | `hover-three-places.test.ts`                                                                                                                                                                                                                                                                                                                                                                |
| 13. The specification's descriptions  | Passed                                                                                                    | `wgsl-spec/descriptions.test.ts`, `ambient-tsdoc.test.ts`, `hover-format.test.ts`                                                                                                                                                                                                                                                                                                           |
| 14. The links, not gating             | Done by #2888                                                                                             | `bun run check:wgsl-anchors`: 0 of 246 anchors are missing from the live Editor's Draft                                                                                                                                                                                                                                                                                                     |
| 15. The gates                         | Passed for those run                                                                                      | `api-surface`, `comment-policy`, `file-size-policy`, `publish-manifest`, `layer-policy`, `layer-lint`, `bundle-ceiling-policy`, `escape-hatch-policy`, `surface-names`, `bun scripts/bundle-boundary.ts`. `docs:impact`, `reqs:sync` and `doorstop-check.py -C` ran for amendment 15 on 2026-12-24 UTC: pass, and the sync changed no file. CI on the head: the four required checks passed |

Go to definition in the web build of vscode-typeshade (item 9) landed in vscode-typeshade#83 (`319d2fa5`, 2026-12-23), with candidate (b) of amendment 9.

Downstream, read on `main` of vscode-typeshade on 2026-12-22. #72 (`a2ca64c`) measured item 9. #75 (`1023fdf0e`) moved the pin to `6cc14c4e9`, which holds batches 1 to 3. The build still writes `SHADE_DTS` as `lib.typeshade.d.ts`, not `AMBIENT_LIB_FILE_TEXT`. No file system provider of item 9 (b) is in `extension.web.ts`. `compiler-changes.md` has no `0201` entry. The other downstream work of items 7 to 10 was not checked. typeshade.github.io was not read. These measurements are older than #83.

**Delivered after amendment 13** (amendments 14 and 15).

- #3034 (`Change: none, Rule 12.7` and OD-20), merged as `d5d879508` on 2026-12-23: the editor defects of deviations 28, 35 and 36.
- #3193, merged as `9f354a38d` on 2026-12-23: deviation 5.
- #3223, merged as `bd79e9514` on 2026-12-24: deviation 15. Two independent reviews read the redesigned rule. One compared about 78,000 calls with the editor of `main` and the other 80,000 random calls. Neither found a false refusal.
- #3248 (`Change: none, Rule 12.7`), merged as `37a549db0` on 2026-12-24: the hover of `max(v, 0.5)` shows `b: f32`, not `b: vec3`.
- The pull request that holds this amendment: deviation 19. One independent review read the matcher and each new name.
- The site: typeshade/web#102 (`265e99e`) and typeshade/web#103 (`1ac5ee4`), deployed to typeshade.dev on 2026-12-23 UTC. In the Playground, F12 on a builtin opens `lib.typeshade.d.ts` read-only. Checked on the live site.

**Why the status is `implemented`.** The steps are done and each deviation has a disposition. Two items stay open outside this proposal:

1. A file with no `import` or `export` that declares a builtin type name (deviation 29): change 0217, stage 2.
2. The downstream work of items 7, 8 and 10, which vscode-typeshade owes. It was not checked. By `changes/README.md`, `implemented` does not wait for downstream work.

Closed by amendment 7: the composition time of `SHADE_DTS` with the text of D11 was measured (42 to 67 ms cold) and recorded as a cost of OD-20 (The cost). The owner sees it in the report after the implementation.

### Deviations

Recorded by amendment 10, from the bodies of #2391 and #2406. Each is open unless its disposition says otherwise.

1. Batch 1. The second parameter of `vec4(T, vec3<T>)` is `yzw` (`core.def` has `zyw`). Closed by amendment 7.
2. Batch 1. The hand-written `mix`, `clamp` and `normalize` carry `@remarks` (D7). Closed by amendment 7.
3. Batch 1. A constructor or a cast takes the `core.def` names, else `value`, `column0` and so on, or `c0r0` and so on. Closed: inside D4.
4. Batch 1. The `@example` of `location` has no `@fragment` line, since TypeScript 5.6.3 reads it as a tag. Closed: a constraint of the tool.
5. Batch 1. A hand-written declaration maps to rows by name and arity, which can take in too many rows. Open at amendment 13. `function-remarks.ts` filtered the rows by name and arity. Measured: `mix(vec2, vec2, number)`, `mix(vec3, vec3, number)` and `mix(vec4, vec4, number)` also quoted the overload `mix(T, T, T)`, which does not match them (D11). The effect was one extra block of `@remarks` in the file that F12 opens. A hover shows no `@remarks`. Closed by #3193 (`9f354a38d`): a hand-written declaration quotes only the overload that matches it. 5 of 98 declarations changed.
6. Batches 1 and 2. Minimal `@param`, `@typeParam` and `@returns` texts remain (1,352, 322 and 743, pinned in `ambient-function-tsdoc.test.ts`), so a hover can show `The result, of type V`, a `@typeParam` line or `number`. 468 of 751 function declarations are reached by no witness. Closed by batch 3 (amendment 13): `ambient-function-tsdoc.test.ts` expects 0 minimal texts in each family, and `SHADE_DTS` holds none. The witness count is now 469 of 752, pinned in `declaration-forms-served.test.ts`. It is a limit of the test's witnesses, not a text of the hover.
7. Batch 1. F12 on the argument of a call-form parameter decorator returns no location, as before. Closed (amendment 13): the requirement of Go to definition lists no argument of a decorator, and a literal has no declaration. Measured: `0` and `"position"` in `@location(0)` and `@builtin("position")` give no location, and `location` gives 1. The compiler reports the decorated form as `TS8028`.
8. Batch 2. A host-side TypeScript symbol keeps the display parts of `getQuickInfoAtPosition`, and the signature help of an author's function and of a decorator call keeps TypeScript's signature. This departs from Sequencing. Closed by change 0198 (its deviation 24): TypeScript 7.1 has no quick info, the host quick info and the author's signature help come from the Checker, and no file of `src/language-service/` that is not a test calls `getQuickInfoAtPosition` or `getSignatureHelpItems`. The text of a decorator's signature help is deviation 33.
9. Batch 2. The hovers of an attribute, a type and a built-in value read the tables (`ATTRIBUTE_DOCS`, `TYPE_DOCS`), not the Checker, since the `vec2` symbol merges an interface and ten constructors. This departs from D7. Closed, with no difference that a reader sees (amendment 13). Measured: for each of the 65 names of `TYPE_DOCS` and the 9 of `ATTRIBUTE_DOCS`, the summary of the hover equals the summary of the TSDoc in `SHADE_DTS`. The TSDoc of `builtin` names each of the 18 built-in values. The route through the tables stays. No retained test holds this equality.
10. Batch 2. A refused call and a span with two types both take the Checker route. Closed: as Sequencing says.
11. Batch 2. `vec3` shows 12 forms in signature help, since its `COREDEF` rows are DEFERRED and each ambient overload is a form (Forms rule 3). The table of this proposal counted 6. Closed: the rule holds, and the table counted `ctor` rows only.
12. Batch 2. Overloads that exist only for the emulation of arrays are left out of the forms. Closed: inside D2.
13. Batch 2. Verification item 4 at a call runs on the rows of the witnesses. `Math` members and names with no rows are checked away from a call. Closed by a probe (amendment 13). At a call, the signature line holds no emulation for the 69 names of `FUNCTION_DOCS` with no row, and for 33 `Math` functions. The other 8 `Math` members are constants. 8 of the probe's calls were refused, so their line came from the fallback of Resolution. The retained tests still read these names away from a call only.
14. Batch 2. A lane literal of a subgroup row shows the first type the row admits (`i32`). Closed by #2888: a literal argument shows the type that the call was compiled with, and `hover-call-types.test.ts` holds it. Before it, for `subgroupBroadcast(x, 0)` and `subgroupShuffle(x, 1)`, the hover showed `sourceLaneIndex: i32`, and the compiler emitted `0u` and `1u` (`lower/subgroups.ts` retargets the literal to `u32`). Rule 12.7 asks for the compiler's type. A lane in a variable shows its own type.
15. Batch 2. A generic author function, such as `g<T>(v: T) { return normalize(v) }`, shows TypeScript's union of the constraint in the hover of `normalize`. Open at amendments 13 and 14. With no constraint on `T`, the line is `function normalize(v: T): vec2 | vec3 | vec4`. In that program the editor also reports `TS2769` two times, and `compile()` reports nothing. Whether that disagreement is older than 0201 was not checked. With `T extends vec2 | vec3`, the line is `function normalize(v: T): T` and both halves take the program. Closed by #3223 (`bd79e9514`; Rule 12.7): both halves refuse `normalize(v)` with one sentence, `"T" has no constraint, so "normalize" does not take a value of it. Write a constraint that "normalize" takes.` (`TS8003`). The compiler refuses only where that is certain. In every other case, such as a texture builtin or a list of `T`, the editor alone refuses, as before (surface §30). That remainder is a limit that the pull request lists. In the refused program the hover still shows the union.
16. Batch 2. The first completion in a process takes about 170 ms (33 ms before). Later services take 6 to 9 ms, from a cache of the text for each process. Closed: recorded as a cost of D6, since the API has no step to resolve one entry (change 0198 can add one).
17. Batch 2. The bundle budgets of `typeshade/algorithms` and `typeshade/random` rise to the measured size, under the ceiling (OD-18). Closed.
18. Batch 2. The text of `@remarks` puts its parameterization lines in code spans and paragraphs, for a Markdown reader. Closed.

Added by amendment 13. Items 19 to 23 are from the bodies of batch 3, items 24 to 30 from #2736, and items 31 to 36 from the checks of amendment 13 and the review of #2888.

19. Batch 3 (#2430). A form takes the specification's parameter names only when the overloads that accept it give the same names. Rule 12.7 says that the documentation of each parameter names the specification's name. `docs/form-texts/no-spec-names.ts` lists the forms with none, with a reason for each. Most have no overload in the specification. Some had a WGSL function that the matcher could not read: `bitcast`, `select` over any type, two storage texture queries, `workgroupUniformLoad`, `transpose`, `determinant` and nine forms of `mat2`, `mat3` and `mat4`. Closed for those 26 forms: the matcher reads them, and reads `matN` as `matNxN`, which TypeShade declares as that alias. `select` over any type also serves structs and matrices, which WGSL `select` does not take: its names come from the overload that its `@remarks` quotes. Closed for the rest with a reason (amendment 15). Of the 199 forms that stay in the list, 197 have no name of the specification to give, and 30 of those take no parameter. The other two are `array(…)`: one rest parameter cannot take `e1`…`eN`. The array forms of `min` and `max` are TypeShade folds with no name to give.
20. Batch 3 (#2431). The depth form of `textureDimensions` took a `level` for a multisampled depth texture. Closed by #2448; `texture-dimensions-msdepth.test.ts` passes. Cost recorded by #2448: at a refused call, signature help can still show a `level`.
21. Batch 3 (#2449). The documentation of `Math.fround` and the compiler gave different types. Closed by #2613: measured with an `i32`, the hover and the type of the result are `f32`.
22. Batch 3 (#2449). `Math` has 34 form texts, not 41. Closed: they cover 33 functions, `atan` in two forms. The other 8 members are constants.
23. Batch 3 (#2516). The `random` texts say [0, 1]. The summary of `Math.random` in `docs.ts`, the summary of `fract` and surface §55 said [0, 1). Closed by #2750.
24. #2736. Item 13 says that F12 on a pick of `Pick<vec3, "xy">` or of an author's mapped type opens nothing. On TypeScript 7.1 it opens the vector's interface. F12 on the type `vec3["yz"]` still opens nothing. The compiler refuses each of these types (`TS8002`). Made a fact of the delivery: more than the approved text asks.
25. #2736. Item 13 says that rename of `v.xy` needs code of its own. TypeScript 7.1 refuses it by itself (#2736). A destructured or merged name needs the code of #2736. Measured: rename of a pick, and of the name in `const { zy } = v`, gives no edit. Closed: the behaviour is as item 13 asks.
26. #2736. F12 on `const { zy } = v` opens the vector's interface, where `main` opened the name itself. Kept.
27. #2736. The measurements of items 12 and 13 are from TypeScript 5.6.3 and 6.0.3. At `8b3029e9e` the compiler reads TypeScript 7.1.2. #2736 reports 0 diagnostics in the opened file on 5.9.3, 6.0.3 and 7.1.2. Closed.
28. #2736. Rename at the use of a destructured pick (`return xy`) writes `const { zz } = v`, which does not compile. `main` did the same. Closed by #3034: it writes `const { xy: zz } = v`, and each caret of one local gives the same edits.
29. #2736. In a file with no `import` or `export`, an author's `interface vec3 { xy: f32 }` shows nothing on the interface. Measured: the editor reports `TS2322` where `v.xy` is used as a `vec2`, and `compile()` takes the program. `main` showed `TS2717` on the interface (#2736). This extends the cost of item 13. Moved to change 0217, whose section 3 decides a file with no `import` or `export` and whose stage 2 delivers it. Until then the two halves disagree there. In a module, both halves refuse the declaration with `TS8099` since #3212 (stage 1 of 0217). Measured on `be0b5bdb0`.
30. #2736. `src/escape-hatch-policy.test.ts` counts a marker in comments only. Closed: amendment 12.
31. At `array(1., 2.)`, the hover shows `array(...values: f32[]): array<f32, 2>`, and the active signature of signature help showed `array(...values: readonly T[]): array<T, N>`. Closed by #2888. With `array<f32, 2>(…)` the two agree.
32. At `storage<array<f32>>(0, 1)`, the hover showed `function storage<array<f32>>(slot: f32, binding: f32): array<f32, f32>`. The program's type is `array<f32>`. Closed by #2888. The renderer spelled each `number` as `f32`, also in the length of an array.
33. At `@compute([8])`, signature help showed `compute(workgroupSize: readonly number[]): (target: Function, context?: unknown) => void`, in TypeScript's types. Closed by #2888, which shows `@compute(workgroupSize)`. This text gives no form for the parameters of an attribute, so the form is a choice of #2888.
34. The delivery record asks for the list of changed texts with their causes. The lists were spread over the pull request bodies. Closed by amendment 15: see Changed texts.

35. #2888. In a binding call, `slot` and `binding` show `f32`, although they must be constant integers. Signature help inside the type arguments of `storage<…>` shows the TypeScript declaration. Closed by #3034: the two show `i32`, and the help shows the names of the type parameters and what each is. A default that is not one plain type shows as `?`.
36. Found by the review of #2888. With an author's generic `gen<T>`, the hover of `gen(1.5)` shows `gen<1.5>(x: 1.5): 1.5`, a literal type that the approved text excludes. Signature help and the hover of `gen(2)` differ. The defect is older than #2888. Closed by #3034: the hover and signature help write one line from the types of the compiler. What remains: in a program that `compile()` refuses, such as `new Cell(1.)` with no type argument, the owner name of a method hover can show `Cell<number>`.

Items 31 to 33 were measured at `8b3029e9e`. Which pull request first gave each text was not checked.

### Changed texts

This list closes deviation 34. One row is one kind of change, with one example. "After" is what the compiler and the language service gave on `be0b5bdb0` (`main` at `35919a83e` with #3223) with Bun 1.5.0 on 2026-12-23 UTC, unless the row says "not run" or "body". "Before" comes from the source that the row names. "0201 today" is the section Today, measured at `780f3bc`. "0201 file" is the section The declaration file, before and after. D-numbers are decisions of this proposal, and "dev" is a deviation.

#### Declaration file (`SHADE_DTS`, the file that go to definition opens)

| Surface                                 | Before                                                                                                                          | After                                                                                                                                                                                                                                                                                                                  | Cause                                          | PR                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------- |
| declaration file                        | `normalize<V …>(a0: V): V` (0201 file)                                                                                          | `normalize<V …>(v: V): V`. No `a<digit>` parameter is left                                                                                                                                                                                                                                                             | D4, D9 (Question 2, answer B)                  | #2391                                       |
| declaration file                        | `clamp<P0 extends number, …>(a0: P0, a1: P1, a2: P2)` (0201 file)                                                               | `clamp<X …, Low …, High …>(x: X, low: Low, high: High)`. No `P<digit>` is left                                                                                                                                                                                                                                         | D9                                             | #2391                                       |
| declaration file                        | `textureSample(tex, smp, uv)` (0201 file)                                                                                       | `textureSample(texture, sampler, coords)`                                                                                                                                                                                                                                                                              | D4                                             | #2391                                       |
| declaration file                        | constructor and cast parameters with no readable name (#2391, deviation 4)                                                      | `column0…`, `c0r0…`, `value`, e.g. `mat2(c0r0, c0r1, c1r0, c1r1)`                                                                                                                                                                                                                                                      | D4, dev 3                                      | #2391                                       |
| declaration file                        | `/** <one sentence> */` above a declaration (0201 file)                                                                         | summary, `@typeParam`, `@param`, `@returns`, `@example`, `@see`. 787 `declare function` declarations, 1,527 `@see` tags                                                                                                                                                                                                | D7, D9, OD-20                                  | #2391                                       |
| declaration file, hover, signature help | `@param value — The `value` argument.` (#2442)                                                                                  | `The value that this lane adds to the sum. …` A text for each form: atomic 13, packing 16 forms in 32 declarations, subgroup 38, extension 11 (bodies). 810 entries in all on this commit: atomic 13, constructor 357, extension 14, math 34, packing 32, specification builtin 255, subgroup 38, texture 67 (counted) | D5 (step 4)                                    | #2430, #2443, #2442, #2444, #2516           |
| declaration file, hover                 | summary that names other letters than the signature, e.g. `e`, `id` in the subgroup family (#2442)                              | summary names the declared parameters: `value`, `sourceLaneIndex`                                                                                                                                                                                                                                                      | D5                                             | #2430, #2443, #2442, #2444, #2516           |
| declaration file, hover, signature help | no mention of the name of the specification                                                                                     | `@param` ends with "WGSL names it `x`.", e.g. `atomicAdd` `location`: "WGSL names it `atomic_ptr`." 199 declared forms take no such name (dev 19)                                                                                                                                                                      | D4, Rule 12.7                                  | #2430, and the pull request of amendment 15 |
| declaration file                        | no text of the specification                                                                                                    | labelled `@remarks` with the specification's signature, parameterization and Description; the W3C notice at the head. 306 `@remarks` on this commit                                                                                                                                                                    | D11 (Question 3, answer B)                     | #2391                                       |
| declaration file                        | `mix(a: vec3, b: vec3, t: number)` quoted `mix(T, T, T)` and `mix(T2, T2, T)` (#3193)                                           | it quotes `mix(a: T2, b: T2, t: T)` only. 5 of 98 hand-written declarations changed (body)                                                                                                                                                                                                                             | dev 5, D11                                     | #3193                                       |
| declaration file, hover                 | type rows written by hand                                                                                                       | 13 type docs replaced by the rows of `TYPE_DOCS` (body; not run one by one)                                                                                                                                                                                                                                            | D7                                             | #2391                                       |
| declaration file                        | `type location<…> = T` on one line of 291 characters (0201 file)                                                                | the same type over several lines, at most 100 columns                                                                                                                                                                                                                                                                  | D9 rule 4                                      | #2391                                       |
| declaration file                        | the file started with code; the editor read it showed `TS2300` on `Pick`, `Record`, `length` (16 diagnostics, proposal item 12) | first line `// @ts-nocheck`, then the `no-default-lib` line and a comment that says what the file is. The test "shows no diagnostic to TypeScript that reads it alone with the default library" passes                                                                                                                 | item 12 (amendment 11)                         | #2736                                       |
| declaration file                        | each pick written out, 4,900 lines                                                                                              | `interface vec2 extends VecSwizzles<…>`, one helper type `VecSwizzles`                                                                                                                                                                                                                                                 | item 13 (amendments 11, 12)                    | #2736                                       |
| declaration file, signature help, hover | `textureDimensions` of a multisampled depth texture listed `level?`                                                             | its own declaration with the texture alone. The active signature has no `level`. The list of signature help still shows other overloads with `level?`                                                                                                                                                                  | #2391 deviation of batch 3 (dev 20), Rule 12.7 | #2448                                       |
| declaration file, hover                 | `random`, `fract`: range `[0, 1)`                                                                                               | `[0, 1]`                                                                                                                                                                                                                                                                                                               | dev 23; WGSL `fract`                           | #2750                                       |

#### Hover

| Surface               | Before                                                                              | After                                                                                                                                           | Cause                                | PR           |
| --------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------ |
| hover                 | `function normalize<vec3>(a0: vec3): vec3 (+1 overload)` (0201 today)               | `function normalize(v: vec3): vec3`: the form that the compiler's types select                                                                  | D2, D4, Rule 12.7                    | #2406        |
| hover                 | `function vec3<f32>(v: vec2, z: number): vec3 (+11 overloads)`                      | `function vec3(xy: vec2, z: f32): vec3`                                                                                                         | D2                                   | #2406        |
| hover                 | `function shade(c: vec3<f32>): vec3<f32>`, `const n: vec3<f32>`                     | `function shade(c: vec3): vec3`, `vec3` for each short name                                                                                     | Question 1, answer A                 | #2406        |
| hover                 | one summary sentence                                                                | summary, then `*@param*`, `*@returns*`, `*@see*` paragraphs from the TSDoc; `@remarks` is left out                                              | D1, D7                               | #2406        |
| hover                 | a user function's `@param`, `@returns` were dropped (defect 6)                      | shown: `*@param* `c` — the base colour`                                                                                                         | D1                                   | #2406        |
| hover                 | `` `vec2` — A two-component vector of `f32`. ``, `` `@fragment` — … `` (0201 today) | a `ts` block (`type vec2`, `@fragment`, `(builtin value) "position": vec4`), the sentence, `@see`                                               | D1                                   | #2406        |
| hover                 | `(method) MathObject.sin(x: number): number`                                        | `(method) Math.sin(x: f32): f32`. The summary is "Returns the sine of `x` (in radians).", not the proposed sentence of "Before and after"       | D8, D2                               | #2406, #2516 |
| hover                 | `TAU`, `Math`: not the four sections                                                | `const TAU: f32`; `const Math: MathObject`, with `@see`                                                                                         | D1                                   | #2406        |
| hover                 | `subgroupBroadcast(x, 0)`: `sourceLaneIndex: i32`                                   | `sourceLaneIndex: u32`                                                                                                                          | dev 14, Rule 12.7                    | #2888        |
| hover                 | `storage<array<f32>>(0, 1)`: `…: array<f32, f32>`                                   | `…: array<f32>`                                                                                                                                 | dev 32                               | #2888        |
| hover, signature help | `uniform<vec4>(0)`: `(slot: f32, binding?: f32): vec4`                              | `(slot: i32, binding?: i32): vec4`                                                                                                              | dev 35                               | #3034        |
| hover                 | generic `gen(1.5)`: `gen<1.5>(x: 1.5): 1.5`                                         | `function gen(x: f32): f32`                                                                                                                     | dev 36                               | #3034        |
| hover                 | `type E = array<vec2f, 3>`: several lines with `Pick<vec2[], ArrayOps>`             | `type E = array<vec2, 3>`                                                                                                                       | Rule 12.7                            | #3034        |
| hover                 | a static with a `this` parameter: `at<Saw>(this: new () => Saw, …`                  | `at(this: { new (): Saw }, …): Saw` (not run here; the body and `class-syntax.test.ts` pins)                                                    | Rule 12.7                            | #3034        |
| hover                 | `u.tint.rgb` of a uniform: `(property) rgb: { readonly [x: number]: f32; … }`       | `(property) vec4.rgb: vec3`                                                                                                                     | item 13                              | #2736        |
| hover                 | a written `f64` parameter: no hover (`SD0040` thrown)                               | `(parameter) vs: array<f64>` and the paragraph on the caller's object. The sentence on the WGSL pointer and GLSL `inout` is gone for every type | Rule 12.7 (not a 0201 change)        | #2811        |
| hover                 | `const Tone_GAMMA: f32`                                                             | `const Tone.GAMMA: f32`                                                                                                                         | #1221, Rule 12.7 (not a 0201 change) | #2536        |

#### Signature help and completion

| Surface                                 | Before                                                                                      | After                                                                                                                                       | Cause                                  | PR    |
| --------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ----- |
| signature help                          | `normalize`: 2 signatures, one with `Numeric \| Vec64Any` (#2406)                           | one signature for each form, in TypeShade types. `normalize`: 1. `mix(p, p, 0.5)`: 6                                                        | D2, D6                                 | #2406 |
| signature help                          | `array(1., 2.)`: `array(...values: readonly T[]): array<T, N>`                              | `array(...values: f32[]): array<f32, 2>`                                                                                                    | dev 31                                 | #2888 |
| signature help                          | `@compute([8])`: `compute(workgroupSize: readonly number[]): (target: Function, …) => void` | `@compute(workgroupSize)`; also `@workgroup_size(size)`, `@builtin(name)`, `@location(n)`, `@interpolate(type, sampling?)`, `@blend_src(n)` | dev 33 (the form is a choice of #2888) | #2888 |
| signature help                          | inside `storage<…>`: TypeScript's declaration with `StorageBufferAccess`, `ReadView<T>`     | `storage<T, A = "read_write">`                                                                                                              | dev 35                                 | #3034 |
| signature help                          | generic `gen(2)`: `gen(x: 2): 2`                                                            | `gen(x: f32): f32`                                                                                                                          | dev 36                                 | #3034 |
| signature help                          | refused `normalize(true)`: `normalize(v: bool): vec2 \| vec3 \| vec4`                       | `normalize(v: vec2): vec2`                                                                                                                  | Rule 12.7                              | #3034 |
| completion (not in the listed surfaces) | no `detail`/`documentation` for a builtin                                                   | `detail` is the hover's line, e.g. `const TAU: f32`; `documentation` is hover sections 3 and 4                                              | D6                                     | #2406 |

The corpus records of #2888 list 44 changed answers: 43 signature helps of a two-argument `atan`
and one hover of `textureLoad` (body; not run).

#### Diagnostics

| Surface                  | Before                                                                                      | After                                                                                                                                                                                              | Cause             | PR    |
| ------------------------ | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ----- |
| diagnostic (both halves) | `g<T>(v: T) { return normalize(v); }`: `compile()` none, editor `TS2769`                    | both: `TS8003` `"T" has no constraint, so "normalize" does not take a value of it. Write a constraint that "normalize" takes.` In the editor it replaces `TS2769`/`TS2345` inside the refused call | dev 15, Rule 12.7 | #3223 |
| diagnostic               | `Math.fround()` arity: `Math.f32 expects 1 argument(s), got 0.`                             | `Math.fround expects 1 argument(s), got 0.` (`TS8019`)                                                                                                                                             | dev 21, Rule 9.4  | #2613 |
| diagnostic               | `Math.fround(true)`: `compile()` took it, editor `TS2345`                                   | both: `TS8003` `Math.fround takes a number.`                                                                                                                                                       | dev 21, Rule 9.4  | #2613 |
| diagnostic (editor)      | author's `interface vec3 { xy: f32 }` in a file with no `import`: `TS2717` on the interface | `TS2322` at the use of `v.xy` as a `vec2` (dev 29)                                                                                                                                                 | item 13 cost      | #2736 |

#### Rename

| Surface | Before                                                                                         | After                  | Cause     | PR    |
| ------- | ---------------------------------------------------------------------------------------------- | ---------------------- | --------- | ----- |
| rename  | on the name in `const { zy } = v`: wrote `const { other } = v`, which does not compile (#2736) | no edit                | item 13   | #2736 |
| rename  | at a use of a destructured pick: `const { zz } = v`                                            | `const { zy: qq } = v` | dev 28    | #3034 |
| rename  | local `v` of `const { v } = s` to `zz`: `const { zz } = s`                                     | `const { v: zz } = s`  | Rule 12.7 | #3034 |

## What it owes downstream

- **typeshade.github.io.** `src/lib/language-reference.ts` parses `SHADE_DTS` for each reference page: the Syntax frame and the Parameters and Return value sections. After the pin, those show the new parameter names where they showed `a0`, `a1`, `a2`, and the site can read the `@param`, `@returns` and `@see` tags (D7). It reads a `@param` with no hyphen after the name (D9, rule 6). The site's build should fail when a `@see` link to `typeshade.dev` has no page. The Playground registers `AMBIENT_LIB_FILE_TEXT` as a read-only Monaco model at a fixed uri, and passes that uri as `ambientLibUri`, so that F12 opens it (D10). The site carries the W3C notice where it serves the Playground's bundle, and on a reference page that shows a `@remarks` (D11, Licence). Monaco's TypeScript worker takes every model of the language `typescript` into its program, so the model is registered under another language id, or the built-in worker is off (Go to definition, item 11). Its hover, signature help and completion change with the pin. A page that shows a `@remarks` carries the licence's notice (D11, answer B of Question 3). `compiler-changes.md` records `0201`. Only `src/lib/language-reference.ts` and `src/components/pages/LanguageBuiltinsPage.astro` were read for this draft. The guide pages that quote a hover text (`a0`, `hovers as`) are not searched.
- **vscode-typeshade.** Read at `db3f417`. `packages/tsserver-plugin/src/decorate.ts` (about line 126) calls `createTypeshadeLanguageService` without `ambientLib` or `ambientLibUri`. Go to definition goes through the plugin only: `packages/vscode-typeshade/src/model.ts` is the preview panel's service. The work, in Go to definition items 7 to 10:
  - the build writes `AMBIENT_LIB_FILE_TEXT` of the bundled compiler beside the plugin as `lib.typeshade.d.ts`, and beside it the `tsconfig.json` of Go to definition item 1;
  - at start, the plugin reads the file and passes `ambientLib` and `ambientLibUri` only when the text equals `AMBIENT_LIB_FILE_TEXT`, and logs a mismatch;
  - the plugin creates its TypeShade service on the first request about a TypeShade file;
  - the third-party notice of the extension's package names the material of the WGSL specification with the W3C notice, because the bundle carries `AMBIENT_LIB_FILE_TEXT` and the generated descriptions (D11, Licence);
  - the web build (`packages/tsserver-plugin/src/web.ts`, `packages/vscode-typeshade/src/extension.web.ts`): candidate (b) of item 9, a read-only file system provider for a scheme of the extension, which serves the file and its `tsconfig.json` (measured in vscode-typeshade#72);
  - tests: F12 on a builtin opens the file, and the opened file has 0 diagnostics; a check of the hover's Markdown against the version of Visual Studio Code it tests; a search of its tests and of `plugins/typeshade/skills/typeshade/references/language.md` for `a0`, `a1` and TypeScript generic hover texts; the pin. `compiler-changes.md` records `0201`.
- **radiance, typenn, typecv, typeaudio.** No work is expected, since none of them reads a hover text or opens the ambient file. Not searched.
