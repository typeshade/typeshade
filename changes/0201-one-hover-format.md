---
id: '0201'
title: A hover shows one signature, its documentation, its parameters and a reference link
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
    what: The reference pages (/reference/<kind>/<name>/) parse SHADE_DTS, so their Syntax and Parameters sections show the new parameter names (Question 2). Every link that a hover gives must have a page. The Playground's hover, signature help and completion change with the pin. compiler-changes.md records 0201. Not searched beyond src/lib/language-reference.ts.
  - repo: vscode-typeshade
    what: The extension shows the hover, the signature help and the completion detail of the bundled language service. It owes a check that the Markdown links open, a search for tests and skill references that quote a0, a1 or a TypeScript generic hover, and the pin. compiler-changes.md records 0201. Not searched.
---

<!-- doc-refs: skip-file — a proposal names the files and modules that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change proposal `0201`, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Date and attribution          | Drafted 2026-12-21 UTC by a Claude agent (Opus 5.5) for the orchestrating session. Amended the same day after independent review 1. The owner's question and words come from the conversation of the orchestrating session on that date. The sequencing decision is the orchestrating session's (Sequencing). The date records authorship. It records no approval.                                                                                                                                                                                                                                                                                                                                                       |
| Applicability / Effectivity   | The language service: `src/language-service/hover.ts`, `src/language-service/hover/`, `src/language-service/signature.ts`, `src/language-service/completions.ts`, `src/language-service/docs/` (with `ATTRIBUTE_TYPE_DOCS` of `src/language-service/docs.ts`), `src/language-service/ambient/`, `src/language-service/builtin-signatures.ts`. The builtin resolver `src/core/builtins/resolve.ts`. The specification module this change adds, `src/core/builtins/wgsl-spec.ts`, and its baker `scripts/bake-wgsl-names.ts`. `scripts/bake-coredef.ts` is read and not changed. `docs/language-design.md` Rule 12.7, surface §49, `docs/language-service-api.md`, `src/AGENTS.md`. No release version is assigned (OD-6). |
| Review baseline               | `origin/main` at `780f3bc`. Every "today" claim was read from that commit or measured on it on 2026-12-21, with Bun 1.4.4 and `typescript` 5.6.3, through `bothHalves` of `src/testing/both-halves.ts` and `createTypeshadeLanguageService`. Change 0198's implementation, pull request #2367, was a draft at head `741ec96` on that date. Independent review 1 read this proposal at `714dda7`.                                                                                                                                                                                                                                                                                                                         |
| Review and revision authority | Draft pull request [#2373](https://github.com/typeshade/typeshade/pull/2373). Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## What changes

A hover in a `"use typeshade"` file reads like a hover on a well-known DOM API of `lib.dom.d.ts`. Each name shows one signature with real parameter names. Under it come its documentation, one entry for each parameter and a link to its reference.

The change is in the editor only. The compiler's diagnostics, its emit and the CPU oracle do not change. An author writes the same program before and after.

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

### After this change

Every hover has the same sections, in this order. Two sections are separated by one empty line (`\n\n`), as today.

1. **Signature.** A `ts` code block with one line: the declaration of the name.
2. **Facts.** The lines TypeShade adds today, unchanged: the resource line of a binding, the paragraph of an object parameter that its function writes (Rule 8.25), the location lines of an entry's input or output (Rule 6.6).
3. **Documentation.** The summary. For a builtin, it is the row of its table (`FUNCTION_DOCS`, `MATH_MEMBER_DOCS`, `TYPE_DOCS`, `ATTRIBUTE_DOCS`, `ATTRIBUTE_TYPE_DOCS`, `BUILTIN_DOCS`, `CONSTANT_DOCS`). For a name of the author or of a host file, it is the summary of its JSDoc.
4. **Parameters.** For a function, one paragraph for each parameter, in parameter order: ``*@param* `name` — text``.
5. **Result.** For a function that returns a value: `*@returns* — text`.
6. **Other tags.** For a JSDoc of the author or of a host file only: each other tag as `*@tag* text`, in the order written.
7. **References.** One line of links, separated by a space, a middle dot (`·`) and a space. It is absent for a name of the author or of a host file.

A section with no content is left out. Sections 4 to 6 use the Markdown that TypeScript's own hover uses for JSDoc tags in Visual Studio Code. So a TypeShade hover and a DOM hover look alike.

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

#### The references line

| Source of the name (Rule 2.1)                          | Links                                                                                                                                          |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) WGSL                                               | `[WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#<anchor>) · [TypeShade reference](<page>)`                                         |
| (b) ECMAScript (`Math`, a member of `Math`)            | `[ECMAScript (MDN)](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math/<member>) · [TypeShade reference](<page>)` |
| (c) A TypeShade extension of §9.3 (`random`, `TAU`, …) | `[TypeShade reference](<page>)`                                                                                                                |

