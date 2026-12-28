---
id: '0206'
title: A function the author declares under a value constructor's name takes the call, as every other declared function does
status: implemented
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

| Field                         | Record                                                                                                                                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change 0206, `implemented`.                                                                                                                                                                                                                                                                          |
| Date and attribution          | 2026-12-22, KST (authorship). Written by an agent session for issue #2318. The question was put to the owner by the orchestrating session.                                                                                                                                                           |
| Applicability / Effectivity   | Rule 9.5, surface §10 and §68; the front end (`src/compiler/ts/`); `src/core/` (the two CPU engines, the debugger, the parallel-loop proof, the kernel stores, the f64 lowering, the GLSL writer); the language service, which repeats the diagnostics. All targets. No release version is assigned. |
| Review baseline               | `main` at `c9197b4`. The measurements below ran at `45ec273570`.                                                                                                                                                                                                                                     |
| Review and revision authority | Pull request #2643. Git records the revisions.                                                                                                                                                                                                                                                       |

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
> name. The name decides, and the arguments do not: a call with other arguments, with none or with
> type arguments is a call of the function, and one that does not fit is refused as a call of that
> function. The constructor is never the fallback. A constructor itself is refused where it is handed,
> since no callback is a constructor. A type position is not a call: a builtin type name keeps its
> meaning there (Rule 4.2).

The line "Derives from" of the rule changes too. Its words "Rule 4.2 for the constructors, and surface
§10 for the two casts that stay the declaration's, `bool` and `f64`, which WGSL does not have" go.

| Call                                           | Compiler before   | Compiler after                                |
| ---------------------------------------------- | ----------------- | --------------------------------------------- |
| `vec3(1., 2., 3.)` beside `vec3(x: f32)`       | builds the vector | `TS8019`: "vec3" expects 1 argument(s), got 3 |
| `f32()` beside `f32(): f32 { return 7.; }`     | 0, no diagnostic  | 7                                             |
| `f32()` beside `f32(x: f32)`                   | 0                 | `TS8019`                                      |
| `array<f32, 2>(2., 5.)` beside `array(x: f32)` | builds the array  | `TS8019`                                      |

What does not change:

- A type. `x: f32` is the builtin type beside a declared function `f32`, as TypeScript keeps types and
  values apart. Rule 4.2 stays: a type alias does not win over a builtin type name.
- A class. `new vec3()` reaches a class of that name today.
- A conversion that the compiler writes itself keeps the builtin.
- The emitted names. Each writer already gives a declared function of a predeclared name a fresh name
  (`f32_`), so `f32` stays the type in WGSL.
- A declaration that is no function. `const f32 = 3.; f32(2.)` gives 2 with no diagnostic today, and
  TypeScript refuses it as not callable. `const fract = 3.; fract(2.5)` has the same gap, so it is no
  matter of constructors. It is a separate defect against OD-13. Issue #2659 holds it.

## Why

- **A silent wrong value.** Measured with `bothHalves` and `eval` on 2026-12-22. The function adds 1, and
  the call passes 2, so TypeScript gives 3 in each row that names no other value.

  | Declaration                                                                                                                   | Compiler today                                      |
  | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
  | `f32(x: f32): f32`, `i32(x: i32): i32` and `u32(x: u32): u32` in the file; `f32` as a `const` arrow; `f32` inside a namespace | 2, no diagnostic                                    |
  | `u32(x: f32): f32`, returned as `f32`                                                                                         | `TS8003`, a sentence about the constructor's result |
  | `vec3(x: f32): vec3f` and `array(x: f32): array<f32, 1>`                                                                      | 2 in the first component, no diagnostic             |
  | `mat2x2(x: f32): f32`                                                                                                         | `TS8019`, the constructor's sentence                |
  | `bool` in the file; `f32` as a local function or a parameter                                                                  | 3                                                   |
  | `f32` handed to `xs.map`                                                                                                      | refused, `TS8003`                                   |

- **The rule is not one rule today.** With `import { f32 } from "./lib.shade"`, `f32(2.)` gives 2. It gives 3
  when a third file of the program calls the builtin `f32(i)`, since the linker then renames the
  function. `import { a as f32 }` gives 3. In one file, `const K = f32(3)` at module scope beside a
  declared `f32` is refused as a call of a function that the file declares, while the same call in a function is the cast.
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

