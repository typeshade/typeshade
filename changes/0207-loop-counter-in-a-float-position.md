---
id: '0207'
title: An integer `for` counter that has no written type can stand where a float is wanted
status: implemented
rules:
  - '5.1'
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
| Identity and status           | Change proposal `0207`, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                               |
| Date and attribution          | Written 2026-12-22 (KST) by a Claude Code session. The owner approved drafting it on 2026-12-22 ("네 추천대로 진행해주세요"), for issue #2668. This row is attribution, not approval of the design.                    |
| Applicability / Effectivity   | The lowering of an operand, an argument and a constructor element in `src/compiler/ts/`, Rules 5.3 and 7.5, surface sections 13 and 17. All backends, the CPU oracle and the language service. No release is assigned. |
| Review baseline               | `origin/main` at `6cc14c4e`. Every "Measured" line was run on that commit on 2026-12-22.                                                                                                                               |
| Review and revision authority | Pull request #2682. Git records revisions. Pull request review and merge records establish decisions.                                                                                                                  |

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

| Use of the counter in `for (let i = 0; i < 4; i++)`   | Today                         |
| ----------------------------------------------------- | ----------------------------- |
| `s += i`, `i * 0.5`, `i / 2.`, `(i - 2) * 0.5`        | TS8003                        |
| `vec2f(i, 0.)`                                        | TS8003                        |
| `g(i)` with `g(x: f32)`                               | TS8003                        |
| `sin(i)`, `max(p.x, i)`                               | TS8036                        |
| `a[i] * i`                                            | TS8003                        |
| `i * 0.5` where the bound is `data.length`            | TS8003                        |
| `i * f64(0.5)`                                        | TS8003                        |
| `(i - R) * 0.5` with `const R = 2`, `(i * i) * 0.5`   | TS8003                        |
| `m * i` with a matrix `m`                             | TS8003                        |
| `i * 0.5` in `for (let i = 0, j = 0; …)`              | TS8003                        |
| `a[i] * i` in `for (let i = 0; i < 4 && s < 9.; i++)` | TS8003                        |
| `s += i / 2`                                          | TS8003                        |
| `f32(i / 2)`                                          | accepted, an integer division |

The same number compiles when another loop holds it: `let i = 0; while (i < 4) { s += i * 0.5; i++; }` is accepted, and so is `for (let i = 0; ; i++)` with a `break`. There, `i` is an `f32` by Rule 5.1.

### After (approved: option B of Question 1)

The counter keeps its integer type. Where a float is wanted, it is read as `f32(i)`.

```ts
for (let i = 0; i < 4; i++) { s += i * 0.5; }           // f32(i) * 0.5
for (let i = 0; i < 4; i++) { s += a[i] * i; }          // a[i] * f32(i)
for (let x = -1; x <= 1; x++) { d = min(d, length(vec2f(x, 0.) - p.xy)); }
```

1. **Which counter.** A name that a `for` header declares with no annotation, and whose type is an `i32` or a `u32` that no word of the author states. The loop need not be counted: `i < 4 && s < 9.` and `let i = 0, j = 0` are included. `let i: i32 = 0` and `let i = i32(0)` state a type, and keep today's refusal.
2. **Where.** Beside a float scalar, a float vector or a float matrix in an arithmetic operator that takes a float scalar there; beside a float scalar in a comparison; as an argument whose parameter is a float; as an element of a float vector or matrix constructor; in an assignment, a declaration with a written type, a field or a `return` whose place is a float. An `f64` place reads it as `f64(i)`.
3. **An integer place wins.** Where the counter fits as the integer that it is, it stays one. A call of `g(x: f32 | i32)`, or of overloads on `f32` and `i32`, means what it means today.
4. **Through arithmetic.** `+`, `-`, `*` and unary `-` over counters of item 1 and integer-written values (Rule 5.1) carry the reading to each counter: `(i - R) * 0.5` with `const R = 2` is `(f32(i) - 2.) * 0.5`, and `(i * i) * 0.5` is `(f32(i) * f32(i)) * 0.5`.
5. **Division.** `i / 2.` has a float operand, so it is the float division. `i / 2` says nothing about which division it is, and stays refused in a float position (OD-7). Its sentence names `f32(i) / 2`.
6. **Not supported yet.** Each form below has one meaning, so its refusal is a gap (OD-12) and not a design. The diagnostic keeps `f32(…)` as the remedy, and the implementing pull request opens one issue for the list.

