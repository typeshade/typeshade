---
id: "0217"
title: A type name that the file declares is the file's, also when it is a builtin type name
status: implemented
rules:
  - "4.2"
  - "9.5"
surface:
  - 2
  - 7
  - 28
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Any text that says a builtin type name wins over a declaration of the file. Not searched. compiler-changes.md records 0217
  - repo: vscode-typeshade
    what: Any skill text that says the same. Not searched. compiler-changes.md records 0217
---

**Document control**

| Field                         | Record                                                                                                                            |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0217, `implemented`.                                                                                                       |
| Date and attribution          | 2026-12-24, KST (authorship). Written by an agent session for deviation 29 of change 0201.                                        |
| Applicability / Effectivity   | Rules 4.2 and 9.5; surface §2, §7 and §28; `src/compiler/ts/`; the language service. All targets. No release version is assigned. |
| Review baseline               | `main` at `690d9de46`. The measurements ran at that commit, with Bun 1.5.0 and TypeScript 7.1.2.                                  |
| Review and revision authority | Pull request #3194. Git records the revisions. Pull request review and merge records hold the decisions.                          |

## What changes

```ts
"use typeshade";
export interface vec3 {
  q: f32;
}
export function f(v: vec3): f32 {
  return v.q;
}
```

|        | `compile()`                                            | The editor                                                        |
| ------ | ------------------------------------------------------ | ----------------------------------------------------------------- |
| Before | `TS8022`: `.q — 'q' is not a component (xyzw / rgba).` | `TS8022`, the compiler's diagnostic. TypeScript takes the program |
| After  | takes it                                               | takes it                                                          |

**The rule in one sentence: in a file, where a type stands, a name is what TypeScript's lookup finds, and a declaration of the
file hides a builtin type.**

### 1. A module

A module is a file with an `import` or an `export`.

- **The scope is the file.** A declaration in one file never changes a builtin name in another. The linker joins the files into one
  scope, so it gives a declaration of a builtin type name a name of its own. Today's reading hides this need. Measured with the
  prototype below:
  - A library's private `interface vec3 { x: f32; y: f32; z: f32 }` turns the importer's `f(v: vec3)` into `fn f(v: vec3_)`.
    Neither half reports it.
  - A library's `enum f32` turns the importer's `a: f32` into an `i32` (`TS8003`).
  - `import { vec3 as V }` turns the importer's own `w: vec3` into the struct.
- The declaration wins in each place of its scope where a type may stand: `interface`, `class`, `type`, `enum`, an imported type
  and a type parameter.
- **Builtin type name** means each type name that the ambient library declares. `Map`, `Set`, `Record`, `Pick` and `Array` are
  such names. `inout` and `out` are in `BUILTIN_TYPE_NAMES`, but the library does not declare them.