It reverses no entry. It reverses one clause of change 0029, which was accepted.

**The owner's answer, 2026-12-22.** The orchestrating session put it as item 1 of a numbered list of five, and reported
the words to this session, which did not see the conversation:

> **#2318:** 작성자가 `f32` 같은 이름으로 만든 함수가 내장 변환보다 우선하게 합니다. Rule 9.5가 바뀝니다. 되돌릴 수 있습니다.

English: "#2318: a function that the author makes under a name such as `f32` takes priority over the built-in conversion.
Rule 9.5 changes. It can be undone." The list asked "이 다섯 가지도 모두 추천대로 진행할까요?" ("Shall all five go on as
recommended?"). The owner answered "네" ("yes").

| Part of this proposal                                              | Rests on                                               |
| ------------------------------------------------------------------ | ------------------------------------------------------ |
| A declared function wins over a scalar cast at a call              | the owner's answer                                     |
| The same for a vector, a matrix and `array`                        | the answer's words "a name such as `f32`", and OD-13   |
| A `const` arrow, a namespace function and an import                | OD-13 and Rule 12.7: TypeScript finds one function     |
| The function may be handed by the name                             | OD-12: the refusal rested only on the clause that goes |
| The constructor is never the fallback for a call that does not fit | OD-13: a call has one meaning, TypeScript's            |

The independent review ran after the owner's answer, where `changes/README.md` puts it before. Its open findings go to the owner with
this record.

OD-14, change 2, exempts a fix that follows an entry. This change is not taken as such a fix, because it removes a clause
that an accepted change stated on purpose.

## Why the compiler cannot do it

Not applicable: this proposal adds no name, rule, diagnostic code or surface form. It removes an exception that an author
had to learn.

## What it touches

- **Rule 9.5**: the second paragraph and the line "Derives from", above. RULE-0905 follows through `reqs:sync` and a review.
- **Surface §10**: the paragraph "A value constructor is the one thing that does not give way" goes, with its sentences on `bool` and `f64`. The
  paragraph on what cannot be handed over names the constructor only.
- **Surface §68**: a sentence on an imported function named like a constructor.
- **A diagnostic text goes.** The `TS8003` sentence of `constructorCallbackMessage` (`src/compiler/ts/lower/constructors.ts`) has no use left. The code stays.

### Draft impact estimate

**The call (known).** `isValueConstructor` decides the call in `src/compiler/ts/lower/expression-call.ts`, and the refusals in `lower/array-methods/named-function.ts`,
`lower/expression-array/fold.ts` and `lower/function-args.ts`.

**Matches on the IR (known).** A call in the IR that carries `declRef` is never a conversion. Each place below matches the name of a constructor and does
not test `declRef`. Each tests it first after this change:

- `src/core/oracle.ts`, `src/core/cpu-codegen.ts` and `src/core/debug/interp.ts`: the CPU truncates the argument of a declared `u32(x: f32)`, where WGSL and GLSL call the function (the debugger: read, not run).
- `src/core/passes/parallel-loop/expression-equality.ts`: a declared `u32` reads as its argument, so the proof accepts a kernel loop in which two iterations share an element.
- `src/compiler/ts/loop-bound/fold-const.ts`: a declared `i32` folds to its argument in a shift amount, a loop step and a `case`.
- `src/core/passes/kernel-stores.ts`, `src/core/passes/fp64-lower/expr.ts`, `src/core/backends/glsl-int.ts`, `src/compiler/ts/lit-coerce.ts` and
  `src/compiler/ts/lower/made-array/readable.ts`: found by reading, no wrong result measured.