| Form                                                 | Why it is not in this change                                          |
| ---------------------------------------------------- | --------------------------------------------------------------------- |
| `const k = i - 2; k * 0.5`, `let t = 2; s += t * i`  | the name has a type of its own; option D covers it                    |
| `(i % 2) * 0.5`, `(i & 1) * 0.5`, `abs(i - 2) * 0.5` | the value is the result of an integer operation, not the counter      |
| `(c ? i : 0) * 0.5`, `select(…)`                     | the arms need the reading that Rule 5.1 gives integer-written arms    |
| `i < p.x` in the header                              | the bound chooses the counter's type and the counted shape (Rule 7.5) |
| `[i, 1.5]`, with a written type or without one       | a list chooses one type for its elements first                        |

One loop is outside the proposal because its counter is a float already. In `const R = 2; for (let i = -R; i <= R; i++)`, `i` is an `f32` (surface section 13), so `i * 0.5` compiles and `a[i + R]` is refused (Measured). With `let i = -2` it is an `i32`. An author of a blur loop meets this difference, and an issue of its own should carry it.

The hover of `i` shows `i32` or `u32`, as today. No program that compiles today changes, because each new form is refused today.

### Proposed rule text

Rule 5.3 gains, after its sentence on a union: "An integer name of a `for` header that has no written type (Rule 7.5) is read as its value in the float type where a float is wanted."

Rule 7.5 gains the definition: items 1 to 5 above. Rule 5.1 gains a reference to it, because its refusal of an integer use beside a float use does not hold for such a name. Rule 9.2 does not change: the call is checked with the argument `f32(i)`.

## Why

- A neighbour-cell loop, a blur loop and an fBm loop each write the counter into float arithmetic. At the baseline, the `.shade.ts` files of `examples/` and `journeys/` and the two libraries hold about 44 lines with `f32(i)` or the same over `x`, `y`, `j` or `k` (Measured with `grep`; it includes lines that are no loop counter).
- The author did not write `i32`. The refusal speaks of a type that the compiler chose.
- The form has one meaning (OD-13): the number that TypeScript has in `i`.

### Precision, and a difference between two spellings

`f32` holds each integer up to 2^24 exactly. The reading converts the counter and not the result (item 4). That has one gain and one cost against a cast of the whole expression:

- Gain: with a `u32` counter, `(i - 2) * 0.5` at `i = 0` starts from -2, as in TypeScript. `f32(i - 2)` wraps to 4294967294. In the same way `(i * i) * 0.5` does not overflow an `i32`.
- Cost: past 2^24 a difference can lose its value. At `i = 16777217`, `i - 16777216` is 1 in TypeScript and in `f32(i - 16777216)`, and the reading gives 0.

So `(i - 2) * 0.5` and `f32(i - 2) * 0.5` can differ. The author who needs the integer result writes the cast.

### Alternatives

|                              | A. Type from the uses                 | B. Integer counter, read as a float (recommended)    | C. No change | D. As B, for every inferred integer name |
| ---------------------------- | ------------------------------------- | ---------------------------------------------------- | ------------ | ---------------------------------------- |
| `i * 0.5`                    | `i` is an `f32`                       | read as `f32(i)`                                     | refused      | read as `f32(i)`                         |
| `a[i] * i`                   | refused: two uses, two types          | compiles                                             | refused      | compiles                                 |
| `i * 0.5` to `data.length`   | refused: the bound is a `u32`         | compiles                                             | refused      | compiles                                 |
| `const k = i - 2; k * 0.5`   | compiles when `k` has float uses only | refused                                              | refused      | compiles                                 |
| Kernel loop with a float use | runs on the CPU today                 | runs on the GPU                                      | refused      | runs on the GPU                          |
| Changes                      | Rule 7.5                              | an exception in Rules 5.1 and 5.3, for a loop header | nothing      | the exception for every inferred integer |

The kernel row is Measured with `tshc check` on `let i: f32 = 0` in a reducing kernel loop: `TS8070 … because it is an open loop`. The same loop over an `i32` counter with `f32(i)` gives no warning. The limit is Rule 7.5's, which counts only an `i32` or a `u32`. A wider Rule 7.5 would remove it from A.

A is what issue #2668 suggested, and what the session first recommended to the owner. The `a[i] * i` and `data.length` rows changed the recommendation, and the kernel row supports it.

