---
id: "0217"
title: A type name that the file declares is the file's, also when it is a builtin type name
status: accepted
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
| Identity and status           | Change 0217, `accepted`.                                                                                                          |
| Date and attribution          | 2026-12-24, KST (authorship). Written by an agent session for deviation 29 of change 0201.                                        |
| Applicability / Effectivity   | Rules 4.2 and 9.5; surface §2, §7 and §28; `src/compiler/ts/`; the language service. All targets. No release version is assigned. |
| Review baseline               | `main` at `690d9de46`. The measurements ran at that commit, with Bun 1.5.0 and TypeScript 7.1.2.                                  |
| Review and revision authority | No pull request is assigned. Git records the revisions. Pull request review and merge records hold the decisions.                 |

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

**The rule in one sentence: where a type stands, a name is what TypeScript's lookup finds, and a declaration of the file hides a builtin type.**

### 1. A module

A module is a file with an `import` or an `export`.

- The declaration wins in each place where a type may stand. This applies to `interface`, `class`, `type`, `enum`, an
  imported type and a type parameter.
- "Builtin type name" means each name that the compiler reads as a type: scalars, vectors, matrices, `array`, `atomic`, textures,
  samplers, `uniform`, `storage`, `builtin`, `location` and the other names of `BUILTIN_TYPE_NAMES`.
