---
id: '0216'
title: Written numbers in an f64 constant are computed as doubles and convert to f32 once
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
| Date and attribution          | Drafted 2026-12-23 UTC by a Claude agent, in the session that delivered pull request #2801. Revised by the same agent after the first independent review. The dates are dates of authorship.                                                                   |
| Request source                | The owner answered "추천대로" on 2026-12-23 to two recommendations of that session's report. The first was to give the `f32(…)` arithmetic of a module constant the value that it has in a function. The report showed `f64(f32(0.1 * 0.2))` with both values. |
| Applicability / Effectivity   | The front end: `src/compiler/ts/double-value.ts` and the lowering of a list or a struct at module scope. All targets: WGSL, GLSL ES 3.00 and the CPU tiers. No release version is assigned.                                                                    |
| Review baseline               | `main` at `406e102031ce4c47e3be23fed14a2f1409857391`. Each measurement below ran at that commit, except where the text names another.                                                                                                                          |
| Review and revision authority | Pull request #3141. Git records the revisions. The owner's answer and the merge record the decision.                                                                                                                                                           |

## What changes

An author writes the same program. The value of some `f64` constants changes.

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
- **After:** both are 0.019999999552965164. TypeScript gives this value too, with `f32` read as
  `Math.fround`.

The emitted text changes in the same way: `const K: vec2<f32> = vec2<f32>(0.020000001415610313, 0.0);`
becomes `vec2<f32>(0.019999999552965164, 0.0)`. Both targets carry the literal pair, so the value
does not depend on the device.

### The cause

Rule 6.3 rounds each `f32` operation inside an `f64` initializer, also an operation over written
numbers only. Here 0.1, 0.2 and the product are each rounded. A function reads `0.1 * 0.2` as
ECMAScript does and converts the result once. That is decision Q1 of change 0134.

### The new reading

An _expression of written numbers_ holds only numbers, constants of `Math` and constants of no
fixed type (Rule 5.1). A sign, the operators `+ - * / % **` and math builtins may join them.

1. Inside an `f64` initializer, such an expression is computed in double precision. Its builtin
   calls are included.
2. It converts to `f32` once, where an `f32` takes it. `f32(…)`, `Math.fround(…)` and an `f32`
   vector take it. So does an operation or a call that has an operand of type `f32`.
3. `i32(…)` and `u32(…)` take the double.
4. Every other `f32` operation or builtin call rounds its operands and its result, as today. Each
   of them has an operand of type `f32`.

The reading holds for each `f64` value at module scope: a scalar, a vector, a matrix,
`array<f64, N>(…)`, a list, a struct, a namespace constant, a static field and a module variable
(Rule 6.5). It holds for the `f64` part of an `f32`, `i32` or `u32` constant too.

| Initializer                        | A scalar today        | A list or a struct today | Every place after    | A function today  |
| ---------------------------------- | --------------------- | ------------------------ | -------------------- | ----------------- |
| `f64(f32(0.1 * 0.2))`              | 0.020000001415610313  | 0.019999999552965164     | 0.019999999552965164 | as after          |
| `f64(f32(1.5 % 0.01))`             | 3.3527612686157227e-8 | 0.009999999776482582     | 0.009999999776482582 | as after          |
| `f64(i32((16777216. + 1.) - 1.))`  | 16777215              | 16777216                 | 16777216             | as after          |
| `f64(i32(4.35 * 100.))`            | 435                   | 434                      | 434                  | as after          |
| `f64(f32(1. / (0.1 + 0.2 - 0.3)))` | refused               | 18014398509481984        | 18014398509481984    | as after          |
| `f64(max(0.1 * 0.2, f32(0.01)))`   | 0.020000001415610313  | 0.020000001415610313     | 0.019999999552965164 | as after          |
| `f64(f32(0.0117 * f32(3.)))`       | 0.035099998116493225  | 0.035100001841783524     | 0.035099998116493225 | as after          |
| `f64(f32(sqrt(4.35)))`             | 2.085665225982666     | 2.085665225982666        | 2.085665464401245    | 2.085665225982666 |
| `f64(f32(floor(0.7 / 0.1)))`       | 7                     | 7                        | 6                    | 7                 |

The column "after" is TypeScript's value, except in the two rows that have an operand of type
`f32`. TypeScript computes these two operations as doubles (0.020000000000000004 and
0.035100001841783524), and this language computes them as `f32` operations. In the last two
rows a function rounds the argument of the builtin to `f32` first. The question for the owner below
is about these rows. The function column is the CPU in `f32` precision.