D has the simplest rule for an author: an integer that the compiler chose can stand where a float is wanted. It also covers the `while` counter that indexes. It reaches every inferred `let` and `const`, so it needs its own study of which accepted programs could change. B is the part of D with the narrow scope, and D can follow it with no change to what B accepts.

Cost of B: a name that is not a header name does not get the reading. `let i = 0; while (i < 4) { s += a[i] * i; i++; }` stays refused (Measured), so an author has to learn that the header matters.

## Owner's decisions

- **OD-7**: an author writes a number as a number, and the compiler gives it the type its uses need. The `/` of item 4 follows its last bullet.
- **OD-3**: `f32(i)` is work that the compiler can do.
- **OD-12** and **OD-13**: TypeScript accepts the form, and it has one meaning.

The proposal reverses no entry. Rule 5.3 ("There is no implicit conversion between concrete types") points the other way. An entry takes precedence over a rule, but whether OD-7 reaches this case is for the owner to say.

**Question 1.** Which option: A, B, C or D? Recommended: B. The owner answered on 2026-12-22 to the request to settle on B: "네". The design is option B.

## Why the compiler cannot do it

The compiler can, and the proposal makes it do so. It adds no name, no code and no syntax. It removes a cast that the author writes today.

## What it touches

- **Rules 5.1 and 5.3**: the exception. **Rule 7.5**: the definition of the counter that has it.
- **Surface section 13** (numeric literals and conversion) and **section 17** (the `for` loop): the table above.
- **Implementation**: the operand, argument, constructor, assignment and return paths of `src/compiler/ts/lower/`, and the mark on the counter's binding that says no type was written (`src/compiler/ts/lower/control/for-header.ts`).

Validation that delivery will require:

1. Each accepted row, and each row of item 6, in both halves (`bothTake`, `bothRefuse`).
2. The CPU oracle against the same loop in plain JavaScript, with a negative start, a `u32` bound and `(i - 2) * 0.5`.
3. A kernel loop with `a[i] * i` that keeps its GPU plan, with no `TS8070`.
4. An annotated counter that keeps its refusal, and calls on `f32 | i32` and on overloads that keep their meaning (item 3).
5. The compile gate (Tint and WebGL2) over a neighbour-cell loop.

### Draft impact estimate

- Technical work: one mark and one conversion helper, called from each path of item 2. The number of call sites is unknown, and no prototype was made.
- Compatibility: programs that are refused today compile. No accepted program changes.
- Dependencies: #2367 (TypeScript 7.1) rewrites the front end. #2542 and #2609 edit `for-header.ts`, and should merge first.
- Bundle size: only `typeshade/compiler` can grow. Not measured.

### Independent review record

Reviewer: a Claude agent that did not write the proposal. Date: 2026-12-22. Revision: `21c6d43d`. The reviewer ran about 100 programs and reproduced the "Measured" rows that it ran. It ran no Tint, WebGL2 or CPU-oracle check, and it read no downstream repository. The author reproduced findings 1, 2 and 5 again.

| #   | Severity  | Finding                                                                                                     | Answer                                                                       |
| --- | --------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1   | Blocking  | "The counter of a counted `for`" leaves out a header with two tests or two names, and `-R` starts an `f32`. | Fixed: item 1, three rows, and the paragraph on `-R`.                        |
| 2   | Important | Item 3 did not settle constants, `i * i`, `%`, `abs`, `?:` and an inferred `let` beside the counter.        | Fixed: items 4 and 6.                                                        |
| 3   | Important | An option for every inferred integer is missing, and the kernel row is a limit of Rule 7.5.                 | Fixed: option D and the text on the kernel row.                              |
| 4   | Important | Forms with one meaning were refused with no reason.                                                         | Fixed: item 6 calls them gaps, with a reason each and an issue.              |
| 5   | Important | A matrix, a field, a list and a union or overloaded parameter were not settled.                             | Fixed: items 2, 3 and 6.                                                     |
| 6   | Important | Converting the counter can lose a value that a cast of the result keeps.                                    | Kept with the reason: a `u32` counter would wrap. The cost is stated in Why. |
| 7   | Minor     | Rules 5.1 and 9.2 are affected.                                                                             | Fixed: 5.1 is declared, and the text says why 9.2 stays.                     |
| 8   | Minor     | `(i - 2)` and `f32(i - 2)` can differ.                                                                      | Fixed: stated in Why.                                                        |

The five questions, as the reviewer answered them:

