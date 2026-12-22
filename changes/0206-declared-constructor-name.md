---
id: '0206'
title: A function the author declares under a value constructor's name takes the call, as every other declared function does
status: draft
rules:
- '9.5'
surface:
- 10
- 68
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream: []
---

<!-- doc-refs: skip-file — a proposal names the files it will add, which this tree does not have -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0206, `draft`.                                                                                                                                                                                                                     |
| Date and attribution          | 2026-12-22, KST (authorship). Written by an agent session for issue #2318. The question was put to the owner by the orchestrating session.                                                                                                |
| Applicability / Effectivity   | Rule 9.5, surface §10 and §68; the front end (`src/compiler/ts/lower/`, `src/compiler/ts/abstract-const/`, `src/compiler/ts/link/`) and the language service, which repeats its diagnostics. All targets. No release version is assigned. |
| Review baseline               | `main` at `c9197b4`. The measurements below ran at `45ec273570`.                                                                                                                                                                          |
| Review and revision authority | No pull request is assigned when this text is written. Git records the revisions.                                                                                                                                                         |

## What changes

A function that the author declares under the name of a value constructor wins over the constructor.
A call of the name reaches the function, as TypeScript's lookup finds it. The names are every scalar
cast, vector, matrix and `array`: `f32`, `i32`, `u32`, `bool`, `f64`, `vec3`, `mat4x4`, `array` and the
rest. The scopes are the file, a namespace, a function, a parameter and an import.

```ts
"use typeshade";
function f32(x: f32): f32 { return x + 1.; }
export function g(): f32 { return f32(2.); }
```

|        | `g()` in the compiler | `g()` in TypeScript | The editor's hover on the call |
| ------ | --------------------- | ------------------- | ------------------------------ |
| Before | 2, no diagnostic      | 3                   | `function f32(x: f32): f32`    |
| After  | 3                     | 3                   | `function f32(x: f32): f32`    |

**Rule 9.5, second paragraph, before:**

> A value constructor (a scalar cast, a vector, a matrix or `array`) must keep its precedence over a
> declaration of its name, as a type name does over an alias (Rule 4.2); `bool` and `f64` are the
> exception and stay the declaration's, and a declaration of a constructor's name is refused where it
> is handed by that name, since no callback is a constructor.

**After:**

> A value constructor (a scalar cast, a vector, a matrix or `array`) gives way to a declared function
> in the same way: a call of the name reaches the function, and the function may be handed by that
> name. A constructor itself is refused where it is handed, since no callback is a constructor. A type
> position is not a call: a builtin type name keeps its meaning there (Rule 4.2).

What does not change:

- A type. `x: f32` is the builtin type beside a declared function `f32`, as TypeScript keeps types and
  values apart. Rule 4.2 stays: a type alias does not win over a builtin type name.
- A class. `new vec3()` reaches a class of that name today.
- A conversion that the compiler writes itself keeps the builtin.
- The emitted names. Each writer already gives a declared function of a predeclared name a fresh name
  (`f32_`), so `f32` stays the type in WGSL.
- A declaration that is no function (`const f32 = 3.;`). This proposal does not state what a call of
  such a name gives.

## Why

- **A silent wrong value.** Measured with `bothHalves` and `eval` on 2026-12-22. The function adds 1, and
  the call passes 2, so TypeScript gives 3 in each row that names no other value.

  | Declaration                                                                         | Compiler today                          |
  | ----------------------------------------------------------------------------------- | --------------------------------------- |
  | `f32`, `i32`, `u32` in the file; `f32` as a `const` arrow; `f32` inside a namespace | 2, no diagnostic                        |
  | `vec3(x: f32): vec3f` and `array(x: f32): array<f32, 1>`                            | 2 in the first component, no diagnostic |
  | `mat2x2(x: f32): f32`                                                               | `TS8019`, the constructor's sentence    |
  | `bool` in the file; `f32` as a local function or a parameter                        | 3                                       |
  | `f32` handed to `xs.map`                                                            | refused, `TS8003`                       |

- **The rule is not one rule today.** With `import { f32 } from "./lib.shade"`, `f32(2.)` gives 2. It gives 3
  when a third file of the program calls the builtin `f32(i)`, since the linker then renames the
  function. `import { a as f32 }` gives 3.
