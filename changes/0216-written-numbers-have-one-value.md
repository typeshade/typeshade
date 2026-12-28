---
id: '0216'
title: An expression of written numbers has one value in every place and on every target
status: implemented
rules:
  - '5.1'
  - '5.6'
  - '6.3'
  - '7.5'
surface:
  - 12
  - 17
  - 22
  - 38
  - 39
  - 52
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: Search the language guide and the f64 guide, en and ko, for a sentence that says that a constant keeps its builtin call or that an f64 constant rounds each f32 operation, and for a value that changes. Record 0216 in compiler-changes.md when the pin moves.
  - repo: vscode-typeshade
    what: Make the same search in the language reference of the skill. Record 0216 in compiler-changes.md when the pin moves.
  - repo: radiance
    what: Run the tests when the pin moves, since a builtin over written numbers can change its value. Record 0216 in compiler-changes.md.
  - repo: typenn
    what: The same as radiance.
  - repo: typecv
    what: The same as radiance.
  - repo: typeaudio
    what: The same as radiance, and a search for an f64 module constant that holds f32(…), i32(…) or u32(…).
---

<!-- doc-refs: skip-file — the proposal names Rule 5.6, which its implementation adds -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0216`, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                             |
| Date and attribution          | Drafted 2026-12-23 UTC by a Claude agent, in the session that delivered pull request #2801. Revised by the same agent after each independent review. The dates are dates of authorship.                                                                                                                                                                                                                                                                              |
| Request source                | The owner answered "추천대로" on 2026-12-23 to two recommendations of that session's report. The first was to give the `f32(…)` arithmetic of a module constant the value that it has in a function. The second review showed that this alone leaves two values. This text is wider: it changes functions too. That answer covered the writing of the proposal, not this wider change. The owner approved the wider change on 2026-12-24 (Approval and plan record). |
| Applicability / Effectivity   | The front end (`src/compiler/ts/`), the WGSL and GLSL writers, and the double-precision functions of the CPU runtime. All targets: WGSL, GLSL ES 3.00 and the CPU tiers. No release version is assigned.                                                                                                                                                                                                                                                             |
| Review baseline               | `main` at `690d9de46`. Each measurement below ran on that commit, except where the text names another.                                                                                                                                                                                                                                                                                                                                                               |
| Review and revision authority | Pull request #3141. Git records the revisions. The owner's answer and the merge record the decision.                                                                                                                                                                                                                                                                                                                                                                 |

## What changes

An _expression of written numbers_ holds only numbers that the author wrote, constants of `Math` and
names for such numbers. `floor(0.7 / 0.1)` is one. Today its value depends on the place and on the
device. After this change it has one value, and the value is TypeScript's.

```ts
"use typeshade";
const CELLS: f32 = floor(0.7 / 0.1);

export function constant(): f32 {
  return CELLS;
}