- **What an author learns:** an integer counter converts itself, but a copied name, an annotated counter and some other loops do not.
- **Can the compiler do it:** yes.
- **Conflicts:** Rule 5.3 (named), Rules 5.1 and 9.2 (added), and a strain on OD-12 and OD-13 (item 6).
- **Before and after:** `s += a[i] * f32(i)` becomes `s += a[i] * i`.
- **What it removes:** the cast only. It adds an exception to a rule.

### Approval and plan record

- **Decision.** The owner approved option B on 2026-12-22 ("네"), after the independent review, with the table of the four options and one example before and after. Under OD-14, change 4, the answer covers the merge of this proposal once the review and the required checks pass.
- **Approved scope.** Items 1 to 6 of What changes. Option D is not approved.
- **Responsibility.** The session that wrote this file implements it, or hands it to a session of its own. The implementation is one pull request.
- **Milestone.** Not set. The conflicts with #2542, #2609 and #2367 are read again when the implementation starts.
- **Before the merge of the implementation.** It changes how an author writes an example, so its pull request shows the comparison, and the owner says "merge" (`CLAUDE.md`, Merging).

### Configuration and validation record

**Delivered configuration.** Accepted revision: this file at `387f57ad` (#2682). Implementation: pull request #2881, branch `claude/vigilant-sagan-6nvg89`, on `main` at `9d21443f`, Bun 1.5.0. Implemented by the Claude Code session that wrote this file, with one sub-agent.

| Commit     | Content                                                                  |
| ---------- | ------------------------------------------------------------------------ |
| `23b91210` | Move of the bitwise operators and the vector constructor, to make room   |
| `20f6e484` | The mark on the counter, the reading, and its call sites                 |
| `0873b36c` | Rules 5.1, 5.3 and 7.5, surface sections 13 and 17, `AUTHORING.md`       |
| `fd7905d8` | The exact `f64` value                                                    |
| `7fe9fc5e` | `refract`, `quantizeToF16` and the edit named in an `f64` place (review) |

**Validation items, observed 2026-12-22 and 2026-12-23 (KST), Linux.**

1. Rows. `counter-reading.test.ts`, `untyped-counter.test.ts`, `beside-counter.test.ts` and `counter-arguments.test.ts` hold the accepted rows and the rows of item 6 in both halves.
2. CPU oracle. The same tests compare with the loop in plain JavaScript. `counter-value.test.ts` holds -1, -65537, 16777217, the ends of `i32` and the end of `u32` exactly in an `f64` place, in the oracle, the generated CPU code, the debugger and both flavors of the emulated double.
3. Kernel loop. `untyped-counter.test.ts` pins that `a[i] * i` keeps its GPU plan, with no `TS8070` and with the host code of `f32(i)`.
4. Annotated counters, `f32 | i32` parameters and overloads on `i32` keep their meaning (tests of item 1).
5. Compile gate. At `fd7905d8`: 580 examples on Tint, 434 programs on WebGL2, 0 failures. A neighbour-cell loop passed Tint and WebGL2 in a single local run.

**Compatibility.** 3,800 generated programs, 1,400 of them with `f64` places, were compiled on `main` and on the branch. Each program that `main` accepts gave the same diagnostics, text and values. A reviewer repeated this with about 3,700 other programs, with the same result.

**Tests.** All tests of `src/compiler/ts`, `src/core`, `src/language-service` and `scripts` at `fd7905d8`: one failure, `scripts/scope-backtest.test.ts`, because the clone lacks an old commit. The required checks of CI are those of #2881.

**Implementation review.** Two Claude agents that did not write the code read `9d40ac0e` on 2026-12-23. Neither found a blocking defect. Their findings on `refract`, `quantizeToF16`, the named edit and the table of section 17 are fixed in `7fe9fc5e`.

**Deviations.**

- The neighbour-cell loop of validation item 5 is not kept in the compile gate. Closed: the emitted text equals that of `f32(i)`, which the tests pin.
- #2542 and #2609 did not merge first. Closed for this change: neither had a new commit, and the one that merges later resolves the conflict.

**Open.** #2880 lists the forms of item 6 and those that the implementation found. The downstream work below is not started.

## What it owes downstream

- **typeshade.github.io**: the guide's text on loops and conversion, in English and Korean.
- **vscode-typeshade**: the skill's language reference.
- **radiance, typenn, typecv, typeaudio**: no work is required, since no accepted program changes. A cleanup of casts is optional. Not searched.