### The proposed text of Rule 6.3

In the third paragraph, the sentence that starts "Within this initializer" becomes:

> In each `f64` part of an initializer at module scope, an expression of written numbers and of
> constants of no fixed type (Rule 5.1) is computed in double precision, its builtin calls included.
> It converts to `f32` once, where an `f32(…)`, an `f32` vector or an operation with an operand of
> type `f32` takes it; an `i32(…)` or a `u32(…)` takes the double. Every other `f32` operation or
> builtin call rounds its operands and its result to `f32`, and widening preserves the rounded
> value.

The rest of the rule stays.

### A function that reads an earlier constant

`f64(Q)` in a function reads the compile-time value of `Q`. With `const Q = 0.1 ** 2`, that value is
0.010000000707805157 today and 0.009999999776482582 after. The GPU computes `Q` itself as
0.009999999776482582, so `Q` and `f64(Q)` become one value there.

### What stays as it is

- **An expression in a function.** Its value and its emitted text do not change.
- **An operation with an operand of type `f32`.** With `const A: f32 = 0.1`, `f64(A * 0.2)` is
  0.020000001415610313 in both places, today and after.
- **A constant with no `f64` part.** Draft change 0141 and issue #2787 hold the open questions of
  `f32`, `i32`, `u32` and `bool` constants.
- **A value that is not finite.** A scalar constant stays refused, and any other place computes the
  value when the shader runs (Rule 11.27).
- **An `f64` expression of written numbers with no `f32` part.** It keeps the double.

## Why

One expression has two values, and the place decides which. No diagnostic says so. An author who
moves `f64(f32(0.1 * 0.2))` out of a function, to share it, gets another number. An author who moves
it from a scalar constant into a list gets another number too.

The owner decided on 2026-11-09 that the compiler folds an expression of written numbers with
ECMAScript semantics (change 0134, decision Q1). Rule 5.1 says the same of a constant of no fixed
type. Change 0123 wrote today's sentence of Rule 6.3 on 2026-11-06, three days before the decision.
The two texts disagree, and this proposal follows the decision.

**Measurement.** A generator wrote 3,102 expressions with an `f32(…)`, an `i32(…)` or a `u32(…)`. A
model that reads only the proposed sentence computed each value. Both trees compiled each expression
in a function, in a list or a struct, and in one of nine other places: a scalar with and without a
type, a vector, a matrix, `array<f64, N>(…)`, a namespace constant, a static field that no code
writes, one that code writes, and a module variable. The value is that of the CPU in `f32` precision.

| Of 3,102 expressions                                             | Nine places, today | Nine places, after | List or struct, today | List or struct, after |
| ---------------------------------------------------------------- | ------------------ | ------------------ | --------------------- | --------------------- |
| Not the value of the proposed sentence                           | 548                | 0                  | 438                   | 0                     |
| Not the value of the function                                    | 377                | 219                | 248                   | 219                   |
| Written numbers only (1,058 expressions), not TypeScript's value | 258                | 0                  | 212                   | 0                     |

- No function changes. Its value, its emitted text and its refusals stay for all 3,102.
- Each of the 219 holds a builtin over written numbers (cost 3).
- A second set of 2,801 expressions holds numbers at both ends of the range of `f32`. Three of them
  miss the sentence. Each takes a remainder of a number above 4e9. The compiler's own `log`, `log10`
  and `**` differ there from JavaScript's in the last digit of the double, as they do today in an
  `f64` expression.
- A function that reads an earlier constant `R` with `f64(R)` differs from the constant in 91 of 281
  programs today and in none after. On WebGPU (Tint, SwiftShader), `f64(R)` in a function equals `R`
  for 84 of 120 constants today and for 119 after.
- The 530 programs of this repository emit the same text on both trees. They prove little: one of
  them holds an `f32` operation in an `f64` constant.

**Alternatives.**

- A. Keep the rule, and explain it in the guide. The author then learns two readings of one
  expression, and the compiler still says nothing.
