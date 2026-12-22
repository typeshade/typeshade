---
id: '0207'
title: The counter of a counted `for` that has no written type can stand where a float is wanted
status: draft
rules:
  - '5.3'
  - '7.5'
surface:
  - 13
  - 17
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The language guide's text on loops and on numeric conversion, in English and Korean. Not searched yet.
  - repo: vscode-typeshade
    what: The skill's language reference, where it says that a loop counter needs f32(i) in float arithmetic. Not searched yet.
---

<!-- doc-refs: skip-file — a proposal names forms that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0207`, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                     |
| Date and attribution          | Written 2026-12-22 (KST) by a Claude Code session. The owner approved drafting it on 2026-12-22 ("네 추천대로 진행해주세요"), for issue #2668. This row is attribution, not approval of the design.                    |
| Applicability / Effectivity   | The lowering of an operand, an argument and a constructor element in `src/compiler/ts/`, Rules 5.3 and 7.5, surface sections 13 and 17. All backends, the CPU oracle and the language service. No release is assigned. |
| Review baseline               | `origin/main` at `6cc14c4e`. Every "Measured" line was run on that commit on 2026-12-22.                                                                                                                               |
| Review and revision authority | No pull request is assigned at the time of writing. Git records revisions. Pull request review and merge records establish decisions.                                                                                  |

Labels. **Measured** is a result that the drafter observed with `bothHalves` of `src/testing/both-halves.ts`, or with `tshc`. **Proposal** is not implemented.

## What changes

### Before (Measured)

```ts
"use typeshade";
@fragment
export function fs(p: builtin<"position">): location<0, vec4f> {
  let s = 0.;
  for (let i = 0; i < 4; i++) { s += i * 0.5; }
  // TS8003: Type mismatch: cannot * i32 and f32 …
  return vec4f(s);
}
```

In each row the compiler and the editor agree.

| Use of the counter in `for (let i = 0; i < 4; i++)` | Today                         |
| --------------------------------------------------- | ----------------------------- |
| `s += i`, `i * 0.5`, `i / 2.`, `(i - 2) * 0.5`      | TS8003                        |
| `vec2f(i, 0.)`                                      | TS8003                        |
| `g(i)` with `g(x: f32)`                             | TS8003                        |
| `sin(i)`, `max(p.x, i)`                             | TS8036                        |
| `a[i] * i`                                          | TS8003                        |
| `i * 0.5` where the bound is `data.length`          | TS8003                        |
| `i * f64(0.5)`                                      | TS8003                        |
| `s += i / 2`                                        | TS8003                        |
| `f32(i / 2)`                                        | accepted, an integer division |

The same number compiles when another loop holds it: `let i = 0; while (i < 4) { s += i * 0.5; i++; }` is accepted, and so is `for (let i = 0; ; i++)` with a `break`. There, `i` is an `f32` by Rule 5.1.

### After (Proposal, option B of Question 1)

The counter keeps its integer type. Where a float is wanted, it is read as `f32(i)`.

```ts
for (let i = 0; i < 4; i++) { s += i * 0.5; }           // f32(i) * 0.5
for (let i = 0; i < 4; i++) { s += a[i] * i; }          // a[i] * f32(i)
for (let x = -1; x <= 1; x++) { d = min(d, length(vec2f(x, 0.) - p.xy)); }
```

1. **Which counter.** The counter of a counted `for` that Rule 7.5 types with no word of the author: no annotation, and a start that is an integer-written value. `let i: i32 = 0` and `let i = i32(0)` state a type, and keep today's refusal.
2. **Where.** Beside a float scalar or a float vector in an arithmetic operator or a comparison; as an argument whose declared or builtin parameter is a float; as an element of a float vector or matrix constructor; in an assignment, a declaration with a written type or a `return` whose place is a float. An `f64` place reads it as `f64(i)`.
3. **Through arithmetic.** `+`, `-`, `*` and unary `-` over the counter and integer-written literals carry the reading to each counter: `(i - 2) * 0.5` is `(f32(i) - 2.) * 0.5`. The conversion is on the counter and not on the result. With a `u32` counter, `f32(i - 2)` would wrap at `i = 0`, where TypeScript gives -2.
4. **Division.** `i / 2.` has a float operand, so it is the float division. `i / 2` says nothing about which division it is, and stays refused in a float position (OD-7). Its sentence names `f32(i) / 2`.
5. **Not in this change.** The bound of the header (`i < p.x`), a name that holds the value (`const k = i - 2; k * 0.5`), a bit operation (`(i & 1) * 0.5`) and a list (`[i, 1.5]`) stay refused with `f32(…)` as the remedy.

The hover of `i` shows `i32` or `u32`, as today. No program that compiles today changes, because each new form is refused today.

### Proposed rule text

Rule 5.3 gains, after its sentence on a union: "The counter of a counted `for` that has no written type (Rule 7.5) is read as its value in the float type where a float is wanted."

Rule 7.5 gains the definition: items 1 to 5 above.

## Why

- A neighbour-cell loop, a blur loop and an fBm loop each write the counter into float arithmetic. At the baseline, the `.shade.ts` files of `examples/` and `journeys/` and the two libraries hold 44 lines with `f32(i)` or the same over `x`, `y`, `j` or `k` (Measured with `grep`; it includes lines that are no loop counter).
- The author did not write `i32`. The refusal speaks of a type that the compiler chose.
- The form has one meaning (OD-13): the number that TypeScript has in `i`. `f32` holds each integer up to 2^24 exactly. Past that, `f32(i)` rounds, as the cast that authors write today does.

### Alternatives

|                              | A. Type from the uses         | B. Integer, read as a float (recommended) | C. No change |
| ---------------------------- | ----------------------------- | ----------------------------------------- | ------------ |
| `i * 0.5`                    | `i` is an `f32`               | `i` is an `i32`, read as `f32(i)`         | refused      |
| `a[i] * i`                   | refused: two uses, two types  | compiles                                  | refused      |
| `i * 0.5` to `data.length`   | refused: the bound is a `u32` | compiles                                  | refused      |
| Kernel loop with a float use | runs on the CPU               | runs on the GPU                           | refused      |
| Fits                         | Rule 5.1, as a `let`          | needs an exception in Rule 5.3            | Rule 5.3     |

The kernel row is Measured with `tshc check` on `let i: f32 = 0` in a reducing kernel loop: `TS8070 … because it is an open loop`. The same loop over an `i32` counter with `f32(i)` gives no warning. Rule 7.5 counts only an `i32` or a `u32`.

A is what issue #2668 suggested, and what the session first recommended to the owner. The kernel row and the `a[i] * i` row changed the recommendation.

Cost of B: the counter of a `while` does not get it. `let i = 0; while (i < 4) { s += a[i] * i; i++; }` stays refused (Measured), so the two loops differ in the opposite direction from today.

## Owner's decisions

- **OD-7**: an author writes a number as a number, and the compiler gives it the type its uses need. The `/` of item 4 follows its last bullet.
- **OD-3**: `f32(i)` is work that the compiler can do.
- **OD-12** and **OD-13**: TypeScript accepts the form, and it has one meaning.

The proposal reverses no entry. Rule 5.3 ("There is no implicit conversion between concrete types") points the other way. An entry takes precedence over a rule, but whether OD-7 reaches this case is for the owner to say.

**Question 1.** Which option: A, B or C? Recommended: B. Not answered yet.

## Why the compiler cannot do it

The compiler can, and the proposal makes it do so. It adds no name, no code and no syntax. It removes a cast that the author writes today.

## What it touches

- **Rule 5.3**: the exception. **Rule 7.5**: the definition of the counter that has it.
- **Surface section 13** (numeric literals and conversion) and **section 17** (the `for` loop): the table above.
- **Implementation**: the operand, argument, constructor, assignment and return paths of `src/compiler/ts/lower/`, and the mark on the counter's binding that says no type was written (`src/compiler/ts/lower/control/for-header.ts`).

Validation that delivery will require:

1. Each accepted row, and each row of item 5, in both halves (`bothTake`, `bothRefuse`).
2. The CPU oracle against the same loop in plain JavaScript, with a negative start, a `u32` bound and `(i - 2) * 0.5`.
3. A kernel loop with `a[i] * i` that keeps its GPU plan, with no `TS8070`.
4. An annotated counter that keeps its refusal.
5. The compile gate (Tint and WebGL2) over a neighbour-cell loop.

### Draft impact estimate

- Technical work: one mark and one conversion helper, called from each path of item 2. The number of call sites is unknown, and no prototype was made.
- Compatibility: programs that are refused today compile. No accepted program changes.
- Dependencies: #2367 (TypeScript 7.1) rewrites the front end. #2542 and #2609 edit `for-header.ts`, and should merge first.
- Bundle size: only `typeshade/compiler` can grow. Not measured.

### Independent review record

Not run yet. The owner decides after it.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's answer to Question 1 and the independent review.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted revision, the commits with `Change: 0207`, and the result of each validation item above.

## What it owes downstream

- **typeshade.github.io**: the guide's text on loops and conversion, in English and Korean.
- **vscode-typeshade**: the skill's language reference.
- **radiance, typenn, typecv, typeaudio**: no work is required, since no accepted program changes. A cleanup of casts is optional. Not searched.