- A written argument list goes to the declaration too. With `interface vec3`, the type `vec3<f32>` is refused, because the
  declaration takes no argument (TypeScript's `TS2315`). The same holds for `array<f32, 4>` and `uniform<vec4>` when the file
  declares `array` or `uniform`. Today `compile()` takes all three. The editor refuses the last two. For `vec3<f32>` it drops
  `TS2315` and reports only the member that the builtin does not have.
- A local `interface` in a function body stays refused (`TS8099`, not supported yet). A type in a namespace stays refused (`TS8014`).

### 2. Type and value are two spaces

TypeScript looks up a type name and a value name separately. The compiler does the same.

- After `interface vec3` or `type vec3 = …`, the value `vec3(1.)` is the builtin constructor, as today.
- Its result has the builtin type. It is not the file's `vec3`. So `const a: vec3 = vec3(1., 2., 3.)` is refused in both halves.
  Today `compile()` takes it, and the editor reports `TS2741`.
- The words of the compiler's diagnostic must say which `vec3` each side is. A prototype prints
  `declared vec3, got vec3`, which does not.
- `class vec3` and `enum vec3` also declare a value. What a call of that value means is open question 1. This proposal does not
  change value lookup.

### 3. A file with no `import` or `export`

TypeScript puts such a file in one scope with the library. A declaration of a builtin type name does not hide the library's: it
collides or it merges. No form has one meaning, so each is refused (OD-13).

| The author writes                                                        | TypeScript                          | After                      |
| ------------------------------------------------------------------------ | ----------------------------------- | -------------------------- |
| `type`, `class` or `enum` of a builtin name                              | `TS2300`, `TS2813` or `TS2567`      | refused in both halves     |
| `interface` of a library alias or generic name (`vec3f`, `f32`, `array`) | `TS2300`                            | refused in both halves     |
| `interface` of a vector name (`vec2` to `vec4f64`, 15 names)             | merges it with the library's vector | refused in both halves     |
| a type parameter `<vec3>`                                                | hides the library's                 | the file's, as in a module |

The code is `TS8023` (a name declared twice). The sentence names `export {}` or a new name as the edit. The agent chooses the words
(OD-14, change 3). With `export {}` the file is a module, and section 1 applies. Measured with the prototype below:
`export {}; interface vec3 { q: f32 }` is taken by both halves.

**The merged `interface`.** `interface vec3 { extra: f32 }` could be read as the builtin vector, as today. That reading drops
`extra` with no word, because no vector has it, and `v.extra` is already refused. OD-13 does not permit the silent drop. It could
also be read as a struct, but TypeScript then still gives it the members of the vector. So the form has no single meaning.

**Cost.** A program such as the one below compiles today, and it is refused after this change.

```ts
"use typeshade";
interface vec3 {
  extra: f32;
}
function f(v: vec3) {
  return v.xy;
}
```

Three tests of `src/language-service/swizzle/swizzle-features.test.ts` hold this form (`merged`, two cases, and "an interface
merged into vec3"). They change to assert the refusal. The other neighbours in that file (`extends vec3`, an intersection, a
spread) declare no builtin name and do not change. An empty `interface vec3 {}` is already refused (`TS8010`).

### 4. Is the builtin still reachable?

- Value constructors, results of builtin functions and inferred types keep the builtin type.
- The author can write it under another spelling where one exists: `vec3f` for `vec3`, `mat3x3f` for `mat3x3`.
- A scalar (`f32`, `bool`) has no other spelling. A file that declares `f32` cannot write the builtin `f32` as a type. This is a cost.
- Hover can show `vec3` for both types. This proposal does not change hover. This is a cost.

### 5. Emitted names

Rule 3.2 already covers it: the backend gives a struct a fresh spelling when the target has the name. Today `interface array`
emits `struct array_`, and `interface vec3h` emits `struct vec3h_`. With the prototype, `interface vec3` and `class vec3` emit
`struct vec3_` in WGSL and GLSL, and the builtin stays `vec3<f32>`. The host calls and reads each name as written.

## Why

Deviation 29 of change 0201 shows the two readings. The documents disagree too:

- Rule 4.2 says that a builtin type name wins over an alias.
- Surface §28 says that a name the file declares is the file's, whatever it spells.
- Surface §2 says that a builtin name wins over an alias of the same name.
- Change 0008 says that a name the file declares resolves to the file's declaration, as TypeScript resolves it.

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

In a module, TypeScript reports no error for the declaration or its use, except where a declaration refers to itself.

| Module, declaration kind        | Name group              | `compile()` and the editor today                         |
| ------------------------------- | ----------------------- | -------------------------------------------------------- |
| `interface`, `type {…}`, import | vector                  | both `TS8022`: the builtin wins                          |
|                                 | generic                 | both take: the file's already wins                       |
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
"a builtin name still wins". Three tests of the swizzle file fail, listed above. The full test suite did not run.

### Places that read a type by its spelling

Each can misread a declared name after the change. The implementation makes them ask one lookup.

- `src/compiler/ts/type-map.ts`: the handle table (:493), the scalar and vector table (:534), `array` (:865), `uniform` and
  `storage` (:870), the attribute types (:877), `vec3<T>` (:908), textures (:918, :927), matrices (:937), and the element names
  that these read.
- Other front-end readers: `type-map/atomic.ts`, `type-map/matrix.ts`, `attribute-types.ts`, `builtin-check.ts` (:156),
  `local-numeric-inference.ts` (:111), `abstract-const.ts` (:479), `abstract-const/number-of.ts`, `abstract-const/float-taken.ts`,
  `abstract-const/known-value/written-kind.ts` (:49, it looks for an alias first), `module-vars.ts` (:116, :346), `overrides.ts`
  (:37), `link/statements.ts` (:133), `link/plain-uses.ts`, `link/array-sizes.ts`, `generics.ts` (:96),
  `object-reference/places.ts` (:106), `lower/written-shape.ts` (:153), `lower/readonly-promise.ts` (:112),
  `lower/return-location.ts` (:94, :127), `lower/two-reading-value.ts`, `lower/function-signature/`,
  `lower/function/type-arguments.ts`, `lower/function/type-constraints.ts`, `type-parameters/constraints.ts`,
  `type-parameters/member-reads.ts`.
- `host-view.ts` (:56, :560): struct names and builtin type names share one string space. This is an inference, not measured.
- `declaredTypeNamesOf` (`type-map.ts` :196) collects the names of the whole file with no scope. The lookup must follow scope.
- The language service: `diagnostics/refused-attributes.ts`, `diagnostics/same-mistake-spans.ts` (:249),
  `diagnostics/filter-predicates.ts` (:121), `hover/checker-type.ts` (:76), `definition/definition-entries.ts` (:27).

The list is from a text search. It can be incomplete.

## Open questions for the owner

1. **A call of a `class` or `enum` that has a constructor's name.** `class vec3 {…}` and then `vec3(1., 2., 3.)`.
   - Fact: TypeScript says `TS2348` for a class and `TS2349` for an enum. A value name is the file's in TypeScript.
   - Fact: for a class, `compile()` takes it as the builtin, and the editor refuses it. For an enum, both halves take it. The
     ambient library has no `interface Function`, so TypeScript reads a call of the enum object as untyped.
   - Fact: Rule 9.5 makes a constructor give way to a declared function only. A class or an enum is not a function.
   - Choice A: refuse the call in both halves, with a sentence that names `new` or another name.
   - Choice B: keep the call as the builtin constructor. The editor must then drop `TS2348`.
   - Recommendation: A, in a change of its own. One name then has one value meaning (OD-13), and `compile()` agrees with
     TypeScript (Rule 12.7). The risk is that a program that compiles today is refused. It can be undone before a release.

## Owner's decisions

This proposal reverses no entry. It rests on these.

- OD-1: TypeShade is its own language. This proposal follows TypeScript's lookup by the owner's decision, not by duty.
- OD-3: the author learns one lookup rule and no exception for builtin names.
- OD-4: the example above was shown to the owner before the decision.
- OD-12: TypeScript and WGSL read the module form with one meaning, so it is read.
- OD-13: the forms of a file with no `import` or `export` have no single meaning, so each is refused with its reason.

## Why the compiler cannot do it

The proposal adds no name and no code. It changes which declaration a name means. The compiler could keep the builtin and
rename the author's type, but then `v.q` has no meaning. The author states the meaning by the declaration.

## What it touches

- Rule 4.2: the sentence "A builtin type name must win over an alias of the same name" becomes the rule of sections 1 and 3 above,
  and its rationale changes.
- Rule 9.5: its last sentence says that a builtin type name keeps its meaning in a type position. It gains "unless the file declares a
  type of the name". The value-constructor clause does not change.
- Surface §2: the sentence on `type vec3 = f32`. Surface §7: the row on a name that the file declares. Surface §28: the paragraph
  that says such a name is the file's gains the case of a file with no `import` or `export`.
- Implementation: one lookup for type names in `src/compiler/ts/`, used by each place listed above, and the refusal of section 3.
- Validation: tests of both halves (`src/testing/both-halves.ts`), the CPU value and the compile gate for a struct called `vec3`,
  `bun run reqs:sync` and the Doorstop check.

The tests take these forms with `bothTake` or `bothRefuse`:

| Source                                                                    | Module           | No `import` or `export`                     |
| ------------------------------------------------------------------------- | ---------------- | ------------------------------------------- |
| `interface`, `class`, `type`, import of `vec3`, `f32`, `sampler`          | take, the file's | refused `TS8023` (an import makes a module) |
| `vec3<f32>` with `interface vec3`; `array<f32, 4>` with `interface array` | refused          | refused                                     |
| `const a: vec3 = vec3(1.)` with `interface vec3`                          | refused          | refused                                     |
| `const a = vec3(1.)` with `interface vec3`                                | take, builtin    | refused `TS8023`                            |
| `<builtin>` as a type parameter                                           | take             | take                                        |

### Draft impact estimate

- Compatibility: a program that declares a builtin name and uses it as the builtin type changes. `type vec3 = f32` is then `f32`.
  A search of `examples/` found no such declaration. Some tests of `src/compiler/ts/` declare one (`type f32 = number`) in a file
  with no `import` or `export`. Their count under the refusal is unknown.
- Dependencies: none. No new diagnostic code.
- Duration and cost: unknown.

### Independent review record

Not done. `changes/README.md` requires one review by an agent that did not write this proposal, before the merge.

### Approval and plan record

- Decision: on 2026-12-24 (KST), in the conversation, the agent asked: "1번으로 정하고, 규칙 4.2를 바꾸는 제안서를 … 올릴까요?"
  (English: "Shall I take option 1 and open a proposal that changes Rule 4.2?"). The owner answered "네".
- Scope of the answer: option 1, a type name that the file declares is the file's, also when it is a builtin type name; the example
  above; the case of a file with no `import` or `export` is settled by this proposal.
- Not in the answer: section 3 (settled here by OD-13; the owner sees it with this proposal) and open question 1.
- Responsibility and milestones: unassigned.

### Configuration and validation record

This record does not yet apply. Delivery will require the implementing pull request, its commits and the results of the gates.

## What it owes downstream

- `typeshade.github.io`: any text that says a builtin name wins. Pending; not searched. `compiler-changes.md` records 0217.
- `vscode-typeshade`: the same in the skill's text. Pending; not searched. `compiler-changes.md` records 0217.