**Matches on the text (known).** Each needs the declaration check that `writtenConversion` has: `typed-node.ts`, `held-use.ts`, `i32-minimum.ts`, `written-syntax.ts` (`maskValue`,
`i32Argument`), `syntax-lookup.ts` (`isTypedConstructor`), `quotient-edit.ts` and `element-stores.ts` under `src/compiler/ts/abstract-const/`; `abstract-const.ts` (`CASTS`, `provenTyped` and
the other tests of a callee's text); `STATED_TYPE` in `lit-coerce.ts`.

**Sentences and edits (known).** `src/compiler/ts/numeric.ts` holds the mismatch sentences that write a cast, and `src/compiler/ts/remedies/candidates.ts` the edits.

The lists can miss a place. A test therefore finds each match of a constructor's name on a call, in `src/compiler/` and `src/core/`, that has no declaration check.

**Order.** The checks in `src/core/` and the folder land before the call changes, in a commit of their own.

**Relation to #2535.** That pull request makes `w(2.)` of `import { f32 as w }` reach the function through a rename in the linker. It waits. The implementation takes its tests and its fix of
`compile().eval`, and needs no rename: the call reaches the function under its own name. The checks above come first, since on `main` the precedence of the constructor keeps a declared call of these names out of the IR, and the rename of #2535 would do the same for an import.

**Compatibility.** A program that declares such a function and means the builtin by its call changes its value or is refused. Nothing is released (OD-6).

**Costs to the author.**

- In the scope of a declared `f32`, the call `f32(i)` is no conversion. TypeScript has the same limit. The builtin is reached by another spelling where one exists (`vec3f` for `vec3`), or by
  giving the function another name.
- A wrapper of that name can no longer use the builtin in its own body. `function f32(x: i32): f32 { return f32(x) * 2.; }` converts today. After the change it calls itself with no end, as in TypeScript, and
  neither half says so. Moving it to another file does not help.
- A sentence such as "Cast explicitly: f32(intVal)" would name the author's function. Where the scope declares the name, the sentence leaves out that cast and says that the declaration hides the built-in
  conversion, and the compiler offers no edit that writes the name.
- `vec3<f32>(2.)` beside a function with no type parameter is refused, as TypeScript refuses it (TS2558). The compiler takes `q<f32>(2.)` of any declared function today with no word, which is an existing
  defect against OD-13 and Rule 12.7. The implementation closes it for every declared function, or for the constructor names only, and names the issue for the rest.

**Conflict.** #2367 rewrites `src/compiler/ts` for TypeScript 7.1 and must carry the change.

**Duration and cost.** Unknown.

### Required validation

- Both halves on one source for each constructor family and each scope of the tables above, and for a generic function, an overload, a zero-argument function and a call that does not fit.
- The value of the transpiled TypeScript against both CPU engines and the debugger at O0, O1 and O2, with a run-time argument for `u32` and `i32`.
- A kernel index, a loop step, a shift amount, a `case`, a division, a loop counter and a `select` over a declared `i32`, `u32` or `f32`, each beside the same function under the name `q`.
- The test that finds a match with no declaration check.
- A mismatch and a division in a file that declares `f32`, `i32` or `u32`: the sentence and the edits, in both halves.
- A call with type arguments of a function that declares none.
- Neighbours: the builtin with no declaration, beside a type, a class and a field of the name, and in another file of the program.
- The emitted WGSL on Tint and the GLSL on WebGL2.
- The tests that pin the old clause change: `src/compiler/ts/declared-builtin-names.test.ts`, `src/compiler/ts/matrices.test.ts`, `src/core/passes/rename-predeclared.test.ts` and the declared-names
  leg of `scripts/compile-gate.ts`.

### Independent review record

2026-12-22, an agent (Opus) that did not write this proposal, on revision `47026d3`. It ran probes on the tree and on a scratch copy in which a declared function takes the call. Verdict: fix
first. The direction holds.

| Finding                                                                                                     | Answer                                                                        |
| ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| B1. The CPU engines and the debugger match `u32` and `i32` before `declRef`.                                | Fixed: applicability, the list and the order.                                 |
| B2. The parallel-loop proof reads a declared `u32` as its argument and accepts a racy loop.                 | Fixed: the list and the validation.                                           |
| B3. The constant folder of the front end matches by name.                                                   | Fixed: the list and the validation.                                           |
| B4. More text matches than the first list named.                                                            | Fixed: the lists, and a test that finds a missed place.                       |
| M1. The rule did not say what a call that does not fit means.                                               | Fixed: the rule text and the table of calls.                                  |
| M2. The line "Derives from", the requirement and one diagnostic text change too.                            | Fixed: What it touches.                                                       |
| M3. A wrapper loses the builtin in its own body, and remedies name the author's function.                   | Kept as a cost, recorded. A remedy is not offered where the name is declared. |
| M4. The review ran after the owner's answer.                                                                | Kept: recorded under Owner's decisions. The open findings go to the owner.    |
| N1. `const f32 = 3.; f32(2.)` gives 2 with no word.                                                         | Kept outside: a separate defect, #2659.                                       |
| N2, N3, N4, N6, N7. Signatures, the record of 0029, the pull request, the tests and one more contradiction. | Fixed.                                                                        |
| N5. The downstream repositories were not searched.                                                          | Closed on 2026-12-24: searched (below).                                       |

The same reviewer read revision `e995efd` on 2026-12-22 and closed B1 to B4, M1, M2, M4, N2 to N4, N6 and N7. Verdict: accept with the edits below.

| Finding                                                                                      | Answer                                                                                                            |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| R1. The rule refuses a call that does not fit, and a recorded cost let `vec3<f32>(2.)` pass. | Fixed: the call is refused.                                                                                       |
| R2. The text did not say what a sentence that writes a cast becomes.                         | Fixed: the cost, the code list and the validation. M3 is fixed in this part, and the cost of the wrapper is kept. |
| R3. The downstream text misstated what change 0029 found.                                    | Fixed.                                                                                                            |
| R4. The reason for the order of the work was false.                                          | Fixed.                                                                                                            |

### Approval and plan record

- **Decision.** The owner's answer of 2026-12-22, as quoted under Owner's decisions. Under OD-14, change 4, it covers the merge once the review and the required checks pass.
- **Approved scope.** The design of this file, as revised after the two readings of the independent review.
- **Responsibility.** The orchestrating session assigns the implementation.
- **Milestone.** Not set. No implementation starts before this text is on `main`.

### Configuration and validation record

**Delivered** (pull request #2535, head `f8bea8b35`, merged on 2026-12-23 as `8b567fdf7`). Bun 1.5.0. A Claude Code child session wrote
the implementation. The orchestrating session merged it.

- In the source, `constructorCallee` (`src/compiler/ts/abstract-const/constructor-callee.ts`) says which constructor a call names, and says none where a declaration hides it. In the IR, `castOf` (`src/core/ir/cast-of.ts`) says none for a call with a `declRef`.
- `src/constructor-name-policy.test.ts` finds each place that matches a constructor's name on a call and does not ask for a declaration. It found 104. Ten stay, each with its reason in the test.
- `grad` and the derivative rewrite ask the declaration too.

Functional checks:

1. CI of the merged head `f8bea8b35`, on 2026-12-23: `typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)` and
   `user journeys (packed tarball, WebGPU)` pass.
2. The pull request reports `gate:compile` at `424ea8dcc` (618 examples, 0 failures), and `gate:differential` and `gate:boundary`, which pass.
3. The pull request reports five independent reviews. Each silent wrong value and each regression that they found was fixed with tests before the merge. Faults that `main` had
   already are #3124, #3147, #3171, #3172 and #3173.

Not run: a device with a real GPU.

Deviations and open items:

- Type arguments on a call of any declared function that declares none are refused, whatever its name. The text left that reach open. Rule 12.7 and OD-13 decide it. Closed. `new` and methods are left: #3076.
- A function expression that calls itself by another name than its variable's is refused with `TS8004`, under every name. Closed.
- Rule 6.12 and surface §79 (change 0209) gave a reason that this change makes false. Closed by #3183 (`1549bd594`).

## What it owes downstream

No hand-written page is known to be owed. Change 0029 searched typeshade.dev and vscode-typeshade for text on which of a builtin and a declared function a call reaches, and found none. The site renders Rule 9.5 from the pin, so that page changes when the pin moves. The search was
repeated on 2026-12-24, KST, by another agent session, over typeshade/web at `265e99e` and vscode-typeshade at `7c1fe27`. Its matches are host code. No shader source there
declares a function under a value constructor's name, so nothing is owed.