- **The reason that change 0029 gave does not hold here.** It took the direction from Rule 4.2, which is about
  types. A call is a value position, and TypeScript finds the author's function there.

Alternatives considered:

- **Refuse the declaration.** No value is wrong then. The author loses a form that TypeScript accepts, which OD-12 does
  not allow.
- **Keep the rule.** The editor shows the author's function and the program calls another. The linker would need work to make the result independent of
  other files.

## Owner's decisions

This proposal rests on:

- OD-12: a form that TypeScript accepts is not refused for the compiler's convenience.
- OD-13: a form with one meaning is read, and none is read in a way that is not its meaning.

It reverses no entry. It reverses one clause of change 0029, which the owner accepted in 2026-10.

The orchestrating session put this question to the owner in a list, with the options above. It reported the answer to
this session on 2026-12-22: "네", to the item "a function that the author declares under a constructor's name wins over the
built-in one". This session did not see the conversation.

OD-14, change 2, exempts a fix that follows an entry. This change is not taken as such a fix, because it removes a clause
that an accepted change stated on purpose.

## Why the compiler cannot do it

Not applicable: this proposal adds no name, rule, diagnostic code or surface form. It removes an exception that an author
had to learn.

## What it touches

- **Rule 9.5**: the second paragraph, above.
- **Surface §10**: the paragraph "A value constructor is the one thing that does not give way" goes, and the sentence on what cannot be handed over
  names the constructor only.
- **Surface §68**: the sentence on a function named like a constructor, which pull request #2535 adds, if that pull request merges first.

### Draft impact estimate

- **Code (known).** `isValueConstructor` (`src/compiler/ts/lower/constructors.ts`) decides the call in `lower/expression-call.ts` and the
  refusals in `lower/array-methods/named-function.ts`, `lower/expression-array/fold.ts` and `lower/function-args.ts`.
- **Code (known).** The analysis of numbers matches constructor names by text. Each place needs the declaration check that `writtenConversion` has:
  `typed-node.ts`, `held-use.ts`, `i32-minimum.ts`, `written-syntax.ts` (`maskValue`, `i32Argument`) and `syntax-lookup.ts` (`isTypedConstructor`) under
  `src/compiler/ts/abstract-const/`, `abstract-const.ts`, and `STATED_TYPE` in `lit-coerce.ts`. A place that is missed gives a wrong inferred type.
- **Relation to #2535.** That pull request makes `w(2.)` of `import { f32 as w }` reach the function by renaming the function in the linker. When the call itself reaches
  the function, the rename is not needed. The implementation keeps the tests of #2535 and its `eval` fix, and removes the rename.
- **Compatibility.** A program that declares such a function and means the builtin by its call changes its value. Nothing is released (OD-6).
- **Cost to the author.** In a file that declares `f32`, the call `f32(i)` is no conversion any more. TypeScript has the same limit. The author renames the function or
  moves it to another file.
- **Conflict.** #2367 rewrites `src/compiler/ts` for TypeScript 7.1 and must carry the change.
- **Duration and cost.** Unknown.

### Required validation

- Both halves on one source for each constructor family and each scope of the table above, and for a generic function.
- The value of the transpiled TypeScript against both CPU engines at O0, O1 and O2.
- The number analysis: a declared `i32`, `u32` or `f32` that returns another type than its name, in a division, a shift, a loop counter and a `select`.
- Neighbours: the builtin with no declaration, beside a type, a class and a field of the name, and in another file of the program.
- The emitted WGSL on Tint and the GLSL on WebGL2.

### Independent review record

No review has run on this text yet.

### Approval and plan record

This record does not yet apply. Acceptance requires the independent review above, the owner's answer as this proposal records it, and the merge of this text with
`status: accepted`. No implementation starts before that merge.

### Configuration and validation record

This record does not yet apply. It will hold the commits, the pull requests, the checks that ran and each deviation.

## What it owes downstream

Nothing is known to be owed. The pages of typeshade.dev and the documents of vscode-typeshade were not searched for the old clause. The implementation
searches them before it sets `status: implemented`.