export function inFunction(): f32 {
  return floor(0.7 / 0.1);
}
```

- **Before:** `inFunction()` is 7. `constant()` is 6 on WebGPU and 7 on WebGL2. No diagnostic says
  so.
- **After:** both are 6 on every target. In TypeScript `0.7 / 0.1` is 6.999999999999999, so its floor
  is 6.

The author writes the same program. The compiler computes the value and writes it:
`const CELLS: f32 = floor((0.7 / 0.1));` becomes `const CELLS: f32 = 6.0;`, and `return 7.0;` becomes
`return 6.0;`.

An `f64` constant has a third reading today. `const K: f64 = f64(f32(0.1 * 0.2));` is
0.020000001415610313. The same expression in a function is 0.019999999552965164, as in TypeScript.
After this change both are 0.019999999552965164.

| Expression              | A function           | An `f32` or `i32` constant on WebGPU | The same constant on WebGL2 and the CPU | An `f64` constant     | After, everywhere        |
| ----------------------- | -------------------- | ------------------------------------ | --------------------------------------- | --------------------- | ------------------------ |
| `floor(0.7 / 0.1)`      | 7                    | 6                                    | 7                                       | 7                     | **6**                    |
| `sqrt(4.35)`            | 2.085665225982666    | 2.085665464401245                    | 2.085665225982666                       | 2.085665225982666     | **2.085665464401245**    |
| `fract(4.35 * 100.)`    | 0                    | 1                                    | 0                                       | 0                     | **1**                    |
| `0.1 ** 2`              | 0.010000000707805157 | 0.009999999776482582                 | 0.010000000707805157                    | 0.010000000707805157  | **0.009999999776482582** |
| `0.1 * 0.2`             | 0.019999999552965164 | 0.019999999552965164                 | 0.019999999552965164                    | 0.020000001415610313  | **0.019999999552965164** |
| `1.5 % 0.01`            | 0.009999999776482582 | 0.009999999776482582                 | 0.009999999776482582                    | 3.3527612686157227e-8 | **0.009999999776482582** |
| `i32(4.35 * 100.)`      | 434                  | 434                                  | 434                                     | 435                   | **434**                  |
| `i32(floor(0.7 / 0.1))` | 7                    | 6                                    | 7                                       | 7                     | **6**                    |

The four columns in the middle are the values of today. The `f64` constant is `f64(f32(…))`, and
`f64(i32(…))` in the last two rows. The values were read on WebGPU and WebGL2 (SwiftShader) and on the
CPU. Every value of the last column is TypeScript's value, rounded to `f32` once. `fract(x)` is
`x - Math.floor(x)`.

### The cause

One expression has three readings today.

| Place                             | The reading                                                                                    | Its source                                                                                                                                      |
| --------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| A function                        | The arithmetic is computed in doubles. A builtin rounds its arguments to `f32` first.          | Change 0134, decision Q1, for the arithmetic. Issue #2998 reports the builtin. Issue #3140 reports an integer conversion that rounds each step. |
| An `f32`, `i32` or `u32` constant | The emitted text keeps a builtin call. WGSL computes it in doubles, and GLSL ES 3.00 in `f32`. | Surface §12, from issue #73.                                                                                                                    |
| An `f64` constant                 | Each `f32` operation and each call is rounded.                                                 | Rule 6.3, from change 0123.                                                                                                                     |

### The new rule

Section 5 of the design rules gets one rule:

> **Rule 5.6.** An expression of written numbers must have one value in every place and on every
> target, apart from the sign of a zero. An _expression of written numbers_ is a float expression of
> written numbers, constants of `Math`, `TAU` and constants of no fixed type (Rule 5.1). A sign, `+`,
> `-`, `*`, `/`, `%`, `**` and math builtins may join them. An integer argument of such a builtin may hold
> integer literals and constants of no fixed type, joined by operators (`ldexp(0.1, 4 - 1)`). A type
> assertion changes nothing in it. An operation or a call with an operand of another kind is no part of
> one. Examples of such an operand are a variable, a constant of a fixed type and an integer constant with
> no written type (Rule 5.1). A conversion, the result of an integer builtin, an element of a list and the
> result of `?:` or `select` are four more. `quantizeToF16`, a derivative and a subgroup builtin are no part
> of one either.
>
> The compiler must compute each of these operators and calls in double precision. An `f64` must take
> the result unrounded, and `i32(…)` and `u32(…)` must convert it unrounded. An `f32` must take it
> rounded once:
>
> - in a declaration, an assignment, an argument, a field, an element or a result of type `f32`;
> - in a component of a vector or a matrix of `f32`, and in an arm of an `f32` `?:` or `select`;
> - in `f32(…)` and in `Math.fround(…)`;
> - beside an operand of type `f32`.
>
> The emitted text must hold the value, or an operation that gives it on every target. A value that is
> not finite follows Rule 11.27. This rule does not decide a comparison of two such expressions, or
> `bool(…)`, which compares one with 0. In an initializer at module scope, it does not decide an
> operation or a call with an operand of another kind. Rule 6.3 says how an `f64` part computes one.

In the paragraph of Rule 6.3 that starts "A scalar `f64` initializer", the sentence that starts "Within
this initializer" becomes:

> In each `f64` part of an initializer at module scope, an expression of written numbers has the
> value that Rule 5.6 gives. Every other `f32` operation or builtin call rounds its operands and its
> result to `f32`, and widening preserves the rounded value.

### What stays as it is

- **An operation with an operand of type `f32`.** `f32(0.1) * f32(0.2)` stays an `f32` operation, and
  so does `A * 0.2` with `const A: f32 = 0.1`. A function computes both in `f32`: 0.020000001415610313.
  An `f32`, `i32` or `u32` constant has more than one reading today, and it keeps them:
  - both expressions are 0.019999999552965164 in an `f32` constant, and `A * sqrt(0.04)` is
    0.020000001415610313;
  - `i32(f32(0.7) / 0.1)` is 6 in an `i32` constant, and 7 in a function. With `const B: f32 = 0.7;`,
    `i32(B / 0.1)` is 7 in both;
  - a builtin can depend on the target too. `const Q: f32 = floor(f32(0.7 / 0.1));` is 6 on WebGPU and 7 on
    WebGL2 and the CPU.

  Draft change 0141 and issue #2787 hold that question.

- **A builtin with an integer that has a type.** `floor(ldexp(0.7 / 0.1, 1))` becomes 13 in place of 14, and so
  does the same call with `1 << 0`. With `const J: i32 = 1;`, `floor(ldexp(0.7 / 0.1, J))` stays 14 in a function
  and in `f64(f32(…))` of a constant. In an `f32` constant it stays 13 on WebGPU and 14 on WebGL2 and the CPU.
  An enum member, `i32(1)` and `countOneBits(1)` give the same values as `J`. An `f64` position reads each written
  number as a double, as today (surface §39). So `const K: f64 = floor(ldexp(0.7 / 0.1, J));` stays 13.
- **A variable.** `let x = 0.7 / 0.1;` holds an `f32`, so `floor(x)` is 7. A `const x = 0.7 / 0.1;` is
  a name for the numbers (Rule 5.1), so `floor(x)` becomes 6.
- **A name that Rule 5.1 makes an `f32`.** `const R = sqrt(0.01);` is one. In a function `R * R` multiplies
  two `f32` values. It is 0.010000000707805157, and `sqrt(0.01) * sqrt(0.01)` becomes 0.009999999776482582.
  `const X = +0.7;` and `const X = 0.7 as number;` are two more. With each, `floor(X / 0.1)` stays 7. In
  place an assertion changes nothing: `floor((0.7 as number) / 0.1)` becomes 6.
- **A builtin over a vector.** A vector of `f32` holds rounded values, so
  `floor(vec2(0.7 / 0.1, 0.1)).x` is 7.
- **`?:` and `select`.** Their result is an `f32`, and it is no part of such an expression. Beside an
  `f64` each arm is a double, as today (surface §39).
- **`quantizeToF16`, a derivative and a subgroup builtin.** Each takes an `f32`, and its call stays.
- **A comparison.** `0.1 + 0.2 > 0.3` and `0.1 + 0.2 === 0.3` are both true today, and they stay true.
  TypeScript gives true and false. `bool(1e-30 * 1e-30)` stays false, where TypeScript's `Boolean` gives
  true. A comparison changes only where the value of a side changes (cost 1). In a function,
  `bool(sqrt(1e-30 * 1e-30))` becomes true, and so does `3e38 * 10. / 10. === 3e38`.
- **The definition of a builtin.** JavaScript has no `mix`, `fract` or `clamp`. Such a builtin keeps the formula of
  the CPU runtime, computed in doubles. `Math.round(2.5)` is 2, the even neighbour, as `round(2.5)` is.
  TypeScript gives 3.
- **A value that is not finite.** The refusal or the run-time form of Rule 11.27 stays.
- **A literal past the range of `f32`.** `1e40` is refused as written (Rule 5.4), also inside such an
  expression.

## Why

**One expression has several values, and nothing says so.** An author who names `floor(0.7 / 0.1)`, to
share it, gets another number on WebGPU. One constant can have two values in one program. With
`const N: i32 = i32(floor(0.7 / 0.1));`, the label `case N:` reads 6. On WebGL2 a loop to `N` runs 7
times.

**An `f64` has this reading today.** `f64(floor(0.7 / 0.1))` is 6 in a function and in a constant
(surface §39). `f64(f32(floor(0.7 / 0.1)))` is 7 in both.

**The owner chose TypeScript's value on 2026-11-09.** Decision Q1 of change 0134 is "ECMAScript: 0.5",
and the record adds: "The compiler folds every literal-only expression with ECMAScript semantics." The
texts of the two constant readings are older. Issue #73 is from September, and change 0123 is from
2026-11-06.

**The loop check already reads TypeScript's value.** `for (let x = 0.; x < floor(0.7 / 0.1); x += 1.)` is
refused today: it "runs 7 times in f32 and 6 times as written" (`TS8007`). After the change it compiles,
and it runs 6 times on every target.

**WGSL reads such an expression in the same way.** Its literals have the type AbstractFloat, which is
a double. We wrote nine such expressions by hand. Tint gives JavaScript's value for each of them. ANGLE
computes the same nine in GLSL ES 3.00 in `f32`, and it gives another value for each.

**Issue #73 left this choice open on purpose.** Its second option was to compute `sin`, `sqrt` and `pow` of
literals in doubles and to write the value. The text says: "Fine for most shaders, but a decision to take on purpose". This proposal takes that option
for the expressions that an author writes. The optimizer's own list of builtins stays.

**Measurement.** A scratch implementation and `main` compiled 5,935 generated expressions. 2,043 of them
hold written numbers only, 1,101 of these with a builtin. The other 3,892 also hold an operand of type
`f32`. A model that reads only the two rules gave the expected value of each. The table counts the
expressions whose value is another one, at the `f32` precision of the CPU.

| Place                                  | Written numbers only, today | After | With an `f32` operand, today | After |
| -------------------------------------- | --------------------------- | ----- | ---------------------------- | ----- |
| A function                             | 265                         | 4     | 174                          | 2     |
| An `f32`, `i32` or `u32` constant      | 265                         | 5     | 305                          | 90    |
| An `f64` constant                      | 451                         | 4     | 497                          | 2     |
| A list or a struct of `f64`            | 368                         | 4     | 404                          | 2     |
| More than one value among these places | 263                         | 1     | 427                          | 88    |

- What stays in an `f32`, `i32` or `u32` constant is an operation or a conversion with an `f32` operand.
  This change leaves it ("What stays as it is").
- The other six have three causes. Four turn on the last digit of a compiler function (`log`, `expm1`,
  `**`, `hypot`). One turns on the formula of `mix`, and one on a result below the range of `f32`.
- 500 more expressions of written numbers ran on WebGPU, on WebGL2 and on the CPU. Each stood in a function,
  in an `f32` constant and in an `f64` constant. Today 318 have one value in all nine readings. After the change
  all 500 do, and the value is TypeScript's. In 4 of them the value is a zero, and its sign differs by
  target, as today.
- 1,000 more expressions hold an operand of type `f32` or `f64` beside written numbers. Each stood in a
  function, a scalar constant, a list, a struct, a vector and a module variable. At the `f32` precision
  each value after the change is a value of today. It is that of the same text, or that of the text with each
  written part as one number.
- The generated expressions hold many ties and steps on purpose, so these shares are no shares of real
  programs. Of the 530 programs of this repository, 2 change their emitted text: the example
  `capsule-corp-namek-class` and the journey `f64-module-constants`.

**Alternatives.**

- A. Keep the rules, and explain the three readings in the guide. The author then learns when one
  expression has which value, and the compiler still says nothing.
- B. Change `f64` constants only. The second text of this proposal did that. On WebGL2 and on the CPU,
  `const Q: f32 = floor(0.7 / 0.1)` is then 7 and `f64(floor(0.7 / 0.1))` is 6.
- C. Give each constant the value of a function. The first text did that. The author of
  `floor(0.7 / 0.1)` then gets 7 everywhere, and issue #2998 calls that value wrong.
- D. Round each step of the arithmetic in a function too. It reverses decision Q1 of change 0134.
- E. Keep a call in the emitted text where the CPU's `f32` value agrees with the double's. A device
  can then still differ: 7 of 142 expressions with a builtin did.

**Costs.**

1. **A value changes, in functions too.** Of the 5,935 expressions, 452 change in a function and 490 in an
   `f32`, `i32` or `u32` constant on the CPU. 947 change in an `f64` constant, and 771 in a list or a struct.
   Of these 2,660 changes, 1,084 are one step of `f32` and 967 more are up to 0.1%. 537 are larger. 72 have a
   value that is not finite, before or after. In a function, arithmetic with no builtin changes in two cases:
   - a step passes the range of `f32`. `3e38 * 10. / 10.` is Infinity in a function today, and 3e38 in an `f32`
     constant. It becomes 3e38 in both;
   - an integer conversion rounds each step. `i32(f32(10.) * -(0.1 - 0.7))` is 5 in a function today, and it
     becomes 6, as in TypeScript (#3140).

   An edit keeps the old value:
   - in a function and in an `f64` constant, convert the argument. `floor(f32(0.7 / 0.1))` is 7,
     `sqrt(f32(4.35))` is 2.085665225982666, and `f32(0.1) * f32(0.2)` is 0.020000001415610313;
   - in an `f32` constant, write the number: `const CELLS: f32 = 7.;`.

2. **Some programs become refused, and some become accepted.**
   - `f64(f32(1. / (0.7 - (0.1 + 0.6))))` is -16777216 today. In doubles the divisor is 0. The constant is then
     refused with today's sentence for a division with no finite value (`TS8003`). As a part of a vector it
     becomes Infinity, as in a function.
   - `f64(u32(16777216. - 16777217.))` is 0 today. It gets the refusal that a function gets: "u32(-1) is
     out of range".
   - `vec2f64(1., f64(i32(1. / (floor(0.7 / 0.1) - 6.))))` holds 1 today. It is refused: "i32() needs a
     finite number."
   - With `const X = 3e38 * 10.;`, `i32(X)` is 2147483520 today. It gets the refusal that `i32(3e38 * 10.)`
     gets today.
   - `for (let x = 0.; x !== floor(0.7 / 0.1) * 0.5; x += 0.875)` ends after 4 trips today. Its bound becomes 3,
     and the counter steps over it. The header is refused as a loop that does not exit (`TS8007`).
   - A name can be the bound too. With `const B = fract(4.35 * 100.);`, `x < floor(B)` allows no trip on WebGL2
     today and one trip on WebGPU. `B` becomes 1 on both. The header is refused, since it runs "1 time in f32
     and 0 times as written" (`TS8007`).
   - `f64(f32(1. / (0.1 + 0.2 - 0.3)))` is refused today, and it becomes 18014398509481984.
   - Of the 5,935 expressions, 10 become accepted and none becomes refused. 781 more expressions each have a
     step with no finite value. 8 of these become refused.
   - A list, a struct or a vector becomes accepted where `i32(…)` or `u32(…)` converts a name or a builtin of
     an `f64`. An example is `const L: array<i32, 2> = [i32(floor(f64(3.))), 1];`. A scalar constant takes this
     conversion today.
   - `Math.cbrt`, `Math.log10`, `Math.log1p` and `Math.expm1` of an `f64` constant become accepted in more
     places. With `const P: f64 = 8.;`, `const K: f32 = f32(Math.cbrt(P));` is refused today, and it becomes 2.
     So does the first element of `const L: array<f64, 2> = [Math.cbrt(P), 1.];`. `Math.hypot` of `f64`
     constants becomes accepted in an `i32` and in a `u32` constant.
   - 1,702 constants measure these two groups. Each holds a math builtin of an `f64`. 350 become accepted, and none
     becomes refused. Each of the 350 has the value that a function gives, apart from the sign of a zero in 17
     (#3175).
3. **An `f64` part with an `f32` operand can lose TypeScript's value.** `[f64(f32(0.0117 * f32(3.)))]` holds
   0.035100001841783524 today, and 0.035099998116493225 after. A function gives that value, and so does
   a scalar `f64` constant today. Of the 2,660 changes, 1,290 have an `f32` operand. 566 of them reach
   TypeScript's value, 531 move nearer to it and 40 keep their distance. 80 move farther, and 73 leave it.
4. **The emitted text holds a number in place of a call.** `const K: f32 = sin(1.);` is emitted as
   `0.8414709848078965`. A reader of the WGSL no longer sees the call. No device loses work that it does
   today: Tint and ANGLE compute such a call themselves, when they translate the text.
5. **Compile time.** The 530 programs of this repository take about the time that they take today. So do lists
   of 400 parts and chains of 400 terms. A chain of 400 `sqrt` in a function takes 97 ms in place of 716 ms.
   Nested calls over written numbers in a function take exponential time on `main`. `sqrt` takes 0.9 s at a
   depth of 24 and 12.7 s at a depth of 28. `Math.cbrt` takes 1.6 s at a depth of 12. After the change, each
   takes about 0.15 s at a depth of 100. Nested calls that hold an `f32(…)` stay exponential, as on
   `main`. So does a nested `Math.cbrt` whose arguments pass the range of `f32`. One cause is a function
   of the WGSL writer (`isAbstractFloat`), which reads its first argument twice. The other is the
   expansion of `Math.cbrt`, which holds its argument twice. Their fix is a change of its own.
6. **The sign of a zero changes on WebGPU.** `const Z = ceil(-0.5);` is a negative zero on the three targets
   today. Its text becomes `-0.0`, which Tint reads as 0. `atan2(Z, -1.)` then goes from -3.14 to 3.14 on
   WebGPU, and it stays -3.14 on WebGL2 and the CPU. Tint already keeps one zero for each module, the first that
   it meets. With an earlier `0.` in the module, the value is 3.14 on WebGPU today. The surface holds no
   target to this sign (§12, §38), and neither does WGSL (§15.7.2).
7. **A run-time `f64` changes on the CPU.** `Math.cbrt(d)` and `Math.log10(d)` use the new functions too. Of 5,000
   random arguments, 546 and 773 change, in the last digits. With `d` = 1e15, `floor(Math.log10(d))` is 14 today, and
   it becomes 15, as in TypeScript.
8. **A watch in the debugger can differ from the local beside it.** With `const x = 0.7 / 0.1;` and
   `const c = floor(x);`, `c` is 6 and a watch of `floor(x)` is 7. The watch reads `x` as an `f32`. Arithmetic has this
   difference today: with `const x = 0.0117;`, a local and a watch of `x * 3.` differ. `docs/debugging.md` (§5,
   decision 5) says that the two agree.

## Question for the owner

**Which value does a math builtin over written numbers have?** The owner chose side 1 on 2026-12-24
(Approval and plan record). The texts did not agree:

- Decision Q1 of change 0134 says "every literal-only expression". Its examples are arithmetic.
- Issue #2998 expects TypeScript's value for `Math.floor`.
- Surface §12 says that the GPU computes its own `sin(1.0)`. Rule 6.3 rounds the call.

|                                                         | `floor(0.7 / 0.1)` | `sqrt(4.35)`      | `fract(4.35 * 100.)` |
| ------------------------------------------------------- | ------------------ | ----------------- | -------------------- |
| TypeScript's value, rounded to `f32` once               | 6                  | 2.085665464401245 | 1                    |
| Side 1: the builtin takes the double (recommended)      | 6                  | 2.085665464401245 | 1                    |
| Side 2: the builtin rounds its arguments to `f32` first | 7                  | 2.085665225982666 | 0                    |

Each side gives an expression of written numbers one value in every place and on every target. "What stays
as it is" holds for both. The next table counts the values that change among the 500 expressions of
Measurement. Side 2 has no implementation, so its numbers come from a model. Tint refuses one of the 500
today, and that one does not count on WebGPU.

| Values that change, of 500           | Side 1 | Side 2 |
| ------------------------------------ | ------ | ------ |
| In a function, on WebGPU             | 56     | 12     |
| In an `f32` constant, on WebGPU      | 21     | 42     |
| In a function, on WebGL2             | 58     | 26     |
| In an `f32` constant, on WebGL2      | 60     | 28     |
| In an `f64` constant, on each target | 181    | 151    |

- **Side 1 (recommended).** One sentence describes every expression of written numbers: TypeScript's
  value, rounded once. It follows Q1 and closes #2998. It changes more values in functions (cost 1). A name
  and a variable then differ: `floor(x)` is 6 with `const x = 0.7 / 0.1;` and 7 with `let x = 0.7 / 0.1;`.
- **Side 2.** A function keeps almost all of its values, and the constants change to them. This is the
  nearest to the recommendation that the owner accepted on 2026-12-23. `floor(x)` is 7 for the name and for the
  variable. The author learns that the arithmetic follows TypeScript and that a builtin does not. #2998
  is then answered with "as designed".

This text is written for side 1. Side 2 is not approved. It stays here as a record.

## Owner's decisions

- OD-7: a number's type is inferred from its uses. Change 0134 records the design, and its decision Q1
  is the reading that this proposal extends to each place.
- OD-9: "What the compiler can decide at compile time, it may evaluate and replace with a constant". The
  emitted text can hold 6.0 in place of the call.
- OD-6: nothing is released, so a change of a value owes no warning release.
- OD-14, change 4: the owner's answer to the question covers the merge of this proposal.

This proposal reverses no entry.

## Why the compiler cannot do it

The proposal adds a rule, and it adds nothing for an author to write. The compiler computes every
value. It needs the rule because the texts give three readings, and the compiler can follow only one.
No evidence in a program tells which value its author expects.

## What it touches

- **Rule 5.6:** new, as above. **Rule 6.3:** the sentences above.
- **Rule 5.1:** "A read that takes `f32` names the emitted `f32` declaration" does not hold for a read inside
  such an expression. With `const X = 0.7;`, `sin(X)` is emitted as `0.644217687237691`.
- **Rule 7.5, its row of Appendix B, and surface §17.** The check of an `f32` header rounds a builtin of
  written numbers to `f32` today. It reads the value of Rule 5.6, which is the emitted value.
- **The front end.** It computes the value where it lowers a function, where it settles a constant and where it
  checks a loop header.
- **The CPU runtime.** Its `Math.cbrt(0.001)` is 0.09999999999999999 today, so `floor(Math.cbrt(0.001) * 10.)`
  would be 0 where JavaScript gives 1. Under Bun 1.5.0 the new function gives JavaScript's value for 20,000
  of 20,000 random numbers (17,721 today). Under Node 22.24.0 it does so for 18,405 (17,258 today), since the
  two engines differ in the last digit. `Math.log10` becomes exact for each power of ten from 1e-30 to 1e30.
  It misses 8 of these 61 today.
- **The WGSL writer.** Tint refuses a literal that is a little larger than the largest `f32`. The value of
  `1.7014117331926443e38 * 2.00000001` is one, and it rounds to that largest `f32`. The writer writes the
  rounded number. `main` has this defect today for a constant of that value (#2776).
- **The GLSL writer.** ANGLE reads only the first nine or ten digits of a literal. It read 93 of 20,480 random
  doubles as a neighbour of their `f32`. For such a number the writer writes the `f32` value itself, and
  ANGLE then read 20,480 of 20,480. `main` has this defect today: the literal `588880.2816` is 588880.25 on
  WebGL2 and 588880.3125 on WebGPU. The fixes of the two writers can go first, in a pull request of their
  own.
- **Surface §12.** The sentence that a constant with a builtin is emitted as the call holds only for a call
  with an operand of type `f32`. "`f64` constants" gets the one conversion.
- **Surface §22.** The run-time form of an operation past the range of `f32` stays for a value past the range.
  A step past the range inside an expression of written numbers has its double.
- **Surface §38.** The front end computes such a call before the optimizer runs, so the determinism
  report has no row for it. The list of the builtins that the optimizer folds stays.
- **Surface §39.** "Module constants" names Rule 5.6.
- **Surface §52.** The item on a constant call outside its domain changes. The run-time form stays for a call
  with an operand of type `f32`, and for a value that is not finite.
- **`docs/debugging.md`**, §5, decision 5: the sentence of cost 8.
- **`AUTHORING.md`**, "Module constants", and
  **`packages/mcp/skills/typeshade/references/language.md`**: the sentence on `f32(…)`.
- **`CHANGELOG.md`:** an entry with the edits of cost 1 (Rule 13.9).
- **The record of 0123:** a note that this change replaces its rounding of written numbers.
- **The records of 0168 and 0169:** a note on a call outside the domain of its WGSL builtin. The value of
  `(-2.) ** 2.` is 4, and 0169 (F8) lets the front end hold no value for it, because each device
  computes it (Rule 11.27). After this change the compiler writes 4, so no device computes it. F8 stays
  for a call with an operand of type `f32`.
- **`reqs/`:** a new RULE-0506. RULE-0603, SURF-012, SURF-017, SURF-022, SURF-038, SURF-039 and
  SURF-052 are read again, and so are the items of Rules 5.1 and 7.5.

Evidence that the implementation owes:

1. Each row of the first table, in both halves (`bothTake`), at both precisions of the oracle and on
   the three targets.
2. One expression in each place:
   - a function, a local `const` and a closure;
   - a module constant with and without a type, an imported constant, a static field and a namespace;
   - a vector, a matrix, an array, a list and a struct;
   - a module variable.
3. A list of expressions, fixed in the test, against JavaScript's values. It holds each math builtin.
4. The refusals of cost 2, in both halves (`bothRefuse`), and its accepted constants (`bothTake`).
5. A struct and a list with fields of other types. Only the expression of written numbers changes.
6. Each item of "What stays as it is", in a function and in an `f64` part of a scalar, a list and a struct.
   A constant that converts an `f64` keeps its rounding: with `const ODD: f64 = 16777217.;`, the `f32`
   constant `f32(ODD) - 16777216.` stays 0.
7. An `i32` has no negative zero (#3175): `f64(f32(1.) / f32(i32(-1e-3)))` as a part of a vector becomes
   Infinity on the CPU, as it is in a list, a struct and a function today.
8. 100 nested calls over written numbers in a function compile, with `sqrt` and with `Math.cbrt` (cost 5).
9. A `for` header with such an expression as its start, its bound or its step, in both halves. It gets the
   verdict of the header that holds the value as a literal. The expression can also have a name.
10. `1.7014117331926443e38 * 2.00000001` in a function and in a constant, on the three targets.
11. A name for a number past the range of `f32` in each place: `X / 10.` with `const X = 3e38 * 10.;` is 3e38.
12. The gates: `gate:compile`, `gate:differential`, `gate:journeys`, `gate:render` and `gate:boundary`.

### Draft impact estimate

The numbers come from the scratch implementation on `690d9de46`, 2026-12-23. It is not committed.

- **Technical work.** Sixteen files of `src/` change, 393 lines added and 85 removed. Two files are new:
  `src/compiler/ts/lower/expression/double-part.ts` (80 lines) and `src/compiler/ts/settled-written.ts` (26
  lines). `src/compiler/ts/lower/expression.ts` and `src/compiler/ts/module-const.ts` are at their numbers in
  the size baseline, so a move out of each comes first.
- **Tests that pin an old text or an old value.** 43 tests in 21 files. We read each one. Each pins the
  emitted call of written numbers, a value that the rounding of each step gave, or the sentence of a refused
  loop. The implementation changes these tests:
  - `src/compiler/ts/`, constants and variables of a module: `module-const-value` 3, `module-const-f64` 4,
    `module-run-time-forms` 2, `module-vars` 1, `module-vars-rules` 1 and `module-scope-forms` 1;
  - `src/compiler/ts/`, calls and numbers: `const-call-domain` 3, `const-call-domain-takes` 2, `clamp-bounds` 1,
    `issue-2599-constant-fold` 1, `issue-2711-typed-constants` 1, `builtin-breadth` 1, `int-lit-context` 1 and
    `f32-counter` 1;
  - `src/core/`: `backends/glsl/constant-initializers` 12, `backends/helper-names` 1, `passes/determinism` 1,
    `passes/derivative-rewrite` 1 and `passes/derivative-rewrite.invariants` 2;
  - `src/language-service/ambient-parity-math-object` 1, and the 2 golden texts of the example
    `capsule-corp-namek-class`.
- **The rest of the full run.** About 37,800 tests ran on the last scratch, and two more of them failed.
  The file size policy fails for the two files at their numbers. `issue-1261-differential` exceeds its
  time limit of 120 s on this container. With a larger limit it passes on both trees, in 111 to 113 s on
  the scratch and in 110 to 115 s on `main`.
- **A call that the compiler writes itself.** The pass that scales a gradient for `textureSampleBias` writes
  `exp2(…)` of a number. The scratch computes that call too. Rule 5.6 does not ask for it, and OD-9 allows it.
  Three of the failed tests pin the call.
- **Bundles, gzipped.** On `main` at `c26ef8fdc`, `typeshade/emit` goes from 161,993 to 162,088 bytes,
  and `typeshade/fuse` from 154,646 to 154,692. `typeshade/algorithms` goes from 74,508 to 74,835, and
  `typeshade/random` from 55,310 to 55,618. `typeshade/runtime` does not change. Each number stays under
  its ceiling of `bbcc05268`: 4,764 bytes are left for `typeshade/emit`.
- **Compatibility.** Costs 1 to 3, 6 and 7. No export, name, diagnostic code or option changes.
- **Order.** Change 0214 edited Rule 6.3 too. It merged as `75c09aafe` (#3116), and it left the sentence that this
  change replaces. On `main` at `c26ef8fdc` the scratch needs one merge by
  hand, in `module-const.ts`. The type check passes there. The first table has the same values on the three targets.
  Rule 5.6 was tested in 43 places, with 8 expressions in each. Each one has the value of the rule. 18 more
  expressions with an operand of another kind stood in 42 of these places. Each one keeps its value.
- **Issues that close.** #2998, #2776 and #3140. The program of #2776 compiles on `main` now, but a constant of that
  value does not. The expression of #3140 is `i32(f32(10.) * -(0.1 - 0.7))`, 5 in a function today. The operation
  has an `f32` operand, and it takes the written part rounded once (Rule 5.6). The value becomes 6, as in TypeScript.
- **Records that stay open.** Draft 0141 and issue #2787 keep the question on a typed operand. Item 5 and the
  questions Q5 and Q6 of 0141 rest on Rule 6.3, so they are read again after this change.
- **Duration:** unknown.

### Independent review record

The proposal had three texts. The first copied the function's value into the constant. The second
changed `f64` constants only. This is the third. Each answer below describes the third text.

**First review.** An AI agent that did not write this proposal, 2026-12-23 UTC. Revision: the first
text (`eb6fb54a4`), against `main` at `666f2a9fe`. The author measured each finding again.

| #   | Severity   | Finding                                                                                        | Answer                                                                                                |
| --- | ---------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 1   | Must fix   | The text said that a function does not change. A function that reads `f64(R)` does.            | Fixed: the text says that functions change, and it counts them.                                       |
| 2   | Must fix   | The text did not name the constants that keep their call (`sqrt(2.)`, `0.1 ** 2`).             | Fixed: they hold the value.                                                                           |
| 3   | Must fix   | A module variable and a static field that code writes have the same rounding.                  | Fixed: the rule holds in every place.                                                                 |
| 4   | Must fix   | An `f32`, `i32` or `u32` constant with an `f64` part changes too.                              | Fixed: "in each `f64` part of an initializer".                                                        |
| 5   | Must fix   | The rule text named the function as the reference, and two of its sentences disagreed.         | Fixed: the rule names no function.                                                                    |
| 6   | Must fix   | The scratch code refused other fields of a struct, and one element decided for its neighbours. | Fixed: it reads each part alone. Evidence 5.                                                          |
| 7   | Should fix | The costs left out a count that drops by one, a `case` label and a refused `u32(…)`.           | Fixed: costs 1 and 2.                                                                                 |
| 8   | Should fix | No number compared the constant with TypeScript.                                               | Fixed: Measurement.                                                                                   |
| 9   | Should fix | No edit for an author, no `CHANGELOG.md` entry, and the skill file was not named.              | Fixed: cost 1 and "What it touches".                                                                  |
| 10  | Should fix | A list and a struct round the argument of a builtin, and the text said that they do not.       | Fixed: one reading holds in every place.                                                              |
| 11  | Should fix | A name for a part changes the value.                                                           | Kept as a limit for a part with a builtin: "What stays as it is".                                     |
| 12  | Should fix | The two precisions of the CPU give one expression two values.                                  | Fixed: they now differ only by the last rounding to `f32`.                                            |
| 13  | Should fix | The programs of the repository hold almost none of the forms.                                  | Fixed: Measurement says it.                                                                           |
| 14  | Should fix | `f64(f32(1.) / f32(i32(-1e-3)))` keeps a negative zero, and an `i32` has none.                 | Fixed: evidence 7. The cause is #3175.                                                                |
| 15  | Should fix | The definition of an `f32` part missed `Math.fround(…)`, an argument and `vec2(…)`.            | Fixed: Rule 5.6 names them.                                                                           |
| 16  | Note       | `f64(f32(1. / 1e-46))` gets another sentence of `TS8003`.                                      | Kept: the division has the finite value 1e46, and the new sentence says that an `f32` cannot hold it. |
| 17  | Note       | A scalar is refused where a vector compiles (OD-12).                                           | Kept: the refusal says "not supported yet" today. Cost 2.                                             |
| 18  | Note       | Draft 0141 reads Rule 6.3 in its item 5, Q5 and Q6.                                            | Fixed: Draft impact estimate.                                                                         |
| 19  | Note       | The measured tree was not named.                                                               | Fixed: the review baseline.                                                                           |
| 20  | Note       | The date of change 0123 had no source.                                                         | Fixed: it is the date in the document control of 0123.                                                |

**Second review.** An AI agent that did not write this proposal, 2026-12-23 UTC. Revision: the second
text, not committed, against `main` at `406e10203`. Its main result was that the design split
`Q` from `f64(Q)` on two of three targets. The third text answers that with a wider rule.

| #   | Severity   | Finding                                                                                                     | Answer                                                                                                                                                                |
| --- | ---------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Must fix   | The scratch code refused `i32`, `u32` and `bool` constants that `main` takes.                               | Fixed: none of the reviewer's 1,764 constants of the types `bool`, `i32`, `u32` and `f32` is newly refused. At the `f32` precision of the CPU none changes its value. |
| 2   | Must fix   | The numbers on `f64(Q)` held for WebGPU only. On WebGL2 and on the CPU, `Q` and `f64(Q)` became two values. | Fixed: `Q` itself has one value on the three targets.                                                                                                                 |
| 3   | Must fix   | A value that is not finite depended on the target.                                                          | Fixed: 14 such expressions agree in every place on the three targets.                                                                                                 |
| 4   | Should fix | The text left out results that speak against the proposal.                                                  | Fixed: the tables count each kind, and cost 3 names the loss.                                                                                                         |
| 5   | Should fix | The reading missed `ldexp`, and `Math.log1p`, `expm1`, `log10` and `cbrt` over an `f32`.                    | Fixed: Rule 5.6 takes integer literals in an integer argument. With an `f32` operand such a `Math` member is no expression of written numbers.                        |
| 6   | Should fix | A step past the range (`1e38 * 10. / 100.`) gave a constant and a function two values.                      | Fixed: 9.999999933815813e36 in every place.                                                                                                                           |
| 7   | Should fix | Answer 11 of the first review was not true: `R * R`.                                                        | Fixed: answer 11 says so now.                                                                                                                                         |
| 8   | Should fix | The rule text missed `Math.fround(…)`.                                                                      | Fixed.                                                                                                                                                                |
| 9   | Should fix | The compile time of a chain of 400 terms rose from 39 ms to 991 ms.                                         | Fixed: cost 5.                                                                                                                                                        |
| 10  | Note       | A vector can become refused too.                                                                            | Fixed: cost 2.                                                                                                                                                        |
| 11  | Note       | `Math.round` rounds a half to the even neighbour.                                                           | Stated: "What stays as it is".                                                                                                                                        |

**Third review.** An AI agent that did not write this proposal, 2026-12-23 UTC. Revision: the third text, pushed as
`8ae99ffeb` while the review ran, against `main` at `690d9de46`. The author measured findings 1 to 8 again on
WebGPU, on WebGL2 and on the CPU. The reviewer called side 1 "the right side", and asked for the repair of
findings 1 to 5 before the owner's decision. The repairs followed, and the fourth review read them.

| #   | Severity   | Finding                                                                                                  | Answer                                                                                                                                                                                         |
| --- | ---------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Must fix   | The check of a `for` header kept the old reading, so a loop that never ends compiled with no diagnostic. | Fixed: the check reads the value of Rule 5.6. Rule 7.5, cost 2, evidence 9.                                                                                                                    |
| 2   | Must fix   | The sign of a zero changes on WebGPU: `atan2(ceil(-0.5), -1.)`.                                          | Stated: Rule 5.6 leaves the sign out, because Tint keeps one zero for each module. Cost 6.                                                                                                     |
| 3   | Must fix   | A value a little larger than the largest `f32` was written as a literal that Tint refuses.               | Fixed in the WGSL writer. Evidence 10.                                                                                                                                                         |
| 4   | Must fix   | No rule covers an `f32` operand in an `f32`, `i32` or `u32` constant.                                    | Stated: Rule 5.6 names the limit, and "What stays as it is" gives the values. The fourth review corrected them. Draft 0141 holds the question.                                                 |
| 5   | Must fix   | Rule 5.6 did not say how a comparison reads, and its list of places missed four.                         | Fixed: the rule leaves comparisons and `bool(…)` out, and it names each place.                                                                                                                 |
| 6   | Should fix | With `const X = 3e38 * 10.;`, `X / 10.` stayed Infinity.                                                 | Fixed: the name holds the double. Evidence 11.                                                                                                                                                 |
| 7   | Should fix | An `i32` argument split a function from a constant: `ldexp(0.7 / 0.1, I)`.                               | Fixed: an integer argument may hold integer literals and constants of no fixed type. An `i32` constant is an operand of another kind (findings 1 and 13 of the fourth review).                 |
| 8   | Should fix | With `const X = +0.7;`, `floor(X / 0.1)` stays 7.                                                        | Stated: Rule 5.1 makes `X` an `f32`. "What stays as it is".                                                                                                                                    |
| 9   | Should fix | A watch in the debugger disagrees with the local beside it.                                              | Stated: cost 8.                                                                                                                                                                                |
| 10  | Should fix | `Math.log10` and `Math.cbrt` of a run-time `f64` change on the CPU.                                      | Stated: cost 7.                                                                                                                                                                                |
| 11  | Should fix | A chain that names an `f64` compiled slower: 1,166 ms in place of 138 ms for 400 terms.                  | Fixed: cost 5.                                                                                                                                                                                 |
| 12  | Should fix | The question gave no count for side 2, and it named the trap of a name and a variable for one side only. | Fixed: the question.                                                                                                                                                                           |
| 13  | Note       | `sin(X)` with `const X = 0.7;` is emitted as a number, against a sentence of Rule 5.1.                   | Fixed: "What it touches".                                                                                                                                                                      |
| 14  | Note       | The list over `f64(3.)` stayed refused.                                                                  | Fixed: cost 2, which names five more builtins since the fourth review. The first repair of the scratch lost a rounding, and the tests of `main` found it. The scratch has its fix. Evidence 6. |

**Fourth review.** An AI agent that did not write this proposal, 2026-12-23 UTC. Revision: the text pushed as
`c643922ec`, and the scratch with the repairs of the third review, against `main` at `690d9de46`. The author
measured each finding again. Its result on the third review: the repairs of findings 1, 2, 3, 6 and 8 hold.
The answers to findings 4, 5, 7 and 14 were not complete. The same reviewer then read the repairs,
and tested the scratch again with 420 expressions in nine places and with 514 loop headers. It found no
wrong value and no new split. Findings 10 to 14 come from that reading, and each one changed the text
only.

| #   | Severity   | Finding                                                                                                                                             | Answer                                                                                                             |
| --- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 1   | Must fix   | A typed integer changed the value in an `f64` part, and split a function from a constant: `ldexp(0.7 / 0.1, J)` with `const J: i32 = 1;`.           | Fixed: a typed integer is an operand of another kind, and the value stays. "What stays as it is", evidence 6.      |
| 2   | Must fix   | The text said that an `f32`, `i32` or `u32` constant computes an `f32` operation in doubles. A named operand and a builtin beside it say otherwise. | Fixed: "What stays as it is" gives the values, measured on the three targets.                                      |
| 3   | Must fix   | "Integer-written" (Rule 5.1) includes a local `let` and `?:`, which the scratch did not take. The scratch took `i32(1)`, a conversion.              | Fixed: Rule 5.6 names integer literals and constants of no fixed type. Finding 13 adds the operators between them. |
| 4   | Should fix | The rule did not say how a type assertion reads.                                                                                                    | Fixed: it changes nothing.                                                                                         |
| 5   | Should fix | The rule left out `bool(…)`.                                                                                                                        | Fixed: it is a comparison with 0.                                                                                  |
| 6   | Should fix | Cost 2 left out `Math.cbrt` and three more builtins of an `f64`, which become accepted.                                                             | Fixed: cost 2. Finding 12 adds `Math.hypot`.                                                                       |
| 7   | Should fix | Nested `Math.cbrt` over written numbers still took exponential time.                                                                                | Fixed: cost 5, evidence 8.                                                                                         |
| 8   | Note       | A header can become refused through a name that is an `f32`.                                                                                        | Stated: cost 2.                                                                                                    |
| 9   | Note       | With `const X: f32 = 0.7 / 0.1;`, the header `i !== i32(X)` with a step of 2 compiles and never ends.                                               | Not part of this change: `main` does the same. The report to the owner names it.                                   |
| 10  | Must fix   | The text gave 14 for `floor(ldexp(0.7 / 0.1, J))` in an `f64` constant. It is 13, and only `f64(f32(…))` gives 14.                                  | Fixed: "What stays as it is".                                                                                      |
| 11  | Must fix   | The text said that only a builtin changes a comparison. A step past the range of `f32` does so too.                                                 | Fixed: "What stays as it is".                                                                                      |
| 12  | Should fix | `Math.hypot` of `f64` values becomes accepted in an `i32` or a `u32` constant.                                                                      | Fixed: cost 2. The author then measured each math builtin in 23 forms of a constant.                               |
| 13  | Should fix | The rule did not say which operations may join the integers: `1 << 0` counted, and `countOneBits(1)` did not.                                       | Fixed: operators may join them, and the result of an integer builtin is an operand of another kind.                |
| 14  | Note       | A nested `Math.cbrt` stays exponential when its arguments pass the range of `f32`.                                                                  | Stated: cost 5.                                                                                                    |

### Approval and plan record

- **Decision.** On 2026-12-24 (KST), in the conversation, the agent showed the owner the values of
  `floor(0.7 / 0.1)` today and on each side. It showed the counts of the values that change in a function, the
  risks, and the programs that become accepted and refused. It said that the change is wider than the
  request, since it changes functions too. The agent asked: "제안 0216을 1안으로 승인하고 `typeshade/typeshade`의 `main`에
  병합해도 될까요?" (English: "May I approve proposal 0216 on side 1, and merge it into `main` of
  `typeshade/typeshade`?"). The owner answered: "승인" (English: "Approved").
- **Scope.** Side 1, at the text of commit `00ea027c7`. The commit that records this approval changes the
  status and the sentences on the decision only.
- **Merge.** Under OD-14, change 4, the answer covers the merge of pull request #3141 when its required checks
  pass. Four independent reviews ran, and each finding has an answer above.
- **Responsibility.** The Claude Code session that wrote this proposal implements it.
- **Milestones.** One implementing pull request. The moves out of `module-const.ts` and `lower/expression.ts`
  are its first commits. No date is set.
- **Required validation.** The twelve items of evidence in "What it touches", and an independent review of the
  implementing pull request.

### Configuration and validation record

The work of this repository is complete with pull request #3235, the implementing pull request. The downstream
work of the front matter is still owed.

| Item of evidence       | Where                                                                                                                                                                                                                                                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, 8                   | `src/compiler/ts/written-numbers.test.ts`. It holds each row of the first table in a function, in a constant and in an `f64` constant. It reads both halves, both precisions of the oracle, and the text of WGSL and GLSL ES 3.00. It also holds 100 nested calls of `sqrt` and of `Math.cbrt`                   |
| 2, 11                  | `src/compiler/ts/written-numbers-places.test.ts`: 14 places for `f32` and 13 for `f64`, and a name for a number past the range of `f32`                                                                                                                                                                          |
| 2, more places         | `src/compiler/ts/written-numbers-copies.test.ts`: the places where the compiler copies an expression or reads it at compile time. `src/compiler/ts/written-numbers-host.test.ts`: a kernel, and a list that a function makes for its host. `src/compiler/ts/node-mark.test.ts`: a copy keeps what the node knows |
| 3                      | `src/compiler/ts/written-numbers-builtins.test.ts`: 63 scalar expressions, 10 over vectors and 8 over integers, against JavaScript. One test fails when a math builtin is missing from the lists                                                                                                                 |
| 4, 5, 7, 10            | `src/compiler/ts/written-numbers-limits.test.ts`, and `src/core/backends/wgsl/spelling.test.ts` for the literal of item 10                                                                                                                                                                                       |
| 6                      | `src/compiler/ts/written-numbers-kept.test.ts`                                                                                                                                                                                                                                                                   |
| 9                      | `src/compiler/ts/written-numbers-loops.test.ts` and `src/compiler/ts/loop-bound/float-exact.test.ts`                                                                                                                                                                                                             |
| 1, 2 and 10 on the GPU | 67 programs of the first table and 36 programs of the places with a copy ran on WebGPU and WebGL2 (SwiftShader), 2026-12-24. Each value is TypeScript's value rounded to `f32` once, on both targets and on the CPU. Before, 24 of the 103 had two values on the three targets, and 9 did not compile            |
| 12                     | The gates of pull request #3235. Its description gives the commit and the results                                                                                                                                                                                                                                |

The moves out of `module-const.ts` and `lower/expression.ts` are the first commit. Both files left the size
baseline. 52 old tests in 24 files pinned an old text or an old value, and each one pins the new value now:

- 43 tests in 21 files are those of the estimate;
- six tests in `integer-power.test.ts` and `bit-formats.test.ts` came to `main` after it;
- three tests of `loop-bound-fold.test.ts` gave the reader of a loop header a written number where they meant an `f32`. They
  give it a typed number now.

Deviations from the text above. Each is closed.

1. **Bundles, gzipped.** The growth is not the estimate, since `main` moved and `Math.cbrt` got the check of finding 8. Each
   bundle stays under its ceiling.

   | Bundle                 | Estimate  | Delivered, on `main` at `b7d5dbb47` |
   | ---------------------- | --------- | ----------------------------------- |
   | `typeshade/emit`       | 95 bytes  | 126 bytes                           |
   | `typeshade/fuse`       | 46 bytes  | 39 bytes                            |
   | `typeshade/algorithms` | 327 bytes | 350 bytes                           |
   | `typeshade/random`     | 308 bytes | 319 bytes                           |

2. **More programs become accepted than cost 2 lists.** Each has the value of Rule 5.6 in both halves.
   - `let w: f64 = Math.cbrt(64.);` at module scope was `TS8033`. A variable takes the builtins that a constant takes.
   - `case i32((-2.) ** 2.):` was `TS8017`.
   - `new Float32Array(i32((-2.) ** 2.))` was `TS8099`.
3. **An `f32(…)` in a `case` label, in a header or in the length of a list** keeps the reading of today, in doubles.
   `case i32(floor(f32(0.7) / f32(0.1))):` is 6, and a device computes 7 for the same expression in a function. Rule 5.6
   does not decide an operand of another kind. Issue #2787 holds the question.

**Independent review.** An agent that did not write the code reviewed the commit `6385c443d`. It ran 300 random
expressions in 15 places and 800 more with an operand of another kind. It ran 199,245 literals and 40,000 cube roots. It
compared the text of 4,366 programs with that of `main`. It reported eight findings, and each has an answer:

| #   | Finding                                                                                                                                                                                                 | Answer                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1   | Blocking. An expression that the compiler copies before it settles the numbers got another value than elsewhere. The default parameter `x: f32 = floor(Math.cbrt(64.))` was 3, where TypeScript gives 4 | Fixed. What the front end knows of a number stands on the node itself (`src/compiler/ts/node-mark.ts`), so each copy keeps it |
| 2   | A `case` label, and the step and the bound of a header, computed with rounded arguments                                                                                                                 | Fixed                                                                                                                         |
| 3   | So did the length, the fill and the pushes of a list that a function makes                                                                                                                              | Fixed: `src/compiler/ts/lower/made-array/settle-numbers.ts`                                                                   |
| 4   | `f64(sqrt(BIG))` rounded its value, with a name for a number past the range of `f32`                                                                                                                    | Fixed                                                                                                                         |
| 5   | Places without a test                                                                                                                                                                                   | Added                                                                                                                         |
| 6   | A conversion beside a double that a dotted name gives was computed in doubles                                                                                                                           | Fixed                                                                                                                         |
| 7   | A name that holds "f64" in its text cost compile time                                                                                                                                                   | Fixed: 400 additions take 0.6 s in place of 6.8 s                                                                             |
| 8   | `Math.cbrt` was wrong at both ends of the range of a double on the CPU                                                                                                                                  | Fixed                                                                                                                         |

The same agent read the answers at the commit `3c29d86ef` and ran its programs again. It ran 190 random expressions in 16
places with a copy, 600 in labels, steps and starts, and 300 in an `f64`. It ran 1,500 constants of a module and a fused
graph, and it compared 3,666 programs with `main`. It found each finding closed, apart from one missing test for finding 6.
`src/compiler/ts/written-numbers-kept.test.ts` holds that test now. It found no defect that the answers bring. It named one
wrong value that `main` has too. With `const K: f32 = 0.7 / 0.1;`, a `case` label reads `i32(K)` as 6, and a function
gives 7. Issue #2787 holds it.

The full tests found one more defect of the answers. The mark of a constant held its node of the source tree, so two compiles
of one program gave modules that were not equal. The mark holds the number only now, and
`src/compiler/ts/node-mark.test.ts` pins it.

## What it owes downstream

- `typeshade.github.io`: a search of the guide in both languages for the old sentences and for a value
  that changes, and the record in `compiler-changes.md`.
- `vscode-typeshade`: the same search in the language reference of the skill, and the record.
- `radiance`, `typenn`, `typecv` and `typeaudio`: the tests at the new pin, and the record. A test that pins a
  value can move by one step of `f32` or more.

This session has not read those repositories.