`<anchor>` is the section id of the WGSL specification at the commit of `src/core/spec-conformance/fixtures/wgsl-names.json` (`358eebc`). It is not computed from the name. The specification gives `clamp` the id `clamp` and `normalize` the id `normalize-builtin`.

- A type of the ambient library links its section (`vector-types`, `matrix-types`, `floating-point-types`).
- An attribute links `<name>-attr` (`fragment-attr`).
- A built-in value links `<name>-builtin-value` (`position-builtin-value`, `vertex-index-builtin-value`).

`<page>` is the page of the site's language reference, `https://typeshade.dev/reference/<kind>/<name>/`. `<kind>` is the route segment of the table that documents the name. `LANGUAGE_SLUGS` of the site's `src/lib/language-reference.ts` gives the segments: `types`, `attributes`, `builtin-values`, `functions`, `constants` and `math`. `Math` itself links the index `https://typeshade.dev/reference/math/`. The hover is in English, so the link is the English page.

#### Before and after, one example each

The text below uses the recommended answers: A of Question 1 and B of Question 2. The other answers change only the type spelling (Question 1) or the parameter names (Question 2), as each question shows.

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

Builds a `vec3` from three scalars, a `vec2` and a scalar, or broadcasts a single scalar to all three components.

*@param* `xy` — The first two components. WGSL names it `v1`.

*@param* `z` — The third component. WGSL names it `e1`.

*@returns* — The vector `(xy.x, xy.y, z)`.

[WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#vec3-builtin) · [TypeShade reference](https://typeshade.dev/reference/functions/vec3/)
````

The names `xy` and `z` are the names of this row of `core.def`. The `@param` texts belong to this form only (D5). In the form `vec3(x, yz)` the first parameter is the first component.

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

**`clamp` at the call `clamp(d, 0., 1.)`.** Before: `function clamp<f32, 0, 1>(a0: f32, a1: 0, a2: 1): f32 (+2 overloads)`. After, first line: `function clamp(x: f32, low: f32, high: f32): f32`. These are the names its summary already uses. The link is `#clamp`.

**`shade`, a function of the author, at the call `shade(n)`.** Before: `function shade(c: vec3<f32>): vec3<f32>`. After, answer A of Question 1: `function shade(c: vec3): vec3`. Answer B: no change. The function has no JSDoc, so the hover has the signature section only.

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

The sentence is the constant `MATH_OBJECT_DOC` of `src/language-service/docs/`. It is not exported and it is not a row of `CONSTANT_DOCS`. A row there would give the site a second page, `/reference/constants/Math/`, beside the index that the hover links.

**`Math.sin` at the call `Math.sin(d)`.** Before: `(method) MathObject.sin(x: number): number`. After:

````md
```ts
(method) Math.sin(x: f32): f32
```

Returns the sine of `x` (in radians). Also accepts `f64` operands.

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

**`n`, a local.** Before: `const n: vec3<f32>`. After, answer A of Question 1: `const n: vec3`. Answer B: no change.

### Signature help and completion use the same text

One module builds the sections of a name once. The hover, the signature help and the completion read it. No caller formats a signature of its own.

- **Signature help** lists one signature for each form, in the order of the forms. The label of each is its signature line with no `function` keyword. The active signature is the selected form, instantiated with the call's types (Resolution). Each other form is instantiated with the first admitted type of each type parameter. The documentation of a signature is the summary, a line that names the admitted types, the result and the references line. An example of that line: "`T` is `f32`, `i32` or `u32`." The documentation of a parameter is its `@param` text for that form.
- **Completion** gives `detail` and `documentation` for a builtin function, a constructor, a `Math` member, a GPU type, an attribute and a built-in value's id. `detail` is the signature line that the hover gives away from a call. `documentation` is sections 3 to 7 of that hover. The attribute and the built-in value keep their snippets and their labels.
- The text of a section is the same string in the three places. A test holds that (Verification plan).

### Rule 12.7, proposed text

This sentence is added to Rule 12.7 of `docs/language-design.md`, after the sentence on an expression's type:

> A hover, a signature in signature help and a completion item's detail show one text for one name: its signature, the compiler's facts, its documentation, its parameters and its references (`docs/language-service-api.md`). At a call that the compiler lowered, the signature is the form of the builtin that the argument types the compiler gave select. A builtin function's parameters carry [the answer to Question 2]. A type in that text is spelled [the answer to Question 1].

- Question 1, answer A: "by the name the ambient library declares for it: `vec3`, `vec3i`, `mat4x4`, `vec3f64`". Answer B: "by WGSL's type-generator: `vec3<f32>`, `vec3<i32>`, `mat4x4<f32>`, `vec3<f64>`".
- Question 2, answer A: "the names the WGSL specification gives them". Answer B: "the names of `core.def` where it gives one, and otherwise the names of TypeShade's documentation table, which also names the specification's name".

## Why

The owner asked on 2026-12-21 why a hover in a `"use typeshade"` file is not clean like a hover on a well-known DOM element: "호버 했을 때 설명이 잘 알려진 dom element 처럼 깔끔하게 안뜨는데 이유가 뭐예요?". After the causes were shown, the owner said: "저는 진짜 제대로 하고싶은데" (English: "I want to do this truly properly").

A hover is where an author reads the language. The ambient library is TypeScript's emulation of WGSL, and today the hover shows the emulation. The author sees `a0`, `<f32, 0, 1>` and `number`. These are the machinery and not the language. A DOM hover shows names a reader can understand, a sentence for each parameter and the page that defines the name. Each defect above is one reason the hover differs.

### Decisions this proposal makes

Each decision names what it rests on. The owner's open questions are Questions 1 and 2, below.

- **D1. One format.** Every kind of name has the seven sections, in one order. Reason: the two paths of `getHover` give two formats for one feature (defect 4).
- **D2. A selected form at a call, and a count away from it.** The hover selects the form from the compiler's argument types (Resolution). Reason: Rule 12.7 says the type in the editor is the compiler's. Away from a call, the hover shows the first form and `(+N overloads)`, as TypeScript and `lib.dom.d.ts` do. Signature help lists the forms.
- **D3. One specification module.** `scripts/bake-wgsl-names.ts` writes the fixture `wgsl-names.json` and a module that ships, `src/core/builtins/wgsl-spec.ts`, in one run from one checkout of the specification.
  - The module holds the specification commit and the section id of each documented name of source (a). Under answer A of Question 2, it also holds the parameter names of each declaration.
  - It is generated and never edited by hand.
  - Reason: the fixture is left out of the package (`"!**/spec-conformance/fixtures"` in `package.json`), so the hover cannot read it at run time. The specification's ids follow no one pattern (`#clamp` beside `#normalize-builtin`), so an anchor cannot be computed.
  - Today the baker records one section id for each list of the fixture. It must also read the id of each name's own section, for functions, attributes, built-in values and the type sections.
  - `scripts/bake-coredef.ts` does not change. `COREDEF` keeps its one provenance (`source`, `sha256`). Under answer A of Question 2, a `SUPPORTED` row is matched to a declaration of the specification where the module is read. The match uses the name, the number of parameters and the shape of each parameter type. A test holds each `SUPPORTED` row to exactly one declaration. Every `SUPPORTED` `fn` row has a name that the specification declares (measured 2026-12-21). The 13 `fn` names of `COREDEF` that the specification does not declare are not `SUPPORTED`: `addSat`, `getResource`, `hasResource`, `inputAttachmentLoad`, `mulSat`, `print` and seven `subgroupMatrix*` names. The `conv` and `op` rows are out of scope.
- **D4. Parameter names come from one place.** `NAMED` and the `a${i}` fallback of `builtin-signatures.ts` are deleted. The hand-written declarations of `src/language-service/ambient/` take their names from the same place as the generated ones, through one function of `src/core/builtins/`. Which place is Question 2. A `Math` member keeps ECMAScript's names (`x`, `y`), since Rule 2.1 (b) takes the member from ECMAScript. A §9.3 extension keeps the names its declaration writes.
- **D5. The parameter documentation is keyed by form.** A new table of `src/language-service/docs/` holds one entry for each form.
  - The key of a form is its `COREDEF` `signature` when the form is a `COREDEF` row. Otherwise the key is the ambient declaration's parameter list, `name(type, …)`.
  - An entry holds a text for each parameter, by its index, and a text for the result. Under answer B of Question 2, it also holds the name of each parameter that `core.def` leaves `pN`.
  - Reason: one name of the specification means different things in different forms. In `vec3(e1, e2, e3)` and `vec3(e1, v1)`, `e1` is the first component. In `vec3(v1, e1)` it is the third. `e` is the scalar of a splat in one form and the source vector of a conversion in another. A table keyed by name could not tell them apart.
  - The table is not exported. Each summary sentence of the tables is edited to name an argument by its parameter name. The table is split by family into files of 400 lines or fewer (`CLAUDE.md`, File size).
- **D6. One source for the three features.** Reason: TypeScript's quick info feeds signature help and completion today, so three texts drift.
- **D7. The renderer reads the tables, and `SHADE_DTS` gains no tags.** The hover, the signature help and the completion read the summary and the form tables directly. `SHADE_DTS` keeps its summary JSDoc as it is, with the new parameter names. Reason: today `SHADE_DTS` has 335,933 characters, 761 `declare function` lines and 896 JSDoc blocks, measured 2026-12-21. `withGeneratedBuiltins` repeats a summary before each overload. `@param` and `@returns` tags on each declaration would repeat once more for each overload. At about 150 characters a declaration, that is about 115,000 characters more, about 34 % (estimate). The ambient emulation's declarations are not the forms either, so a tag could not be placed by form. Cost: the site does not get the parameter texts from `SHADE_DTS` (What it owes downstream).
- **D8. The owner of a `Math` member reads `Math`.** The hover writes `(method) Math.sin`, not `MathObject.sin`. `Math` is the name the author writes. `MathObject` stays the type of `Math` (`const Math: MathObject`), since the change renames no declaration.

### Alternatives considered

- **Rewrite the ambient library so that TypeScript's own quick info looks clean.** Not chosen. The emulation needs generics and `number` for TypeScript to check a call. TypeScript types a literal as `number`, and Rule 12.7 records that exception. A declaration that prints cleanly checks less.
- **One overload for each instance.** Not chosen. `vec4` would have 40 and `select` 28 (Forms).
- **Keep `a0` and document each parameter in prose.** Not chosen. A reader cannot connect the prose to `a0`.
- **A `Math` row in `CONSTANT_DOCS`.** Not chosen. It gives the site a page `/reference/constants/Math/` beside the index `/reference/math/`.
- **`@param` tags in `SHADE_DTS`.** Not chosen (D7).

### Question 1, for the owner: how a vector or a matrix type is spelled in the editor

No rule and no entry of `docs/owner-decisions.md` decides the spelling. The repository uses both spellings today.

- `spellShaderType` gives `vec3<f32>` for every name the front end declared. `docs/language-service-api.md` writes `(property) L.dir: vec3<f32>`.
- The ambient library declares `vec3`, `vec3i` and `mat4x4`. A builtin, a class member (surface §26: `(method) Ray.at(t: f32): vec3`), a type hover and every `TYPE_DOCS` row use them.
- Surface §1 says a remedy names a vector "`vec4` … and not by the compiler's internal key (`vec4<f32>`)".
- Change 0155 made `vec3<f32>` a spelling an author may write. The owner chose its reading A on 2026-12-01 ("승인"). Its reading B, that `vec3<f32>` is an internal key, was not chosen. So both spellings are the author's. Change 0155 did not decide which one the editor shows.

The example is one line that an author writes and hovers:

```ts
function shade(c: vec3<f32>): vec3 { return normalize(c); }
```

1. **Recommended: A. The ambient library's names everywhere.**
   - Action: `spellShaderType` gives the ambient name. Hover on `shade`: `function shade(c: vec3): vec3`. Hover on `normalize`: `function normalize(v: vec3): vec3`. `vec3<i32>` reads `vec3i`. `mat4x4<f32>` reads `mat4x4`. `vec3<f64>` reads `vec3f64`.
   - Reason: one spelling in the hover, the completion, the type hover, `TYPE_DOCS`, the remedies of the diagnostics and the reference pages. It is the shorter spelling. 157 files under `examples/` write the short names, and 14 write a `vecN<f32>` spelling (a search, 2026-12-21).
   - Risk: an author who wrote `vec3<f32>` reads `vec3`. Both name one type (change 0155). The ambient library has no short name for an `f64` matrix. So an `f64` matrix reads `mat4x4<f64>` beside `vec3f64`, and that case keeps two styles.
   - Cost: about 69 expected texts in about 26 test files change. This is an estimate from a search at `780f3bc`, and the implementation measures the list.
   - Undo: a later change of the spelling function.
2. **B. WGSL's type-generator everywhere.**
   - Action: the hover spells every vector and matrix as a generator. Hover on `shade`: `function shade(c: vec3<f32>): vec3<f32>`. Hover on `normalize`: `function normalize(v: vec3<f32>): vec3<f32>`.
   - Reason: the form of the WGSL specification and of the emitted WGSL.
   - Risk: the remedies of the diagnostics and the type rows still say `vec3`. So the two disagree unless they change too (surface §1, surface §26, `TYPE_DOCS`, the hover tests of class members and builtins).
   - Cost: every builtin hover and every class-member hover text changes.
   - Undo: as for A.
3. **C. As the declaration writes it.**
   - Action: the hover on `shade` gives `function shade(c: vec3<f32>): vec3`. The hover on `normalize` gives `function normalize(v: vec3): vec3`.
   - Risk: one type has two spellings in one file. That is defect 5, which this change removes. Not recommended.
   - Undo: as for A.

This is a choice that no entry answers, so it stays with the owner (OD-14, "What stays with the owner"). The proposal takes no side until the owner answers.

### Question 2, for the owner: where the parameter names of a builtin come from

No rule decides the names. A parameter name is not an author-facing name, since §2.1 lists a type, a type generator, a function, a decorator, a constant and a member. Rule 2.1 therefore does not decide it.

The examples are two calls that an author writes:

```ts
const m = mix(a, b, 0.5);
atomicAdd(bins[i], 1);
```

1. **Recommended: B. Descriptive names.**
   - Action: a parameter takes the name of its `core.def` row where the row gives one (`texture`, `sampler`, `coords`, `xy`, `z`, `value`). Where the row gives `pN`, it takes a descriptive name from the form table (D5): the name that the summary already uses where it uses one. The `@param` text names the specification's name when it differs. The atomics keep `location` and `value`, which `NAMED` gives today.
   - Hover: `function mix(a: vec3, b: vec3, t: f32): vec3`, with the paragraph ``*@param* `t` — The blend factor. WGSL names it `e3`.`` And `function atomicAdd(location: atomic<u32>, value: u32): u32`.
   - Reason: the names say what each argument is. `atomicAdd(bins[i], 1)` passes no pointer (surface §49), so `atomic_ptr` would describe something the author does not write. The summaries already use `a`, `b`, `t`, `x`, `low` and `high`. The hovers of `textureSample` (today `tex`, `smp`, `uv`), `vec3(xy, z)` and the atomics stay close to what they are today.
   - Risk: the specification that the link opens uses other names. The `@param` text names them, so a reader can connect the two. The form table is a second source of names for the rows where `core.def` gives none.
   - Undo: a later change of the form table.
2. **A. The specification's names everywhere.**
   - Action: every parameter of a builtin takes the name of the specification's declaration (D3).
   - Hover: `function mix(e1: vec3, e2: vec3, e3: f32): vec3` and `function atomicAdd(atomic_ptr: atomic<u32>, v: u32): u32`.
   - Reason: one source for every name, and the link lands on the same names.
   - Risk: several hovers read worse than today. `textureSample(tex, smp, uv)` becomes `textureSample(t, s, coords)`. `atomicAdd(location, value)` becomes `atomicAdd(atomic_ptr, v)`, though the author passes no pointer. `mix` becomes `e1`, `e2`, `e3`, though its summary says `a`, `b`, `t`. `dot` becomes `e1`, `e2`. `vec3(xy, z)` becomes `vec3(v1, e1)`, though `core.def` names that row `xy` and `z`. `e1` means a different component in different forms of `vec3` (D5).
   - Undo: a later change of the source of names.

Neither answer changes what a program means. The orchestrating session asked that the choice go to the owner, since both answers change what every builtin hover says.

## Sequencing

The orchestrating session decided on 2026-12-21 that this change lands first, before the language service rebuild of change 0198.

- Reason: #2367 at `741ec96` holds the adapter and the import rewrites only. Decision 3 of change 0198 would otherwise re-create TypeScript's quick-info texts on 7.1 (`a0`, `<vec3>`, `(+1 overload)`), and this change would then delete them.
- The renderer lands on the current TypeScript 5.6. It reads no display parts of `getQuickInfoAtPosition` or `getSignatureHelpItems`. It uses only Checker methods that the 7.1.2 sync API also has: `getResolvedSignature`, `getJsDocTags`, `getDocumentationComment`, `signatureToString` and `typeToString`. The orchestrating session checked that these exist in 7.1.2. The renderer goes through the import boundary that #2367 introduces, where one exists when it lands.
- This also holds for the lines that keep TypeScript's text today: a host-side symbol, a member and the instance of a generic function of the author. The renderer builds each from Checker methods. Each text that then differs from today's is listed in the pull request.
- The completion list keeps its entries from the language service until change 0198 rebuilds it. Its `detail` and `documentation` come from the renderer.
- Change 0198's rebuild then ports TypeShade's renderer to 7.1 and keeps 0201's texts. This change owns every text change of the hover, the signature help and the completion.
- The record of change 0198 owes an amendment of its sequencing, in its own pull request. The orchestrating session opens it.

## Owner's decisions

This proposal rests on these entries and reverses none.

- **OD-1.** A `"use typeshade"` file is read by TypeShade's own compiler and language service. What TypeScript's quick info prints for the emulation is not a criterion. The hover shows the language.
- **OD-3.** The change adds no construct and no name. It removes what the author had to decode (`a0`, `<f32, 0, 1>`, `number`). Hiding the emulation is the compiler's work.
- **OD-4 and OD-14.** This record shows each before and after. Questions 1 and 2 go to the owner before the implementation. The other decisions follow from Rule 12.7 and the operating rules of `CLAUDE.md`, and the agent reports them after the merge.
- **OD-6.** Nothing is released. A hover text changes with no warning release.
- **OD-7.** At a call of literals, and in the fallback for an unlowered call, the hover shows `f32`, the compiler's type where no use decides.
- **OD-14, change 4.** The owner's answers to Questions 1 and 2 cover the merge of this proposal once the reviews and the required checks pass.
- **OD-17.** The orchestrating agent merges the implementation when its checks are green.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no diagnostic code and no surface form. It adds one sentence to Rule 12.7, which states what the editor shows. The compiler's output does not change.

## What it touches

- **Rule 12.7** (`docs/language-design.md`): the sentence of "Rule 12.7, proposed text". Its "Enforced by" list gains the tests below. `bun run reqs:sync` and `python scripts/doorstop-check.py -C` run after the edit.
- **Surface §49** (`docs/use-typeshade-surface.md`): the sentence that quotes the hover of `atan2(a, b)` on two `f32` values. Its quoted text already differs from today's output: measured, the hover is `function atan2<f32, f32>(a0: f32, a1: f32): f32 (+2 overloads)`. The new sentence quotes the measured hover of the implementation, not a text written by hand. The declaration it quotes keeps its type parameters, with the new names. If the owner answers B to Question 1, the proposal is amended before acceptance to add surface §1 and §26.
- **Not a criterion, changed in the same pull requests:** `docs/language-service-api.md` (the `getHover` row, the paragraphs on the documentation and on spelling, and the false sentence of defect 7); `src/AGENTS.md` where it describes hover.
- **Exports:** none. `TypeshadeHover`, `TypeshadeCompletionItem` and `TypeshadeSignatureHelp` keep their shapes. `FUNCTION_DOCS` and the other tables keep their type. The form table and `MATH_OBJECT_DOC` are not exported. `SHADE_DTS` stays a string. Its text changes in the parameter names only.
- **Names:** none. `src/__api__/author-names.md` does not change.
- **Codes and examples:** none.

### Implementation, in this order

1. Build the one model of a name and its renderer under `src/language-service/hover/`, on TypeScript 5.6, with the constraints of Sequencing (D1, D2, D6, D7). `hover.ts` is at 367 lines, so the new code goes into files of its own. Move signature help and the completion's `detail` and `documentation` onto it. Add the function of `src/core/builtins/resolve.ts` that returns the row and its binding.
2. Extend `scripts/bake-wgsl-names.ts` to write `src/core/builtins/wgsl-spec.ts` (D3). Apply the answer to Question 2 (D4): delete `NAMED`, and give the ambient declarations their names.
3. Write the form table: the parameter and result texts for each form of 190 functions and 41 `Math` members (D5). Edit each summary to name its parameters. One pull request for each family of the site's `LANGUAGE_FAMILIES` is the expected split.
4. Apply the answer to Question 1 in `spellShaderType`.
5. Edit Rule 12.7, surface §49 and `docs/language-service-api.md`.

### Draft impact estimate

- **Known.** 89 test files read a hover. The texts that change by format are in `src/language-service/docs-shared.test.ts`, `hover-linked-names.test.ts`, `hover-spelling.test.ts`, `navigation.test.ts`, `ambient-parity-math-object.test.ts`, `ambient-matrix-math-forms.test.ts`, `signature.test.ts`, `builtin-signatures.test.ts` and `builtin-signatures-invariants.test.ts`.
- **Estimate.** Under answer A of Question 1, the hover texts with `vecN<f32>`, `matNxM<f32>` or `vecN<f64>` change too. A search at `780f3bc` found candidates in 26 files. The largest are `src/compiler/ts/lower/return-location.test.ts`, `src/compiler/ts/function-shadowing.test.ts` and `src/compiler/ts/lower/expression-call/args.test.ts`. The search also counts lines that are not hover texts. Each pull request lists every changed text with its cause and bakes none blindly.
- **Known.** The documentation work is one entry for each form of 190 functions and 41 `Math` members, and 231 summaries to read for parameter names. The number of forms is not counted yet. The table under Forms gives the counts of some names.
- **Cost recorded (D7).** The site does not get the parameter texts. A later change can export the form table, and that change declares the export.
- **Cost recorded (Forms).** Signature help of `vec4` lists 10 forms, and each instantiates its type parameters with the first admitted type. The other admitted types are named in a line of the signature's documentation, not in the label.
- **Estimate.** Five to seven pull requests: the renderer, the specification module and the names, the spelling, and the documentation in two to four batches. The cost of each session is unknown. The basis for a range is `CLAUDE.md` (Sessions and the usage budget): a session of one task cost 0.4 to 13 US dollars, and a long session 47 to 93. The documentation batches are the largest part.
- **Dependency.** Change 0198 ports the renderer (Sequencing). The record of change 0198 owes an amendment.
- **Decisions before acceptance.** Questions 1 and 2.

### Verification plan

These are required evidence for the implementation. None has run.

1. **Both halves (Rule 12.7, `CLAUDE.md` "A test reads both halves").** A new test file, `src/language-service/hover-format.test.ts`, reads the example program of this record with `bothTake`. So `compile()` and the editor take it with no diagnostic. It then asserts each hover text of "Before and after" exactly.
2. **The selected form is the compiler's.** For each `SUPPORTED` row's witness of `src/core/spec-conformance/coredef-overloads.test.ts`, a test hovers the callee. It asserts that the line is that row's form, with the row's parameter names. It asserts that each parameter type and the result type are `spellShaderType` of the types that `CompileTsSourceResult.expressions` records for the arguments and the call. A second test covers each fallback of Resolution with one example.
3. **No emulation shows.** For every key of `FUNCTION_DOCS` and `MATH_MEMBER_DOCS`, at a call and away from one, the signature line holds none of these: `number`, a literal type, `Numeric`, `Vec64Any`, `VecFor3`, `ScalarOf`, `ReadView`, or a match of `/\ba\d+\b/`. The line holds no `<…>` after the function's name, except a type argument that the author wrote in the call and the type parameters of a type-generator call (`storage<…>()`, `bitcast<…>`, `vec3<u32>(…)`).
4. **One text in three places.** For every key of `FUNCTION_DOCS`, the hover's signature line at a call equals the active signature's label of signature help at the same call, with `function ` before it. The completion item's `detail` equals the hover's signature line away from a call. Its `documentation` equals sections 3 to 7 of that hover.
5. **The parameters, by form.** For every form of every documented function and `Math` member, the form table has exactly one entry, and no entry belongs to no form. The `@param` entries of a hover are the selected form's parameters, in order. Under answer B of Question 2, a name in the table equals the `core.def` name of the row where the row gives one. A `SUPPORTED` row whose parameter keeps a `pN` name in the hover fails `builtin-signatures-invariants.test.ts`.
6. **The specification module.** A unit test holds the `specCommit` of `src/core/builtins/wgsl-spec.ts` equal to the `specCommit` of `wgsl-names.json`. It holds each anchor's name to a name of the fixture's lists. Every documented name of source (a) has an anchor. Every page link is `https://typeshade.dev/reference/<kind>/<name>/` for a key of the table of `<kind>`, or the index `https://typeshade.dev/reference/math/`.
7. **The author's tags.** A user function with `@param`, `@returns` and `@see` shows each, as in "Before and after".
8. **The gates.** The gates of `AGENTS.md#tests` that the change reaches, `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C` and `bun scripts/changes.ts --base origin/main`.

### Independent review record

**Independent review 1.** 2026-12-21. A Claude Opus 5.5 subagent that did not write the proposal. It read the proposal at `714dda7`. The orchestrating session relayed the findings. The author checked each finding against the repository at `780f3bc`, the specification at `358eebc` and #2367 at `741ec96` before the answer.

| Id  | Finding                                                                                                                                                                    | Disposition                                                                                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | A parameter table keyed by name cannot document a name whose meaning depends on the form (`vec3`: `e1` first in two forms, third in one; `e` a splat or a source vector).  | Fixed. Checked in the specification. D5 keys the table by form, and verification 5 holds it by form.                                                          |
| B2  | No rule decides the specification's names. They make several hovers worse (`textureSample`, `atomicAdd`, `mix`, `dot`, `vec3(xy, z)`). `core.def` already names many rows. | Fixed. Checked in `SHADE_DTS` and `COREDEF`. D3 became Question 2, with B recommended. Defect 1 gives the counts of named rows.                               |
| S1  | The example program was refused (`TS8010` on `uv`).                                                                                                                        | Fixed. The program writes `uv: location<0, vec2>`. Both halves take it, and the table was measured again. The texts did not change.                           |
| S2  | Defect 1 was partly false.                                                                                                                                                 | Fixed with the counts of rows by kind. The `arrayLength` entry of `NAMED` is recorded as inert.                                                               |
| S3  | A bake of names into `COREDEF` would stop on rows that the specification does not declare. It would add a second provenance to `bake-coredef.ts`.                          | Fixed. `bake-coredef.ts` does not change. The match runs on `SUPPORTED` rows only (D3), and the 13 undeclared names are listed.                               |
| S4  | `CompileTsSourceResult.expressions` records a type by span, not a row.                                                                                                     | Fixed. Resolution names `supportedRows` and `builtinResultType` of `src/core/builtins/resolve.ts` and states each fallback.                                   |
| S5  | The overload counts were not measured.                                                                                                                                     | Fixed. Measured from `OVERLAID_COREDEF`. Signature help groups by form. The cost is recorded.                                                                 |
| S6  | Tags in `SHADE_DTS` would grow it with each overload.                                                                                                                      | Fixed. Measured. D7: the renderer reads the tables, and `SHADE_DTS` gains no tags. The cost to the site is recorded.                                          |
| S7  | Sequencing: the renderer lands first, on TypeScript 5.6.                                                                                                                   | Recorded as the orchestrating session's decision, with its reason and constraints (Sequencing). The amendment of change 0198 is owed in its own pull request. |
| S8  | The anchors would be a third artifact that CI does not check. The baker records one section for each list.                                                                 | Fixed. One generated module (D3), a unit test of its commit and names (verification 6). The overstatement is corrected.                                       |
| S9  | Answer A of Question 1 has no short name for an `f64` matrix.                                                                                                              | Fixed. Checked: no `mat4x4f64` in `SHADE_DTS`. Added to A's risk.                                                                                             |
| S10 | Verification 3 forbade type arguments that an author writes. Several names have no WGSL declaration.                                                                       | Fixed. The signature-line table has a row for these names. Verification 3 excludes written type arguments and type-generator calls.                           |
| S11 | Document control lacked the pull request, files and the review record.                                                                                                     | Fixed.                                                                                                                                                        |
| N1  | A `Math` row of `CONSTANT_DOCS` makes a second page.                                                                                                                       | Fixed. `MATH_OBJECT_DOC`, not exported. `docs.test.ts` checks only that `TAU` is in `CONSTANT_DOCS`, so neither choice fails it.                              |
| N2  | The parameter's own documentation already shows today.                                                                                                                     | Fixed. Measured, and stated in defect 6.                                                                                                                      |
| N3  | D1 cited a writing rule as its reason.                                                                                                                                     | Fixed. Defect 4 is the reason.                                                                                                                                |
| N4  | The new text of surface §49 must be measured.                                                                                                                              | Fixed. The quoted text today already differs from the output, and the new text quotes the measured hover.                                                     |
| N6  | The title was long, and two sentences held more than one topic.                                                                                                            | Fixed.                                                                                                                                                        |

The amended text has had no second review.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's answers to Questions 1 and 2 with their dates and words. It will also require the independent review, the merge reference of #2373, the revision accepted, and the final front matter. Surface §1 and §26 are added if the answer to Question 1 is B.

### Configuration and validation record

This record does not yet apply. Delivery will require these records for each implementing pull request: the accepted revision of this proposal, the commits with `Change: 0201`, and the configuration (the commit of `main`, the Bun and TypeScript versions, the specification commit of the bake). It will also require the result of each check of the verification plan with its date, and the list of changed hover, signature help and completion texts with their causes.

### Deviations

None recorded. The proposal is a draft.

## What it owes downstream

- **typeshade.github.io.** `src/lib/language-reference.ts` parses `SHADE_DTS` for each reference page: the Syntax frame and the Parameters and Return value sections. After the pin, those show the new parameter names (Question 2) where they showed `a0`, `a1`, `a2`. The parameter texts of the form table do not reach the site (D7), so its Parameters section keeps no text until a later change exports the table. The site's build should fail when a link that the compiler's hover gives has no page. The Playground's hover, signature help and completion change with the pin. `compiler-changes.md` records `0201`. Only `src/lib/language-reference.ts` and `src/components/pages/LanguageBuiltinsPage.astro` were read for this draft. The guide pages that quote a hover text (`a0`, `hovers as`) are not searched.
- **vscode-typeshade.** The extension shows the bundled language service's hover, signature help and completion. It owes a check that the Markdown links of the references line open. It owes a search of its tests and of `plugins/typeshade/skills/typeshade/references/language.md` for `a0`, `a1` and TypeScript generic hover texts, and the pin. `compiler-changes.md` records `0201`. Not searched.
- **radiance, typenn, typecv, typeaudio.** No work is expected, since none of them reads a hover text. Not searched.
