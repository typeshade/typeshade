---
id: '0201'
title: A hover in a "use typeshade" file shows one signature with WGSL parameter names, its documentation, its parameters and a reference link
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
    what: The reference pages (/reference/<kind>/<name>/) parse SHADE_DTS, so their Syntax and Parameters sections show the WGSL parameter names and can read the new @param and @returns tags. Every link that a hover gives must have a page. The Playground's hover, signature help and completion change with the pin. compiler-changes.md records 0201. Not searched beyond src/lib/language-reference.ts.
  - repo: vscode-typeshade
    what: The extension shows the hover, the signature help and the completion detail of the bundled language service. It owes a check that the Markdown links open, a search for tests and skill references that quote a0, a1 or a TypeScript generic hover, and the pin. compiler-changes.md records 0201. Not searched.
---

<!-- doc-refs: skip-file — a proposal names the files and modules that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change proposal `0201`, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                         |
| Date and attribution          | Drafted 2026-12-21 UTC by a Claude agent (Opus 5.5) for the orchestrating session. The owner's question and words come from the conversation of the orchestrating session on that date. The date records authorship. It records no approval.                                                                                                                                                                                               |
| Applicability / Effectivity   | The language service (`src/language-service/hover.ts`, `src/language-service/hover/`, `src/language-service/signature.ts`, `src/language-service/completions.ts`, `src/language-service/docs/`, `src/language-service/ambient/`, `src/language-service/builtin-signatures.ts`), the builtin table (`src/core/builtins/coredef.ts` and its baker), `docs/language-design.md` Rule 12.7, surface §49. No release version is assigned (OD-6). |
| Review baseline               | `origin/main` at `780f3bc`. Every "today" claim was read from that commit or measured on it on 2026-12-21, with Bun 1.4.4 and `typescript` 5.6.3, through `bothHalves` of `src/testing/both-halves.ts` and `createTypeshadeLanguageService`. Change 0198's implementation, pull request #2367, was a draft at head `741ec96` on that date.                                                                                                 |
| Review and revision authority | No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                                                                                                                   |

## What changes

A hover in a `"use typeshade"` file reads like a hover on a well-known DOM API of `lib.dom.d.ts`. Each name shows one signature with real parameter names, its documentation, one entry for each parameter and a link to its reference.

The change is in the editor only. The compiler's diagnostics, its emit and the CPU oracle do not change. An author writes the same program before and after.

### Today, measured at `780f3bc`

The program:

```ts
"use typeshade";
function shade(c: vec3<f32>): vec3<f32> { return normalize(c); }
@fragment export function fs(uv: vec2): vec4 {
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

These are the defects:

1. **Parameter names.** `paramName` of `src/language-service/builtin-signatures.ts` names a parameter `a0`, `a1`, … where the row of `COREDEF` gives `p0`, `p1`, …. Tint's `core.def` names no parameter of the math builtins: 375 rows of `src/core/builtins/coredef.ts` carry `p0`. Only the atomics and `arrayLength` have names, from the second list `NAMED` in the same file. The hand-written declarations of `src/language-service/ambient/math-functions.ts` use `a`, `b`, `a0` and `t`.
2. **TypeScript's emulation shows.** The ambient library emulates a WGSL overload with TypeScript generics and overloads (`normalize<T extends Numeric | Vec64Any>(a: T): T` at `src/language-service/ambient/math-functions.ts:59`). TypeScript's quick info prints the instance (`<vec3>`, `<f32, 0, 1>`), literal types (`a1: 0`), `number` and a count of the emulation's overloads. Signature help prints the helper types `Numeric`, `Vec64Any`, `VecFor3` and `ScalarOf`.
3. **The documentation is one sentence.** `renderJSDoc` (`src/language-service/ambient/type-docs.ts`) writes one prose sentence from `FUNCTION_DOCS`. There is no `@param`, no `@returns` and no link. The sentence names arguments that the signature does not name: the `clamp` sentence says "`x` to the range [low, high]" over `a0`, `a1`, `a2`.
4. **Two formats.** `getHover` of `src/language-service/hover.ts` returns early for a type name, an attribute and a built-in value's id, as `` `name` — text ``. Every other hover is a `ts` code block and a documentation paragraph.
5. **Two spellings of one type.** A name that the front end declares is spelled by `spellShaderType` (`src/language-service/hover/spell-type.ts`), which gives `vec3<f32>`. A builtin and a class member are spelled by the ambient declaration, which gives `vec3`. One type has two spellings in one file.
6. **The author's own tags are dropped.** `getHover` reads `quickInfo.documentation` and never `quickInfo.tags`. A user function with `@param c the base colour` and `@returns the shaded colour` hovers with its summary only. Measured on the same commit.
7. **Completion has no detail.** `tsCompletions` of `src/language-service/completions.ts` gives a TypeScript entry a label, a kind and a sort text only. `docs/language-service-api.md` says "a completion item's detail carries the same text"; at `780f3bc` that sentence is false for every builtin function.

### After this change

Every hover has the same sections, in this order. Two sections are separated by one empty line (`\n\n`), as today.

1. **Signature.** A `ts` code block with one line: the declaration of the name.
2. **Facts.** The lines TypeShade adds today, unchanged: the resource line of a binding, the paragraph of an object parameter that its function writes (Rule 8.25), the location lines of an entry's input or output (Rule 6.6).
3. **Documentation.** The summary. For a builtin, it is the row of its table (`FUNCTION_DOCS`, `MATH_MEMBER_DOCS`, `TYPE_DOCS`, `ATTRIBUTE_DOCS`, `BUILTIN_DOCS`, `CONSTANT_DOCS`). For a name of the author or of a host file, it is the summary of its JSDoc.
4. **Parameters.** For a function, one paragraph for each parameter, in parameter order: ``*@param* `name` — text``.
5. **Result.** For a function that returns a value: `*@returns* — text`.
6. **Other tags.** For a JSDoc of the author or of a host file only: each other tag as `*@tag* text`, in the order written.
7. **References.** One line of links, separated by a space, a middle dot (`·`) and a space. It is absent for a name of the author or of a host file.

A section with no content is left out. Sections 4 to 6 use the Markdown that TypeScript's own hover uses for JSDoc tags in Visual Studio Code, so a TypeShade hover and a DOM hover look alike.

#### The signature line of each kind of name

| Kind of name                                     | Signature line                                                                                                    |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Builtin function, at a call the compiler lowered | `function name(p: T, …): R`, the overload the compiler resolved for that call, in the types the compiler gave it  |
| Builtin function, anywhere else                  | the first concrete overload, then a space and `(+N overloads)`                                                    |
| Vector or matrix constructor                     | as a builtin function                                                                                             |
| `Math` member                                    | `(method) Math.name(p: T, …): R`, resolved as a builtin function; a constant `(property) Math.PI: f32`            |
| `Math`                                           | `const Math: MathObject`                                                                                          |
| GPU type of the ambient library                  | `type name`, with no right-hand side                                                                              |
| Attribute                                        | `@name`                                                                                                           |
| Built-in value's id                              | `(builtin value) "name": T`, with `T` from `WGSL_BUILTIN_TYPES`                                                   |
| Language constant (`TAU`)                        | `const TAU: f32`                                                                                                  |
| Name the front end declared                      | today's line (`function`, `(parameter)`, `let`, `const`, `(property)`, `(method)`), in the spelling of Question 1 |
| Host-side TypeScript symbol                      | the Checker's quick info, unchanged                                                                               |

A "concrete overload" is a WGSL declaration of the name with each type parameter replaced by one TypeShade type that the parameterization admits. The list is the declarations of the WGSL specification that the overlay marks `SUPPORTED`, in specification order, each expanded in the order of its admitted types, followed by each form that TypeShade adds (an `f64` form of `F64_VEC_TWINS`, a scalar broadcast of `min`, `max` and `mod`). `N` is the length of that list less one. The resolved overload at a call shows no count.

No signature line holds `number`, a literal type, a generic instance (`<vec3>`), or a helper type of the ambient library (`Numeric`, `Vec64Any`, `VecFor3`, `ScalarOf`, `ReadView`). The one exception is a host-side TypeScript symbol, whose `number` is the host's type.

At a call whose numeric arguments are all literals, the line shows the type the compiler chose (OD-7), `clamp(0.5, 0., 1.)` as `f32`. The type that the editor's checker gives the expression stays `number`, as Rule 12.7 allows. The hover reads the compiler.

#### The references line

| Source of the name (Rule 2.1)                          | Links                                                                                                                                          |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) WGSL                                               | `[WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#<anchor>) · [TypeShade reference](<page>)`                                         |
| (b) ECMAScript (`Math`, a member of `Math`)            | `[ECMAScript (MDN)](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math/<member>) · [TypeShade reference](<page>)` |
| (c) A TypeShade extension of §9.3 (`random`, `TAU`, …) | `[TypeShade reference](<page>)`                                                                                                                |

`<anchor>` is the section id of the WGSL specification, read from the specification at the commit of `src/core/spec-conformance/fixtures/wgsl-names.json` (`358eebc`). It is not computed from the name: the specification gives `clamp` the id `clamp` and `normalize` the id `normalize-builtin`. A type of the ambient library links its section (`vector-types`, `matrix-types`, `floating-point-types`). An attribute links `<name>-attr`. A built-in value links `<name>-builtin-value` (`position-builtin-value`, `vertex-index-builtin-value`).

`<page>` is the page of the site's language reference, `https://typeshade.dev/reference/<kind>/<name>/`. `<kind>` is the route segment of the table that documents the name, as `LANGUAGE_SLUGS` of the site's `src/lib/language-reference.ts` gives it: `types`, `attributes`, `builtin-values`, `functions`, `constants` or `math`. `Math` itself links the index `https://typeshade.dev/reference/math/`. The hover is in English, so the link is the English page.

#### Before and after, one example each

The text below uses answer A of Question 1. Answer B changes only the type spelling, as Question 1 shows. The prose of `@param` and `@returns` is this proposal's proposed text. The implementation pins each text with a test, and a better word may replace it there; the merge report shows the texts.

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
function normalize(e: vec3): vec3
```

Returns a unit vector in the same direction as `e`, computed by dividing each component by the length of `e`. For the zero vector the GPU result is undefined, and the CPU oracle returns NaN in each component. Also accepts `f64` operands.

*@param* `e` — The vector to scale to length 1.

*@returns* — A vector of length 1, of the type of `e`.

[WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#normalize-builtin) · [TypeShade reference](https://typeshade.dev/reference/functions/normalize/)
````

**`vec3` at the call `vec3(uv, 1.)`.** Before: `function vec3<f32>(v: vec2, z: number): vec3 (+11 overloads)`. After:

````md
```ts
function vec3(v1: vec2, e1: f32): vec3
```

Builds a `vec3` from three scalars, a `vec2` and a scalar, or broadcasts a single scalar to all three components.

*@param* `v1` — The first two components.

*@param* `e1` — The third component.

*@returns* — The vector `(v1.x, v1.y, e1)`.

[WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#vec3-builtin) · [TypeShade reference](https://typeshade.dev/reference/functions/vec3/)
````

**`dot` at the call `dot(n, n)`.** Before: `function dot<vec3>(a0: vec3, a1: vec3): f32 (+1 overload)`. After:

````md
```ts
function dot(e1: vec3, e2: vec3): f32
```

Returns the dot product of `e1` and `e2`: the sum of the products of their components.

*@param* `e1` — The first vector.

*@param* `e2` — The second vector, of the type of `e1`.

*@returns* — A scalar of the component type of `e1`.

[WGSL specification](https://gpuweb.github.io/gpuweb/wgsl/#dot-builtin) · [TypeShade reference](https://typeshade.dev/reference/functions/dot/)
````

**`clamp` at the call `clamp(d, 0., 1.)`.** Before: `function clamp<f32, 0, 1>(a0: f32, a1: 0, a2: 1): f32 (+2 overloads)`. After, first line: `function clamp(e: f32, low: f32, high: f32): f32`. The summary names `e`, `low` and `high`. The link is `#clamp`.

**`shade`, a function of the author, at the call `shade(n)`.** Before: `function shade(c: vec3<f32>): vec3<f32>`. After, answer A: `function shade(c: vec3): vec3`. Answer B: no change. The function has no JSDoc, so the hover has the signature section only.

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

A hover on the parameter `c` shows `(parameter) c: vec3` and, as its documentation, `the base colour`, as TypeScript's hover does.

**`Math`.** Before: `const Math: MathObject`, with no documentation. After:

````md
```ts
const Math: MathObject
```

The ECMAScript `Math` object. Each member takes and returns scalars, and lowers to the WGSL builtin of the same meaning.

[ECMAScript (MDN)](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math) · [TypeShade reference](https://typeshade.dev/reference/math/)
````

The sentence is a new row `Math` of `CONSTANT_DOCS`.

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

**`n`, a local.** Before: `const n: vec3<f32>`. After, answer A: `const n: vec3`. Answer B: no change.

### Signature help and completion use the same text

One module builds the sections of a name once. The hover, the signature help and the completion read it. No caller formats a signature of its own.

- **Signature help** lists every concrete overload as one signature, in the order of the list above. The label of each is its signature line with no `function` keyword. The active signature is the overload the compiler resolved for the call. Where the compiler did not lower the call, it is the one TypeScript's Checker chose, mapped to its concrete overload. The documentation of a signature is the summary, the result and the references line. The documentation of a parameter is its `@param` text.
- **Completion** of a builtin function, a constructor, a `Math` member, a GPU type, an attribute and a built-in value's id gives `detail` and `documentation`. `detail` is the signature line that the hover gives away from a call. `documentation` is sections 3 to 7 of the hover. The attribute and the built-in value keep their snippets and their labels.
- The text of a section is the same string in the three places. A test holds that (Verification plan).

### Rule 12.7, proposed text

This sentence is added to Rule 12.7 of `docs/language-design.md`, after the sentence on an expression's type:

> A hover, a signature in signature help and a completion item's detail show one text for one name: its signature, the compiler's facts, its documentation, its parameters and its references (`docs/language-service-api.md`). A builtin function's parameters carry the names the WGSL specification gives them, and at a call that the compiler lowered the signature is the overload the compiler resolved, in the types it gave the call. A type in that text is spelled [the answer to Question 1].

Answer A fills the last sentence as "by the name the ambient library declares for it: `vec3`, `vec3i`, `mat4x4`, `vec3f64`". Answer B fills it as "by WGSL's type-generator: `vec3<f32>`, `vec3<i32>`, `mat4x4<f32>`, `vec3<f64>`".

## Why

The owner asked on 2026-12-21 why a hover in a `"use typeshade"` file is not clean like a hover on a well-known DOM element: "호버 했을 때 설명이 잘 알려진 dom element 처럼 깔끔하게 안뜨는데 이유가 뭐예요?". After the causes were shown, the owner said: "저는 진짜 제대로 하고싶은데" (English: "I want to do this truly properly").

A hover is where an author reads the language. The ambient library is TypeScript's emulation of WGSL, and today the hover shows the emulation. The author sees `a0`, `<f32, 0, 1>` and `number`, which are the machinery and not the language. A DOM hover shows the names a reader can look up, a sentence for each parameter and the page that defines the name. The defects above are each one reason the hover differs.

### Decisions this proposal makes

Each decision names what it rests on. The owner's open question is Question 1, below.

- **D1. One format.** Every kind of name has the seven sections, in one order. Reason: the two paths of `getHover` give two formats for one feature (defect 4). The ASD-STE100 principle "one term for one thing" of `CLAUDE.md` applies to a format as to a word.
- **D2. A resolved overload at a call, and no count.** At a call the compiler lowered, the hover shows the overload the compiler resolved, in the compiler's types. Reason: Rule 12.7 says the type in the editor is the compiler's. `CompileTsSourceResult.expressions` records the type of each argument and of the call. Away from a call, the hover shows the first concrete overload and `(+N overloads)`, as TypeScript and `lib.dom.d.ts` do. Signature help lists them all.
- **D3. WGSL's parameter names, in the one table.** `scripts/bake-coredef.ts` reads the WGSL specification at the commit of `wgsl-names.json` beside `core.def`, and writes the specification's parameter names into the rows of `COREDEF`. A row of `core.def` and a declaration of the specification are matched by the name, the number of parameters and the shape of each parameter type. A row with no unique match stops the bake and names the row. `NAMED` and the `a${i}` fallback of `builtin-signatures.ts` are deleted. The hand-written declarations of `src/language-service/ambient/` (the math special forms, the constructors, the textures) take their names from `COREDEF` through one function of `src/core/builtins/`. A TypeShade extension of §9.3 keeps the names its declaration writes. A `Math` member keeps ECMAScript's names (`x`, `y`), as Rule 2.1 (b) takes the member from ECMAScript. Reasons: Rule 2.1 says a name with a source "has a meaning an author can look up", and the specification link of the hover lands on the same names. `COREDEF` is a module that ships with the package; `wgsl-names.json` is a fixture that `package.json` leaves out (`"!**/spec-conformance/fixtures"`), so the hover cannot read it at run time.
- **D4. The anchors are baked, not computed.** `scripts/bake-wgsl-names.ts` already reads each section id of the specification. It also writes a module of the anchors that ships, `src/language-service/docs/wgsl-anchors.ts`, generated and never edited by hand. Reason: the specification's ids do not follow one pattern (`#clamp` beside `#normalize-builtin`).
- **D5. The parameter documentation is a table of its own, rendered into `SHADE_DTS`.** A new table of `src/language-service/docs/` holds, for each documented function and `Math` member, a text for each parameter by its name and a text for the result. It is not exported. `renderJSDoc` writes the texts into the ambient library as `@param` and `@returns` tags, so a reader of `SHADE_DTS` (the site, the editor extension) gets them with no new export. The summary tables keep their type, `Readonly<Record<string, string>>`, so no export is reshaped. Each summary sentence is edited to name an argument by its parameter name (`clamp`: `e`, `low`, `high`). The table is split by family into files of 400 lines or fewer (`CLAUDE.md`, File size).
- **D6. One source for the three features.** Reason: TypeScript's quick info feeds signature help and completion, so three texts drift today. Change 0198 rebuilds the three on the 7.1 Checker, and this change gives the rebuilt features one model of a name.
- **D7. The spelling of `Math`'s members.** The owner of a member reads `Math`, not `MathObject`: `(method) Math.sin`. `Math` is the name the author writes. `MathObject` stays the type of `Math` (`const Math: MathObject`), since the change renames no declaration.

### Alternatives considered

- **Rewrite the ambient library so that TypeScript's own quick info looks clean.** Not chosen. The emulation needs generics and `number` for TypeScript to check a call (literals are `number` to TypeScript; Rule 12.7 records that exception). A declaration that prints cleanly checks less. After change 0198 the quick info is TypeShade's own code on the Checker in any case.
- **Show every concrete overload in the hover.** Not chosen. `clamp` has more than ten. Signature help shows them, one at a time.
- **Keep `a0` and document each parameter in prose.** Not chosen. The names would still differ from the specification that the link opens.
- **Take the parameter names from Tint's `core.def` alone.** Not possible. `core.def` names no parameter of 375 rows.
- **A second list of names beside `COREDEF`.** Not chosen. `NAMED` is such a list today, and it covers 14 names of about 170.

### Question 1, for the owner: how a vector or a matrix type is spelled in the editor

No rule and no entry of `docs/owner-decisions.md` decides the spelling, and the repository uses both today.

- `spellShaderType` gives `vec3<f32>` for every name the front end declared. `docs/language-service-api.md` writes `(property) L.dir: vec3<f32>`.
- The ambient library declares `vec3`, `vec3i` and `mat4x4`. A builtin, a class member (surface §26: `(method) Ray.at(t: f32): vec3`), a type hover and every `TYPE_DOCS` row use them.
- Surface §1 says a remedy names a vector "`vec4` … and not by the compiler's internal key (`vec4<f32>`)".
- Change 0155 made `vec3<f32>` a spelling an author may write. The owner chose its reading A on 2026-12-01 ("승인"). Its reading B, that `vec3<f32>` is an internal key, was not chosen. So both spellings are the author's, and change 0155 did not decide which one the editor shows.

The example is one line that an author writes and hovers:

```ts
function shade(c: vec3<f32>): vec3 { return normalize(c); }
```

1. **Recommended: A. The ambient library's names everywhere.** Hover on `shade`: `function shade(c: vec3): vec3`. Hover on `normalize`: `function normalize(e: vec3): vec3`. `vec3<i32>` reads `vec3i`, `mat4x4<f32>` reads `mat4x4`, `vec3<f64>` reads `vec3f64`. Reason: one spelling in the hover, the completion, the type hover, `TYPE_DOCS`, the remedies of the diagnostics and the reference pages. It is the shorter spelling that the examples and `AUTHORING.md` write. Risk: an author who wrote `vec3<f32>` reads `vec3`; both name one type (change 0155). Cost: about 69 expected texts in about 26 test files change (an estimate from a search at `780f3bc`; the implementation measures the list). It can be undone by a later change of the spelling function.
2. **B. WGSL's type-generator everywhere.** Hover on `shade`: `function shade(c: vec3<f32>): vec3<f32>`. Hover on `normalize`: `function normalize(e: vec3<f32>): vec3<f32>`. Reason: the form of the WGSL specification and of the emitted WGSL. Risk: the remedies of the diagnostics and the type rows still say `vec3`, so the two would disagree unless they change too (surface §1, surface §26, `TYPE_DOCS`, the hover tests of class members and builtins). Cost: every builtin hover and every class-member hover text changes. It can be undone in the same way.
3. **C. As the declaration writes it.** Hover on `shade`: `function shade(c: vec3<f32>): vec3`. Hover on `normalize`: `function normalize(e: vec3): vec3`. Risk: one type has two spellings in one file, which is the defect 5 that this change removes. Not recommended.

This is a choice of meaning that no entry answers, so it stays with the owner (OD-14, "What stays with the owner"). The proposal does not take a side until the owner answers.

## Owner's decisions

This proposal rests on these entries and reverses none.

- **OD-1.** A `"use typeshade"` file is read by TypeShade's own compiler and language service. What TypeScript's quick info prints for the emulation is not a criterion. The hover shows the language.
- **OD-3.** The change adds no construct and no name. It removes what the author had to decode (`a0`, `<f32, 0, 1>`, `number`), which is the compiler's work to hide.
- **OD-4 and OD-14.** This record shows each before and after. Question 1 is a choice of meaning that no entry answers, so the owner decides it before the implementation. The other decisions follow from Rule 12.7, Rule 2.1 and the operating rules of `CLAUDE.md`, and the agent reports them after the merge.
- **OD-6.** Nothing is released. A hover text changes with no warning release.
- **OD-7.** At a call of literals, the hover shows the type the compiler chose.
- **OD-14, change 4.** The owner's answer to Question 1 covers the merge of this proposal once the reviews and the required checks pass.
- **OD-17.** The orchestrating agent merges the implementation when its checks are green.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no diagnostic code and no surface form. It adds one sentence to Rule 12.7, which states what the editor shows. The compiler's output does not change.

## What it touches

- **Rule 12.7** (`docs/language-design.md`): the sentence of "Rule 12.7, proposed text". Its "Enforced by" list gains the tests below. `bun run reqs:sync` and `python scripts/doorstop-check.py -C` run after the edit.
- **Surface §49** (`docs/use-typeshade-surface.md`): the sentence "`atan2(a, b)` on two `f32` values hovers as `atan2<f32, f32>(a0: f32, a1: f32): f32`" becomes "hovers as `function atan2(y: f32, x: f32): f32`". The declaration it quotes keeps its type parameters, with the names `y` and `x`. If the owner answers B to Question 1, the proposal is amended before acceptance to add surface §1 and §26.
- **Not a criterion, changed in the same pull requests:** `docs/language-service-api.md` (the `getHover` row, the paragraphs on the documentation and on spelling, and the false sentence of defect 7); `src/AGENTS.md` where it describes hover.
- **Exports:** none. `TypeshadeHover`, `TypeshadeCompletionItem` and `TypeshadeSignatureHelp` keep their shapes. `FUNCTION_DOCS` and the other five tables keep their type. `SHADE_DTS` stays a string; its text changes (parameter names, tags).
- **Names:** none. A parameter name is not an author-facing name (§2.1 lists a type, a type generator, a function, a decorator, a constant and a member). `src/__api__/author-names.md` does not change.
- **Codes and examples:** none.

### Implementation, in this order

1. Bake the parameter names into `COREDEF` and the anchors into `wgsl-anchors.ts` (D3, D4). Delete `NAMED`. The ambient library's declarations take the new names.
2. Build the one model of a name and its renderer under `src/language-service/hover/`, on the 7.1 Checker of change 0198 (D1, D2, D6). Move signature help and completion onto it. `hover.ts` is at 367 lines; the new code goes into files of its own.
3. Write the parameter and result texts for 190 functions and 41 `Math` members, and edit each summary to name its parameters (D5). One pull request for each family of the site's `LANGUAGE_FAMILIES` is the expected split.
4. Apply the answer to Question 1 in `spellShaderType`.
5. Edit Rule 12.7, surface §49 and `docs/language-service-api.md`.

### Draft impact estimate

- **Known.** 89 test files read a hover. The texts that change by format are in `src/language-service/docs-shared.test.ts`, `hover-linked-names.test.ts`, `hover-spelling.test.ts`, `navigation.test.ts`, `ambient-parity-math-object.test.ts`, `ambient-matrix-math-forms.test.ts`, `signature.test.ts`, `builtin-signatures.test.ts` and `builtin-signatures-invariants.test.ts`. Under answer A, the hover texts with `vecN<f32>`, `matNxM<f32>` or `vecN<f64>` change too: a search at `780f3bc` found candidates in 26 files, `src/compiler/ts/lower/return-location.test.ts`, `src/compiler/ts/function-shadowing.test.ts` and `src/compiler/ts/lower/expression-call/args.test.ts` the largest. That search also counts lines that are not hover texts, so the number is an estimate. Each pull request lists every changed text with its cause and bakes none blindly, as change 0198 requires of itself.
- **Known.** The documentation work is 231 entries of parameter and result text, and 190 plus 41 summaries to read for parameter names.
- **Estimate.** Four to six pull requests: the bake, the renderer with signature help and completion, the spelling, and the documentation in two or three batches. The cost of each session is unknown. The basis for a range is `CLAUDE.md` (Sessions and the usage budget): a session of one task cost 0.4 to 13 US dollars, and a long session 47 to 93. The documentation batches are the largest part.
- **Dependency.** Change 0198 rebuilds hover, signature help and completion on the 7.1 Checker and keeps every text (its Decision 3). This change starts after #2367 merges, on the Checker API. It does not touch the classic `ts.LanguageService` calls (`getQuickInfoAtPosition`, `getSignatureHelpItems`, `getCompletionsAtPosition`), which 7.1 does not have. Change 0198 keeps the texts, so this change owns every text change of the hover, the signature help and the completion.
- **Dependency.** A link to the site needs a page. The site builds a page for each key of the six tables at its pin, so a new `CONSTANT_DOCS.Math` row gives a new page `/reference/constants/Math/` when the site moves its pin.
- **Decision before acceptance.** Question 1.

### Verification plan

These are required evidence for the implementation. None has run.

1. **Both halves (Rule 12.7, `CLAUDE.md` "A test reads both halves").** A new test file, `src/language-service/hover-format.test.ts`, reads the example program of this record with `bothTake`, so `compile()` and the editor take it with no diagnostic. It then asserts each hover text of "Before and after" exactly.
2. **The resolved overload is the compiler's.** For each `SUPPORTED` row's witness of `src/core/spec-conformance/coredef-overloads.test.ts`, a test hovers the callee and asserts that the line names the row's WGSL parameter names and that its parameter and result types are `spellShaderType` of the types `CompileTsSourceResult.expressions` records for the arguments and the call.
3. **No emulation shows.** For every key of `FUNCTION_DOCS` and `MATH_MEMBER_DOCS`, at a call and away from one, the hover's signature line matches none of `number`, a literal type, `<…>` after the function's name, `Numeric`, `Vec64Any`, `VecFor3`, `ScalarOf`, `ReadView` or `/\ba\d+\b/`.
4. **One text in three places.** For every key of `FUNCTION_DOCS`, the hover's signature line at a call equals the active signature's label of signature help at the same call, with `function ` before it. The completion item's `detail` equals the hover's signature line away from a call. Its `documentation` equals sections 3 to 7 of that hover.
5. **The parameters.** For every documented function and `Math` member, the names of the `@param` entries equal the declaration's parameter names, in order. Every name the summary writes in backticks and that is a parameter of another overload of the name is a parameter of this one. A row of `COREDEF` whose name is `p0`, `p1`, … and that the overlay marks `SUPPORTED` fails `builtin-signatures-invariants.test.ts`.
6. **The links.** Every anchor of `wgsl-anchors.ts` is a section id of the specification at its commit (the bake checks it). Every documented name of source (a) has an anchor. Every page link is `https://typeshade.dev/reference/<kind>/<name>/` for a key of the table of `<kind>`.
7. **The author's tags.** A user function with `@param`, `@returns` and `@see` shows each, as in "Before and after".
8. **The gates.** The gates of `AGENTS.md#tests` that the change reaches, `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C` and `bun scripts/changes.ts --base origin/main`.

### Independent review record

Not performed. Before the owner decides, an agent that did not write this proposal reviews it against `changes/README.md` (Independent review), and the findings and their answers are recorded here.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's answer to Question 1 with its date and words, the independent review, the merge reference of the proposal's pull request, the revision accepted, and the final front matter (surface §1 and §26 are added if the answer is B).

### Configuration and validation record

This record does not yet apply. Delivery will require, for each implementing pull request: the accepted revision of this proposal, the commits with `Change: 0201`, the configuration (the commit of `main`, Bun and TypeScript versions, the specification commit of the bake), the result of each check of the verification plan with its date, and the list of changed hover, signature help and completion texts with their causes.

### Deviations

None recorded. The proposal is a draft.

## What it owes downstream

- **typeshade.github.io.** `src/lib/language-reference.ts` parses `SHADE_DTS` for each reference page: the Syntax frame and the Parameters and Return value sections. After the pin, those show the WGSL parameter names (`e`, `low`, `high`) where they showed `a0`, `a1`, `a2`, and the declarations carry `@param` and `@returns` tags that the Parameters section can show. The site's build should fail when a link that the compiler's hover gives has no page. The Playground's hover, signature help and completion change with the pin. The new `CONSTANT_DOCS.Math` row gives a new page. `compiler-changes.md` records `0201`. Only `src/lib/language-reference.ts` and `src/components/pages/LanguageBuiltinsPage.astro` were read for this draft; the guide pages that quote a hover text (`a0`, `hovers as`) are not searched.
- **vscode-typeshade.** The extension shows the bundled language service's hover, signature help and completion. It owes a check that the Markdown links of the references line open, a search of its tests and of `plugins/typeshade/skills/typeshade/references/language.md` for `a0`, `a1` and TypeScript generic hover texts, and the pin. `compiler-changes.md` records `0201`. Not searched.
- **radiance, typenn, typecv, typeaudio.** No work is expected: none of them reads a hover text. Not searched.
