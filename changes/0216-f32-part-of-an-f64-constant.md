---
id: '0216'
title: An f32 part of an f64 module constant has the value that a function gives it
status: draft
rules:
  - '6.3'
surface:
  - 12
  - 39
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Search the f64 guide, en and ko, for a sentence that says that each f32 operation in an f64 module constant is rounded, and for a value of such a constant. Record 0216 in compiler-changes.md when the pin moves.
  - repo: vscode-typeshade
    what: Make the same search in the language reference of the skill. Record 0216 in compiler-changes.md when the pin moves.
  - repo: typeaudio
    what: Search for an f64 module constant whose initializer holds f32(…), i32(…) or u32(…) over an arithmetic of written numbers. Record 0216 in compiler-changes.md when the pin moves.
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0216`, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                             |
| Date and attribution          | Drafted 2026-12-23 UTC by a Claude agent, in the session that delivered pull request #2801. The date is a date of authorship.                                                                                                                                  |
| Request source                | The owner answered "추천대로" on 2026-12-23 to two recommendations of that session's report. The first was to give the `f32(…)` arithmetic of a module constant the value that it has in a function. The report showed `f64(f32(0.1 * 0.2))` with both values. |
| Applicability / Effectivity   | The front end: `src/compiler/ts/double-value.ts` and `src/compiler/ts/module-const.ts`. All targets: WGSL, GLSL ES 3.00 and the CPU tiers. No release version is assigned.                                                                                     |
| Review baseline               | `main` at `666f2a9fe95b90cc4b2eca006afaf748074d099c`. Each measurement below ran at that commit, except where the text names another.                                                                                                                          |
| Review and revision authority | No pull request is assigned yet. Git records the revisions. The owner's answer and the merge record the decision.                                                                                                                                              |

## What changes

An author writes the same program. The value of some `f64` module constants changes.

```ts
"use typeshade";
const K: f64 = f64(f32(0.1 * 0.2));

export function constant(): f64 {
  return K;
}