- A declaration that takes no argument takes none. `vec3<f32>` with `interface vec3`, `array<f32, 4>` with `interface array` and
  `uniform<vec4>` with `interface uniform` are refused (TypeScript's `TS2315`). `compile()` takes all three today. The editor
  refuses the last two. For `vec3<f32>`, `projection/vector-type-arguments.ts` erases `<f32>` before TypeScript reads the file.
- A generic declaration takes its arguments: `class vec3<T>` with `vec3<f32>`. Today `compile()` takes it, and the editor refuses
  it for the same reason (`TS2314`, `TS8019`).
- A generic alias keeps its refusal (`TS8002`, type arguments are not supported yet), also under a builtin name. Today
  `type array<T> = T` with `array<f32>`, and `type Map<K, V> = K` with `Map<f32, f32>`, read the builtin (`TS8003`).
- A struct that contains itself is refused: under the reading, `interface f32 { q: f32 }` is one.
- A local `interface` stays refused (`TS8099`). A type in a namespace or in `declare global` stays refused (`TS8014`), with no
  second error. The prototype adds a false `TS8002` `Unknown type "vec3"` there.

### 2. Type and value are two spaces

TypeScript looks up a type name and a value name separately. The compiler does the same. WGSL does not: it hides both together.

- After `interface vec3` or `type vec3 = …`, the value `vec3(1.)` is the builtin constructor, as today.
- Its result has the builtin type. It is not the file's `vec3`. So `const a: vec3 = vec3(1., 2., 3.)` is refused in both halves.
  Today `compile()` takes it, and the editor reports `TS2741`.
- Each sentence that prints two types tells them apart. A prototype prints `declared vec3, got vec3`, which does not.
- **A call of a class, an enum or a namespace is refused in both halves, also under a builtin function's name.** The sentence is
  that of surface §28 for the kind, for example `"vec3" is a class, not a value. Build one with "new vec3(...)".` It rests on
  surface §28, Rule 12.7 and OD-13. It is delivered in a change of its own (`Change: none, surface §28`).

| `vec3(…)` after      | `compile()` today | The editor today   |
| -------------------- | ----------------- | ------------------ |
| `class vec3`         | takes the builtin | `TS2348`           |
| `enum vec3`          | takes the builtin | takes              |
| `namespace vec3`     | takes the builtin | takes              |
| `class Foo`, `Foo()` | `TS8004`          | `TS8004`, `TS2348` |

The editor takes the enum because the library declares an empty `interface Function {}`. TypeScript then reads the call as
untyped. With one member in that interface, TypeScript reports `TS2349`.

### 3. A file with no `import` or `export`

TypeScript puts such a file in one scope with the library. A declaration of a library name does not hide it: it collides or it
merges.

| The author writes                                               | TypeScript                   | After                       |
| --------------------------------------------------------------- | ---------------------------- | --------------------------- |
| `type`, `class` or `enum` of a builtin type name                | `TS2300`, `TS2813`, `TS2567` | refused in both halves      |
| `interface` of an alias or generic name (`vec3f`, `f32`, `Map`) | `TS2300` or `TS2428`         | refused in both halves      |
| `interface` of a vector name (`vec2` to `vec4f64`, 15 names)    | merges it with the vector    | the rule below              |
| `interface` of an empty library interface (`Number`, `Object`)  | merges it, with no error     | the file's struct, as today |
| a type parameter `<vec3>`                                       | hides the library's          | the file's, as in a module  |

**A merged vector `interface`.** When each member is a member of the vector with the same type, the declaration is the vector, and
it is read as today. Any other member has no meaning on the GPU, and the declaration is refused with its reason (OD-13).

- `interface vec3 { xy: vec2 }` is taken.
- `interface vec3 { extra: f32 }`, `{ xy: f32 }` and `{ len(): f32 }` are refused. Each compiles today.
- A member that TypeScript refuses is refused too: `{ x: i32 }` (`TS2717`), `{ readonly x: f32 }` (`TS2687`). `compile()` takes
  both today.
- An empty `interface vec3 {}` adds nothing, so it is the vector. Today `TS8010` refuses it.

The refusals use `TS8023` (a name declared twice). The sentence names `export {}` or a new name as the edit. The agent chooses the
words (OD-14, change 3). With `export {}` the file is a module, and section 1 applies.

`Console`, `MathObject` and `SymbolConstructor` are library interfaces with members, and are not measured. The implementation
measures them and applies the vector's rule.

### 4. Delivery in two stages

The reading reaches the linker, the editor's projection, the host view, generics and hover.

**Stage 1.** In a module, a declaration of a builtin type name that is not read yet is refused in both halves, on its name. The
sentence says "not supported yet" (OD-9, OD-10). The code is `TS8099`. No declaration is dropped with no word (OD-13).

| Stage 1, in a module                                                                       | Result  |
| ------------------------------------------------------------------------------------------ | ------- |
| `interface`, `class`, `type` or `enum` of a name that the builtin wins today               | refused |
| `builtin` or `location` as a declared name or a type parameter                             | refused |
| a generic declaration of `vec2`, `vec3`, `vec4`, or a generic alias of a builtin name      | refused |
| a bare `array`, `atomic`, `uniform`, `storage`, `texture_2d`, `Map` and the like, as today | taken   |
| a generic class of such a name (`class array<T>`)                                          | taken   |
| any other type parameter                                                                   | taken   |
| an alias of the same type (`type f32 = number`, `type vec3 = vec3f`)                       | taken   |

**Cost.** A program that declares a builtin type name and compiles today by luck is refused in stage 1:

```ts
"use typeshade";
export interface vec3 { q: f32 }
export function f(v: vec3): f32 { return v.x; }
```

The declaration is also refused where no line uses it as a type. `src/compiler/ts/type-alias.test.ts` and two cases of
`link/constructor-names.test.ts` declare such names. The full count is unknown.

**Stage 2.** The reading: sections 1 and 3, and these.

- **The linker** gives the declaration a name of its own.
- **The editor's projection** (`projection/spelling.ts`, `ambientSpelling` and `memberSpelling`) writes inferred builtin types into
  the text as `vec3` or `f32`, and a declared name captures them. It needs a way to name the library's type that no declaration of
  the file captures. This is design work of stage 2. The capture happens today: with `interface vec3`,
  `const a = vec3f(1.) * 2.; return a;` compiles, and the editor reports `TS2322` and `TS2740`.
- **The host view** imports the library's type under an alias. A test type-checks the view. With the prototype, the view of
  `f(v: vec3, w: vec3f)` imports `vec3` and declares `vec3`, so `w` has the wrong type.
- **Generics:** `typeSuffix` and `instanceName` (`generics.ts`) give `Box<vec3>` and `Box<vec3f>` one name. With the prototype this
  is a false `TS8003`.
- **Hover** on `v: vec3` shows the file's declaration. Today it documents the builtin and links WGSL.
- **Emitted names:** Rule 3.2 already covers them. With the prototype, `interface vec3` emits `struct vec3_` in WGSL and GLSL.

Each type keeps another spelling where one exists (`vec3f` for `vec3`). A scalar has none: a file that declares `f32` cannot write
the builtin `f32` as a type. This is a cost.

## Why

Deviation 29 of change 0201 shows the two readings. The documents disagree too:

- Rule 4.2 says that a builtin type name wins over an alias.
- Surface §28 says that a name the file declares is the file's, whatever it spells.
- Surface §2 says that a builtin name wins over an alias of the same name.
- Change 0008 says: "A name the file declares is never refused for its spelling."

TypeScript reads a module declaration as the file's. WGSL lets a module declaration hide a predeclared name.

**The rejected choice:** the builtin wins, and the compiler refuses the declaration. It refuses a form that TypeScript and WGSL
read with one meaning (OD-12).

**The risk:** in such a file `vec3` is not the vector, and a reader can miss it. The rationale of Rule 4.2 guarded against this.

**Undo:** revert the implementing pull request and the rule text. After a release, a program that declares a builtin name would
then change its meaning, and Rules 13.9 and 13.10 would apply. Nothing is released yet (OD-6).

### Measured at `690d9de46`

Each program declares one name and uses it as the type of a parameter. Names: `vec3`, `vec3f`, `mat3`, `mat3x3`, `f32`, `i32`,
`u32`, `bool`, `f64`, `array`, `texture_2d`, `sampler`, `atomic`, `uniform`, `storage`, `builtin`, `location`.
"Vector group" is `vec3` to `f64` in that list, plus `sampler`. "Generic group" is `array`, `texture_2d`, `atomic`, `uniform`,
`storage`. "Attribute group" is `builtin`, `location`.

In a module, TypeScript reports no error for the declaration or its use, except where a declaration refers to itself. "Generic"
rows hold for the bare name only. A generic form reads the builtin (section 1).

| Module, declaration kind        | Name group              | `compile()` and the editor today                         |
| ------------------------------- | ----------------------- | -------------------------------------------------------- |
| `interface`, `type {…}`, import | vector                  | both `TS8022`: the builtin wins                          |
|                                 | generic, bare name      | both take: the file's already wins                       |
|                                 | attribute               | both `TS8028`: read as the attribute                     |
| `class`                         | as `interface`          | as `interface`; for `f32` the editor adds `TS2322`       |
| `type X = vec2u`                | vector                  | both `TS8003`: the builtin wins                          |
|                                 | generic, attribute      | take, take; both `TS8028`                                |
| `enum`                          | vector, not `i32`/`u32` | both `TS8003`: the builtin wins                          |
|                                 | `i32`, `u32`, generic   | both take (an enum is an `i32`, so the test cannot tell) |
|                                 | attribute               | both `TS8028`                                            |
| type parameter                  | vector, generic         | both take: the file's already wins                       |
|                                 | attribute               | both `TS8028`                                            |
| local `interface`               | all                     | both `TS8099` and `TS8022`: not supported yet            |

| File with no `import` or `export` | Name               | `compile()`                 | The editor                     |
| --------------------------------- | ------------------ | --------------------------- | ------------------------------ |
| `interface`                       | `vec3`             | `TS8022`                    | `TS8022`; TypeScript merges    |
| `class`                           | `vec3`             | `TS8022`                    | `TS2813`, `TS8022`             |
| `interface`, `class`, `type`      | other vector group | `TS8022` or `TS8003`        | adds `TS2300`                  |
| `type`                            | `vec3`             | `TS8003`                    | `TS2300`, `TS8003`             |
| `interface`, `class`, `type`      | generic            | takes                       | `TS2300`                       |
| `enum`                            | each               | takes, `TS8003` or `TS8028` | `TS2567`                       |
| each                              | attribute          | `TS8028`                    | `TS2300` or `TS2567`, `TS8028` |
| type parameter, local             | each               | as in a module              | as in a module                 |

The prototype is one condition in `mapType` of `src/compiler/ts/type-map.ts`: the scalar and vector table yields when the file
declares the name. It is not the implementation. With it, one test fails of the 152 in the alias, struct and constructor files:
"a builtin name still wins". Three tests of `swizzle-features.test.ts` fail. The full test suite did not run.

Under the rule of section 3, five cases of that file change, each a merged `interface vec3`: `{ extra: f32 }` (two cases),
`{ ww: f32 }` (one) and `{ xy: f32 }` (two). The last two test a rename, and can keep it with `{ xy: vec2 }`.

### Places that read a type by its spelling

**The method to find them:** run each test program with a neutral name and with the builtin name. Compare the diagnostics of both
halves, the CPU value and the emitted text. The list below is from a text search and from that comparison. It can be incomplete.

- `src/compiler/ts/type-map.ts`: the handle table, the scalar and vector table, `array`, `uniform` and `storage`, the attribute
  types, `vec3<T>`, textures, matrices and the element names that these read. `declaredTypeNamesOf` has no scope.
- `type-map/atomic.ts`, `type-map/matrix.ts`, `attribute-types.ts`, `builtin-check.ts`, `builtin-type-form.ts`,
  `local-numeric-inference.ts`, `bindings.ts`, `module-vars.ts`, `overrides.ts`, `generics.ts`, `host-view.ts`,
  `options-object/refuse.ts`, `source-types/element-type.ts`.
- `abstract-const.ts` and `abstract-const/` (`number-of.ts`, `float-taken.ts`, `float-valued.ts`, `written-syntax.ts`
  `scalarOfTypeText`, `known-value/written-kind.ts`, `known-value/run-time.ts`).
- `object-reference/places.ts`, `object-reference/absent.ts`, `link/statements.ts`, `link/plain-uses.ts`, `link/array-sizes.ts`.
- `lower/`: `written-shape.ts`, `readonly-promise.ts`, `return-location.ts`, `two-reading-value.ts`, `new-target.ts`,
  `expression-prop.ts`, `function-signature/`, `function/type-arguments.ts`, `function/type-constraints.ts`.
- `type-parameters/constraints.ts`, `type-parameters/member-reads.ts`.
- The language service: `projection/`, `quick-info/type-node-text.ts`, `diagnostics/refused-attributes.ts`,
  `diagnostics/same-mistake-spans.ts`, `diagnostics/filter-predicates.ts`, `hover/checker-type.ts`,
  `definition/definition-entries.ts`.

## Owner's decisions

This proposal reverses no entry. It rests on these.

- OD-1: TypeShade is its own language. This proposal follows TypeScript's lookup by the owner's decision, not by duty.
- OD-3: the author learns one lookup rule and no exception for builtin names.
- OD-4: the example above was shown to the owner before the decision.
- OD-9, OD-10: stage 1 refuses as "not supported yet".
- OD-12: in a type position, TypeScript and WGSL read the module form with one meaning, so it is read. Section 2 follows
  TypeScript, not WGSL.
- OD-13: a merged member with no meaning on the GPU is refused with its reason.

## Why the compiler cannot do it

The proposal adds no name and no code. It changes which declaration a name means. The compiler could keep the builtin and
rename the author's type, but then `v.q` has no meaning. The author states the meaning by the declaration.

## What it touches

- Rule 4.2: the sentence "A builtin type name must win over an alias of the same name" becomes the rule of sections 1 and 3, and
  its rationale changes.
- Rule 9.5: the last sentence of its second paragraph says that a builtin type name keeps its meaning in a type position. It gains
  "unless the file declares a type of the name". The value-constructor clause does not change.
- Surface §2: the sentence on `type vec3 = f32`. Surface §7: the row on a name that the file declares. Surface §28: the case of a
  file with no `import` or `export`.
- `docs/language-service-api.md`, the `TS8023` row: a name that the library declares.
- Implementation: stage 1, the refusal. Stage 2, one lookup for type names with a scope, the linker, the projection, the host view,
  generics and hover.

Each test asserts both halves (`src/testing/both-halves.ts`).

- **Stage 1 tests:** each row of the stage 1 table. A declaration in a library. A namespace and a `declare global` program, with no
  false second error.
- **Stage 2 tests, emit and CPU value:** a library's private `interface vec3` and `enum f32`; `import { vec3 as V }` beside
  `w: vec3`; `Box<vec3>` beside `Box<vec3f>`; a struct called `vec3` through the compile gate.
- **Stage 2 tests, editor:** inferred builtin types beside each declared name; hover on `v: vec3`.
- **Stage 2 tests, other:** the host view is type-checked; `vec3<f32>`, `array<f32, 4>` and `class vec3<T>`; each row of section 3.
- `bun run reqs:sync` and the Doorstop check.

### Draft impact estimate

- Compatibility: stage 1 refuses programs that compile today. Stage 2 changes what `type vec3 = f32` means. Section 3 refuses
  merged members that compile today. Nothing is released yet (OD-6).
- Dependencies: none. No new diagnostic code.
- Duration and cost: unknown.

### Independent review record

A second agent reviewed `09ae36b17` on 2026-12-24 (KST). The author ran the reviewer's probes and checked each fact below.

| Finding                                                                 | Disposition                                |
| ----------------------------------------------------------------------- | ------------------------------------------ |
| B1. Linked files share one scope                                        | fixed: section 1, stage 2 tests            |
| B2. The projection's inferred types are captured                        | fixed: named as stage 2 design work        |
| B3. The host view declares and imports one name                         | fixed: stage 2 requirement                 |
| B4. "No form has one meaning" was false                                 | fixed: the merged vector rule of section 3 |
| S1. The editor erases `<f32>`; generic declarations                     | fixed: section 1                           |
| S2. The generic group wins for the bare name only                       | fixed: the tables                          |
| S3. `Box<vec3>` and `Box<vec3f>` collide                                | fixed: stage 2                             |
| S4. `interface Function {}` is declared, and empty                      | fixed: section 2                           |
| S5. The call of a class or enum is no question for the owner            | settled: section 2, a change of its own    |
| S6. Hover documents the builtin                                         | fixed: stage 2                             |
| S7. Five swizzle cases, not three, change                               | fixed: below the tables                    |
| S8, S9. Which names the rule covers                                     | fixed: the names that the library declares |
| S10. WGSL hides type and value alike                                    | fixed: the OD-12 line                      |
| S11. Readers and the method were missing                                | fixed: the list                            |
| M1 to M7. Self-containing struct, two-type sentences, quotes, namespace | fixed                                      |

### Approval and plan record

- Decision: on 2026-12-24 (KST), in the conversation, the agent asked: "1번으로 정하고, 규칙 4.2를 바꾸는 제안서를 … 올릴까요?"
  (English: "Shall I take option 1 and open a proposal that changes Rule 4.2?"). The owner answered "네".
- Scope of the answer: option 1, a type name that the file declares is the file's, also when it is a builtin type name; the example
  above; the case of a file with no `import` or `export` is settled by this proposal.
- Second decision: on 2026-12-24 (KST), the agent showed the delivery in two stages with the program that stage 1 refuses
  (section 4), and the rule for a file with no `import` or `export` with its examples (section 3). The agent asked: "두 가지를
  이대로 정하고, 제안서 0217을 승인 상태로 바꿔 검사가 통과하면 #3194를 `main`에 병합할까요?" (English: "Shall I settle both as they
  are, set proposal 0217 to accepted, and merge #3194 into `main` when the checks pass?"). The owner answered "네".
- Responsibility and milestones: unassigned.

### Configuration and validation record

**Section 3 is delivered** in pull request #3270. **Stage 2 is delivered** in two pull requests: #3291 gives a declaration that
hides a library type a name of its own and prepares the projection and the host view, and the pull request that holds this record
removes the refusal of stage 1. Their commits and the results of their checks are in those pull requests.

How stage 2 was built, in place of a change of each place that reads a type by its spelling:

- The linker renames the declaration and each use whose symbol is that declaration (`type-map/hiding-declarations.ts`). A single
  file with such a declaration goes through the linker too. No reader by spelling meets a hidden name.
- The projection writes `globalThis.vec3` where the file hides `vec3`. The linker drops the prefix from inserted text only.

Validation of 2026-12-28, KST, with Bun 1.5.0 and TypeScript 7.1.2: 5,418 generated programs (41 names, each declaration kind, 33
uses) were compared with the same program under the name `Foo` for the diagnostics of both halves, the WGSL and the hover. Each
remaining difference is a program that also writes the builtin name itself. An independent review then found that a type and a
value of one name took one emitted name. #3291 gives each its own, and `link/type-and-value-names.test.ts` holds it. The `*.shade.ts` files of the repository (136) keep
their diagnostics and their WGSL.

A `class` of an empty library interface was measured against the base: diagnostics, WGSL and hover are the same for `class N`,
`declare class N` and an unused `class N`, for each of the nine names. A `type` and an `enum` of the nine names are refused,
because TypeScript reports `TS2300` and `TS2567` for them.

Deviations:

| Deviation from the approved text                                                                                                                                                                                            | Disposition                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| The `TS8023` sentences did not offer `export {}`: with it, stage 1 refused the declaration (`TS8099`).                                                                                                                      | closed: the sentences offer it                                                                   |
| A `class` of an empty library interface is taken: TypeScript merges it with no error (OD-12).                                                                                                                               | closed: OD-12 decides it                                                                         |
| Every method of `MathObject` is refused, also one spelled as the library spells it.                                                                                                                                         | open: an amendment, or a reading of that signature, closes it                                    |
| `interface Map<K, V> {}`, a generic library type with its own parameters, is refused. TypeScript merges it.                                                                                                                 | open: an amendment of the table's row, or a rule that takes it, closes it                        |
| Two non-empty `interface vec3` that an `extends` or `implements` clause names keep `TS8023` "declared more than once".                                                                                                      | open: a struct that merges their members closes it                                               |
| A member type that the compiler cannot read takes the compiler's report, only for a struct that the file uses.                                                                                                              | open: a check of the member types of every struct closes it                                      |
| A generic interface or type alias as a base keeps the compiler's `TS8010` in place of `TS8023`, only when the file uses the vector.                                                                                         | open: a compiler that reads a generic base closes it                                             |
| A mistake that only TypeScript reports, in a statement that reaches the refused name, shows after the rename.                                                                                                               | open: a filter that reads each TypeScript error's cause closes it                                |
| A type parameter named `builtin` or `location` took the `TS8099` sentence of a module.                                                                                                                                      | closed: it is the file's                                                                         |
| Four cases of `swizzle-features.test.ts` changed, not five, and one case of `type-alias.test.ts` also changed.                                                                                                              | closed: the `ww` case passes with no change                                                      |
| The struct is emitted as `<file>_vec3`, not as `vec3_`. With `vec3_`, the optional of a struct `i32_` and of the builtin `i32` got one name.                                                                                | closed: the linker's scheme for a name that two files declare                                    |
| `reflect()` shows the emitted name of such a struct, as it does for each name that the linker changes.                                                                                                                      | open: a record of the written name beside the emitted one closes it                              |
| The call `vec3(1.)` of a `class` or an `enum` named `vec3` was refused as `TS8004` `Unknown function "vec3".`, not with the sentence of surface §28. A call of a `namespace` took the builtin in both halves.               | closed: the change of its own that section 2 names (surface §28)                                 |
| In the body of a generic function that nothing calls, the editor alone refuses such a call. `N.C()` of a class `C` of a namespace is `TS8035` `"N" has no function "C".`, with TypeScript's `2348` beside it in the editor. | open: a check of a body that no call lowers, and a sentence for a class of a namespace, close it |
| `vec3<f32>` beside `interface vec3` is two reports in the editor, `TS2315` and `TS8002`, as `Foo<f32>` is.                                                                                                                  | closed: section 1 asks for the refusal, and the name does not change it                          |
| A sentence says `builtin vec3` only where it also prints the file's `vec3`, and only for a scalar, a vector or a matrix.                                                                                                    | closed: section 2 asks to tell two printed types apart                                           |
| `type f32 = number` decides no type for a value that is assigned to it, as `type N = number` does (issue #1510). Stage 1 took it as the builtin.                                                                            | closed: section 1, the file's `f32` is an alias of `number`                                      |
| An assignment of a vector to an `enum vec3` is TypeScript's `TS2719` in the editor, `Type 'vec3' is not assignable to type 'vec3'`. The compiler's report beside it names `i32` and `vec3`.                                 | open: a text for `TS2719` that tells the two apart closes it                                     |
| `extern` keeps its refusal of a host global (surface §79). A type of the file under that name is the file's.                                                                                                                | closed: surface §79 decides it                                                                   |
| `type A = (B)` is read under any name. It was `TS8002` under a name that is not a builtin name.                                                                                                                             | closed: OD-12 decides it                                                                         |

## What it owes downstream

- `typeshade.github.io`: any text that says a builtin name wins. Pending; not searched. `compiler-changes.md` records 0217.
- `vscode-typeshade`: the same in the skill's text. Pending; not searched. `compiler-changes.md` records 0217.