- B. Give a constant the value that a function gives it. The recommendation that the owner accepted
  used these words, and so did the first text of this proposal. Functions have open defects here
  (#2998, #3140), and the constant would copy them. Each fix of a function would then change the
  constants again. The two readings differ only for a builtin over written numbers (cost 3).
- C. Give a function the reading of the constant. It reverses decision Q1 of change 0134.
- D. Change scalars, vectors and matrices only. A list and a struct then keep their own value for
  `f64(f32(0.0117 * f32(3.)))`.

**Costs.**

1. **A value changes.** In the measurement 986 values change. 497 of them move by one step of `f32`,
   318 by up to 0.1%, and 171 by more. 158 of the 171 hold a remainder. A count can change by one:
   `f64(i32(4.35 * 100.))` is 435 today and 434 after, as in TypeScript, where `4.35 * 100` is
   434.99999999999994. A `case` label that reads such a count can then equal another label
   (`TS8017`). To keep an old value, an author writes the rounding:

   | Today                   | The edit that keeps the value  |
   | ----------------------- | ------------------------------ |
   | `f64(f32(0.1 * 0.2))`   | `f64(f32(0.1) * f32(0.2))`     |
   | `f64(f32(1.5 % 0.01))`  | `f64(f32(1.5) % f32(0.01))`    |
   | `f64(i32(4.35 * 100.))` | `f64(i32(round(4.35 * 100.)))` |

2. **A scalar can become refused.** `f64(f32(1. / (0.7 - (0.1 + 0.6))))` compiles today, because
   each step is rounded and the divisor is -5.960464477539063e-8. The divisor is 0 in TypeScript and
   in a function. The scalar gets today's sentence (`TS8003`), which names the division and says
   that the form compiles inside a function. In a vector, a list or a struct the value is an
   infinity when the shader runs. `f64(u32(16777216. - 16777217.))` is 0 today, and it is refused
   after, as in a function. In the measurement, 2 of 762 expressions with a step that has no finite
   value become refused as a scalar. None of the 5,903 other expressions does, and 19 scalars that
   are refused today compile after.
3. **A builtin over written numbers can differ from the function until #2998 is fixed.** The function
   rounds the argument to `f32` first, and the constant follows TypeScript. #2998 records the
   function's value for `Math.floor` and expects TypeScript's. `sqrt`, `sin`, `cos`, `fract` and `**`
   have the same difference. Two measurements count it. The second holds 43 builtins and `**`. For a
   builtin that TypeScript does not have, its value is the double computation rounded once.

   | Expressions with a builtin over written numbers | Function | Constant today | Constant after |
   | ----------------------------------------------- | -------- | -------------- | -------------- |
   | 171 on WebGPU: TypeScript's value               | 128      | 107            | 171            |
   | 171 on WebGPU: the function's value             |          | 128            | 128            |
   | 314 on the CPU: TypeScript's value              | 251      | 219            | 314            |
   | 314 on the CPU: the function's value            |          | 268            | 251            |

   On WebGPU, 26 expressions leave the function's value and 26 others reach it.

4. **A constant with an operand of type `f32` can lose TypeScript's value.** Such an operation is an
   `f32` operation here and a double operation in TypeScript. Of the 986 values that change, 689
   reach TypeScript's value, 202 come nearer, 8 keep their distance and 42 go farther. 45 have
   TypeScript's value today and lose it, and each of them has an operand of type `f32`. In a list,
   `f64(f32(0.0117 * f32(3.)))` is 0.035100001841783524 today, as in TypeScript, and
   0.035099998116493225 after, as in a function.
5. **Compile time.** The scratch code lowers an element of a list twice when it holds a conversion.
   `compile()` of a list of 400 elements took 93 ms before and 95 ms after for `f64(f32(…))`, 114 ms
   and 136 ms for structs with an `f64` and an `i32` field, and 67 ms and 102 ms for an `f32` list
   with conversions (median of 7 runs). The last list holds no `f64` part, so the implementation
   must not lower it twice (evidence 9).

## Question for the owner

**Does a math builtin over written numbers follow TypeScript inside `f32(…)`, as the arithmetic
does?** The texts do not agree:

- Decision Q1 of change 0134 says "every literal-only expression". Its examples are arithmetic.
- Rule 5.1 names a sign and five operators for a constant of no fixed type, and no builtin.
- Surface §39 reads a math builtin of written numbers in doubles where an `f64` takes the result.
- Today's sentence of Rule 6.3 rounds the call inside `f32(…)`. It is older than Q1.

| Value of                                          | `f64(f32(sqrt(4.35)))` | `f64(f32(floor(0.7 / 0.1)))` |
| ------------------------------------------------- | ---------------------- | ---------------------------- |
| TypeScript                                        | 2.085665464401245      | 6                            |
| A function today, and a constant today            | 2.085665225982666      | 7                            |
| Side 1, the constant follows TypeScript           | 2.085665464401245      | 6                            |
| Side 2, the builtin rounds its arguments to `f32` | 2.085665225982666      | 7                            |

- **Side 1 (recommended).** One reading holds for every expression of written numbers. The constant
  and the function can differ until #2998 is fixed in the same direction (cost 3).
- **Side 2.** The constant and the function are equal at once. Both keep a value that TypeScript does
  not give, or a later fix of #2998 changes both.

This text is written for side 1. The answer also gives the direction of #2998, which is a change of
its own.

## Owner's decisions

- OD-7: a number's type is inferred from its uses. Change 0134 records the design. Its decision Q1 is
  "ECMAScript: 0.5", and the record says: "The compiler folds every literal-only expression with
  ECMAScript semantics."
- OD-6: nothing is released, so a change of a value owes no warning release.
- OD-14, change 4: the owner's answer to this proposal covers its merge.

This proposal reverses no entry.

## Why the compiler cannot do it

Not applicable: the proposal adds no name, no rule, no diagnostic code and no form. The compiler
does all of it. It is a proposal because Rule 6.3 and surface §12 state today's rounding.

## What it touches

- **Rule 6.3:** the sentence above.
- **Surface §12**, "`f64` constants": the paragraph on the rounding boundary. The new text shows
  `f64(f32(0.1 * 0.2))` and `f64(i32(4.35 * 100.))`.
- **Surface §39**, "Module constants": one sentence that names the one conversion.
- **`AUTHORING.md`**, "Module constants", and
  **`packages/mcp/skills/typeshade/references/language.md`**: the sentence on `f32(…)`.
- **`CHANGELOG.md`:** an entry with the edits of cost 1 (Rule 13.9).
- **The record of 0123:** a note that this change replaces its rounding of written numbers.
- **`reqs/`:** RULE-0603, SURF-012, SURF-022 and SURF-039 are read again.

Evidence that the implementation owes:

1. Each row of the table, on both halves (`bothTake`, `bothRefuse`) and at both precisions of the
   oracle.
2. One expression in each place: a scalar with and without a type, a vector, a matrix,
   `array<f64, N>(…)`, a list, a struct, a namespace constant, a static field, an imported constant
   and a module variable.
3. A list of expressions, fixed in the test, that compares the constant with TypeScript's value.
4. The refusals: a divisor of zero, a value past the range and a `u32(…)` out of its range.
5. A struct with an `f64` field and fields of other types. Only the `f64` field changes.
6. An `i32` has no negative zero. `f64(atan2(f32(i32(-0.5)), f32(-1.)))` stays 3.1415927410125732 in
   every place. `f64(f32(1.) / f32(i32(-1e-3)))` stays Infinity in a list on the CPU, which needs the
   fix of #3175.
7. `f64(Q)` in a function, with the text of both targets.
8. The gates that the change reaches: `gate:compile`, `gate:differential` and `gate:journeys`.
9. The compile time of the three lists of cost 5. A list with no `f64` part costs what it costs
   today.

### Draft impact estimate

- Code: about 130 changed lines. A scratch implementation changes `src/compiler/ts/double-value.ts` and adds
  one file of 36 lines, which lowers each `f64` part of a list or a struct as a scalar initializer
  is lowered. `src/compiler/ts/lower/expression.ts` calls it and is in the size baseline, so one
  responsibility moves out of that file first.
- Tests: the 1,907 test files of `src/` and `examples/` ran on the scratch tree. 35,429 tests passed
  and 3 failed: the rows of `src/compiler/ts/module-const-f64.test.ts:89-91`. They pin 16777215 for
  `f64(f32((16777216 + 1) - 1))` and two variants of it, and the value after is 16777216, as in
  TypeScript and in a function. After that run one line changed (evidence 6), and 12 test files of
  the module constants and the doubles ran again with the same result.
- Compatibility: costs 1 to 4. No program of this repository changes (Measurement).
- Dependency: pull request #3116 (change 0214) edits Rule 6.3 too. It goes first. Evidence 6 needs
  the fix of #3175.
- Order: this change does not wait for the fix of #2998. Each of the two moves a value to
  TypeScript's. When both are in, cost 3 is gone.
- Draft change 0141 decides how an `f32` constant folds. Its item 3 is the reading of this proposal,
  and its item 5 leaves an `f64` initializer to Rule 6.3. It is read against the new text when it is
  resumed. No decision in 0141 is reversed.
- Bundle: the browser runtime does not import these files, so no budget should move.
  `bun run gate:boundary` decides.
- Duration and cost: unknown.

### Independent review record

**First review.**

- **Reviewer.** An AI agent that did not write this proposal.
- **Date.** 2026-12-23 UTC.
- **Revision reviewed.** The first text (`eb6fb54a4`), against `main` at `666f2a9fe`.
- **Verification by the author.** The author measured each finding again before the text changed.

| #   | Severity   | Finding                                                                                                              | Answer                                                                                                                                                   |
| --- | ---------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Must fix   | The text said that a function does not change. A function that reads `f64(R)` changes.                               | Fixed: "A function that reads an earlier constant", and the measurement of the readers.                                                                  |
| 2   | Must fix   | The text did not name the constants that keep their expression (`sqrt(2.)`, `0.1 ** 2`, `floor(0.7 / 0.1)`).         | Fixed: the same section. #2787 holds the reads that still differ.                                                                                        |
| 3   | Must fix   | A module variable and a static field that code writes have the same rounding.                                        | Fixed: both are in the scope and in the measurement.                                                                                                     |
| 4   | Must fix   | An `f32`, `i32` or `u32` constant with an `f64` part changes too.                                                    | Fixed: it is in the scope. Of 81 such constants, 33 change. `const K: i32 = i32(f64(f32(fract(1.5 % 0.01))) * 1e6)` is 0 today and 9999 after.           |
| 5   | Must fix   | The rule text named the function as the reference. Two of its sentences disagreed, and nobody could implement both.  | Fixed: the new sentence names no function. Alternative B records the first text.                                                                         |
| 6   | Must fix   | The first scratch implementation refused other fields of a struct, and one element decided for its neighbours.       | Fixed: the new one reads each `f64` part alone. In 1,060 lists and structs with a field of another type, no other field moves and none is newly refused. |
| 7   | Should fix | The costs left out the count that drops by one, the `case` label, the infinity of a vector and the refused `u32(…)`. | Fixed: costs 1 and 2.                                                                                                                                    |
| 8   | Should fix | No number compared the constant with TypeScript.                                                                     | Fixed: Measurement.                                                                                                                                      |
| 9   | Should fix | No edit for an author, no `CHANGELOG.md` entry, and the skill file was not named.                                    | Fixed: cost 1 and "What it touches".                                                                                                                     |
| 10  | Should fix | The text said that a list and a struct have the reading today. They round the argument of a builtin.                 | Fixed: the table shows both.                                                                                                                             |
| 11  | Should fix | A name for a part changed its value: `f64(R)` against the same expression in place.                                  | Fixed by the new reading. 4 of 8 such pairs differ today, and none after.                                                                                |
| 12  | Should fix | The two precisions of the CPU give a function two values.                                                            | Fixed: the table names the precision. A constant has one value at both.                                                                                  |
| 13  | Should fix | The programs of the repository hold almost none of the forms, so they prove little.                                  | Fixed: the measurement says so.                                                                                                                          |
| 14  | Should fix | `f64(f32(1.) / f32(i32(-1e-3)))` keeps a negative zero in a vector, and an `i32` has none.                           | Fixed: evidence 6. The cause is the CPU's `i32(…)`, which #3175 records.                                                                                 |
| 15  | Should fix | The definition of an `f32` part missed `Math.fround(…)`, an argument of a builtin and `vec2(…)`.                     | Fixed: item 2 of the new reading.                                                                                                                        |
| 16  | Note       | `f64(f32(1. / 1e-46))` gets another sentence of `TS8003`.                                                            | Kept: the new sentence ("two finite f32 words") is the true one. Evidence 4 pins it.                                                                     |
| 17  | Note       | A scalar is refused where a vector compiles (OD-12).                                                                 | Kept: the refusal says "not supported yet" today, and this proposal does not add one. Cost 2.                                                            |
| 18  | Note       | Draft 0141 reads this rule in its item 5, Q5 and Q6.                                                                 | Fixed: Draft impact estimate.                                                                                                                            |
| 19  | Note       | The measured tree was not named.                                                                                     | Fixed: the review baseline.                                                                                                                              |
| 20  | Note       | The date of change 0123 had no source.                                                                               | Fixed: it is the date in the document control of 0123.                                                                                                   |

**Second review.** Not finished. Its findings and their answers will stand here.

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
