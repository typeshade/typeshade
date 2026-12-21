---
id: '0201'
title: A hover and go to definition show one signature, its TSDoc and a reference link
status: draft
rules:
  - '12.7'
surface:
  - 49
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The reference pages (/reference/<kind>/<name>/) parse SHADE_DTS. After the pin, their Syntax and Parameters sections show the new parameter names (Question 2), and they can read the @param, @returns and @see tags that SHADE_DTS now carries. Every link that a declaration gives must have a page. The Playground passes ambientLibUri for a read-only model of typeshade/shade, so that go to definition opens it. Its hover, signature help and completion change with the pin. compiler-changes.md records 0201. Not searched beyond src/lib/language-reference.ts.
  - repo: vscode-typeshade
    what: packages/vscode-typeshade/src/model.ts and packages/tsserver-plugin/src/decorate.ts pass ambientLibUri for a copy of typeshade/shade (dist/shade.d.ts) that the build writes beside the adapter as lib.typeshade.d.ts, so that go to definition on a builtin opens its declaration. The extension owes a test of that, a check that the Markdown links open, a search for tests and skill references that quote a0, a1 or a TypeScript generic hover, and the pin. compiler-changes.md records 0201. Not searched beyond the two files.
---

<!-- doc-refs: skip-file — a proposal names the files and modules that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0201`, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Date and attribution          | Drafted 2026-12-21 UTC by a Claude agent (Opus 5.5) for the orchestrating session. Amendment 1, the same day, applied independent review 1. Amendment 2, the same day, applied the owner's new priority (TSDoc and go to definition) and recorded the owner's answers to Questions 1 and 2. The owner's question, priority and answers come from the conversation of the orchestrating session on that date. The sequencing decision is the orchestrating session's (Sequencing). The date records authorship. It records no approval.                                                                                                                                                                                                                                                                                                                                                                                                   |
| Applicability / Effectivity   | The language service: `src/language-service/hover.ts`, `src/language-service/hover/`, `src/language-service/signature.ts`, `src/language-service/completions.ts`, `src/language-service/navigation.ts`, `src/language-service/docs/` (with `ATTRIBUTE_TYPE_DOCS` of `src/language-service/docs.ts`), `src/language-service/ambient/` (`renderJSDoc`, `withTypeDocs`, `withGeneratedBuiltins`, `MATH_OBJECT_DTS`), `src/language-service/builtin-signatures.ts`. The text of `SHADE_DTS` and of the package file `dist/shade.d.ts` (export `typeshade/shade`). The builtin resolver `src/core/builtins/resolve.ts`. The specification module this change adds, `src/core/builtins/wgsl-spec.ts`, and its baker `scripts/bake-wgsl-names.ts`. `scripts/bake-coredef.ts` is read and not changed. `docs/language-design.md` Rule 12.7, surface §49, `docs/language-service-api.md`, `src/AGENTS.md`. No release version is assigned (OD-6). |
| Review baseline               | `origin/main` at `780f3bc`. Every "today" claim was read from that commit or measured on it on 2026-12-21, with Bun 1.4.4 and `typescript` 5.6.3, through `bothHalves` of `src/testing/both-halves.ts` and `createTypeshadeLanguageService`. Change 0198's implementation, pull request #2367, was a draft at head `741ec96` on that date. vscode-typeshade was read at `db3f417` by the orchestrating session. Independent review 1 read this proposal at `714dda7`. Amendment 1 is at `5ecccb8`.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Review and revision authority | Draft pull request [#2373](https://github.com/typeshade/typeshade/pull/2373). Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## What changes

A `"use typeshade"` file reads like a file that uses `lib.dom.d.ts`, in the hover and in go to definition (F12).

- The ambient library, `SHADE_DTS`, is the one source of the documentation of each builtin. It is the file `lib.typeshade.d.ts` that an editor opens, and the package file `dist/shade.d.ts`. Each declaration in it carries TSDoc: a summary, one `@param` for each parameter, `@returns`, `@see` links to the WGSL specification and to the TypeShade reference, and `@example` where a use is not obvious. Its parameter names and signatures are readable.
- F12 on a builtin function, a constructor, a GPU type, an attribute type, `Math` or a member of `Math` opens that declaration, in the shipped editor and in the Playground.
- A hover shows one signature with real parameter names. Under it come the compiler's facts and the TSDoc of the declaration: its summary, one entry for each parameter, the result and the links.

The change is in the editor and in the text of the ambient library. The compiler's diagnostics, its emit and the CPU oracle do not change. An author writes the same program before and after. The editor accepts and refuses the same programs before and after (Verification plan, item 3).

**The orchestrating session's reading of the owner's priority.** The owner said on 2026-12-21: "그래서 tsdoc 형태로 깔끔하게 작성되어있는지, f12 누르면 실제 명세 내부를 볼 수 있는지가 더 중요해요" (English: "So what matters more is whether it is written cleanly in TSDoc form, and whether pressing F12 shows the inside of the actual specification"). The orchestrating session reads this as follows, and this amendment follows that reading:

- `SHADE_DTS`, served as `lib.typeshade.d.ts` through `ambientLibUri` (change 0143) and shipped as `dist/shade.d.ts`, must read like `lib.dom.d.ts`.
- Each declaration carries clean TSDoc: a summary, `@param` for each parameter, `@returns`, `@see` to the WGSL specification's section and to the reference page, and `@example` where useful.
- Parameter names and signatures are readable.
- F12 on a builtin, a type, an attribute type or `Math` opens that declaration.
- The hover is the rendering of that TSDoc, with TypeShade's facts lines.

"The inside of the actual specification" is read as the declaration with its full TSDoc, with `@see` opening the WGSL specification's section. Question 3 asked whether to copy the specification's own text, and the owner chose not to (answer A).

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
8. **Go to definition finds nothing in the shipped editor.** `getDefinition` of `src/language-service/navigation.ts` drops a location in the ambient library unless the host sets `ambientLibUri` (change 0143). `docs/language-service-api.md` says so: "Unset, ambient locations are dropped." The orchestrating session read vscode-typeshade at `db3f417`. Its extension sets none: `packages/vscode-typeshade/src/model.ts` (about line 136) and `packages/tsserver-plugin/src/decorate.ts` (about line 126) call `createTypeshadeLanguageService` without it. Measured on the example program, 2026-12-21:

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
4. **Parameters.** For a function, one paragraph for each `@param`, in parameter order: ``*@param* `name` — text``.
5. **Result.** For a function that returns a value: `*@returns* — text`.
6. **Other tags.** Each other tag of the TSDoc, in the order written, as `*@tag* text`: `@typeParam`, `@example` and the author's own tags.
7. **References.** The `@see` tags, on one line, separated by a space, a middle dot (`·`) and a space. Each `@see {@link url | text}` gives the link `[text](url)`.

A section with no content is left out. Sections 4 to 7 use the Markdown that TypeScript's own hover uses for JSDoc tags in Visual Studio Code. So a TypeShade hover and a DOM hover look alike, and the hover shows what F12 shows.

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

The generator of `SHADE_DTS` writes these `@see` tags on each declaration of a builtin. The hover's references line renders them (section 7).

| Source of the name (Rule 2.1)                          | `@see` tags                                                                                                                                               |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) WGSL                                               | `@see {@link https://gpuweb.github.io/gpuweb/wgsl/#<anchor> \| WGSL specification}`, then `@see {@link <page> \| TypeShade reference}`                    |
| (b) ECMAScript (`Math`, a member of `Math`)            | `@see {@link https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math/<member> \| ECMAScript (MDN)}`, then the TypeShade reference |
| (c) A TypeShade extension of §9.3 (`random`, `TAU`, …) | the TypeShade reference only                                                                                                                              |

TypeScript 5.6.3 reads `{@link url | text}` in a `@see` tag as a link with its text. Measured 2026-12-21: `getQuickInfoAtPosition` gives the tag as a `link` part and a `linkText` part that holds the url and the text.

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

[WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#normalize-builtin) · [TypeShade reference](https://typeshade.dev/reference/functions/normalize/)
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

[WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#vec3-builtin) · [TypeShade reference](https://typeshade.dev/reference/functions/vec3/)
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

[WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#dot-builtin) · [TypeShade reference](https://typeshade.dev/reference/functions/dot/)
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

[ECMAScript (MDN)](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math) · [TypeShade reference](https://typeshade.dev/reference/math/)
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

[ECMAScript (MDN)](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math/sin) · [TypeShade reference](https://typeshade.dev/reference/math/sin/)
````

**`vec2` written as a type.** Before: `` `vec2` — A two-component vector of `f32`. ``. After:

````md
```ts
type vec2
```

A two-component vector of `f32`.

[WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#vector-types) · [TypeShade reference](https://typeshade.dev/reference/types/vec2/)
````

**`@fragment`.** Before: `` `@fragment` — Marks the pipeline's fragment-stage entry point, … ``. After:

````md
```ts
@fragment
```

Marks the pipeline's fragment-stage entry point, on the function declaration: `@fragment export function fs(…) { … }`. The entry takes the function's name.

[WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#fragment-attr) · [TypeShade reference](https://typeshade.dev/reference/attributes/fragment/)
````

**`"position"` in `builtin<"position">`.** Before: `` `position` — The vertex's clip-space position … ``. After: the signature `(builtin value) "position": vec4`, the same sentence, and the links `#position-builtin-value` and `https://typeshade.dev/reference/builtin-values/position/`.

**`TAU`.** After: `const TAU: f32`, the sentence of `CONSTANT_DOCS.TAU`, and the link `https://typeshade.dev/reference/constants/TAU/` only. `TAU` is a TypeShade extension (Rule 2.1 (c)), so it has no link to a specification.

**`n`, a local.** Before: `const n: vec3<f32>`. After (answer A of Question 1): `const n: vec3`.

### The declaration file, before and after

This is what F12 opens. Each "Before" is the text of `SHADE_DTS` at `780f3bc`, with its line number, counted from 1. Each "After" is the proposed text, with the owner's answers to Questions 1 and 2. The prose of each tag is this proposal's proposed text, as for the hovers. Long summaries are cut with `…` here only.

These rules make a declaration readable (D9):

1. Each parameter has its name of Question 2. No `a0`, `a1`, ….
2. A type parameter is named for its parameter (`X`, `Low`, `High`) or for its role (`V` for a vector, `T` for a component type). No `P0`, `P1`, ….
3. No redundant parentheses: `t: f32`, not `a2: (f32)`.
4. A type longer than one line is written over several lines, as Prettier formats a `.d.ts` file at 100 columns.
5. Each declaration has its TSDoc block directly above it, in this order: the summary, an empty line, `@typeParam`, `@param`, `@returns`, `@example`, `@see`.
6. A declaration keeps every type that TypeScript needs to check a call as the compiler does: `number` where a literal must be accepted, a type parameter, and the helper types `ScalarOf`, `VecFor2`, `VecFor3`, `VecFor4`, `Numeric` and `Vec64Any`. Each helper type gets a TSDoc block that names the TypeShade types it stands for. The change adds no helper type name.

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
 * @param v - The vector to scale to length 1. WGSL names it `e`.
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
 * @param x - The value to clamp.
 * @param low - The lower bound, of the type of `x`.
 * @param high - The upper bound, of the type of `x`. The result is undefined when `low` is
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
 * @param a - The value at `t = 0`. WGSL names it `e1`.
 * @param b - The value at `t = 1`, of the type of `a`. WGSL names it `e2`.
 * @param t - The blend factor, one scalar for every component. WGSL names it `e3`.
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
 * @typeParam T - The component type: `f32` (the default), `i32`, `u32`, `f64` or `bool`.
 * @param xy - The first two components. WGSL names it `v1`.
 * @param z - The third component, a scalar of the component type. WGSL names it `e1`.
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
 * @param texture - The texture to read.
 * @param sampler - The sampler that filters and addresses the texture.
 * @param coords - The texture coordinates, from 0 to 1 on each axis.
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
 * @typeParam T - The type of the atomic: `u32` or `i32`.
 * @param location - The atomic to change: an element or a field of a `storage` or `workgroup`
 * binding. Write it without `&`. WGSL names it `atomic_ptr`.
 * @param value - The value to add. WGSL names it `v`.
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

**The attribute type `location`** (line 8513). Before, one line of 330 characters:

```ts
type location<I extends number, T, O extends { readonly invariant?: boolean; readonly interpolate?: 'perspective' | 'linear' | 'flat' | readonly [type: 'perspective' | 'linear' | 'flat', sampling: 'center' | 'centroid' | 'sample' | 'first' | 'either']; readonly blend_src?: 0 | 1 } = {}> = T
```

After:

````ts
/**
 * A shader IO location of type `T`, at the number `I`. An input or output that writes none
 * takes its location from the compiler.
 *
 * @typeParam I - The location number, a literal: `0`, `1`, ….
 * @typeParam T - The type of the input or output.
 * @typeParam O - The options, each optional: `invariant`, `interpolate`, `blend_src`.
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
   * @param x - An angle in radians.
   * @returns The sine of `x`, of the type of `x`.
   * @see {@link https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math/sin | ECMAScript (MDN)}
   * @see {@link https://typeshade.dev/reference/math/sin/ | TypeShade reference}
   */
  sin(x: number): number
```

`x` stays `number`: a `Math` member takes ECMAScript's types, and the compiler gives the call its type (Rule 12.7, OD-7). `declare const Math: MathObject` (line 8484) gets the TSDoc of the `Math` hover in "Before and after".

#### The cost: the size of the declaration file

TypeScript shows the TSDoc of the resolved overload only. So each overload carries its full block, and the file grows with each overload. Measured and estimated on 2026-12-21, at `780f3bc`:

| Quantity                                                    | Value                                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `SHADE_DTS` today, measured                                 | 335,933 characters, 8,859 lines; 43,447 bytes after gzip level 9                                                          |
| JSDoc today, measured                                       | 188,088 characters (56 %)                                                                                                 |
| Declarations, measured                                      | 711 one-line `declare function` lines of 192 names, with 1,178 parameters; 59 members of `MathObject`, with 78 parameters |
| Overloads of one name, measured, largest                    | `max` and `min` 18, `vec4` 16, `vec4f` 14, `vec3`, `mat2x2` and `transpose` 12                                            |
| After, estimate: tags merged into the existing blocks       | about 603,800 characters (+80 %), about 12,400 lines (+3,566)                                                             |
| After, simulation: a separate block before each declaration | 633,606 characters (+89 %), 13,965 lines; 58,440 bytes after gzip (+34.5 %)                                               |

The estimate counts one `@param` of about 45 characters of text for each parameter, one `@returns` and two `@see` lines for each declaration. The simulation wrote such tags with text that varies by name. Neither counts `@typeParam` or `@example`. The implementation measures the real text.

- No bundle budget covers the language service. `scripts/bundle-budget.json` lists `typeshade/runtime`, `typeshade/emit`, `typeshade/fuse`, `typeshade/algorithms` and `typeshade/random` (read 2026-12-21). So the growth stops no check.
- The growth reaches the extension's package, the Playground's download and the time TypeScript takes to parse the library. The parse time is not measured. The implementation measures the start of the language service before and after.
- **Cost accepted.** The owner's priority of 2026-12-21 is accepted at this cost. It is recorded here and not hidden (`CLAUDE.md`, The owner's decisions).

**Merging overloads of one form.** The implementation may merge the declarations that serve one form into fewer declarations, to cut the repetition. For example, `mix` has six hand-written declarations for `vec2`, `vec3`, `vec4` and their `f64` twins. A merge is allowed only where every verdict of the editor stays the same: the rows of `src/language-service/ambient-parity.test.ts`, `src/language-service/ambient-same-or-scalar-parity.test.ts` and `src/language-service/ambient-parity-math-object.test.ts`, and the witnesses of `src/core/spec-conformance/coredef-overloads.test.ts`. Each merge lists the declarations before and after in its pull request. A merge that changes one verdict is not made.

### Go to definition (F12)

**Requirement.** In the shipped editor (the extension and the tsserver plugin of vscode-typeshade) and in the Playground, F12 on each of these opens its declaration in `lib.typeshade.d.ts`, with its full TSDoc: a builtin function, a constructor, a GPU type, an attribute type, a decorator, a built-in value's type, a language constant, `Math` and each member of `Math`. At a type position, F12 lands on the type's declaration only. At a call, it lands on the function's declarations.

**Design.**

1. The interface of the service does not change. The host option `ambientLibUri` of change 0143 already reports an ambient location at a file that the host wrote. `docs/language-service-api.md` ("The ambient file, for either adapter") already tells an adapter to write that file from the same build as the service.
2. The file is the package file `dist/shade.d.ts`, the export `typeshade/shade`. `scripts/publish-manifest.test.ts` (D5) holds it equal to `SHADE_DTS`, byte for byte. So the ranges that the service reports read the same text.
3. Each host copies that file from the pinned package, at its own build, beside its adapter, as `lib.typeshade.d.ts`, and passes its uri as `ambientLibUri`:
   - the extension: `packages/vscode-typeshade/src/model.ts`;
   - the tsserver plugin: `packages/tsserver-plugin/src/decorate.ts`;
   - the Playground: a read-only Monaco model at a fixed uri.
4. `getDefinition` of `src/language-service/navigation.ts` filters by the position. At a type position it keeps the declarations of a type (an interface or a type alias). At a value position it keeps the others. Measured today with `ambientLibUri` set: `vec2` in a type gives 11 locations, `location<` gives 2. After: 1 each.
5. `docs/language-service-api.md` drops its stale words "§9: not yet a shipped `shade.d.ts` file" and names `typeshade/shade` as the file to copy.

**Why this design.** It uses one mechanism for every host, it adds no export and no host option, and the file that F12 opens is the file that the package ships. These were considered and not chosen:

- **Default `ambientLibUri` to `AMBIENT_LIB_URI` (`typeshade:shade.d.ts`) in the service.** Not chosen. Visual Studio Code cannot open a `typeshade:` uri without a content provider, and tsserver opens files by path only. A location that the editor cannot open is worse than no location.
- **A content provider in the extension for a virtual uri.** Not chosen. It serves the extension and not the tsserver plugin, so it is a second mechanism.
- **The service writes the file.** Not chosen. The service does no file I/O. It runs in the browser for the Playground.

The extension and the Playground are downstream repositories. The work there is named under "What it owes downstream". This repository's part is items 4 and 5, and the test of Verification plan item 9.

### Signature help and completion use the same text

One module builds the sections of a name once. The hover, the signature help and the completion read it. No caller formats a signature of its own. The documentation in each comes from the TSDoc of the declaration (D7).

- **Signature help** lists one signature for each form, in the order of the forms. The label of each is its signature line with no `function` keyword. The active signature is the selected form, instantiated with the call's types (Resolution). Each other form is instantiated with the first admitted type of each type parameter. The documentation of a signature is the summary, a line that names the admitted types, the result and the references line. An example of that line: "`T` is `f32`, `i32` or `u32`." The documentation of a parameter is its `@param` text for that form.
- **Completion** gives `detail` and `documentation` for a builtin function, a constructor, a `Math` member, a GPU type, an attribute and a built-in value's id. `detail` is the signature line that the hover gives away from a call. `documentation` is sections 3 to 7 of that hover. The attribute and the built-in value keep their snippets and their labels.
- The text of a section is the same string in the three places. A test holds that (Verification plan).

### Rule 12.7, proposed text

This sentence is added to Rule 12.7 of `docs/language-design.md`, after the sentence on an expression's type. It writes the owner's answers to Questions 1 and 2 (2026-12-21):

> A hover, a signature in signature help and a completion item's detail show one text for one name: its signature, the compiler's facts, its documentation, its parameters and its references (`docs/language-service-api.md`). The documentation of a builtin is the TSDoc of its declaration in the ambient library, and go to definition opens that declaration. At a call that the compiler lowered, the signature is the form of the builtin that the argument types the compiler gave select. A builtin function's parameters carry the names of `core.def` where it gives one, and otherwise the names of TypeShade's documentation table, which also names the specification's name. A type in that text is spelled by the name the ambient library declares for it: `vec3`, `vec3i`, `mat4x4`, `vec3f64`.

## Why

The owner asked on 2026-12-21 why a hover in a `"use typeshade"` file is not clean like a hover on a well-known DOM element: "호버 했을 때 설명이 잘 알려진 dom element 처럼 깔끔하게 안뜨는데 이유가 뭐예요?". After the causes were shown, the owner said: "저는 진짜 제대로 하고싶은데" (English: "I want to do this truly properly"). Later the same day the owner set the priority: "그래서 tsdoc 형태로 깔끔하게 작성되어있는지, f12 누르면 실제 명세 내부를 볼 수 있는지가 더 중요해요" (English: "So what matters more is whether it is written cleanly in TSDoc form, and whether pressing F12 shows the inside of the actual specification").

A hover is where an author reads the language, and F12 is where the author reads its definition. The ambient library is TypeScript's emulation of WGSL, and today both show the emulation. The author sees `a0`, `<f32, 0, 1>` and `number`, a one-sentence comment, and in the shipped editor no definition at all. A DOM hover shows names a reader can understand, a sentence for each parameter and the page that defines the name, and F12 opens `lib.dom.d.ts` with the same text. Each defect above is one reason the two differ.

### Decisions this proposal makes

Each decision names what it rests on. The owner answered Questions 1, 2 and 3 on 2026-12-21.

- **D1. One format.** Every kind of name has the seven sections, in one order. Reason: the two paths of `getHover` give two formats for one feature (defect 4).
- **D2. A selected form at a call, and a count away from it.** The hover selects the form from the compiler's argument types (Resolution). Reason: Rule 12.7 says the type in the editor is the compiler's. Away from a call, the hover shows the first form and `(+N overloads)`, as TypeScript and `lib.dom.d.ts` do. Signature help lists the forms.
- **D3. One specification module.** `scripts/bake-wgsl-names.ts` writes the fixture `wgsl-names.json` and a module that ships, `src/core/builtins/wgsl-spec.ts`, in one run from one checkout of the specification.
  - The module holds the specification commit and the section id of each documented name of source (a). The generator of `SHADE_DTS` reads it to write each `@see` tag.
  - It is generated and never edited by hand.
  - Reason: the fixture is left out of the package (`"!**/spec-conformance/fixtures"` in `package.json`), and `SHADE_DTS` is built when its module loads. The specification's ids follow no one pattern (`#clamp`, `#normalize-builtin`, `#atomic-add`, `#texturesample`), so an anchor cannot be computed.
  - Today the baker records one section id for each list of the fixture. It must also read the id of each name's own section, for functions, attributes, built-in values and the type sections.
  - `scripts/bake-coredef.ts` does not change. `COREDEF` keeps its one provenance (`source`, `sha256`). The 13 `fn` names of `COREDEF` that the specification does not declare are not `SUPPORTED`: `addSat`, `getResource`, `hasResource`, `inputAttachmentLoad`, `mulSat`, `print` and seven `subgroupMatrix*` names (measured 2026-12-21).
- **D4. Parameter names come from one place.** The owner chose answer B of Question 2. A parameter takes the name of its `core.def` row where the row gives one, and otherwise the name of the form table (D5). `NAMED` and the `a${i}` fallback of `builtin-signatures.ts` are deleted. The hand-written declarations of `src/language-service/ambient/` take their names from the same place as the generated ones, through one function of `src/core/builtins/`. A `Math` member keeps ECMAScript's names (`x`, `y`), since Rule 2.1 (b) takes the member from ECMAScript. A §9.3 extension keeps the names its declaration writes.
- **D5. The parameter documentation is keyed by form.** A new table of `src/language-service/docs/` holds one entry for each form.
  - The key of a form is its `COREDEF` `signature` when the form is a `COREDEF` row. Otherwise the key is the ambient declaration's parameter list, `name(type, …)`.
  - An entry holds a text for each parameter, by its index, and a text for the result. It holds the name of each parameter that `core.def` leaves `pN`. It may hold a summary of its own, where one sentence of the name does not fit every form, and an `@example`.
  - Reason: one name of the specification means different things in different forms. In `vec3(e1, e2, e3)` and `vec3(e1, v1)`, `e1` is the first component. In `vec3(v1, e1)` it is the third. `e` is the scalar of a splat in one form and the source vector of a conversion in another. A table keyed by name could not tell them apart.
  - The table is not exported. Each summary sentence of the tables is edited to name an argument by its parameter name. The table is split by family into files of 400 lines or fewer (`CLAUDE.md`, File size).
- **D6. One source for the hover, signature help, completion, F12 and the site.** Reason: TypeScript's quick info feeds signature help and completion today, so three texts drift. The site parses `SHADE_DTS` too.
- **D7. The declaration file is the one source of documentation.** This reverses D7 of amendment 1 ("the renderer reads the tables, and `SHADE_DTS` gains no tags").
  - The tables (`FUNCTION_DOCS`, `MATH_MEMBER_DOCS`, `TYPE_DOCS`, `ATTRIBUTE_DOCS`, `ATTRIBUTE_TYPE_DOCS`, `BUILTIN_DOCS`, `CONSTANT_DOCS` and the form table of D5) stay the authored source. The generators that write JSDoc into `SHADE_DTS` today (`renderJSDoc`, `withTypeDocs`, `withGeneratedBuiltins`, and `MATH_OBJECT_DTS` of `src/language-service/ambient/math-object.ts`) write the full TSDoc of each declaration from them.
  - Each overload carries its full block, because TypeScript shows the TSDoc of the overload it resolved.
  - The generator records, for each form, the declarations it wrote for it. The hover reads the TSDoc of the first declaration of the selected form, through the Checker (`getDocumentationComment`, `getJsDocTags`). A declaration that serves several forms of the emulation carries one form's text, and a test holds that the texts of the declarations of one form are equal.
  - Reason: the owner's priority (Why). F12 then shows the text the hover shows, and the site reads the same tags.
  - Cost: the file grows by about 80 % to 89 % (The cost: the size of the declaration file). The owner's priority accepts the cost, and this record shows it.
- **D8. The owner of a `Math` member reads `Math`.** The hover writes `(method) Math.sin`, not `MathObject.sin`. `Math` is the name the author writes. `MathObject` stays the type of `Math` (`const Math: MathObject`), since the change renames no declaration.
- **D9. The declaration file is readable.** The rules of "The declaration file, before and after" hold for every declaration. The editor's verdicts do not change: a declaration is renamed and documented, and a type in it changes only where a test of the parity rows holds the verdicts (Verification plan, item 3). Reason: F12 opens this file, so its text is what the author reads.
- **D10. F12 works in the shipped editor.** The design of "Go to definition (F12)". Reason: defect 8 and the owner's priority.
- **D11. The declarations link the specification and do not copy it.** Each TSDoc block is TypeShade's own text, and `@see` opens the section of the specification. The owner chose this in answer A of Question 3.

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
   - Action: a parameter takes the name of its `core.def` row where the row gives one (`texture`, `sampler`, `coords`, `xy`, `z`, `value`). Where the row gives `pN`, it takes a descriptive name from the form table (D5): the name that the summary already uses where it uses one. The `@param` text names the specification's name when it differs. The atomics keep `location` and `value`, which `NAMED` gives today.
   - Declaration lines: `declare function mix<V extends vec2 | vec3 | vec4>(a: V, b: V, t: f32): V` and `declare function atomicAdd<T extends u32 | i32>(location: atomic<T>, value: T): T`.
   - Hover: `function mix(a: vec3, b: vec3, t: f32): vec3`, with the paragraph ``*@param* `t` — The blend factor, one scalar for every component. WGSL names it `e3`.`` And `function atomicAdd(location: atomic<u32>, value: u32): u32`.
   - Reason: the names say what each argument is. `atomicAdd(bins[i], 1)` passes no pointer (surface §49), so `atomic_ptr` would describe something the author does not write. The summaries already use `a`, `b`, `t`, `x`, `low` and `high`. The declarations of `textureSample`, `vec3(xy, z)` and the atomics already use names of `core.def` or close to them.
   - Risk: the specification that `@see` opens uses other names. The `@param` text names them, so a reader can connect the two. The form table is a second source of names for the rows where `core.def` gives none.
   - Undo: a later change of the form table.
2. **Not chosen: A. The specification's names everywhere.**
   - Action: every parameter of a builtin takes the name of the specification's declaration. `src/core/builtins/wgsl-spec.ts` would also hold the parameter names, and each `SUPPORTED` row would be matched to one declaration of the specification by its name, its number of parameters and the shape of each parameter type.
   - Declaration lines: `declare function mix<V extends vec2 | vec3 | vec4>(e1: V, e2: V, e3: f32): V` and `declare function atomicAdd<T extends u32 | i32>(atomic_ptr: atomic<T>, v: T): T`.
   - Reason: one source for every name, and the link lands on the same names.
   - Risk: several declarations read worse than today. `textureSample(texture, sampler, coords)` becomes `textureSample(t, s, coords)`. `atomicAdd(location, value)` becomes `atomicAdd(atomic_ptr, v)`, though the author passes no pointer. `mix` becomes `e1`, `e2`, `e3`, though its summary says `a`, `b`, `t`. `dot` becomes `e1`, `e2`. `vec3(xy, z)` becomes `vec3(v1, e1)`, though `core.def` names that row `xy` and `z`. `e1` means a different component in different forms of `vec3` (D5).
   - Undo: a later change of the source of names.

Neither answer changes what a program means.

### Question 3, for the owner: whether a declaration copies the specification's text

The owner asked to see "the inside of the actual specification" with F12. This proposal reads that as the declaration with its full TSDoc and a `@see` link to the specification's section (D11). The copy of the specification's own text is the other reading. It is offered here as an option, not decided.

Fact: the `LICENSE.md` of the `gpuweb/gpuweb` repository says "All documents in this Repository are licensed by contributors under the W3C Software and Document license" (read on its `main` branch, 2026-12-21; not read at `358eebc`). That licence permits a copy with its notice.

1. **Recommended: A. Link only.**
   - Action: each TSDoc block is TypeShade's own text. `@see` opens the section of the specification.
   - Reason: TypeShade's meaning differs from WGSL's in places that the text must state: the CPU oracle (NaN for the zero vector of `normalize`), the `f64` emulation, the GLSL lowering, and the type of a literal (OD-7). The specification's prose uses words an author does not write: pointers (`&`), `AbstractFloat`, `ptr<AS, atomic<T>, read_write>`. A block that holds both texts states two meanings.
   - Risk: a reader follows the link for the normative WGSL text. That needs a network connection.
   - Undo: a later change adds the text.
2. **B. Copy the specification's description of each builtin into its TSDoc, under the licence's notice.**
   - Action: the baker extracts the description from the specification at the pinned commit. The generator writes it in a `@remarks` block after TypeShade's summary. The notice goes at the head of `dist/shade.d.ts`.
   - Reason: the specification's text inside F12, with no network.
   - Risk: two meanings in one block where TypeShade differs. The file grows more, by an amount not measured. Every copy of the file (the package, the extension, the Playground) carries the notice.
   - Undo: a later change removes the blocks.

Answered on 2026-12-21. The orchestrating session asked: "Q3을 추천안 A(설명과 링크만)로 진행할까요?" The owner answered: "추천대로". The proposal follows A. B is not chosen. Before the answer, the record read: until the owner answers, the proposal follows A. A copies nothing, so it reverses no entry and changes nothing that B would need.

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
- **OD-20 (pending, pull request #2375).** The orchestrating session records the owner's priority of 2026-12-21 as an entry of `docs/owner-decisions.md`, in its own pull request. This record cites it by that number once it merges.
- **OD-1.** A `"use typeshade"` file is read by TypeShade's own compiler and language service. What TypeScript's quick info prints for the emulation is not a criterion. The hover shows the language.
- **OD-3.** The change adds no construct and no name. It removes what the author had to decode (`a0`, `<f32, 0, 1>`, `number`). Hiding the emulation is the compiler's work.
- **OD-4 and OD-14.** This record shows each before and after. Questions 1 and 2 went to the owner before the implementation, and the owner answered them. Question 3 went to the owner too, and the owner answered it. The other decisions follow from Rule 12.7, the owner's priority and the operating rules of `CLAUDE.md`, and the agent reports them after the merge.
- **OD-6.** Nothing is released. A hover text and the declaration file change with no warning release.
- **OD-7.** At a call of literals, and in the fallback for an unlowered call, the hover shows `f32`, the compiler's type where no use decides.
- **OD-14, change 4.** The owner's answers to Questions 1 and 2 cover the merge of this proposal once the reviews and the required checks pass.
- **OD-17.** The orchestrating agent merges the implementation when its checks are green.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no diagnostic code and no surface form. It adds one sentence to Rule 12.7, which states what the editor shows. The compiler's output does not change.

## What it touches

- **Rule 12.7** (`docs/language-design.md`): the sentence of "Rule 12.7, proposed text". Its "Enforced by" list gains the tests below. `bun run reqs:sync` and `python scripts/doorstop-check.py -C` run after the edit.
- **Surface §49** (`docs/use-typeshade-surface.md`): the sentence that quotes the hover of `atan2(a, b)` on two `f32` values. Its quoted text already differs from today's output: measured, the hover is `function atan2<f32, f32>(a0: f32, a1: f32): f32 (+2 overloads)`. The new sentence quotes the measured hover of the implementation, not a text written by hand. The declaration it quotes keeps its type parameters, with the new names.
- **Not a criterion, changed in the same pull requests:** `docs/language-service-api.md` (the `getHover` and `getDefinition` rows, the paragraphs on the documentation and on spelling, the false sentence of defect 7, the stale words on `shade.d.ts` in the comment of `ambientLib`, and "The ambient file, for either adapter", which names `typeshade/shade`); `src/AGENTS.md` where it describes hover and the ambient library.
- **Exports:** none. `TypeshadeHover`, `TypeshadeCompletionItem`, `TypeshadeSignatureHelp` and the host options keep their shapes. `ambientLibUri` exists (change 0143). `FUNCTION_DOCS` and the other tables keep their type. The form table is not exported. `SHADE_DTS` stays a string, and the export `typeshade/shade` stays its file. Their text changes: the parameter names, the TSDoc and the layout.
- **Names:** none. `src/__api__/author-names.md` does not change. A type parameter, a parameter and a helper type are not author-facing names (§2.1), and no helper type is added.
- **Codes and examples:** none.

### Implementation, in this order

1. Build the one model of a name and its renderer under `src/language-service/hover/`, on TypeScript 5.6, with the constraints of Sequencing (D1, D2, D6). `hover.ts` is at 367 lines, so the new code goes into files of its own. The renderer reads the TSDoc of the declaration (D7). Move signature help and the completion's `detail` and `documentation` onto it. Add the function of `src/core/builtins/resolve.ts` that returns the row and its binding. Add the filter of `getDefinition` (D10).
2. Extend `scripts/bake-wgsl-names.ts` to write `src/core/builtins/wgsl-spec.ts` (D3). Apply answer B of Question 2 (D4): delete `NAMED`, and give the declarations their names and type parameter names (D9).
3. Change the generators of `SHADE_DTS` to write the full TSDoc of each declaration and the layout of D9, from the tables (D7). Give the helper types their TSDoc. Measure the size, and record it in the pull request.
4. Write the form table: the parameter and result texts for each form of 190 functions and 41 `Math` members (D5). Edit each summary to name its parameters. One pull request for each family of the site's `LANGUAGE_FAMILIES` is the expected split.
5. Apply answer A of Question 1 in `spellShaderType`.
6. Edit Rule 12.7, surface §49 and `docs/language-service-api.md`.
7. Merge overloads of one form, where the parity tests allow it (The cost: the size of the declaration file). Optional.

### Draft impact estimate

- **Known.** 89 test files read a hover. The texts that change by format are in `src/language-service/docs-shared.test.ts`, `hover-linked-names.test.ts`, `hover-spelling.test.ts`, `navigation.test.ts`, `ambient-parity-math-object.test.ts`, `ambient-matrix-math-forms.test.ts`, `signature.test.ts`, `builtin-signatures.test.ts` and `builtin-signatures-invariants.test.ts`.
- **Estimate.** Under answer A of Question 1, the hover texts with `vecN<f32>`, `matNxM<f32>` or `vecN<f64>` change too. A search at `780f3bc` found candidates in 26 files. The largest are `src/compiler/ts/lower/return-location.test.ts`, `src/compiler/ts/function-shadowing.test.ts` and `src/compiler/ts/lower/expression-call/args.test.ts`. The search also counts lines that are not hover texts. Each pull request lists every changed text with its cause and bakes none blindly.
- **Known.** The documentation work is one entry for each form of 190 functions and 41 `Math` members, and 231 summaries to read for parameter names. The number of forms is not counted yet. The table under Forms gives the counts of some names.
- **Cost recorded (D7).** `SHADE_DTS` grows from 335,933 characters to about 603,800 to 633,600 (+80 % to +89 %), and from 43,447 bytes to about 58,400 bytes after gzip (+34.5 %, simulation). No bundle budget covers it. The owner's priority accepts the cost.
- **Cost recorded (Forms).** Signature help of `vec4` lists 10 forms, and each instantiates its type parameters with the first admitted type. The other admitted types are named in a line of the signature's documentation, not in the label.
- **Cost recorded (D9).** F12 shows `number` where a literal must check, and the hover shows the compiler's `f32`. Rule 12.7 records that exception, and each such `@param` names the TypeShade type.
- **Estimate.** Six to eight pull requests: the renderer and the filter, the specification module and the names, the generators of the TSDoc, the spelling, and the documentation in two to four batches. The cost of each session is unknown. The basis for a range is `CLAUDE.md` (Sessions and the usage budget): a session of one task cost 0.4 to 13 US dollars, and a long session 47 to 93. The documentation batches are the largest part.
- **Dependency.** Change 0198 ports the renderer and the filter (Sequencing). The record of change 0198 owes an amendment. vscode-typeshade and the site owe the copy of the ambient file (What it owes downstream).
- **Decisions before acceptance.** Questions 1, 2 and 3 are answered (2026-12-21): A, B and A.

### Verification plan

These are required evidence for the implementation. None has run.

1. **Both halves (Rule 12.7, `CLAUDE.md` "A test reads both halves").** A new test file, `src/language-service/hover-format.test.ts`, reads the example program of this record with `bothTake`. So `compile()` and the editor take it with no diagnostic. It then asserts each hover text of "Before and after" exactly.
2. **The selected form is the compiler's.** For each `SUPPORTED` row's witness of `src/core/spec-conformance/coredef-overloads.test.ts`, a test hovers the callee. It asserts that the line is that row's form, with the row's parameter names. It asserts that each parameter type and the result type are `spellShaderType` of the types that `CompileTsSourceResult.expressions` records for the arguments and the call. A second test covers each fallback of Resolution with one example.
3. **The editor's verdicts do not change (Rule 12.7).** `src/language-service/ambient-parity.test.ts`, `src/language-service/ambient-same-or-scalar-parity.test.ts`, `src/language-service/ambient-parity-math-object.test.ts` and `src/core/spec-conformance/coredef-overloads.test.ts` pass with no change of an expected verdict, in each pull request that changes a declaration. A pull request that changes an expected verdict there is out of this proposal's scope.
4. **No emulation shows in the hover.** For every key of `FUNCTION_DOCS` and `MATH_MEMBER_DOCS`, at a call and away from one, the signature line holds none of these: `number`, a literal type, `Numeric`, `Vec64Any`, `VecFor3`, `ScalarOf`, `ReadView`, or a match of `/\ba\d+\b/`. The line holds no `<…>` after the function's name, except a type argument that the author wrote in the call and the type parameters of a type-generator call (`storage<…>()`, `bitcast<…>`, `vec3<u32>(…)`).
5. **One text in three places.** For every key of `FUNCTION_DOCS`, the hover's signature line at a call equals the active signature's label of signature help at the same call, with `function ` before it. The completion item's `detail` equals the hover's signature line away from a call. Its `documentation` equals sections 3 to 7 of that hover.
6. **The parameters, by form.** For every form of every documented function and `Math` member, the form table has exactly one entry, and no entry belongs to no form. The `@param` entries of a hover are the selected form's parameters, in order. A name in the table equals the `core.def` name of the row where the row gives one. A `SUPPORTED` row whose parameter keeps a `pN` name fails `builtin-signatures-invariants.test.ts`. The declarations of one form carry equal TSDoc.
7. **The specification module.** A unit test holds the `specCommit` of `src/core/builtins/wgsl-spec.ts` equal to the `specCommit` of `wgsl-names.json`. It holds each anchor's name to a name of the fixture's lists. Every documented name of source (a) has an anchor. Every page link is `https://typeshade.dev/reference/<kind>/<name>/` for a key of the table of `<kind>`, or the index `https://typeshade.dev/reference/math/`.
8. **The declaration file is complete and readable.** An extension of `src/language-service/docs.test.ts` parses `SHADE_DTS` with TypeScript's parser. Every `declare function`, every member of `MathObject`, every type of `TYPE_DOCS` and every attribute type has a TSDoc block with a summary, one `@param` for each parameter with the parameter's name, `@returns` for a function that returns a value, and at least one `@see` with a link. No parameter is named `a` and a digit, and no type parameter is named `P` and a digit. No line of a declaration's signature is longer than 100 columns.
9. **F12 lands on the TSDoc.** A new test file, `src/language-service/ambient-definition.test.ts`, creates the service with `ambientLibUri` set. It calls `getDefinition` at `normalize(` of a call, at `vec3` written as a type, at `location<` written as a type, and at `Math.sin`. It asserts exactly one location for each, in the ambient file. It reads the declaration at that location with TypeScript's JSDoc functions, and asserts a summary, one `@param` for each parameter, and a `@see`.
10. **The author's tags.** A user function with `@param`, `@returns` and `@see` shows each, as in "Before and after".
11. **The gates.** The gates of `AGENTS.md#tests` that the change reaches, `scripts/publish-manifest.test.ts` (D5, `dist/shade.d.ts` equals `SHADE_DTS`), `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C` and `bun scripts/changes.ts --base origin/main`.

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

**Amendment 2.** 2026-12-21. It applied the owner's priority (D7 reversed; D9, D10 and D11 added; the declaration file before and after; F12; Question 3) and recorded the owner's answers to Questions 1 and 2. The amended text has had no second review.

### Approval and plan record

This record does not yet apply in full.

- **Recorded.** The owner answered Questions 1 and 2 on 2026-12-21: A and B. The orchestrating session's question and the owner's words are under Question 1.
- **Recorded.** Under OD-14, change 4, the owner's answers cover the merge of this proposal once the reviews and the required checks pass. No separate "merge" is needed.
- **Open.** A second independent review of the amended text. The answer to Question 3, if the orchestrating session puts it to the owner. The merge reference of #2373, the revision accepted and the final front matter. The status stays `draft` until the orchestrating session changes it after the second review.

### Configuration and validation record

This record does not yet apply. Delivery will require these records for each implementing pull request: the accepted revision of this proposal, the commits with `Change: 0201`, and the configuration (the commit of `main`, the Bun and TypeScript versions, the specification commit of the bake). It will also require the result of each check of the verification plan with its date, the size of `SHADE_DTS` before and after, and the list of changed hover, signature help, completion and declaration texts with their causes.

### Deviations

None recorded. The proposal is a draft.

## What it owes downstream

- **typeshade.github.io.** `src/lib/language-reference.ts` parses `SHADE_DTS` for each reference page: the Syntax frame and the Parameters and Return value sections. After the pin, those show the new parameter names where they showed `a0`, `a1`, `a2`, and the site can read the `@param`, `@returns` and `@see` tags (D7). The site's build should fail when a `@see` link to `typeshade.dev` has no page. The Playground registers a read-only Monaco model of `typeshade/shade` and passes its uri as `ambientLibUri`, so that F12 opens it (D10). Its hover, signature help and completion change with the pin. `compiler-changes.md` records `0201`. Only `src/lib/language-reference.ts` and `src/components/pages/LanguageBuiltinsPage.astro` were read for this draft. The guide pages that quote a hover text (`a0`, `hovers as`) are not searched.
- **vscode-typeshade.** `packages/vscode-typeshade/src/model.ts` (about line 136) and `packages/tsserver-plugin/src/decorate.ts` (about line 126) call `createTypeshadeLanguageService` without `ambientLibUri` at `db3f417` (read by the orchestrating session). Each build copies `typeshade/shade` (`dist/shade.d.ts`) of the pinned package beside its adapter as `lib.typeshade.d.ts`, and passes its uri as `ambientLibUri` (D10). The extension owes a test that F12 on a builtin opens that file, a check that the Markdown links of the references line open, a search of its tests and of `plugins/typeshade/skills/typeshade/references/language.md` for `a0`, `a1` and TypeScript generic hover texts, and the pin. `compiler-changes.md` records `0201`. Not searched beyond the two files.
- **radiance, typenn, typecv, typeaudio.** No work is expected, since none of them reads a hover text or opens the ambient file. Not searched.