export function inFunction(): f64 {
  return f64(f32(0.1 * 0.2));
}
```

- **Before:** `constant()` is 0.020000001415610313 and `inFunction()` is 0.019999999552965164. No
  diagnostic says so.
- **After:** both are 0.019999999552965164. This is also the value in TypeScript, with `f32` read
  as `Math.fround`.

The emitted text changes in the same way: `const K: vec2<f32> = vec2<f32>(0.020000001415610313, 0.0);`
becomes `vec2<f32>(0.019999999552965164, 0.0)`. Both targets carry the literal pair, so the value
does not depend on the device.

### The cause

An _`f32` part_ of an `f64` initializer is a part that is no `f64`: the operand of `f32(…)`,
`i32(…)` or `u32(…)`, or an expression beside an `f32`.

Rule 6.3 rounds each operation of an `f32` part, also an operation over written numbers only. Here
0.1, 0.2 and the product are each rounded. A function reads `0.1 * 0.2` as ECMAScript does and
converts the result once. That is decision Q1 of change 0134.

### Three parts

**P1. A scalar, a vector, a matrix and a call of `array<f64, N>(…)`.** An expression of written
numbers and of constants of no fixed type (Rule 5.1) keeps its ECMAScript value inside an `f32`
part. It converts once, where an `f32` takes it. An `f32` operation with an operand of fixed type
`f32` rounds as today.

**P2. A list `[…]` and a struct.** They already do P1. They do not round the operands of
`0.0117 * f32(3.)`, as a scalar and a function do. After the change they do.

**P3. The refusals follow the values.** A scalar `f64` constant divided by a proven zero stays
refused with today's sentence (`TS8003`). Which divisor is zero follows from P1.

| Initializer of an `f64` constant                   | Constant today        | Function, and constant after        | TypeScript           |
| -------------------------------------------------- | --------------------- | ----------------------------------- | -------------------- |
| `f64(f32(0.1 * 0.2))`                              | 0.020000001415610313  | 0.019999999552965164                | as the function      |
| `f64(f32(1.5 % 0.01))`                             | 3.3527612686157227e-8 | 0.009999999776482582                | as the function      |
| `f64(i32((16777216. + 1.) - 1.))`                  | 16777215              | 16777216                            | as the function      |
| `f64(max(0.1 * 0.2, f32(0.01)))`                   | 0.020000001415610313  | 0.019999999552965164                | 0.020000000000000004 |
| `f64(f32(0.0117 * f32(3.)))` in a list or a struct | 0.035100001841783524  | 0.035099998116493225                | 0.035100001841783524 |
| `f64(f32(sqrt(0.1 * 0.2)))`                        | 0.1414213627576828    | 0.1414213478565216                  | 0.1414213627576828   |
| `f64(f32(1. / (0.1 + 0.2 - 0.3)))`                 | refused               | 18014398509481984                   | as the function      |
| `f64(f32(1. / (0.7 - (0.1 + 0.6))))`               | -16777216             | constant refused, function Infinity | Infinity             |

The function column is the CPU in `f32` precision. In the TypeScript column, `f32` is
`Math.fround`, and `i32` is `Math.trunc`.

### The proposed text of Rule 6.3

In the third paragraph, the sentence that starts "Within this initializer" becomes:

> Within this initializer a part of type `f32` has the value that the same expression has in a
> function on the CPU in `f32` precision. An expression of written numbers and of constants of no
> fixed type (Rule 5.1) keeps its ECMAScript value and converts to `f32` once, where an `f32` takes
> it. Each other `f32` operation or builtin call rounds its operands and its result to `f32`.
> Widening preserves the rounded value.

The next sentence becomes:

> An earlier scalar constant contributes its recorded compile-time value, without re-evaluating its
> GPU expression: rounded to `f32` when its type is `f32`, and as the written number that it is when
> it has no fixed type.

The rest of the rule stays.

### What stays as it is

- **A function.** Its value and its emitted text do not change.
- **An `f32`, `i32`, `u32` or `bool` constant.** Draft change 0141 and issue #2787 hold its open
  questions.
- **An operation on a constant annotated `f32`.** With `const A: f32 = 0.1`, `f64(A * 0.2)` is
  0.020000001415610313 in both places, today and after.
- **An earlier constant that keeps its expression.** With `const Q = 0.1 ** 2`, the constant
  `f64(Q)` is 0.009999999776482582, and `f64(Q)` in a function is 0.010000000707805157. The
  constant reads the recorded value, and the function reads `pow(0.1, 2.0)`. The two values of `Q`
  are the defect of #2787. Surface §12 states this difference today.
- **An operation past the range of `f32`** (`f64(f32(1e38 * 10. / 100.))`). A scalar stays refused.
  A vector, a list and a struct stay computed when the shader runs (Rule 11.27).
- **An `f64` expression of written numbers with no `f32` part.** It keeps the double.

## Why

One expression has two values, and the place decides which. No diagnostic says so. An author who
moves `f64(f32(0.1 * 0.2))` out of a function, to share it, gets another number. An author who
checks the number in TypeScript gets the value of the function.

The module constant is the only such place. A module variable (`let V: f64 = f64(f32(0.1 * 0.2))`),
a static field that code writes, a class field, a parameter's default and a local constant have the
value of the function today.

Change 0123 wrote today's sentence on 2026-11-06. The owner decided on 2026-11-09 that an expression
of written numbers has its ECMAScript value (change 0134, decision Q1). Functions follow that
decision today. The sentence of Rule 6.3 is older, and it was not read against the decision.

**Measurement.** A generator wrote expressions with an `f32` part over written numbers, constants of
no fixed type and constants annotated `f32`. Each expression stood once in a function and once in a
constant: a scalar with and without a written type, a vector, a matrix, a list, a struct, a
namespace constant or a static field. The second set adds integer-written numbers, `**`, `Math`
constants, seven more functions, and numbers near both ends of the `f32` range. The third set reads
seven more kinds of earlier constants. The two right columns count the expressions that compile in
both places and have two values.

| Set    | Expressions | Two values today | Two values with a scratch implementation |
| ------ | ----------- | ---------------- | ---------------------------------------- |
| First  | 4,211       | 404 of 4,139     | 0 of 4,139                               |
| Second | 3,535       | 199 of 3,087     | 1 of 3,104                               |
| Third  | 667         | 41 of 651        | 0 of 651                                 |

The one expression that stays is `f64(i32(f32(f32(1.5)) * -(33.3 * 16777217)))`. The function is
wrong there: issue #3140.

The scratch implementation changed nothing else in these measurements:

- Each of 2,326 functions has the value, the WGSL and the GLSL of `main`, or its refusal.
- Each of the 530 programs of this repository (the `.shade.ts` files and the code blocks of the
  documents) has the diagnostics and the WGSL of `main`. 39 of them name an `f64` type.

**Alternatives.**

- A. Keep the rule, and explain it in the guide. The author then learns two readings of one
  expression, and the compiler still says nothing.
- B. Give the function the reading of the constant. It reverses decision Q1 of change 0134.
- C. Keep the argument of a builtin at its ECMAScript value too, as TypeScript does. The constant
  then differs from the function until issue #2998 is fixed in functions. The proposed rule names
  the function, so a fix of #2998 reaches both places.
- D. Compute an earlier constant again from its expression. It changes what an `f32` constant
  contributes, which #2787 and 0141 decide.

**Costs.**

1. The value of an `f64` constant with arithmetic in an `f32` part can change. Of the 404 values of
   the first set, 206 move by one step of `f32`, and 85 move by more than 0.1%. Each of the 85 holds
   a `%`, a `floor`, a `fract`, an integer conversion, a difference of near numbers, or the `sin` or
   `cos` of a large number.
2. `f64(f32(sqrt(0.1 * 0.2)))` has TypeScript's value today and loses it. A function reads the
   argument of a builtin as an `f32` first (#2998).
3. A scalar constant can become a refused one. `f64(f32(1. / (0.7 - (0.1 + 0.6))))` compiles today,
   because each step is rounded and the divisor is -5.960464477539063e-8. The divisor is 0 in
   TypeScript and in a function. The sentence names the division and says that the form compiles
   inside a function.

## Owner's decisions

- OD-7: a number's type is inferred from its uses. Change 0134 records the design, and its decision
  Q1 is "ECMAScript: 0.5".
- OD-6: nothing is released, so a change of a value owes no warning release.
- OD-14, change 4: the owner's answer to this proposal covers its merge.

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no name, no rule, no diagnostic code and no form. The compiler
does all of it. It is a proposal because Rule 6.3 and surface §12 state today's rounding.

## What it touches

- **Rule 6.3:** the two sentences above. The first sentence of its "Enforced by" line stays true.
- **Surface §12**, "`f64` constants": the paragraph on the rounding boundary and the paragraph on an
  earlier constant. The new text shows `f64(f32(0.1 * 0.2))`.
- **Surface §39**, "Module constants": one sentence that says that an `f32` part has the value of a
  function.
- **`AUTHORING.md`**, "Module constants": the sentence on rounding boundaries.
- **The record of 0123:** a note that this change replaces its rounding of written numbers.
- **`reqs/`:** RULE-0603, SURF-012, SURF-022 and SURF-039 are read again.

Evidence that the implementation owes:

1. Each row of the table, on both halves (`bothTake`, `bothRefuse`) and at both precisions of the
   oracle.
2. One expression in each place: a scalar with and without a type, a vector, a matrix, a list, a
   struct, a namespace constant, a static field and an imported constant.
3. A list of expressions, fixed in the test, that compares the constant with the function.
4. The refusals: a divisor of zero, a value past the range, and a list that keeps its run-time value
   where the precise reading would refuse it.
5. The gates that the change reaches: `gate:compile`, `gate:differential` and `gate:journeys`.

### Draft impact estimate

- Code: about 60 lines. A scratch implementation changes the two files that the document control
  names. `src/compiler/ts/module-const.ts` is above the size limit, so one responsibility moves out
  first.
- Tests: three rows of `src/compiler/ts/module-const-f64.test.ts` pin today's rounding
  (`preserves typed subexpressions of %s`, 16777215) and change to 16777216. A run of 1,868 test
  files on the scratch implementation is in progress. Its result replaces this sentence.
- Compatibility: Costs 1 to 3. No program of this repository changes (Measurement).
- Dependency: pull request #3116 (change 0214) edits `src/compiler/ts/module-const.ts` and Rule 6.3
  too. The later one merges the other.
- Draft change 0141 says that an `f64` initializer keeps today's rounding (its item 5). 0141 is read
  against the new text when it is resumed. No decision in 0141 is reversed.
- Bundle: the browser runtime does not import these files, so no budget should move.
  `bun run gate:boundary` decides.
- Duration and cost: unknown.

### Independent review record

No review has run yet.

### Approval and plan record

This record does not yet apply. Acceptance will require the independent review, the owner's answer
to the text with its costs, and the merge of the pull request that holds this file.

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence that "What it touches" lists.

## What it owes downstream

- `typeshade.github.io`: a search of the `f64` guide in both languages for the old sentence and for
  a value of such a constant, and the record in `compiler-changes.md`. A code search of the
  organization on 2026-12-23 found `f64(f32` in one file outside this repository, the operation
  models of the site's application in `typeshade/web`. That file was not read.
- `vscode-typeshade`: the same search in the language reference of the skill, and the record.
- `typeaudio`: a search for such a constant, and the record. Change 0123 names its use of an `f64`
  module constant.

This session has not read those repositories.
