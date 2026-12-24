---
id: '0168'
title: A crossed clamp, a division by zero, a shift amount past 31 and a constant past the range of f32 compile where the author writes the constants, as they do through a function
status: implemented
rules:
  - '5.4'
  - '7.4'
  - '11.27'
  - '12.6'
surface:
  - 12
  - 14
  - 22
  - 52
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: vscode-typeshade
    what: The skill's and the docs' text that says a crossed clamp, a division by a constant zero, a shift amount past 31 or a constant operation past the range of f32 is refused follows the new text. The repository was not searched (see What it owes downstream). compiler-changes.md records 0168
  - repo: typeshade.github.io
    what: A page that shows the TS8003 sentence of one of these forms as a refusal, or that quotes surface §22 or the bullet of surface §52 on the f32 range, follows the new text. The repository was not searched (see What it owes downstream). compiler-changes.md records 0168
---

<!-- doc-refs: skip-file — a proposal that names src/compiler/ts/lower/const-call.ts and its functions, which change 0169 removed -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0168, `status: implemented`. The front matter is the identity and lifecycle authority. Pull request #1948 merged this file with `status: accepted`. The Configuration and validation record holds the delivered configuration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Date and attribution          | 2026-12-03, UTC (the drafting date). A Claude Code agent drafted it from measurements that the orchestrating session made and checked on the same day, and amended it on 2026-12-03 after the independent review (see "Independent review record"). The orchestrating session chose the design that this text records as proposals. The owner's decisions of 2026-12-03 (Asia/Seoul) are recorded in this text ("The questions for the owner" and "Approval and plan record"). The session that edited the file to record them did not witness them. The orchestrating session relayed them. This row is attribution, not approval.                                                                                                     |
| Applicability / Effectivity   | `src/compiler/ts/loop-bound/const-proofs.ts`, `src/compiler/ts/lower/expression.ts`, `src/compiler/ts/lower/expression/operand-reads.ts`, `src/compiler/ts/lower/expression-call.ts`, `src/compiler/ts/lower/statement/bitwise-assign.ts`, `src/compiler/ts/lower/const-call.ts`, `src/compiler/ts/module-names.ts`, the tests that pin these refusals, `docs/language-design.md` (Rules 5.4, 7.4, 11.27, 12.6), `docs/use-typeshade-surface.md` §22 and §52, `AGENTS.md` (the `bun run gate:compile` paragraph), `reqs/rules/RULE-0504.md`, `RULE-0704.md`, `RULE-1127.md` and `RULE-1206.md` (derived by `bun run reqs:sync`), `CHANGELOG.md` (an `Unreleased` entry). Targets: WGSL and GLSL ES 3.00. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `7cd87cccecd19ae8628e0c87e5157b0170479590`. The measurements are of commit `7cd87ccc`. The branch merged `origin/main` at `5fafc1a7` after them (merge commit `b088bdf`). The measurements were not repeated on that commit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Review and revision authority | The pull request is #1948. Git records revisions. PR review and merge records establish decisions. The owner approved the merge of the proposal on 2026-12-03 ("머지까지 승인"). The merge is not done.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Each statement below is labelled where the difference matters: **Fact** (measured, with its
configuration), **Inference**, **Proposal**, **Decision** or **Question**. The owner decided the
ten questions on 2026-12-03. Each question below records its decision first. The text of the
behaviour, the rules and the tables follows the decisions. The options that the owner did not
choose stay only inside the question records, as the record of what the owner was shown.

**Measurement configuration (all facts below).** Date 2026-12-03. Commit `7cd87ccc`. Bun 1.4.4.
Chromium 158.0.8127.36 with the launch arguments of `scripts/gate-browser.ts`: SwiftShader for
WebGPU and for ANGLE, no hardware GPU, no D3D or Metal backend of Dawn. **Every device value in
this text is a value of SwiftShader.** GLSL ES 3.00 does not promise an infinity or a NaN, and
this text claims none for a hardware GPU. WGSL was judged by Tint (`createShaderModule`), GLSL ES
3.00 by ANGLE. Values were read from a render pipeline into an `rgba32float` texture (WGSL,
column W) and from an `RGBA32F` framebuffer (GLSL, column G). The CPU oracle is `compile().eval`.
"JS" is the value that JavaScript gives the same expression.

Two sets of measurements follow. The first set is the first draft's, at `O0`, `O1` and `O2`
(`emitModuleAt`). The second set was made for the review findings. It adds three things.

- The trace of `1. % 0.` on GLSL (M4), made with hand-written GLSL.
- The negative shift amounts (M9), made on the helper forms and on the direct forms.
- The pass at each level on the direct forms (M11, M12). **The direct forms are refused today, so
  they cannot be compiled as the repository stands.** The second set compiled them in a scratch
  script that replaces four front-end checks with Bun's `mock.module`: `constShiftAmountOutOfRange`,
  `constF32OutOfRange` and `crossedClampBounds` of `src/compiler/ts/loop-bound.ts`, and <!-- doc-refs: skip — the file as it was; since series S13 it is the directory src/compiler/ts/loop-bound/ -->
  `divisorIsZero` of `src/compiler/ts/lower/expression/operand-reads.ts`. No repository file
  changed. The measurement shows what the pass and the writers do with the IR of a direct form.
  It does not show what the finished front end will emit. The implementation measures again.

## What changes

### The subject (fact)

Change 0156 made a constant call outside a builtin's domain compile, written in the call or
passed through a function. It left four groups of forms refused where the author writes the
constants, and kept the function form compiling. Its decisions D9 and D10 (the owner's decisions
about 0156's scope, relayed by the orchestrating session) deferred them. They are the follow-ups
F3 to F7 of 0156's "Open items". This proposal is the follow-up that those decisions name.

The groups: F4 is a `clamp` with crossed constant bounds (P1, question 2). F5 is a division or
remainder by a constant zero and a shift amount outside 0 to 31. The review split it into four
questions, since the four forms differ in their facts: an integer division or remainder by a
constant zero (P2a, question 3), a constant shift amount (P2b, question 4), a float division by a
constant zero (P2c, question 5) and a float remainder by a constant zero (P2d, question 6). F7 is
a constant operation past the range of f32 and the literal `1e40` (P3, P4, questions 7 and 8). F3
asks whether a warning takes the place of a refusal that goes (question 9). F6 is a module
constant or a module variable that needs a run-time value (the section "Follow-up F6", question
10). Question 1 asks how OD-5's sentence reads for a number. Questions 3, 6 and 7 held only under
the narrow reading, which question 1 gave.

One record carries one change. F6 changes where a declaration lives, so a separate proposal
carries it. The owner decided on 2026-12-03 that this separate proposal is drafted with design E
(question 10). Nothing of it is in this change. This proposal keeps the comparison of the F6
designs as the record of what the owner was shown.

### What the front end does today (fact)

Each form was written in three placements: (a) in a function body, the entry; (b) through a helper
function `h`, so that the constants reach the operation as arguments; (c) as a module constant,
where the form reads no run-time value. "compiles" means that both halves accept the program and
that Tint accepts the WGSL at `O0`, `O1` and `O2`. "not measured" means that no such cell was
built. `S1` to `S13` are the sentences below the table.

| Form                                         | (a) written in the entry | (b) through a helper           | (c) module constant |
| -------------------------------------------- | ------------------------ | ------------------------------ | ------------------- |
| `clamp(uv.x, 2., 1.)` (F4)                   | `TS8003` S1              | compiles                       | not measured        |
| `clamp(0.5, 2., 1.)` (F4)                    | `TS8003` S2              | compiles                       | `TS8003` S2         |
| `clamp(i32(uv.x), 2, 1)` (F4)                | `TS8003` S3              | compiles                       | not measured        |
| `const K: i32 = clamp(5, 2, 1)`              | `TS8003` S4              | compiles                       | `TS8003` S4         |
| `1. / 0.` (F5)                               | `TS8003` S5              | compiles                       | `TS8003` S5         |
| `1. % 0.` (F5)                               | `TS8003` S5              | compiles                       | `TS8003` S5         |
| `uv.x / 0.` (F5)                             | `TS8003` S5              | compiles                       | not measured        |
| `i32(uv.x) / 0` (F5)                         | `TS8003` S6              | compiles                       | `TS8003` S6         |
| `i32(uv.x) % 0` (F5)                         | `TS8003` S6              | compiles                       | `TS8003` S6         |
| `u32(uv.x) << 32` (F5)                       | `TS8003` S7              | compiles                       | `TS8003` S7         |
| `u32(uv.x) >> 32` (F5)                       | `TS8003` S7              | compiles                       | `TS8003` S7         |
| `1 << 40` (F5)                               | `TS8003` S8              | compiles                       | `TS8003` S8         |
| `1 << -1`, `u32(uv.x) << -1`, `x >> -1` (F5) | `TS8003` S14             | compiles, with an `i32` amount | not measured        |
| `x <<= 32` (F5)                              | `TS8003` S7              | compiles                       | not measured        |
| `x /= 0` (F5)                                | `TS8003` S6              | compiles                       | not measured        |
| `exp(100.)` (F7)                             | `TS8003` S9              | compiles                       | `TS8003` S9         |
| `10. ** 40.` (F7)                            | `TS8003` S10             | compiles                       | `TS8003` S10        |
| `3e38 * 10.` (F7)                            | `TS8003` S11             | compiles                       | `TS8003` S11        |
| `3e38 + 3e38` (F7)                           | `TS8003` S12             | compiles                       | `TS8003` S12        |
| the literal `1e40` (F7)                      | `TS8003` S13             | `TS8003` S13                   | `TS8003` S13        |
| the literal `-1e40` (F7)                     | `TS8003` S13             | `TS8003` S13                   | `TS8003` S13        |

The editor gave the same text as `compile()` in every cell above.

**Fact (second set).** A module variable (`let V: f32 = 1. / 0.;`) gives the same text as the
module constant for each form of column (c) and for `sqrt(-1.)`, in both halves. The module
constant of `sqrt(-1.)` gives 0156's "not supported yet" sentence, and so does the module
variable. The table of P5 lists every module-scope form with its outcome.

The sentences. S2 is S1 with `min(max(0.5, 2.), 1.)`. S3 is S1 for integers (`bound 2`, `bound 1`) with
`min(max(i32(uv.x), 2), 1)`. S4 is S3 with `min(max(5, 2), 1)`. S8 is S7 with `got 40`. S14 is S7 with `got -1`. S10, S11 and
S12 are S9 for `"10. ** 40."` (about 1e+40), `"3e38 * 10."` (about 3e+39) and `"3e38 + 3e38"`
(about 6e+38).

| Id  | Text                                                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | `Crossed clamp bounds: the low bound 2. is above the high bound 1. on every invocation. WGSL refuses the pair when both are constant, and GLSL ES 3.00 leaves the result undefined. Swap them, or write min(max(uv.x, 2.), 1.) for the answer a crossed pair gives.` |
| S5  | `Division by zero: "0." is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 leaves it undefined.`                                                                                                                                                             |
| S6  | `Division by zero: "0" is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 leaves it undefined.`                                                                                                                                                              |
| S7  | `A shift amount must be between 0 and 31, got 32: a 32-bit integer has no bit to shift into.`                                                                                                                                                                        |
| S9  | `"exp(100.)" is about 2.69e+43, outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.`                                                                                                                                           |
| S13 | `1e+40 is outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.` (`-1e+40` for the second literal)                                                                                                                               |

### What the targets give (fact)

The direct forms are refused, so the repository as it stands emits none of them. "Tint" and
"ANGLE" are measured on hand-written text of the direct form. "Emitted", "oracle" and "device"
are measured on the helper form (b), at the inputs the cell names. Every device value is a value
of SwiftShader. The direct forms with four checks stubbed are in the table of M11 below.

| Form                            | Emitted WGSL of the helper form at `O2` (at `O0` and `O1` the helper stays a call, so no constant operation exists there) | Tint, hand-written direct form                                                      | ANGLE, hand-written direct form                                     | Oracle (helper form)     | Device W / G (helper form, SwiftShader) | JS                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------ | --------------------------------------- | ---------------------- |
| `clamp(uv.x, 2., 1.)`           | `min(max(uv.x, 2.0), 1.0)` (none)                                                                                         | refuses: `clamp called with 'low' (2.0) greater than 'high' (1.0)`                  | accepts, 1                                                          | 1; 1; 1 at x 0.5, 1.5, 3 | 1 / 1 at each of the three x            | 1, 1, 1                |
| `clamp(0.5, 2., 1.)`            | `1.0` (none)                                                                                                              | refuses, as above                                                                   | accepts, 0, warning `operation result is undefined`                 | 1                        | 1 / 1                                   | 1                      |
| `clamp(i32(uv.x), 2, 1)`        | `f32(min(max(i32(uv.x), 2), 1))` (none)                                                                                   | refuses: `clamp called with 'low' (2) greater than 'high' (1)`                      | accepts, 1                                                          | 1                        | 1 / 1 at x 3                            | 1                      |
| `const K: i32 = clamp(5, 2, 1)` | `1.0` (none)                                                                                                              | refuses, as the row above                                                           | accepts, 0, warning as above                                        | 1                        | 1 / 1                                   | 1                      |
| `1. / 0.`                       | `let _c1 = 1.0;` and `(_c1 / 0.0)` (`O2`)                                                                                 | refuses: `'1.0 / 0.0' cannot be represented as 'abstract-float'`                    | accepts, Infinity, warning `Divide by zero during constant folding` | Infinity                 | Infinity / Infinity                     | Infinity               |
| `1. % 0.`                       | `let _c1 = 1.0;` and `(_c1 % 0.0)` (`O2`)                                                                                 | refuses: `'1.0 % 0.0' cannot be represented as 'abstract-float'`                    | not applicable                                                      | NaN                      | NaN / **1**                             | NaN                    |
| `uv.x / 0.`                     | `(uv.x / 0.0)` (none)                                                                                                     | accepts                                                                             | accepts, Infinity                                                   | Infinity                 | Infinity / Infinity                     | Infinity               |
| `i32(uv.x) / 0`                 | `f32(i32(uv.x))` (none)                                                                                                   | refuses: `integer division by zero is invalid`                                      | accepts, 0                                                          | 7                        | 7 / 7 at x 7                            | Infinity               |
| `i32(uv.x) % 0`                 | `f32(0)` (none)                                                                                                           | refuses, as above                                                                   | accepts, 0                                                          | 0                        | 0 / 0 at x 7                            | NaN                    |
| `u32(uv.x) << 32`               | `f32((u32(uv.x) << 0u))` (none)                                                                                           | refuses: `shift left value must be less than the bit width of the lhs, which is 32` | accepts, 0                                                          | 3                        | 3 / 3 at x 3                            | 3                      |
| `u32(uv.x) >> 32`               | `f32((u32(uv.x) >> 0u))` (none)                                                                                           | refuses: the same with `shift right`                                                | accepts, 0                                                          | 3                        | 3 / 3 at x 3                            | 3                      |
| `1 << 40`                       | `f32((1 << 8u))` (none)                                                                                                   | refuses, as for `<< 32`                                                             | accepts, 0, warning `Undefined shift`                               | 256                      | 256 / 256                               | 256                    |
| `u32(uv.x) << -1`               | `h(u32(uv.x), -1)` with `n: i32`: `f32((u32(uv.x) << 31u))` (`O2`)                                                        | refuses: `value -1 cannot be represented as 'u32'`                                  | accepts, 0                                                          | 2147483648               | 2147483648 / 2147483648 at x 3          | 2147483648             |
| `1 << -1`                       | `h(1, -1)` with `i32` operands: `f32(-2147483648)` (`O2`)                                                                 | refuses: the same                                                                   | accepts, 0, warning `Undefined shift`                               | -2147483648              | -2147483648 / -2147483648               | -2147483648            |
| `x <<= 32`                      | `_i0_x <<= 0u;` (none)                                                                                                    | refuses, as for `<< 32`                                                             | accepts, 0                                                          | 3                        | 3 / 3 at x 3                            | 3                      |
| `x /= 0`                        | `_i0_x /= 1;` (none)                                                                                                      | refuses: `integer division by zero is invalid`                                      | accepts, 0                                                          | 7                        | 7 / 7 at x 7                            | Infinity               |
| `exp(100.)`                     | `let _c1 = 100.0;` and `exp(_c1)` (`O2`)                                                                                  | refuses: `value 2.688e+43 cannot be represented as 'f32'`                           | accepts, Infinity                                                   | 2.6881171418161356e+43   | Infinity / Infinity                     | 2.6881171418161356e+43 |
| `10. ** 40.`                    | `let _c1 = 40.0;` and `pow(10.0, _c1)` (`O2`)                                                                             | refuses: `value 1e+40 cannot be represented as 'f32'`                               | accepts, Infinity                                                   | 1e+40                    | Infinity / Infinity                     | 1e+40                  |
| `3e38 * 10.`                    | `let _c1 = 3e+38;` and `(_c1 * 10.0)` (`O2`)                                                                              | refuses: `value 3e+39 cannot be represented as 'f32'`                               | accepts, Infinity, warning `overflowed to infinity`                 | 3e+39                    | Infinity / Infinity                     | 3e+39                  |
| `3e38 + 3e38`                   | `let _c1 = 3e+38;` and `(_c1 + 3e+38)` (`O2`)                                                                             | refuses: `value 6e+38 cannot be represented as 'f32'`                               | accepts, Infinity, warning `overflowed to infinity`                 | 6e+38                    | Infinity / Infinity                     | 6e+38                  |
| the literal `1e40`              | none: refused in every placement                                                                                          | refuses: `value 1e+40 cannot be represented as 'f32'`                               | accepts, Infinity, warning `Float overflow`                         | not applicable           | no WGSL / Infinity (hand-written)       | 1e+40                  |
| the literal `-1e40`             | none: refused in every placement                                                                                          | refuses: `value -1e+40 cannot be represented as 'f32'`                              | accepts, -Infinity, warning `Float overflow`                        | not applicable           | no WGSL / -Infinity (hand-written)      | -1e+40                 |

### Facts that the design rests on

- **M1.** `settleConstExprs` (`src/core/passes/const-expr.ts`) already rewrites four of the forms
  when they reach it as constants: an integer `/ 0` to the numerator (`settleRight`), an integer
  `% 0` to 0, a shift amount **above 31** to `amount & 31`, and a crossed `clamp` to
  `min(max(x, low), high)` (`settleClamp`). `settleRight` tests `x > 31` only. A negative amount is
  not rewritten as a negative number, but see M9: an `i32` amount reaches the pass as a `u32`
  conversion, where -1 is 4294967295, and then the rewrite applies. It binds a float `/ 0.` and an f32 overflow to a `let`
  (`checkedOperand`, `src/core/passes/const-bind.ts`). The oracle, WGSL and GLSL agree on the
  rewritten integer values and on the clamp value (rows 1 to 14 of the second table).
- **M2.** A hand-written run-time GLSL form gives 0 for an integer `/ 0` and for a shift by 32 on
  SwiftShader, where WGSL gives `x` and the amount modulo 32 (`i32(uv.x) / 0`: W 7, G 0;
  `u32(uv.x) << 32`: W 3, G 0). The rewrite of M1 makes the targets agree.
- **M3.** `uv.x / 0.` is refused by the front end though Tint and ANGLE both accept it and give
  Infinity. The refusal does not stand for a Tint error (Rule 13.3).
- **M4.** `1. % 0.` through a helper is NaN on WGSL and on the oracle, and 1 on GLSL (the GLSL
  text is `(_c1 - 0.0 * trunc(_c1 / 0.0))`). The difference exists today. **The trace (second
  set, SwiftShader):**
  - The writer is `floatMod` in `src/core/backends/glsl/backend.ts`:
    `(a - b * trunc(a / b))`. A `Why:` comment there gives the reason: GLSL `mod()` is a floor
    mod and `%` is integer-only. `src/core/backends/glsl-comment-invariants.test.ts` pins the text.
  - The formula is an IEEE form. With a divisor that is not a constant to the shader compiler it
    gives NaN on both targets: `h(1., uv.y)` with `uv.y` 0 at run time is NaN on W, NaN on G and
    NaN on the oracle. Hand-written GLSL with `b = uv.y` or with a uniform `b` gives NaN as well.
  - With a literal zero divisor it gives 1. Hand-written GLSL with `float b = 0.0;` gives
    `a - b * trunc(a / b)` = 1, `b * trunc(a / b)` = 0 and `trunc(a / b)` = Infinity. So the
    stack takes `0.0 * trunc(inf)` as 0 where IEEE gives NaN. `b * (a / b)` is NaN there.
  - Hand-written WGSL does the same: `a % b` with `let` zeros is NaN, and the formula
    `a - b * trunc(a / b)` with `var b = 0.0` is 1. So the formula is not wrong on GLSL alone. The
    stack of both targets simplifies a multiplication by a known zero.
  - **Inference, not separated:** the simplification is in SwiftShader's compile path (both
    targets reach it), not in the formula and not in the GLSL writer. ANGLE's translator was not
    separated from SwiftShader. A hardware GPU was not measured, and GLSL ES 3.00 does not
    promise NaN or Infinity.
  - So the difference is not made by this change and not by a run-time divisor. It exists today
    for any `%` with a literal zero divisor that reaches the shader (the helper form `h(1., 0.)`
    after the pass binds the numerator). The direct form would join it (question 6).
- **M5.** The overflow forms give Infinity on both devices (SwiftShader). The oracle gives the
  unrounded f64 value (`3e+39`). 0156 lists "Rounding of the oracle's result to f32" as out of
  scope.
- **M6.** The literal `1e40` is refused in every placement, the helper form `h(1e40)` included,
  so no placement difference exists for it. `1e400` passes the front end. `compile()` then fails
  with `TS8015` (`SD0017`, `literal cannot be spelled by the target`), and the editor says
  nothing. That is a defect of its own (Open items). Neither writer has a spelling of an
  infinity (`f32Lit`, `src/core/backends/wgsl/spelling.ts`).
- **M7.** The refusal sites, all in the front end (read in the files at the baseline):
  `crossedClampBounds`, `constShiftAmountOutOfRange` and `constF32OutOfRange` in
  `src/compiler/ts/loop-bound/const-proofs.ts`; `crossedClampBounds` is called from
  `src/compiler/ts/lower/expression-call.ts`; the shift check from
  `src/compiler/ts/lower/expression.ts` and `src/compiler/ts/lower/statement/bitwise-assign.ts`;
  `divisorIsZero` in `src/compiler/ts/lower/expression/operand-reads.ts`, called from
  `src/compiler/ts/lower/expression.ts`; the range check through `refuseF32OutOfRange`
  (`operand-reads.ts`) and `refuseConstCall` with `f32RangeSentence`
  (`src/compiler/ts/lower/const-call.ts`); the module constant that divides by a proven zero,
  `foldsToZero` in `src/compiler/ts/module-names.ts`.
- **M8.** `scripts/bundle-boundary.ts` lets the bundles `typeshade/runtime`, `typeshade/emit`
  and `typeshade/fuse` reach `src/core/` (and `src/runtime/`, `src/rhi/` for the first), and no
  file of `src/compiler/`. The ceilings are in `scripts/bundle-ceiling.json`: 181426, 126357
  and 124933 bytes. The sizes measured at the delivery of 0156 (its record, 2026-12-03) are
  181384, 126357 and 124933. Room: 42, 0 and 0 bytes. These sizes were not measured again for
  this proposal.
- **M9.** A negative constant shift amount (second set). WGSL gives an amount modulo 32, and
  JavaScript takes `amount & 31`: `1 << -1` is -2147483648, `(3 << -1) >>> 0` is 2147483648.
  - The front end refuses it today. `shiftAmountOutOfRange` (`src/compiler/ts/lit-coerce.ts`) is
    `amount < 0 || amount >= 32`, and `constShiftAmountOutOfRange` folds the amount. Both halves
    give S14 for `1 << -1`, `u32(uv.x) << -1`, `x >> -1` (`x: i32`) and for a constant
    `const n: i32 = -1` as the amount.
  - What the type rules allow: the amount is an `i32` or a `u32`. The lowering converts an `i32`
    amount to `u32`. A `u32` has no negative value, and `u32(-1)` is refused by its own sentence
    (the float conversion past the range of `u32`). So a negative amount reaches the IR only as an
    `i32` constant that the pass sees as a `u32` conversion, and there the pass rewrites it.
  - The helper form compiles today. `h(a: u32, n: i32)` called as `h(u32(uv.x), -1)` is
    `f32((u32(uv.x) << 31u))` at `O2` and `h(u32(uv.x), -1)` at `O0` and `O1`. Tint accepts all
    three. Value at x = 3: 2147483648 on W, on G and on the oracle, as in JavaScript.
    `h(a: i32, n: i32)` called as `h(1, -1)`: -2147483648 on all three and in JavaScript.
  - With only the shift check stubbed (M12 sets out the stubs), `u32(uv.x) << n` with a constant
    `n: i32 = -1` compiles to `<< 31u` at `O2` and `<< u32(n)` at `O0`. Tint accepts it, and the
    value is 2147483648 on W, G and oracle. A negative **literal** does not reach the pass that
    way. `1 << -1` and `u32(uv.x) << -1` give `TS8003: Bitwise "<<" needs an i32 or u32 shift
amount, got f32.` in both halves. `x >> -1` gives `TS8015` with `SD0017` (`u32 literal -1`
    cannot be spelled), and the editor says nothing: the halves differ.
  - Tint refuses the hand-written direct form (`value -1 cannot be represented as 'u32'`). ANGLE
    accepts `1 << -1` and gives 0 with the warning `Undefined shift`. Hand-written GLSL
    `uint(uv.x) << uint(n)` with `n = -1` in a local gives 0 on SwiftShader. The writer's helper
    gives 2147483648 there, as WGSL does (Rule 11.12).
- **M10.** `settleConstExprs` runs at every optimizer level. Read in `src/core/emit.ts`: the
  call wraps `be.optimize(lowered)` and `optimizeAt(lowered, level)` alike, with the comment
  "after every tier, O0 included" (the line of `optimized =`), and the stepped path calls it
  after `optimize` (`step('settleConstExprs', …)`). `src/core/backends/wgsl.ts` calls it in its
  own lowering chain. `settleNode` maps over each expression and calls `settleRight` and
  `settleClamp`, so both run wherever the pass runs.
- **M11.** The pass at each level (second set, direct forms with four checks stubbed). "Binds"
  means that the pass moves an operand to a `let`. Tint accepted every cell of the table except
  the two marked, at `O0`, `O1` and `O2` alike. The values are the device values of SwiftShader.

| Direct form                             | `O0` and `O1`                           | `O2`                           | Tint at the three levels                               | Device W / G            | Oracle   |
| --------------------------------------- | --------------------------------------- | ------------------------------ | ------------------------------------------------------ | ----------------------- | -------- |
| `clamp(uv.x, 2., 1.)` (x 1.5)           | `min(max(uv.x, 2.0), 1.0)`              | the same                       | accepts                                                | 1 / 1                   | 1        |
| `clamp(0.5, 2., 1.)`                    | `min(max(0.5, 2.0), 1.0)`               | `1.0`                          | accepts                                                | 1 / 1                   | 1        |
| `f32(clamp(i32(uv.x), 2, 1))` (x 3)     | `f32(min(max(i32(uv.x), 2), 1))`        | the same                       | accepts                                                | 1 / 1                   | 1        |
| `f32(clamp(5, 2, 1))`                   | `f32(min(max(5.0, 2.0), 1.0))`          | `f32(1.0)`                     | accepts                                                | 1 / 1                   | 1        |
| `1. / 0.`                               | `let _c1 = 1.0;` `(_c1 / 0.0)`          | the same                       | accepts                                                | Infinity / Infinity     | Infinity |
| `1. % 0.`                               | `let _c1 = 1.0;` `(_c1 % 0.0)`          | the same                       | accepts                                                | NaN / **1**             | NaN      |
| `uv.x / 0.`                             | `(uv.x / 0.0)`                          | the same                       | accepts                                                | Infinity / Infinity     | Infinity |
| `f32(i32(uv.x) / 0)` (x 7)              | `f32(i32(uv.x))`                        | the same                       | accepts                                                | 7 / 7                   | 7        |
| `f32(i32(uv.x) % 0)` (x 7)              | `f32(0)`                                | the same                       | accepts                                                | 0 / 0                   | 0        |
| `f32(u32(uv.x) << 32)` (x 3)            | `f32((u32(uv.x) << 0u))`                | the same                       | accepts                                                | 3 / 3                   | 3        |
| `f32(1 << 32)`                          | `f32((1 << 0u))`                        | the same                       | accepts                                                | 1 / 1                   | 1        |
| `f32(1 << 40)`                          | `f32((1 << 8u))`                        | the same                       | accepts                                                | 256 / 256               | 256      |
| `exp(100.)`                             | `let _c1 = 100.0;` `exp(_c1)`           | the same                       | accepts                                                | Infinity / Infinity     | 2.69e+43 |
| `10. ** 40.`                            | `let _c1 = 40.0;` `pow(10.0, _c1)`      | the same                       | accepts                                                | Infinity / Infinity     | 1e+40    |
| `3e38 * 10.`                            | the literal `3e+39`                     | the same                       | **refuses** (`value … cannot be represented as 'f32'`) | Tint refuses / Infinity | 3e+39    |
| `3e38 + 3e38`                           | the literal `6e+38`                     | the same                       | **refuses**, as above                                  | Tint refuses / Infinity | 6e+38    |
| `sqrt(-1.)` (compiles today)            | `let _c1 = (-1.0);` `sqrt(_c1)`         | `let _c1 = -1.0;` `sqrt(_c1)`  | accepts                                                | NaN / NaN               | NaN      |
| `mix(0., 3e38, 3.)` (compiles today)    | `let _c1 = 3.0;` `mix(0.0, 3e+38, _c1)` | the same                       | accepts                                                | Infinity / Infinity     | 9e+38    |
| `length(vec2(3., 4.))` (compiles today) | `length(_c1)`, `_c1` a `vec2` `let`     | the same                       | accepts                                                | 5 / 5                   | 5        |
| `h(1., 0.)`, `h(a, b) = a / b` (today)  | `h(1.0, 0.0)`, a call                   | `let _c1 = 1.0;` `(_c1 / 0.0)` | accepts                                                | Infinity / Infinity     | Infinity |
| `h(-1.)`, `h(a) = sqrt(a)` (today)      | `h((-1.0))`, a call                     | `let _c1 = -1.0;` `sqrt(_c1)`  | accepts                                                | NaN / NaN               | NaN      |

- **M12.** The stubs of M11 are not the whole change (second set).
  - **The front end folds a literal operation into a literal.** With the range check stubbed, the
    IR of `3e38 * 10.` is `lit 3e+39` (read from `compile().module`). No pass sees an operation to
    bind, and the writer prints `3e+39`, which Tint refuses at every level. So P3 needs the front
    end to keep the operation (or to bind it) where it now folds, and the check alone is not the
    change. The fold was not located further. **Inference:** it is in the front end, since the
    helper form, whose operands are not literals at lowering, reaches the pass as an operation.
  - **The kindless quotient.** With the divisor check stubbed, `let k: i32 = 7 / 0;` gives
    `TS8003: Type mismatch: cannot let/const k i32 and f32`, and `f32(7 / 0)` is a float division
    with Infinity on W, G and oracle. `f32(i32(7) / 0)` is 7 on all three. So the case of Rule 7.4
    that Amendment A8 decides (an integer position, no operand with a declared type) is not
    reached by the stub. Its value is not measured (P2a).

### Proposal: the behaviour after the change

The behaviours below are the approved behaviour. Each rests on the decision of the question that
it names. P2a, P3 and P2d rest on the narrow reading of OD-5's sentence, which the owner gave in
question 1.

- P1 (F4, question 2). `clamp(e, low, high)` with constant bounds that cross compiles, written
  in a function. Its value is `min(max(e, low), high)` on every target and on the oracle. That is
  the value of the helper form today: 1, 1, 1 at x = 0.5, 1.5, 3 with low 2 and high 1.
- P2a (F5, question 3). An integer
  division or remainder by a constant zero compiles, written in a function and in a compound
  assignment. The value is the value of the same operation with a run-time divisor (Rule 7.4's
  rationale, Rule 11.12): `x / 0` is `x`, and `x % 0` is 0, where an operand has a declared
  integer type.
  - **Not measured, and the first measurement of the implementation:** the case of Rule 7.4 where
    no operand has a declared type and a position that states an integer type reads the quotient
    (`const K: i32 = 7 / 0`). The owner's decision of 2026-11-17 (Amendment A8 of change 0134)
    gives TypeScript's value 0 for a divisor that is zero at run time. Whether a constant divisor
    gives 0 was not reached by the second set (M12). The implementation measures it, and stops
    and reports if the value differs from 0.
- P2b (F5, question 4, option (b), called P2b-ii in the question record). Every constant shift
  amount compiles, a negative one included, written in a function and in a compound assignment.
  The amount is taken modulo 32 (`amount & 31`), which is also JavaScript's value (`1 << 40` is
  256, `1 << -1` is -2147483648).
  - The front end folds a constant amount to `amount & 31` before the IR. The IR then holds a
    value in 0 to 31, and the pass has nothing to rewrite.
  - **Inference:** the fold is front-end work and costs no `src/core/` bytes.
  - The fold must also stop the two failures of M9 (`TS8003` "got f32" for a negative literal,
    and `TS8015` with the editor silent).
- P2c (F5, question 5). A float division by a constant zero compiles, written in a function. The
  pass binds the numerator, and the division is evaluated when the shader runs: `1. / 0.` is
  `let _c1 = 1.0;` and `(_c1 / 0.0)` at `O0`, `O1` and `O2`, Infinity on the oracle and on both
  measured devices (M11).
- P2d (F5, question 6, option 1). A float remainder by a constant zero compiles, written in a
  function. The text of the form is `let _c1 = 1.0;` and `(_c1 % 0.0)`. Its value is NaN on WGSL
  and on the oracle and 1 on GLSL on SwiftShader (M4).
  - **Cost, recorded:** the value differs between WebGPU and WebGL2 with no word to the author.
    The difference exists today for `h(1., 0.)`.
  - **Open work:** the GLSL value (M4). Option 3 of question 6 is its fix. It is a change of its
    own and is not part of this change.
- P3 (F7, operations, question 7).
  `exp(100.)`, `10. ** 40.`, `3e38 * 10.` and `3e38 + 3e38` compile, written in a function, and
  are evaluated when the shader runs. They are Infinity on the measured devices (SwiftShader),
  as the helper forms are today. The two forms that hold only literals need a front-end change
  that the check alone does not make (M12).
- P4 (F7, the literal, question 8, option 1). A decimal literal whose value is finite and past the
  range of f32 (`1e40`) stays refused. It is refused in every placement, so it is outside the
  subject: no operation exists to evaluate at run time. Rule 5.4 states the refusal (the section
  "The text of Rule 5.4").
- P5 (module scope, in this change). An integer module constant or module variable whose
  initializer is one of the integer forms above or a crossed clamp of constants has a value that
  the compiler knows, so the front end folds it to that value. A float crossed clamp of constants
  has a compile-time value too (`min(max(0.5, 2.), 1.)` is 1, exact in f32), so it folds the same
  way. A module constant or a module variable that needs a run-time value stays refused until F6.
  Its sentence takes the form of 0156's P8 (OD-9: "The compiler does not implement it yet, and the
  diagnostic says so"). The wording is the implementation's, within Rule 12.1:
  `"1. / 0." is evaluated when the shader runs, and a module constant has no such time. A module constant with this form is not supported yet. The form compiles inside a function.`
  The table below lists every form with its outcome.
- P6 (bundles). P1, P2a, P2c and P2d need no code of `src/core/` (**inference** from the helper
  forms and from M11: the pass already settles each form). P2b needs none if the front end folds
  the amount. P3 needs a front-end change (M12). The expected change of `typeshade/emit`,
  `typeshade/fuse` and `typeshade/runtime` is 0 bytes, against room of 0, 0 and 42 bytes (M8). If
  the implementation measures a rise, it stops, and the number goes to the owner. Two options
  that the owner did not choose would add core code: a writer form that settles a float remainder
  by a zero on GLSL (question 6, option 3, open work), and a spelling of an infinity (question 8,
  option 2). Neither rise is estimated here.

**The module-scope forms, one table (approved, P5).** "Today" is a fact (second set) and is the
same for a module constant and for a module variable. "After" is the approved outcome. "Refused
until F6" means the sentence of P5. The last column names the question that decided the row.

| Module-scope form (const and variable)                 | Today                                | After this change                                                                       | Question   |
| ------------------------------------------------------ | ------------------------------------ | --------------------------------------------------------------------------------------- | ---------- |
| `const K: f32 = clamp(0.5, 2., 1.)`                    | `TS8003` S2                          | folds to 1                                                                              | 2          |
| `const K: i32 = clamp(5, 2, 1)`                        | `TS8003` S4                          | folds to 1                                                                              | 2          |
| `const K: i32 = 7 / 0`                                 | `TS8003` S6                          | folds to the value of Amendment A8, 0 (not measured; the implementation measures first) | 3          |
| `const K: i32 = 7 % 0`                                 | `TS8003` S6                          | folds to 0 (not measured, as above)                                                     | 3          |
| `const K: i32 = 1 << 40`                               | `TS8003` S8                          | folds to 256                                                                            | 4          |
| `const K: u32 = u32(3) >> 32`                          | `TS8003` S7                          | folds to 3                                                                              | 4          |
| `const K: i32 = 1 << -1`                               | `TS8003` S14                         | folds to -2147483648                                                                    | 4          |
| `const K: f32 = 1. / 0.`                               | `TS8003` S5                          | refused until F6, with the "not supported yet" sentence                                 | 5, 10      |
| `const K: f32 = 1. % 0.`                               | `TS8003` S5                          | refused until F6, with the "not supported yet" sentence                                 | 6, 10      |
| `const K: f32 = exp(100.)`                             | `TS8003` S9                          | refused until F6, with the "not supported yet" sentence                                 | 7, 10      |
| `const K: f32 = 10. ** 40.`                            | `TS8003` S10                         | refused until F6, as above                                                              | 7, 10      |
| `const K: f32 = 3e38 * 10.`                            | `TS8003` S11                         | refused until F6, as above                                                              | 7, 10      |
| `const K: f32 = 3e38 + 3e38`                           | `TS8003` S12                         | refused until F6, as above                                                              | 7, 10      |
| `const K: f32 = 1e40`                                  | `TS8003` S13                         | stays `TS8003` S13 (question 8, option 1)                                               | 8          |
| `const K: f32 = sqrt(-1.)`                             | "not supported yet" (0156, P8)       | the same, until F6                                                                      | 10         |
| the module variable (`let V: T = …`) of each row above | the same text as the module constant | the same outcome as the module constant of that row                                     | as the row |

A module variable folds only where its initializer folds. Under F6, design E lifts the float rows
into a function (the section "Follow-up F6"). The F6 proposal is separate.

### Example before and after (OD-4)

Each source is written in a `@fragment` entry as `y = <form>`, or in the shown statement. "Before"
is a fact at the baseline, the sentence in full. "After" is the approved behaviour: the WGSL line is the
text of the helper form today, which the direct form gave with four checks stubbed (M11, second
set; the exception is the F7 operation, M12). The implementation measures the finished direct
form at each level. Device values are values of SwiftShader.

**F4, a crossed clamp (P1).** `return clamp(uv.x, 2., 1.);`

|             | Before (fact)                                                                                                                                                                                                                                                                | After (proposal)                                                    |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Both halves | `TS8003: Crossed clamp bounds: the low bound 2. is above the high bound 1. on every invocation. WGSL refuses the pair when both are constant, and GLSL ES 3.00 leaves the result undefined. Swap them, or write min(max(uv.x, 2.), 1.) for the answer a crossed pair gives.` | no diagnostic                                                       |
| WGSL        | none                                                                                                                                                                                                                                                                         | `return min(max(uv.x, 2.0), 1.0);`                                  |
| Value       | none                                                                                                                                                                                                                                                                         | 1 at x = 0.5, 1.5 and 3, on WGSL, on GLSL ES 3.00 and on the oracle |

**F5, a division by zero (P2a, P2c).** `return f32(i32(uv.x) / 0);` and `return 1. / 0.;`

|             | Before (fact)                                                                                                                                                                | After (proposal)                                                                                                                         |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Both halves | `TS8003: Division by zero: "0" is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 leaves it undefined.` for the integer form, and the same with `"0."` for `1. / 0.` | no diagnostic                                                                                                                            |
| WGSL        | none                                                                                                                                                                         | `return f32(i32(uv.x));` and `let _c1 = 1.0;` then `return (_c1 / 0.0);`                                                                 |
| Value       | none                                                                                                                                                                         | 7 at x = 7 on WGSL, GLSL ES 3.00 and the oracle (JavaScript: Infinity); Infinity on the oracle and on the measured devices (SwiftShader) |

**F5, a shift amount (P2b).** `return f32(u32(uv.x) << 32);`

|             | Before (fact)                                                                                         | After (proposal)                                                          |
| ----------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Both halves | `TS8003: A shift amount must be between 0 and 31, got 32: a 32-bit integer has no bit to shift into.` | no diagnostic                                                             |
| WGSL        | none                                                                                                  | `return f32((u32(uv.x) << 0u));`                                          |
| Value       | none                                                                                                  | 3 at x = 3 on WGSL, GLSL ES 3.00 (SwiftShader), the oracle and JavaScript |

**F7, an operation past the range (P3; the WGSL line is the helper form's text, since the direct form needs the front-end change of M12).** `return 3e38 * 10.;`

|             | Before (fact)                                                                                                                    | After (proposal)                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Both halves | `TS8003: "3e38 * 10." is about 3e+39, outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.` | no diagnostic                                                                                                  |
| WGSL        | none                                                                                                                             | `let _c1 = 3e+38;` then `return (_c1 * 10.0);`                                                                 |
| Value       | none                                                                                                                             | Infinity on the measured devices (SwiftShader), WGSL and GLSL ES 3.00; `3e+39` on the oracle and in JavaScript |

**F7, the literal (P4, question 8).** `return 1e40;` The option that compiles it is in the question record.

|                       | Before (fact)                                                                                                | After (stays refused)                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| Both halves           | `TS8003: 1e+40 is outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.` | the same sentence, now stated by a rule |
| WGSL and GLSL ES 3.00 | none                                                                                                         | none                                    |
| Value                 | none                                                                                                         | none                                    |

**F5, a module constant that folds (P5, P2b).** `const K: i32 = 1 << 40;` at module scope, read in
an entry as `return f32(K);`.

|                               | Before (fact)                                                                                         | After (proposal, hand-written; the shape of the emitted constant was not measured)                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Both halves                   | `TS8003: A shift amount must be between 0 and 31, got 40: a 32-bit integer has no bit to shift into.` | no diagnostic                                                                                                         |
| The value the front end holds | none                                                                                                  | `const K: i32 = 256;`                                                                                                 |
| Value                         | none                                                                                                  | 256 on WGSL, GLSL ES 3.00 and the oracle (the helper form `h(1, 40)` gives 256 there today, and JavaScript gives 256) |

**F6, a module constant (follow-up, a separate proposal, not this change).** `const K: f32 = 1. / 0.;`

|             | Before (fact)                                                                                                    | After this change (approved, P5)                                                                                             | After the follow-up, design E (proposal of the separate F6 proposal; not approved here)   |
| ----------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Both halves | `TS8003: Division by zero: "0." is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 leaves it undefined.` | `TS8003` with the P5 sentence: `A module constant with this form is not supported yet. The form compiles inside a function.` | no diagnostic                                                                             |
| WGSL        | none                                                                                                             | none                                                                                                                         | `let _k_K = (_c1 / 0.0);` at the top of each function that reads `K` (hand-written shape) |
| Value       | none                                                                                                             | none                                                                                                                         | Infinity (inference; not measured)                                                        |

### The text of Rule 7.4 (approved text)

Rule 7.4 reads today: "A shift amount the compiler can fold must be in 0 to 31; a divisor the
compiler can prove to be zero must be refused where the division is lowered." This is the new
statement. It follows the owner's decisions of questions 3 to 6.

> **Rule 7.4.** A shift amount outside 0 to 31 is taken modulo 32, a negative amount included
> (`x << -1` is `x << 31`), whether the amount is a constant or not. An integer division or
> remainder by zero has the value that WGSL gives a divisor that is zero at run time, whether the
> divisor is a constant or not: `x / 0` is `x` and `x % 0` is 0 where an operand has a declared
> integer type. A float division or remainder by a constant zero is evaluated when the shader
> runs.

The owner has not read this statement word by word. The owner decided questions 3 to 6, and the
statement follows those decisions. The draft gave no words for a float remainder. The revision
that records the decisions wrote the words "or remainder" in the last sentence. They repeat the
form of the sentence on a float division, as P2c and P2d do. The orchestrating session showed the
owner this statement and the sentences of Rule 5.4 and Rule 6.6 (proposal 0167) on 2026-12-03.
The owner has not yet answered on the words.

At module scope the float forms of the last sentence are not implemented yet. They are refused
with the "not supported yet" sentence of P5 until F6 (OD-9). The GLSL value of the remainder is
open work (P2d, M4).

### The text of Rule 5.4 (approved text)

Rule 5.4 reads today: "A literal must fit the type it takes; `-1` in a `u32` position and
`2147483648` in an `i32` position are refused as written." Question 8, option 1, adds one
sentence after it. The sentence is:

> A float literal whose value is finite and past the range of f32 is refused as written.

The rationale of Rule 5.4 ("an out-of-range literal has no value in the type") already covers the
sentence. The sentence is the proposal of the drafting session that the owner accepted with
"추천대로". Question 8 gave its words inside a longer sentence. The owner has not read it word by
word as a rule sentence. The owner did not name another rule. `Enforced by` of Rule 5.4 stays `TS8003`.

The rationale of Rule 7.4 changes in one place. These words go: "a program Tint refuses should not compile,
and a divisor that is certainly zero or an amount certainly past the width is most likely a
mistake". These words come in: the compiler gives the constant form the value of the run-time
form, so the form is not refused (OD-9, Rule 11.27). The sentences on a run-time amount, on a
run-time divisor and on the case of Amendment A8 stay as they are. `Derives from` gains
`changes/0168-constants-written-in-place-compile.md`. `Enforced by` loses the `TS8003` clause
and the module-constant clause, and gains `settleConstExprs` and the test files that P2a to P2d
owe. The present text names `src/compiler/ts/lower/statement.ts` and
`src/compiler/ts/module-const.ts`. The files that hold those checks at the baseline are
`src/compiler/ts/lower/statement/bitwise-assign.ts` and `src/compiler/ts/module-names.ts` (M7).
The implementation corrects the paths.

### The other rule and surface text that changes (proposal)

- Rule 11.27: its statement needs no new sentence. Its rationale, `Derives from` and
  `Enforced by` gain this change.
- Rule 5.4: one sentence is added (the section "The text of Rule 5.4").
- Rule 12.6: the `Enforced by` clause on "a `clamp` whose bounds cross (#373) and an `f32` value
  past the range (#374)" is rewritten. The crossed clamp goes. The f32 value stays for the
  literal only.
- Surface §22: the three paragraphs on a shift amount, a divisor and a crossed `clamp` say which
  forms compile and what their values are, as P1 to P2d state. The paragraph on the generated zero test stays.
- Surface §52: the bullet on a decimal literal past the f32 range keeps its first sentence
  (question 8) and loses its sentence on arithmetic over literals and constants. The
  bullet on a constant call outside its domain loses the sentence "A constant call past the
  range of f32 (`10. ** 40.`, `exp(89.)`) takes the sentence above, and so does a module
  constant".

### The tests (not written in this proposal)

- `bothTake` of `src/testing/both-halves.ts` for each form of the first table in each placement
  that compiles, and `bothRefuse` for the placements that stay refused (P4, P5).
- The value on both CPU engines and on the oracle for each form of the second table.
- The const legs of `scripts/compile-gate.ts` gain the direct forms. The instrument is the
  hand-written WGSL that Tint refuses (Rule 13.3).
- `scripts/gpu-differential.ts` holds the oracle's value where it is finite, and makes no claim
  where it is an infinity or a NaN, as for 0156.
- These tests pin the refusals today and change: `src/compiler/ts/clamp-bounds.test.ts`,
  `zero-divisor.test.ts`, `shift-amount.test.ts`, `f32-const-range.test.ts` and
  `const-bind-refusals.test.ts` (all under `src/compiler/ts/`).

### Follow-up F6: the design a separate proposal will carry (not part of this change)

This section compares designs. It proposes no change in this proposal. The owner decided in
question 10, on 2026-12-03, that a separate proposal is drafted with design E. This section is the
record of what the owner was shown. **All WGSL below is hand-written. Tint and ANGLE were not run on
it.** The facts are from a reading of the tree at `7cd87ccc`.

**The problem.** WGSL and GLSL ES 3.00 evaluate a module `const` and the initializer of a module
`var` when the shader is created. `const K: f32 = sqrt(-1.)` and `const K: f32 = 1. / 0.` have no
statement before them where the pass of 0156 could bind an operand. A module constant that
holds `mix(0., 3e38, 3.)` compiles in both halves today and Tint refuses its WGSL (0156's known
gap). A module variable has a second gap of the same shape: only a foldable `init` is accepted
(`src/compiler/ts/module-vars.ts`).

**The readers of a module constant (fact).** A scalar that folds is stored as
`{wgslValue, cpuValue}`, with `valueExpr` when the initializer holds a call. A vector, array,
struct or matrix is `valueExpr` only. A use is a `constref`, not an inlined literal.

| Reader                                                                                   | Needs the value at compile time?                                                  |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| The WGSL and GLSL writers                                                                | No. They print `valueExpr` or the literal. A non-finite literal cannot be spelled |
| The oracle and the CPU codegen                                                           | No. They evaluate `valueExpr` in JavaScript at run time. NaN works                |
| The host export, the language service, an imported constant                              | No                                                                                |
| `const L = K * 2` (`foldConstValue`), `foldConstComponent`, the scope's copies of values | Yes, in the front end. It must store no value for an indeterminate call           |
| An index constant, `@workgroup_size(K)`, a `switch` case label, an unroll trip count     | Yes, integers only                                                                |
| A loop bound `i < N`                                                                     | No. It stays a `constref`                                                         |
| The core `constTable` of `const-expr.ts`                                                 | Yes. It returns a sentinel outside the domain                                     |
| Uniformity                                                                               | A `constref` is uniform. A read of a `private` variable is not                    |

**Inference.** Only an integer constant that needs a compile-time value (a workgroup size, a
`case` label, an index) cannot take a run-time value. An f32 constant such as `sqrt(-1.)` is
never one of those.

The example for the candidates:

```ts
const K: f32 = sqrt(-1.);
const L = K * 2;
let v: f32 = acos(1.5);
@fragment export function fs(uv: location<0, vec2>): vec4 { v = v + 1; return vec4(K, L, v, 1); }
```

| Candidate                                                           | Emitted shape (hand-written)                                                                                                                                                                                                                               | Cost                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Inline the initializer at each use (constants only)              | the initializer text at each read of `K` and `L`; no listing was made                                                                                                                                                                                      | The text grows with each use. A chain of constants grows exponentially                                                                                                                                                                                |
| A'. One `let` per used constant at the top of each reading function | `let _c1 = 1.5; let _c2 = -1.0;` `let _k_K = sqrt(_c2);` `let _k_L = (_k_K * 2.0);` `v = acos(_c1);` in `fs`; `var<private> v: f32;` stays at module scope. GLSL: `float _k_K = sqrt(_c2);`. The placement is that of decision D19 of 0156                 | Linear in the constants that a function reads. A helper function computes them again on each call                                                                                                                                                     |
| B. A `var<private>` for each, and a prologue in each entry          | `var<private> K: f32; var<private> L: f32; var<private> v: f32;` and in the entry `let _c0 = -1.0; K = sqrt(_c0); L = (K * 2.0); let _c1 = 1.5; v = acos(_c1);`. Precedent: `console-buffer.ts` and `error-record.ts` set a private variable in a prologue | For a constant: a branch on a `private` read is non-uniform for Tint, so `if (K > 0.) { textureSample(…) }` would be refused. For a module variable it changes nothing about uniformity, and it is the only candidate that keeps the variable's state |
| C. A generated function for each constant                           | `fn _k_K() -> f32 { let _c0 = -1.0; return sqrt(_c0); }`, called at each use                                                                                                                                                                               | One function for each constant. The GLSL function order. It must be made after the inliner. A variable still needs B                                                                                                                                  |
| D. The compiler's own f32 evaluator writes the bits                 | `bitcast<f32>(2143289344u)` bound to a `let`                                                                                                                                                                                                               | It reads against 0156's P7 and D6: the module constant would have the oracle's value, and the same call in a function the device's value. It needs a faithful f32 evaluator. Not recommended                                                          |
| E (recommended). A' for a module constant, B for a module variable  | as A' and B, as a lift inside `settleConstExprs` (a new file, `const-lift` in `src/core/passes/`). A declaration is lifted when `checkedOperand` would bind the same expression in a function, or when it reads a lifted constant                          | The core bytes below. Untainted declarations print as today, so no golden moves (**inference**). `compile()` returns the module unmodified to the oracle, the CPU codegen and the host export                                                         |

Under E, the front end changes: `valueExprConst` accepts a scalar, the "foldable" refusal is
relaxed, and `foldConstValue` stores no value for an indeterminate call.

**What stays refused under E.** An integer constant that needs a compile-time integer and has
none: `@workgroup_size(K)`, an index constant, an `override` default. A `case` label can be
rewritten as an `if` chain, so that one is a gap, not a design. The rule that states each of
these refusals was not looked up. Not designed: a call of a declared function in a module
initializer, `f64` constants, `override` defaults and `workgroup` variables.

**Deviation (o) of 0156 closes there.** Under every candidate the module-scope refusal goes: the
module branch of `src/compiler/ts/lower/const-call.ts` and the `why` text of
`constCallOutsideDomain`. The front end cannot stop reading the domains entirely. It folds an
in-domain call for a `case` label, and it must not fold `pow(-2., 2.)` (JavaScript 4, Tint
refuses) or `pow(0., 0.)`, so a small guard stays in `foldConstValue`. About 60 to 80 front-end
lines go (estimate; no effect on the budgeted bundles).

**The bundle fact (estimate, not measured).** Any candidate adds code to `src/core/`: 90 to 110
lines in a new file and about 10 lines of wiring, roughly 0.8 to 1.1 kB minified and gzipped.
`typeshade/emit` and `typeshade/fuse` have 0 bytes of room (M8), and front-end lines do not count
in them. Either a ceiling of `scripts/bundle-ceiling.json` rises, or core bytes are deleted.
Both are the owner's decision. Whether `typeshade/runtime` reaches `const-expr.ts` was not
measured.

**Open for the F6 proposal.** (1) Tint and ANGLE on the `let _k_K` form, and on `textureSample`
under `K > 0.` with A'. (2) Whether `gl-compute.ts` and the fused entry take the prologue of B.
(3) Which bytes are deleted in `src/core/`, or the ceiling numbers for the owner. (4) A rule
citation for each integer-constant refusal that stays.

## Why

**Problem (fact).** One program is accepted or refused by where its constants are written.
`h(1., 0.)` with `h(a, b) = a / b` compiles, and `1. / 0.` does not. The first table shows 19
forms with this shape (the two literals excluded). The compiler and the language service give the
same refusal, so the difference is the language's, not a tool's. Each refusal reports an error
that Tint reports when it evaluates a constant expression at shader creation. M1, M9 and M11 show
that the pass already gives most of the forms their run-time value.

**Alternatives (proposal).** (1) The refusals go, and the forms take the value of their run-time
form (P1 to P3): the author writes what TypeScript accepts (OD-12). (2) The refusals stay, and
the difference stays with them. (3) A warning takes the place of a refusal that goes (question 9). The owner chose (1) for the forms of P1 to P3, with the exceptions that the question records state, and chose no warning.

**Assumptions (inference).** The second set measured the pass at `O0`, `O1` and `O2` on the direct
forms, but with four checks stubbed (M11, M12). It did not measure the finished front end. So the
claim that the pass binds or rewrites the direct form at `O0` and `O1` is an **inference** from
that stubbed measurement and from the class D direct forms that compile today (`sqrt(-1.)`,
`mix(0., 3e38, 3.)`, `length(vec2(3., 4.))` bind at all three levels, M11). It is unverified for
the finished direct form. The implementation measures it first. A hardware GPU gives the values of
SwiftShader for the rewritten integer forms, since the rewritten text has no undefined case.
GLSL at `O0` and `O1`, and a hardware GPU, were not measured.

**Unresolved.** None of questions 1 to 10. The forms that need a run-time value inside a module constant stay refused until the separate F6 proposal (P5, question 10). The open items are in "Open items and out of scope".

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`:

- OD-3. A validation that the compiler can satisfy by rewriting is the compiler's work. The
  rewrite exists for each form (M1, M11) or follows from the helper form.
- OD-9. A form is refused only when the compiler does not implement it yet or no compilation can
  give it its meaning. P1 to P3 give each form a meaning. P5's sentence is the "not supported
  yet" diagnostic OD-9 asks for.
- OD-12. A form that TypeScript accepts is not refused for the compiler's convenience. A refusal
  stands only when a rule refuses it for the program's meaning on the GPU, and it cites the rule.
  TypeScript accepts `1 / 0`, `1 << 40` and `3e38 * 10`. TypeScript's value for `clamp` with
  crossed bounds does not exist, since TypeScript has no `clamp`; `Math.min(Math.max(x, 2), 1)`
  is 1.
- OD-5, its sentence "A program never runs with a meaning JavaScript would not give it". It
  bears on questions 3, 6, 7 and 8. The owner decided on 2026-12-03 that it reads narrowly for a
  number (question 1). Questions 3, 6 and 7 held only under that reading.
- OD-4. The example before and after, and the options with their costs, are in this text.
- The owner's decisions of 2026-12-03 on questions 1 to 10 are in "The questions for the owner".
  The owner's words are "예" for question 1 and "추천대로" for questions 2 to 10.
- Pull request #1961 changes `docs/owner-decisions.md` only, to record the narrow reading of
  OD-5. It is not merged at this revision, so `docs/owner-decisions.md` has not changed on
  `main`. This proposal cites no new entry number.
- OD-6. Nothing is released, so no warning release is owed for a refusal that goes.
- OD-7 and OD-11 are named in questions 8 and 6.

Decisions D9 and D10 of 0156 deferred these questions. They are decisions about 0156's scope,
relayed by the orchestrating session. They are not decisions about the questions of this
proposal, and this proposal does not read them as such.

**Check against the entries.** Under the narrow reading of OD-5 no recommendation reverses an
entry. Under the broad reading the recommendations of questions 3, 6 and 7 would. `CLAUDE.md` says
that an agent never recommends a design that reverses an entry. These three sentences are as shown
to the owner before the decision. The owner said on 2026-12-03 that
the narrow reading holds (question 1). The text follows that reading. The proposal was checked
against OD-1 to OD-12.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no rule, no diagnostic code and no
surface form. It removes refusals. The text of Rule 7.4 changes, and Rule 11.27 and Rule 12.6 are
edited, so a rule changes (a criterion of `changes/README.md`), but no rule is added. The
compiler does all of the work. The author writes nothing new.

## What it touches

- Rule 5.4 (`rules`): one sentence is added (the section "The text of Rule 5.4").
- Rule 7.4 (`rules`): the statement and the rationale change (the section "The text of Rule 7.4").
- Rule 11.27 (`rules`): `Derives from`, the rationale and `Enforced by` gain this change.
- Rule 12.6 (`rules`): the `Enforced by` clause on the crossed clamp and the f32 range is
  rewritten. The text of the rule is not edited.
- Surface §22 (`surface`): the three paragraphs on a shift amount, a divisor and a crossed
  `clamp`. Surface §52 (`surface`): the f32 bullet and one sentence of the bullet on a constant
  call outside its domain.
- No export, code, example or name changes. `TS8003` stays a code.
- `AGENTS.md`: the paragraph of `bun run gate:compile` lists the constant forms of the compile
  gate. It gains the direct forms of this change. `src/AGENTS.md` was searched for these
  refusals and names none.
- `reqs/` (derived, never edited by hand): `bun run reqs:sync` after the edit of Rules 7.4, 11.27
  and 12.6 changes `reqs/rules/RULE-0504.md`, `RULE-0704.md`, `RULE-1127.md` and `RULE-1206.md`, and marks the
  rules unreviewed and the surface items of §22 and §52 suspect. Then
  `python scripts/doorstop-check.py -C` fails until a person reads each flagged item and runs
  `doorstop review <ID>` or clears the link (`reqs/README.md`). A test that carries a
  `Verifies: Rule N.M` tag and changes needs the same steps. Rule 5.4 gains a sentence, so
  `RULE-0504.md` follows.
- `CHANGELOG.md`: an entry under `Unreleased` for the refusals that go, with the three bundle
  sizes if any moves (P6). The file records the past, so the entry is written when the
  implementation lands. It is not a release note (OD-6).
- The front end (M7, M9, M12): the checks of the five groups go or narrow, the fold of a negative
  shift amount (P2b) and the fold of a literal operation past the range (P3) change, and the
  module constant branch keeps P5.
- `rules` of the front matter holds `'5.4'`, since the owner chose option 1 of question 8.
- Evidence the implementation owes: the tests above; the const legs of the compile gate;
  `bun scripts/bundle-boundary.ts` with the three numbers of M8 unchanged; `bun run bake:goldens`
  with no drift; `bun run docs:impact`, `bun run docs:refs` and `bun scripts/changes.ts`.

### Draft impact estimate

- Known: the front end removes or narrows five checks in six files (M7), and five test files
  change. Rule 5.4, Rule 7.4, Rule 11.27, Rule 12.6, surface §22 and surface §52 change in text. The front
  end also changes two folds (M9, M12). `AGENTS.md`, `reqs/` and `CHANGELOG.md` change (What it
  touches).
- Estimate (basis: M1, M11 and the helper forms of the second table): no change of `src/core/`,
  so no change of the three bundles. P6 states the stop condition and the two options that would
  add core code.
- Estimate: no golden changes. Every example compiles today, so none holds a form that is
  refused today (**inference**). A grep of `examples/` for these spellings is not conclusive and
  was not used as evidence. `bun run bake:goldens` is the check, and it was not run.
- Not measured: GLSL at `O0` and `O1` for the direct forms; compute entries; a hardware GPU; the
  direct forms through the finished front end (M11 stubs four checks).
  Unknown: the duration of the work and its cost.
- Resolved on 2026-12-03: questions 1 to 10 (the owner's decisions). Not resolved: the second
  independent review of the revised text (Open items).

### Independent review record

- **Reviewer.** A reviewing agent that did not write the proposal, run by the orchestrating
  session.
- **Date and revision.** 2026-12-03, on the text at `e044ab88`.
- **What it verified.** The refusal sites, M1 and the rule texts, by reading the source.
- **What it did not verify.** The device numbers.
- **Verdict.** "Not ready for the owner."
- **Document audit of the decision record (2026-12-03).** A reviewer that did not write the
  record read the text at `57586aee`. It found nothing that blocks and four items to fix: the label
  on the Rule 7.4 statement, the module-scope line under it, the mark on the text shown before the
  decisions, and the check of the merge fact. Disposition: fixed in the revision after `57586aee`.
  This audit is not the second independent review.
- **Second review.** The text in this revision has not had a second review. `changes/README.md`
  asks for the review before the owner decides. The owner decided on 2026-12-03 before it ran.
  This is a deviation, and it stays open (Open items).

Each finding, with its disposition:

1. **M1, P2 and the Rule 7.4 text: a negative shift amount.** `settleRight` rewrites only an
   amount above 31, and `constShiftAmountOutOfRange` refuses a negative amount today. Disposition:
   fixed. M9 states the facts (type rules, helper form, stubbed direct forms, devices, JavaScript).
   P2b has two forms and the Rule 7.4 text carries the clause for one. Question 4 asks the owner.
2. **Questions 2, 3 and 4: OD-5's sentence.** It bears on the integer division (7 against
   Infinity) and on the range operations as much as on the literal. Disposition: fixed. Question 1
   is new and gives the two readings. Questions 3, 6 and 7 cite the sentence and hold only under
   the narrow reading. Question 7's recommendation (compile) and question 8's (refuse) are stated
   as sitting differently against it.
3. **Question 2: split.** Disposition: fixed. Four questions (3, 4, 5, 6) each with its own
   recommendation, action, reason, risk, undo and example.
4. **M4 and P2: `1. % 0.`.** Disposition: fixed. M4 holds the trace. Question 6 is its own, with
   three options checked against OD-9, OD-11 and OD-12 and against Rule 11.27.
5. **P5: every module-scope form.** Disposition: fixed. One table lists each form with its
   outcome. The float crossed clamp folds. The integer fold has its own before and after example.
6. **The tables: the level of the bind.** The "Emitted" column said that the bind happens at `O2`
   while the assumptions said `O0` and `O1`. Disposition: fixed. The column says that the helper
   stays a call at `O0` and `O1`. M10 and M11 are new. The claim for the finished direct form
   stays an inference (Assumptions, Risk, Open items), since the second set stubbed four checks.
7. **"Infinity on every target".** Disposition: fixed. Each such value is labelled as a value of
   SwiftShader, and the measurement configuration says that GLSL ES 3.00 does not promise an
   infinity or a NaN.
8. **Applicability and What it touches: `AGENTS.md`, `reqs/`, `CHANGELOG.md`.** Disposition:
   fixed. Each is named with what it owes.

M12 (the front end folds a literal operation into a literal, and the kindless quotient is not
reached by the stubs) is a fact found while the findings were measured. It is not a review
finding. It changes what P3 and P2a need.

### Approval and plan record

The owner decided questions 1 to 10 on 2026-12-03 (Asia/Seoul), in the conversation with the
orchestrating session. The orchestrating session relayed the answers. The session that edited this
file to record them did not read the owner's own messages.

- **Decisions.** Question 1: "예", given after the orchestrating session asked "좁은 읽기로
  기록할까요?". Questions 2 to 10: "추천대로". Each decision is in "The questions for the owner".
- **Approval evidence.** The owner's decisions of 2026-12-03 in the conversation, and pull request
  #1948. The owner approved the merge of the proposal on 2026-12-03 with the words "머지까지
  승인". The approval covers the proposal text, not its implementation. The owner's go-ahead in
  the conversation is the review that the repository asks for (`CLAUDE.md`, Merging). The merge
  with `status: accepted` is the acceptance (`changes/README.md`, The lifecycle). The merge is
  not done at this revision, and this record names no merge commit.
- **Independent review.** The first review ran on the text at `e044ab88`. The second review has
  not run. It is an open deviation (Open items).
- **Approved scope.** P1, P2a, P2b, P2c, P2d, P3, P4 and P5 as written above; the texts of Rule
  5.4 and Rule 7.4; the edits of Rules 11.27 and 12.6, surface §22 and §52; no warning; no F6
  design in this change. The approved revision is the one that is merged with `status: accepted`.
  Git records its commit.
- **Stop conditions of the implementation.** (1) The case `const K: i32 = 7 / 0` is measured
  first. If its value is not 0, the implementation stops and reports (P2a). (2) A rise of any
  bundle stops the work, and the number goes to the owner (P6). `typeshade/emit` and
  `typeshade/fuse` have 0 bytes of room (M8).
- **Responsibilities and milestones.** Unassigned. No schedule is agreed. No estimate of time or
  cost is established.
- **Validation required.** The list in the Configuration and validation record below.

### Configuration and validation record

**Delivered configuration (2026-12-03).** The compiler repository's work of this proposal is complete on `main` at `1dfdfc8a`. Four pull requests delivered it. Each merge commit is on `main`.

| Pull request | Head       | Merge commit | What it delivered                                                                                  |
| ------------ | ---------- | ------------ | -------------------------------------------------------------------------------------------------- |
| #1964        | `19d86922` | `88f1566b`   | The implementation of P1 to P5 and the rule and surface text (Amendment A2.1 holds its record).    |
| #1977        | `d22387ec` | `76da0e44`   | Amendment A2: the record of #1964 and its deviations. It changed this file only.                   |
| #1988        | `36bcdb07` | `1dfdfc8a`   | D-b and D-j of A2.3: a shift amount past the range of u32, and a crossed clamp of local constants. |
| #1989        | `132f3fa4` | `c757c12f`   | The three sentences of surface §12 and §14 that A2.4 names.                                        |

The orchestrating session merged #1988 and #1989 and relayed the merges. The session that wrote this record did not witness the approval of a merge.

Functional validation of #1988 (2026-12-03, head `36bcdb07`, Bun 1.4.4):

- `bun run build`, `tsc` for `tsconfig.json` and `tsconfig.tests.json`, `bun run lint` and `bun run format:check` passed.
- vitest for `src/compiler/ts`, `src/language-service`, `src/testing` and the policy tests passed: 577 files, 11116 tests.
- `bun scripts/bundle-boundary.ts` passed. `typeshade/runtime` was 181937 bytes, `typeshade/emit` 126357 and `typeshade/fuse` 125499, before and after.
- The four required checks were green on the head: `typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)` and `user journeys (packed tarball, WebGPU)`.
- The body of #1988 holds the before and after of each form, and the measurement of D-j on `0340ade`.

Document validation (2026-12-03):

- #1988: `bun run docs:impact` (no must-fix item), `bun run docs:refs`, `bun scripts/changes.ts --base origin/main`, `bun run reqs:sync` (no change) and `python3 scripts/doorstop-check.py -C` passed.
- #1989, head `132f3fa4`: the same five checks and `bun run format:check` passed. `typecheck + unit` and `traceability (Doorstop)` were green on the head. The two other required checks were skipped by the change scope, since the pull request changed one document.

Not run for #1988 and #1989: a device value, `scripts/gpu-differential.ts`, `bun run bake:goldens`. The local runs did not include Tint. The compile gate of CI ran it for #1988.

Deviations of #1988 and #1989, each with its disposition:

1. D-b (A2.3). Closed by #1988. `1 << ((1<<30)*4)` compiles as `amount & 31` in a function, in a compound shift and at module scope.
2. D-j (A2.3). Closed by #1988. **Fact:** on `0340ade` the form `const lo = vec2(1., 0.); const hi = vec2(0.5, 1.); clamp(uv, lo, hi)` compiled in both halves as a run-time `clamp`. It was never refused. It now emits `min(max(uv, lo), hi)` at `O0`, `O1` and `O2`. Bounds that cross in some components only take the same form, as the literal vector bounds do.
3. Two files outside the Applicability row changed in #1988: `src/compiler/ts/lower/statement/declaration-kind.ts` (a local vector constant keeps its initializer for the proof) and `src/compiler/ts/loop-bound/shift-amount-fold.ts`. Disposition: delivered as built, and recorded here.
4. `f32(1 << 4294967295)` is refused in both halves with the existing sentence "… so the "f32()" does not say which value it means …", and `f32(1 << 31)` compiles. Disposition: not part of this change. It is the kindless question, and issue #1965 holds it.
5. Surface §12, the `f64` paragraph (#1989). The old sentence was not false, since the form is still refused at module scope. The new sentence names the refusal that the form gets. Disposition: delivered as built.
6. Surface §14 (#1989). The edit also narrows the clause on a negative value on a `u32` target to `&=`, `|=` and `^=`. A2.4 names the shift clause only. Disposition: delivered as built, since `x <<= -1` on a `u32` compiles.
7. The module-constant diagnostic of `src/compiler/ts/module-const.ts` says "arithmetic over those with a non-zero divisor". **Fact (2026-12-03, `76da0e4`):** the clause is false. `const K: i32 = i32(7) / 0` compiles, and a float zero divisor gets the "not supported yet" sentence. Disposition: closed. Pull request #1997 (head `0c79b845`, merge commit `ef8d3658`) removed the clause from the sentence and from its static-field variant (A2.4).

The deviations of #1964 keep the dispositions of A2.2. D-m stays as A2.2 records it: no person read the Doorstop items.

### The questions for the owner

Each item gives its decision first, then the record of what the owner was shown: the action, the
reason, the risk and whether it can be undone. The recommendation in each item is the
**proposal** of the drafting session. The owner decided each question on 2026-12-03. The owner's
word for questions 2 to 10 is "추천대로", so each of those decisions is the recommendation of its
item. Each question was checked against the entries OD-1 to OD-12. The orchestrating session
relayed the answers (Approval and plan record).

Where two principles point different ways, `CLAUDE.md` ("The language design rules are normative")
asks that the agent does not choose, names both, shows one example under each and asks.
Questions 1, 3, 4, 5, 6 and 8 are of that kind. Questions 3, 4, 5 and 6 share one conflict, which
is stated here once. The owner decided each of these questions, so the agent chose nothing. **Rule 7.4** says that a shift amount the compiler can fold "must be in 0 to
31" and that a divisor the compiler can prove to be zero "must be refused". Its rationale gives
Tint's refusal and "most likely a mistake" as the reason. **OD-9 and OD-12** say that TypeScript
accepts `1 / 0` and `1 << 40`, and that a refusal stands only when a rule refuses the form for the
program's meaning on the GPU. WGSL gives each run-time form a value (M1, M2), so the rationale of
Rule 7.4 is not about meaning. Reading A: Rule 7.4 refuses for the program's meaning, so OD-12
lets it stand. Reading B: its stated reason is Tint and a likely mistake, so OD-12 does not let it
stand. The agent does not choose between them. Where an item below recommends that the form
compiles, it does so because `CLAUDE.md` says that an entry holds over another document and that
the other document is the one to fix. The owner decided on 2026-12-03 that the forms compile.

The numbering: question 1 is about OD-5. Questions 2 to 8 are about forms. Question 9 is about a
warning. Question 10 is about F6.

1. **OD-5. Decide how OD-5's sentence reads for a number.** No recommendation of the agent. The
   sentence is: "A program never runs with a meaning JavaScript would not give it." Only the owner
   says how an entry reads.
   - **Decision (owner, 2026-12-03): the narrow reading.** The record of how it was decided:
     1. The orchestrating session gave no recommendation.
     2. The owner asked why there was none: "정답이 없는 이유는".
     3. The orchestrating session listed the facts. OD-5's subject is how an object is passed.
        Every f32 operation already differs from JavaScript's f64 value. The owner's decision of
        2026-11-17 (Amendment A8 of change 0134) and decision D8 of proposal 0156 are the
        existing decisions. It gave its inference that these decisions fit the narrow reading.
        It asked: "좁은 읽기로 기록할까요?".
     4. The owner answered: "예".
   - Record of the reading: pull request #1961 changes `docs/owner-decisions.md` only, to record
     it. It is not merged at this revision. This proposal cites no new entry number.
   - Effect: the recommendations of questions 3, 6 and 7 held only under the narrow reading. The
     owner gave that reading, so they stand.
   - As shown to the owner before the decision (the bullets below). The Decision line above
     holds.
   - Narrow reading: the entry's subject is how an object is passed. The record of decision D8 in
     change 0156 says so: "Its use here is a reading, not the entry's subject".
   - Broad reading: the sentence holds for every value, a number included.
   - Which reading the existing text follows (fact): the narrow one. Every f32 operation with
     run-time operands already differs from JavaScript's f64 value. The helper forms compile to
     these values today (0156, decision D1). Rule 7.4, with the owner's decision of 2026-11-17
     (Amendment A8 of change 0134), already gives an integer division by a run-time zero its
     values. Decision D8 of 0156 reads the sentence as written about objects.
   - Example, three forms. `f32(i32(uv.x) / 0)` is 7 at x 7 on the device where JavaScript gives
     Infinity. `3e38 * 10.` is Infinity on the device (SwiftShader) where JavaScript gives 3e+39.
     `1. % 0.` is 1 on GLSL on SwiftShader where JavaScript gives NaN. Under the narrow reading
     the three may compile. Under the broad reading each compiled form is a program that runs with
     a meaning JavaScript would not give. The helper forms of the first two compile today, so the
     broad reading would reach them too.
   - What each reading does to the questions: under the narrow reading the recommendations of
     questions 3, 6 and 7 stand. Under the broad reading they would be against the entry, and the
     agent withdraws them. The forms of those questions then stay refused (the options "refused"
     of questions 3, 6 and 7).
   - Risk: a reading chosen for one proposal binds the later ones. Undo: the owner can change an
     entry's reading later, and a form that compiled would be refused again by a later proposal.
   - Rests on: OD-5, OD-9, OD-12.
2. **F4. Decide whether a crossed clamp of constant bounds compiles.**
   - **Decision (owner, 2026-12-03): "추천대로".** The refusal goes, and the form compiles (P1).
   - As shown to the owner before the decision (the bullets below). The Decision line above
     holds.
   - Recommended: the refusal goes, and the form has the value `min(max(x, low), high)` (P1).
   - Principle for compiling: OD-9 (the compiler can give the form its meaning), OD-12, OD-3. The
     helper form compiles today (first table, rows 1 to 4, column (b)).
   - Principle against: Rule 12.6's `Enforced by` (#373) refuses it at the front end, and a crossed
     pair is most likely an author's mistake.
   - OD-5's sentence: JavaScript has no `clamp`, and `Math.min(Math.max(x, 2), 1)` is 1, the value
     of P1. No conflict under either reading.
   - Example, `return clamp(uv.x, 2., 1.);`. Under the refusal it is `TS8003` S1, while the same
     call through a helper gives 1 on every measured target. Under compiling both give 1.
   - Risk: a mistake compiles with no word. Undo: possible, since nothing is released (OD-6).
   - Rests on: OD-3, OD-9, OD-12, OD-5, OD-6. Neither option reverses an entry.
3. **F5. Decide whether an integer division or remainder by a constant zero compiles.**
   - **Decision (owner, 2026-12-03): "추천대로".** The form compiles (P2a). This holds under the
     narrow reading, which question 1 gave.
   - As shown to the owner before the decision (the bullets below). The Decision line above
     holds.
   - Recommended, **holding only under the narrow reading of question 1**: the form compiles
     (P2a), with the value of the run-time form: `x / 0` is `x` and `x % 0` is 0.
   - The conflict of Rule 7.4 against OD-9 and OD-12 is stated above. The agent does not choose.
   - OD-5's sentence: JavaScript gives Infinity for `7 / 0` and NaN for `7 % 0`. The device gives
     7 and 0 (M2, M11), as it does today for every run-time integer divisor. This is the point
     where the broad reading would reverse the recommendation. Under it, the form stays refused.
   - Example, `f32(i32(uv.x) / 0)`. Today the direct form is `TS8003` S6 and the helper form
     `h(i32(uv.x), 0)` gives 7 at x 7. After: 7 on WGSL, GLSL and the oracle.
   - Not measured: the case of Amendment A8, `const K: i32 = 7 / 0` (P2a, M12).
   - Risk: a mistake compiles with no word, and the value differs from JavaScript's. Undo:
     possible (OD-6). Rests on: OD-3, OD-9, OD-12, OD-5, OD-6.
4. **F5. Decide whether a constant shift amount outside 0 to 31 compiles, and whether a negative
   one is part of it.**
   - **Decision (owner, 2026-12-03): "추천대로".** Option (b): every constant amount compiles,
     negative included, as `amount & 31` (P2b, called P2b-ii in this record). The front end folds
     the amount.
   - As shown to the owner before the decision (the bullets below). The Decision line above
     holds.
   - Recommended: option (b). Every constant amount compiles, negative included, as `amount & 31`
     (P2b-ii). The front end folds the amount before the IR. **Inference:** no `src/core/` bytes
     (P6).
     - Reason: JavaScript defines both `1 << 40` and `1 << -1`. A refusal of the negative amount
       alone keeps a gap that OD-12 asks to close. A negative literal fails today in a way that
       a plain removal of the check does not fix (M9).
   - The conflict of Rule 7.4 against OD-9 and OD-12 is stated above. The agent does not choose.
   - OD-5's sentence: JavaScript takes `amount & 31`, the value of WGSL's run-time amount. No
     conflict under either reading.
   - Option (a): the amount 32 or more compiles, and a negative amount stays refused with S14
     (P2b-i). No change of the front end beyond the check. The negative amount stays as open work.
   - Option (c): both stay refused (Rule 7.4 as it is). Cost: `h(u32(uv.x), -1)` and
     `h(u32(uv.x), 32)` compile while the direct forms do not.
   - Another way for (b), not recommended: change `settleRight` to rewrite a negative amount. It
     is a `src/core/` change against 0 bytes of room on `typeshade/emit` and `typeshade/fuse`
     (M8), and it does not reach a negative literal (M9).
   - Example, `f32(u32(uv.x) << -1)`. Today `TS8003` S14, and `h(u32(uv.x), -1)` with `n: i32`
     gives 2147483648 at x 3. Under (b) the direct form gives 2147483648. Under (a) it stays S14.
   - Risk of (b): the front-end fold is new code to test in both halves, and a mistaken `-1`
     compiles with no word. Risk of (a): a gap stays. Undo: possible (OD-6).
   - Rests on: OD-3, OD-9, OD-12, OD-5, OD-6. No option reverses an entry.
5. **F5. Decide whether a float division by a constant zero compiles.**
   - **Decision (owner, 2026-12-03): "추천대로".** The form compiles (P2c).
   - As shown to the owner before the decision (the bullets below). The Decision line above
     holds.
   - Recommended: the form compiles (P2c). The pass binds the numerator, and the division runs
     when the shader runs. The value is Infinity on the oracle and on the measured devices (M11).
   - The conflict of Rule 7.4 against OD-9 and OD-12 is stated above. The agent does not choose.
   - OD-5's sentence: JavaScript gives Infinity. No conflict under either reading.
   - Example, `return 1. / 0.;`. Today `TS8003` S5, and `h(1., 0.)` gives Infinity. After:
     `let _c1 = 1.0;` and `(_c1 / 0.0)`, Infinity.
   - Also note: the refusal of `uv.x / 0.` is an over-refusal that Tint and ANGLE do not make (M3,
     Rule 13.3). It goes with this question.
   - Risk: the infinity is a value of SwiftShader. GLSL ES 3.00 does not promise one on hardware,
     and no hardware GPU was measured. Undo: possible (OD-6).
   - Rests on: OD-3, OD-9, OD-12, OD-5, OD-6. Neither option reverses an entry.
6. **F5. Decide what a float remainder by a constant zero does, since the two targets disagree.**
   - **Decision (owner, 2026-12-03): "추천대로".** Option 1: the form compiles (P2d). The GLSL
     difference is recorded as a cost and as open work. This holds under the narrow reading,
     which question 1 gave.
   - As shown to the owner before the decision (the bullets below). The Decision line above
     holds.
   - Option 1, recommended, **holding only under the narrow reading of question 1**: the form
     compiles (P2d), and the difference is recorded as a cost, as decision D6 of 0156 did for NaN
     values: "the differential gate carries no claim on a NaN". The GLSL value is open work (the
     trace is M4, and option 3 is its fix). Checked: OD-12 asks that a form TypeScript accepts is
     not refused for the compiler's convenience, and no rule refuses the form for its meaning
     (Rule 11.27 asks for a run-time value and gets one on each target). OD-9: a meaning exists
     (NaN). OD-11: the difference between the tiers is TypeShade's work to close, and it is
     recorded as open work, not as impossible.
   - The form: `1. % 0.` is NaN on WGSL and on the oracle and 1 on GLSL on SwiftShader (M4). A
     form on which two targets disagree is against the sense of Rule 11.27: the program gets the
     value of its run-time form on each target, and the oracle follows WGSL. The difference exists
     today for `h(1., 0.)`. The conflict of Rule 7.4 against OD-9 and OD-12 is stated above.
   - OD-5's sentence: JavaScript gives NaN, and GLSL gives 1. Option 1 holds only under the narrow
     reading.
   - Option 2: the form stays refused until the GLSL form is settled, with the "not supported yet"
     sentence (OD-9). It does not reverse OD-5 under either reading. Cost: `h(1., 0.)` compiles
     and `1. % 0.` does not, a gap against OD-12 that is recorded as open work.
   - Option 3: settle the GLSL value in the writer, so that the GLSL form gives NaN. The writer is
     `floatMod` in `src/core/backends/glsl/backend.ts`. Cost: bytes in `src/core/` against 0
     bytes of room on `typeshade/emit` and `typeshade/fuse` (M8). The size was not measured. The
     owner decides any rise of a ceiling. This option may follow option 1 as its own change.
   - Example, `return 1. % 0.;`. Today `TS8003` S5, and `h(1., 0.)` is NaN on W and 1 on G. Under
     option 1 the direct form gives the same NaN and 1. Under option 2 it stays S5. Under option 3
     it gives NaN on both.
   - Risk of 1: a program that reads the value differs between WebGPU and WebGL2 (on
     SwiftShader), with no word. Risk of 2: a gap stays. Risk of 3: a core rise. Undo: possible
     for each (OD-6), but option 3 afterwards removes code.
   - Rests on: OD-9, OD-11, OD-12, OD-5, OD-3, OD-6. No option reverses an entry under the narrow
     reading. Under the broad reading option 1 would.
7. **F7. Decide whether the operations past the range of f32 compile.**
   - **Decision (owner, 2026-12-03): "추천대로".** They compile and are evaluated when the shader
     runs (P3). This holds under the narrow reading, which question 1 gave.
   - As shown to the owner before the decision (the bullets below). The Decision line above
     holds.
   - Recommended, **holding only under the narrow reading of question 1**: they compile and are
     evaluated when the shader runs (P3).
   - OD-5's sentence: `3e38 * 10.` is 3e+39 in JavaScript and Infinity on the device
     (SwiftShader). The recommendation of this question (compile) and that of question 8
     (refuse) sit differently against the sentence. Compiling runs a program whose value
     JavaScript does not give. Refusing `1e40` never runs a program with that meaning.
   - Reading 1 of 0156's question 5: after the pass binds an operand, the compiler can compile
     `3e38 * 10.` and the target gives an infinity, so the reason "the target cannot take it" is
     gone. Reading 2: the sentence gives another reason, "no wider type here for it to take", and
     OD-5's sentence reads against a value that JavaScript holds as finite becoming an infinity.
   - OD-12 is dated 2026-12-02, and so is decision D9 of 0156, which kept the range sentence. The
     drafting session cannot say which came first in the day. The question is asked again with
     OD-12 in front of the owner.
   - Example, `const big = 3e38 * 10.;` in a function. Under reading 1 it compiles, and `big` is
     Infinity on the device and `3e+39` on the oracle and in JavaScript. Under reading 2 it stays
     `TS8003` S11, while `scale(3e38, 10.)` through a helper compiles to the same Infinity.
   - Cost not in the first draft (M12): removing the check is not enough for the forms of
     literals only. The front end folds `3e38 * 10.` to the literal `3e+39`, which Tint refuses at
     every level. The change must keep the operation. This is front-end work, with no
     `src/core/` bytes by inference.
   - Risk: the same difference exists today through a helper and for a run-time operand. Undo:
     possible (OD-6). Rests on: OD-3, OD-9, OD-12, OD-5, OD-6.
8. **F7, the literal. Decide whether `1e40` compiles.**
   - **Decision (owner, 2026-12-03): "추천대로".** Option 1: `1e40` stays refused (P4). Rule 5.4
     gains one sentence (the section "The text of Rule 5.4").
   - As shown to the owner before the decision (the bullets below). The Decision line above
     holds.
   - Option 1, recommended: it stays refused (P4).
     - Reason: it is refused the same in every placement. The author names a value that f32 does
       not hold, so no compilation gives it that meaning (OD-9's second reason).
     - OD-5's sentence: refusing is consistent with both readings, since no program runs with
       the value.
     - OD-12 asks that a refusal cite a rule. No numbered rule states this refusal today. Only
       Rule 12.6's `Enforced by` names it. The proposal therefore adds one sentence to Rule 5.4
       ("A literal must fit the type it takes"): a float literal whose value is finite and past
       the range of f32 is refused as written. Rule 5.4's rationale ("an out-of-range literal has
       no value in the type") already covers it. This is a proposal of the drafting session after
       it read §5 of `docs/language-design.md`. The owner may name another rule.
     - Counter-argument, stated as it stands: under option 1, `3e38 * 10.` compiles to an
       infinity (question 7) while `1e40` is refused. Both name a number that f32 does not hold.
       The difference is that the operation has an f32 operand and a run-time value, and the
       literal has neither.
   - Option 2: it compiles to an infinity, as IEEE rounding gives and as ANGLE does. Cost: a value
     that JavaScript holds as finite becomes an infinity with no word (against OD-5's sentence
     under the broad reading); a spelling of an infinity is new code in `src/core/backends/` (M6);
     and the bundle rises above a ceiling (M8). The rise is not estimated.
   - Example, `return 1e40;`. Under option 1 it is `TS8003` S13. Under option 2 it is an infinity
     on the measured devices and `1e+40` on the oracle.
   - Risk of 1: the same refusal in every placement stays, with one more sentence in Rule 5.4.
     Risk of 2: as the cost above. Undo of 1: possible. Undo of 2: possible before the
     implementation; afterwards it removes code.
   - Rests on: OD-9, OD-12, OD-7 and OD-5's sentence (as in 0156's question 5), OD-3. Neither
     option reverses an entry.
9. **F3. Decide whether a warning takes the place of a refusal that goes.**
   - **Decision (owner, 2026-12-03): "추천대로".** No warning.
   - As shown to the owner before the decision (the bullets below). The Decision line above
     holds.
   - Recommended: no warning. Reasons:
     - The author cannot silence a warning. Change 0132 removed `diagnostic` (Rule 8.5's
       rationale: "It writes no filter for an author, and an author writes none"). An author who
       means `1. / 0.` would keep the warning for ever.
     - A warning on the direct form and none on the helper form makes again the difference by
       where constants are written.
     - TypeScript says nothing for `1 / 0`.
   - Other option: a warning for each form. Cost: a code and a category for each form (or one
     shared code), a sentence for each, and tests of both halves. A lint outside the compiler is
     not proposed.
   - Check against OD-3 and OD-12. OD-12's words "안내가 아니라 왜 안되냐고요" are about a hint in
     place of compiling an inline object type. They are not about a warning on a program that
     compiles. The agent does not read OD-12 as barring a warning. OD-3 asks that the language
     stay small and that a validation the compiler can satisfy is the compiler's work; a warning
     is a validation that the author must answer.
   - Risk of the recommendation: a mistake compiles with no word. Undo: a warning can join later
     by an amendment.
   - Rests on: OD-3, OD-12. Neither option reverses an entry.
10. **F6. Decide whether a separate proposal for a module constant and a module variable is
    drafted, with design E.**
    - **Decision (owner, 2026-12-03): "추천대로".** A separate proposal for F6 with design E is
      drafted. Nothing of it is in this change.
    - As shown to the owner before the decision (the bullets below). The Decision line above
      holds.
    - Recommended: yes, with design E (A' for a module constant, B for a module variable, as a
      lift inside `settleConstExprs`; see the section "Follow-up F6").
    - Cost it will bring: about 0.8 to 1.1 kB (an estimate, not measured) in `src/core/`, against
      0 bytes of room on `typeshade/emit` and `typeshade/fuse`. A ceiling of
      `scripts/bundle-ceiling.json` must rise, or core bytes must be deleted. Both are the
      owner's decision. This question does not ask for either.
    - Until then, a module constant and a module variable that need a run-time value stay refused
      with the "not supported yet" sentence (P5, and the table of P5).
    - Risk: the form stays refused at module scope while it compiles in a function, a difference
      that OD-12 calls a gap to close. The proposal records the gap as open work (OD-12). Undo:
      not applicable, since the question starts nothing.
    - Rests on: OD-3, OD-9, OD-12. It reverses no entry.

### Amendment A1. The pre-implementation check against the code, and what it shows (2026-12-03)

**Status of this amendment.** The implementing session drafted it on 2026-12-03 (UTC), after it
measured the code and before any implementing commit. That session is a Claude Code agent session.
This line is attribution, not approval. **The owner decided the nine proposals of A1.7 on
2026-12-03** (the record is at the head of A1.7). The status of the proposal stays `accepted`.
Decisions 1 to 10 are not changed by this amendment. The text of P5, M7, M12 and the tables above
stays as it is. This amendment states what changes. Where A1.7 differs from that text, A1.7 holds.

**Measurement configuration (A1.1 to A1.6).** Date: 2026-12-03. Commit: `origin/main` at
`0340ade` (the merge of pull request #1938). Tool: Bun 1.4.4. The method has two parts.

1. Run `bothHalves()` of `src/testing/both-halves.ts` (`compile()` and the language service) and
   `emitModuleAt` of `src/core/backends/wgsl.ts` at `O0` and `O2`.
2. Run it on two trees: (i) the tree as it stands, and (ii) a scratch tree that was never
   committed. The scratch tree has these checks disabled:
   - the divisor check and the shift check of `lowerBinary` in
     `src/compiler/ts/lower/expression.ts`;
   - the divisor check of `src/compiler/ts/lower/statement/compound-assign.ts`;
   - the shift check of `src/compiler/ts/lower/statement/bitwise-assign.ts`;
   - the crossed-clamp check of `src/compiler/ts/lower/expression-call.ts`;
   - `refuseF32OutOfRange` of `src/compiler/ts/lower/expression/operand-reads.ts`;
   - the range branch of `refuseConstCall` of `src/compiler/ts/lower/const-call.ts`;
   - `foldsToZero` of `src/compiler/ts/module-names.ts`.

**Not run:** Tint, ANGLE, the oracle value, any device, the bundle sizes.

#### A1.1 The kindless quotient in an i32 position (fact)

The sentence "type mismatch" in the table below is
`TS8003: Type mismatch: cannot let/const K i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).`
For a `let`, the name in the sentence is `k`.

| Form                                         | Tree    | Scope    | Result, both halves                                                                                                                             |
| -------------------------------------------- | ------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `const K: i32 = 7 / 2`                       | as is   | module   | `TS8003: Module const "K" is i32, but 3.5 is not an integer.`                                                                                   |
| `const K: i32 = 7 / 2`, `let k: i32 = 7 / 2` | as is   | function | the type-mismatch sentence                                                                                                                      |
| `const K: i32 = 8 / 2`                       | as is   | module   | folds to 4 (`const K: i32 = 4;`)                                                                                                                |
| `const K: i32 = i32(7) / 2`                  | as is   | module   | folds to 3                                                                                                                                      |
| `const K: i32 = 7 % 2`                       | as is   | module   | folds to 1                                                                                                                                      |
| `const K: i32 = 7 % 2`                       | as is   | function | the type-mismatch sentence                                                                                                                      |
| `const K: i32 = 7 / 0`, `7 % 0`              | scratch | module   | `TS8003: Module const "K" is declared i32 but its value is f32.`                                                                                |
| `const K: i32 = 7 / 0`, `7 % 0`              | scratch | function | the type-mismatch sentence                                                                                                                      |
| `const K: i32 = i32(7) / 0`                  | scratch | module   | `TS8003: Module const "K" must be a foldable scalar (literal or const expression), or a whole vector or array built from them; i32 is neither.` |

- **Fact:** a kindless quotient is a float quotient. So `7 / 0` in such a position is not the
  integer division of Amendment A8 of change 0134.
- **Fact:** the value of `const K: i32 = 7 / 0` is not 0. The form has no value.
- **Fact:** this met the first stop condition of the Approval and plan record. The implementation
  stopped and reported before any implementing commit.

#### A1.2 The kindless clamp in an i32 position (fact)

- On the tree as it stands, the uncrossed `const K: i32 = clamp(5, 1, 2)` is refused in both
  halves. At module scope the sentence is
  `TS8003: Module const "K" is i32, but its initializer is f32. Cast it, e.g. i32(...), or change the annotation.`
  In a function it is the type-mismatch sentence of A1.1.
- On the scratch tree, the crossed `const K: i32 = clamp(5, 2, 1)` gets the same two sentences.
- On the scratch tree, `const K: f32 = clamp(0.5, 2., 1.)` at module scope compiles in both halves.
  Its WGSL is `const K: f32 = min(max(0.5, 2.0), 1.0);` at `O0` and `O2`.
- **Fact:** the front end does not fold this form to 1. The writer prints the `min(max(…))` form.
- Tint was not run on this text.

#### A1.3 A sixth refusal site (fact)

- `src/compiler/ts/lower/statement/compound-assign.ts` holds its own copy of the division-by-zero
  sentence for `x /= 0` and `x %= 0`. M7 and the Applicability row do not list it. P2a names the
  compound assignment.
- On the scratch tree, with `x: i32`: `x /= 0` emits `x /= 1;`, `x %= 0` emits `x %= 1;`, and
  `x <<= 32` emits `x <<= 0u;`.

#### A1.4 The first bullet of M12 does not reproduce in a function (fact)

On the scratch tree, these forms reach the pass as operations and bind, at `O0` and `O2`:

| Form                                                   | Emitted text                            |
| ------------------------------------------------------ | --------------------------------------- |
| `let y: f32 = 3e38 * 10.;`, `return vec4(3e38 * 10.);` | `let _c2 = 3e+38;` then `(_c2 * 10.0)`  |
| `const big = 3e38 * 10.;`                              | `let _c2 = 3e+38;` then `(_c2 * 10.0)`  |
| `3e38 + 3e38`                                          | `let _c2 = 3e+38;` then `(_c2 + 3e+38)` |
| `exp(100.)`                                            | `let _c2 = 100.0;` then `exp(_c2)`      |
| `10. ** 40.`                                           | `let _c2 = 40.0;` then `pow(10.0, _c2)` |

- **Fact:** the fold to a literal exists at module scope. `const K: f32 = 3e38 * 10.` gives
  `const K: f32 = 3e+39;` on the scratch tree.
- **Inference:** P3 needs no change of a fold for a function.
- The reason for the difference from M12 is not traced. M12 was measured at `7cd87ccc` with
  `mock.module`.

#### A1.5 A module variable (fact)

- On the scratch tree, `let V: f32 = 1. / 0.;` and `let V: f32 = exp(100.);` compile in both halves
  with no diagnostic. The WGSL holds `var<private> V: f32 = (1.0 / 0.0);` and
  `var<private> V: f32 = exp(100.0);`.
- `let V: i32 = 1 << 40;` gives `var<private> V: i32 = (1 << 8u);`.
- The front end lowers the initializer of a module variable in `src/compiler/ts/module-vars.ts`.
  Its foldable test is `isFoldableConstExpr`. The Applicability row does not list this file.
- **Inference:** on the tree as it stands, the checks of `lowerBinary` and of `refuseConstCall`
  refuse these initializers, since the initializer goes through the same lowering. When those
  checks go, nothing of `module-vars.ts` refuses the form.
- **Inference:** the refusal of a module variable that needs a run-time value (P5) is new work. It
  is not a check that stays.

#### A1.6 The forms written in a function, confirmed (fact)

All forms below were run on the scratch tree. Both halves were silent. The text is the same at
`O0` and `O2`, unless a row says otherwise.

| Form                                                            | Emitted text                                           |
| --------------------------------------------------------------- | ------------------------------------------------------ |
| `clamp(uv.x, 2., 1.)`                                           | `min(max(uv.x, 2.0), 1.0)`                             |
| `clamp(0.5, 2., 1.)`                                            | `min(max(0.5, 2.0), 1.0)` at `O0`, `1.0` at `O2`       |
| `f32(clamp(i32(uv.x), 2, 1))`                                   | `f32(min(max(i32(uv.x), 2), 1))`                       |
| `1. / 0.`                                                       | `let _c2 = 1.0;` then `(_c2 / 0.0)`                    |
| `1. % 0.`                                                       | `let _c2 = 1.0;` then `(_c2 % 0.0)`                    |
| `uv.x / 0.`                                                     | `(uv.x / 0.0)`                                         |
| `f32(i32(uv.x) / 0)`                                            | `f32(i32(uv.x))`                                       |
| `f32(i32(uv.x) % 0)`                                            | `f32(0)`                                               |
| `f32(u32(uv.x) << 32)`                                          | `f32((u32(uv.x) << 0u))`                               |
| `>> 32`                                                         | `>> 0u`                                                |
| `f32(1 << 40)`                                                  | `f32((1 << 8u))`                                       |
| `vec2u(u32(uv.x)) << vec2u(32, 33)`                             | `<< vec2<u32>(0u, 1u)`                                 |
| `vec3i(i32(uv.x)) / vec3i(1, 0, 1)`                             | `vec3<i32>(i32(uv.x))`                                 |
| `vec3(1., 2., 3.) / Z`, with `const Z: vec3 = vec3(1., 0., 1.)` | `let _c1 = vec3<f32>(1.0, 2.0, 3.0);` then `(_c1 / Z)` |

- M9 is confirmed. `1 << -1` and `u32(uv.x) << -1` give
  `TS8003: Bitwise "<<" needs an i32 or u32 shift amount, got f32.` in both halves.
- `x >> -1` gives `TS8015` (`SD0017`, `u32 literal -1`) from `compile()`. The editor gives nothing.
- The literal `1e40` keeps S13.

#### A1.7 Proposals of this amendment, and the owner's decision

**Decision (owner, 2026-12-03): "네".** The orchestrating session asked the owner this:
"(recommended) the three rows (`const K: i32 = 7 / 0`, `7 % 0`, `clamp(5, 2, 1)`) stay refused
with the sentences their valid neighbours get; Amendment A1 is approved as it stands, the
module-variable sentence of item 6 included; merge when green." The owner answered "네".

- The decision covers each of the nine items below: decided, 2026-12-03, the owner's word "네",
  on the request above.
- The orchestrating session showed the owner the sentence of item 6 word for word.
- The orchestrating session relayed the request and the answer. The session that records them
  here did not read the owner's own messages.
- Each item keeps the label **Proposal** on its text, as the record of what the owner was shown.
  The Decision line above holds.

1. **P5 table, the rows of the kindless forms.** **Proposal:** the rows `const K: i32 = 7 / 0`,
   `const K: i32 = 7 % 0` and `const K: i32 = clamp(5, 2, 1)` stay refused. Each gets the sentence
   that its valid neighbour gets today (A1.1 and A1.2), at module scope and in a function.
   - **Proposal:** no new sentence.
   - Whether a kindless quotient or a kindless clamp compiles in an i32 position is outside this
     change. Issue #1965 holds it as open work.
2. **P5 table, a new row.** **Proposal:** the row `const K: i32 = i32(7) / 0` folds to 7. The row
   `const K: i32 = i32(7) % 0` folds to 0. The text of Rule 7.4 gives this value, since an operand
   has a declared integer type.
   - **Fact:** not measured as a fold.
   - **Inference:** the fold is new front-end work.
3. **P5 table, the float crossed clamp.** **Proposal:** the row `const K: f32 = clamp(0.5, 2., 1.)`
   compiles. The measured WGSL is `const K: f32 = min(max(0.5, 2.0), 1.0);`, not a folded 1.
   - **Inference:** the value is 1 either way, from the helper form.
   - Tint was not run. The implementation runs Tint, and stops if Tint refuses the form.
4. **M7 and the Applicability row.** **Proposal:** both gain
   `src/compiler/ts/lower/statement/compound-assign.ts` (A1.3) and
   `src/compiler/ts/module-vars.ts` (A1.5).
5. **M12, first bullet.** **Proposal:** A1.4 corrects it. P3 and "What it touches" lose the claim
   that a fold of a literal operation must change for a function.
6. **The sentence for a module variable.** D26 of change 0156 made a substitution in its
   sentence ("A module variable with such a call"). **Proposal:** P5 follows it. The two sentences
   are:
   - The constant's sentence, from P5:
     `"1. / 0." is evaluated when the shader runs, and a module constant has no such time. A module constant with this form is not supported yet. The form compiles inside a function.`
   - The variable's sentence:
     `"1. / 0." is evaluated when the shader runs, and a module variable has no such time. A module variable with this form is not supported yet. The form compiles inside a function.`
   - The quoted source text is the text of the initializer's refused operation.
7. **New work.** **Proposal:** the change names the refusal of a module variable that needs a
   run-time value as new work of this change (A1.5).
8. **The first stop condition.** **Proposal:** restate it. It was met (A1.1). The implementation of
   the in-function forms of A1.6 goes on in a draft pull request. The module-scope rows,
   `compound-assign.ts` and `module-vars.ts` wait until this amendment is merged.

9. **Open items that A1 answers.** **Proposal:** two bullets of "Open items" close. The bullet on
   the case of Rule 7.4 with no declared operand is answered by A1.1. The bullet on the fold of
   `3e38 * 10.` is answered by A1.4 for a function. `O1` was not measured in A1.

**Status of A1.** Decided on 2026-12-03 (the record at the head of A1.7). The work that A1.7 names is not started.

### Amendment A2. The delivered configuration of pull request #1964 and its deviations (2026-12-03)

**Status of this amendment.** The orchestrating session drafted it on 2026-12-03 (UTC), after the merge of pull request #1964. That session is a Claude Code agent session. This line is attribution, not approval. The status of the proposal stays `accepted`: two deviations are open (A2.3). Decisions 1 to 10 and Amendment A1 are not changed. Where A2 differs from the tables above, A2 holds.

**A2.1 Delivered configuration (fact).** Pull request #1964, head `19d86922`, merged to `main` at `88f1566b` on 2026-12-03. The owner's word for the merge: "머지승인" (2026-12-03). The four required checks were green on that head. `origin/main` `7aff3398` was already merged into the head. On that tree, 2026-12-03: the policy tests and the 17 test files that the pull request changes (24 files, 789 tests) passed; `bunx tsc --noEmit -p tsconfig.json` gave no error; `bun scripts/bundle-boundary.ts` passed with `typeshade/runtime` 181937, `typeshade/emit` 126357 and `typeshade/fuse` 125499 bytes, each equal to its budget; `python3 scripts/doorstop-check.py -C -e -F` printed no warning. The body of pull request #1964 holds the before and after of each form and the other checks. Not run: a device value, `scripts/gpu-differential.ts`, the search of the downstream repositories.

**A2.2 Deviations made part of the approved text.** The letters are those of the body of pull request #1964. The owner saw each one before the merge.

- D-a. A1.4 inferred that P3 needs no change of a fold in a function. That inference was wrong: `3e38 * 10. + uv.x` folded to the literal `3e+39`, which Tint refuses. `src/compiler/ts/lit-fold-float.ts` keeps an f32 operation past the range as an operation.
- D-c and D-i. A quotient or a compound division whose left operand is an integer by a bit operator and has no declared type (`(1|2) / 0`; `let a = 1|2; a /= 0`) is refused with the existing sentence "… does not say which division it is …". A1.7 item 1 does not name the form. It is the question of issue #1965, which stays open.
- D-d. `const K: i32 = 7 / 0` and `7 % 0` at module scope get the existing sentence `Module const "K" is declared i32 but its value is f32.`, which A1.1 measured. A1.7 item 1 said the sentence of the neighbour `7 / 2` ("3.5 is not an integer"). The delivered sentence holds.
- D-e. A module variable with a kindless initializer (`let V: i32 = 7 / 0`, `7 % 0`, `clamp(5, 2, 1)`) is refused with `TS8033: "V" is declared i32 but its initializer is f32.`, the code and the sentence of its neighbour `let V: i32 = 7 / 2`. The P5 table said the outcome of the module constant.
- D-f. `let V: u32 = u32(3) >> 32` emits `var<private> V: u32 = (3u >> 0u);`. The value is 3. The P5 table said one literal.
- D-g. `f32(1 << 40)` emits `256.0`, and `f32(u32(uv.x) << 32)` emits `f32(u32(uv.x))` at `O2`. The values are those of the tables.
- D-h. At module scope, a float vector divided by a vector with a zero component, an `f64` constant divided by a proven zero, `const K: f32 = 7 / 0` and `1. / Z` with `const Z: f32 = 0.` get the "not supported yet" sentence of A1. No row named them. An integer vector divided by a vector with a zero component was not measured.
- D-k. The "Enforced by" lines of Rules 5.4, 7.4 and 11.27 name fewer test files than "The tests" lists, because `bun run reqs:sync` needs a `Verifies: Rule N.M` tag in each file that a rule names.
- D-m. A sub-agent read the Doorstop items before `doorstop review`. No person read them.

**A2.3 Deviations that stay open.** Each one is closed by an implementing pull request with `Change: 0168`. They need no new decision: the approved text holds.

- D-b (closed by pull request #1988, 2026-12-03). `1 << ((1<<30)*4)` in a function is refused with "The value has to fit: 4294967296 is outside u32, which holds 0 to 4294967295 (§13)." Rule 7.4 says that an amount outside 0 to 31 is taken modulo 32. Next action: the front end folds an amount past u32 too.
- D-j (closed by pull request #1988, 2026-12-03; the form compiled on `0340ade`). `const lo = vec2(1., 0.); const hi = vec2(0.5, 1.); clamp(uv, lo, hi)` emits a run-time `clamp` at every level, because `crossedClampBounds` does not read a local vector constant. P1 says `min(max(…))`. Whether the form compiled before pull request #1964 was not measured. Next action: measure it on `0340ade`, then widen the proof.

**A2.4 The surface widens (D-l).** Three sentences outside §22 and §52 are no longer true, and pull request #1964 did not edit them, because the proposal declared §22 and §52 only. This amendment adds §12 and §14 to `surface`. A pull request with `Change: 0168` then corrects: §12, "arithmetic over those with a divisor that is not zero" (a typed integer divisor that is zero now folds, and a float one is "not supported yet"); §12, the `f64` paragraph, "Division by zero … retain their refusals"; §14, the compound assignments, "a negative shift amount is refused". The same pull request corrects the module-constant sentence that says "with a non-zero divisor" only if the sentence is false for a form that compiles; that is not measured yet.

**A2.5 What closes the change.** `status: implemented` is set when D-b and D-j are closed and the text of A2.4 is corrected.

**Later revision, 2026-12-24** (change 0216, Rule 5.6). An operation or a builtin over written numbers
alone has TypeScript's value. Where that value is finite, the compiler writes it, also outside the domain
of the WGSL builtin: `(-2.) ** 2.` is 4. The run-time form of this change stays for an operand of type
`f32` and for a value that is not finite. Disposition: closed.

## Open items and out of scope

Open, each with its reason and its next action:

- Amendment A1 (the pre-implementation check, 2026-12-03): the owner decided its nine proposals
  on 2026-12-03 (A1.7). The first stop condition was met (A1.1). Next action: the implementation
  does the module-scope rows, `compound-assign.ts` and `module-vars.ts` after this amendment merges.
- Whether a kindless quotient or a kindless clamp compiles in an i32 position
  (`const K: i32 = 7 / 2`) is outside this change (A1.7, item 1). Issue #1965 holds it as open
  work for the three rows of that item.
- The literal `1e400` passes the front end, `compile()` fails with `TS8015` (`SD0017`), and the
  editor says nothing (M6). Closed: issue #1950, fixed by pull request #1996 (merge commit
  `2f828dae`). Both halves now refuse the literal with the sentence of a literal past the f32 range.
- `1. % 0.` through a helper is NaN on WGSL and the oracle and 1 on GLSL (M4). It exists today.
  The trace is done: SwiftShader takes a multiplication by a known zero as 0 (inference, not
  separated from ANGLE; no hardware GPU). Question 6 (option 1) lets the form compile, with this difference
  as a recorded cost. Next action: an issue holds the GLSL value as open work, and option 3 of
  question 6 is its fix as a change of its own.
- The oracle does not round an f32 result (`3e+39` against Infinity, M5), as in 0156.
- The case of Rule 7.4 where no operand has a declared type (`const K: i32 = 7 / 0`) was not
  measured (P2a, M12). Next action: the first measurement of the implementation.
- The claim that the pass binds or rewrites the direct form at `O0` and `O1` is an inference. The
  stubbed measurement (M11) supports it. It is unverified for the finished direct form. Next
  action: the first measurement of the implementation, with the finished front end.
- The front end folds `3e38 * 10.` to a literal (M12). Next action: the implementation locates
  the fold and keeps the operation (P3).
- A negative shift amount needs a front-end fold (M9, P2b). Next action: the implementation
  makes the fold and measures it in both halves.
- Not measured: GLSL at `O0` and `O1` for the direct forms; compute entries; a hardware GPU; the
  three bundle sizes again (M8); the F6 bundle cost; Tint and ANGLE on any F6 candidate.
- The two downstream repositories of `downstream` were searched on 2026-12-03 (below). Their text is not changed yet. Next action: each repository corrects the lines when it pins a compiler that carries 0168.
- The second independent review of the revised text has not run. The owner decided on
  2026-12-03 before it ran, against the order that `changes/README.md` gives. This deviation is
  open. Next action: the orchestrating session shows it to the owner.
- Pull request #1961, which changes `docs/owner-decisions.md` only to record the narrow reading
  of OD-5, is not merged at this revision. Next action: the orchestrating session merges it.
- The separate proposal for F6 with design E is not drafted. Next action: the orchestrating
  session drafts it (question 10).

Out of scope: a module constant or a module variable that needs a run-time value (F6, a separate
proposal); a warning (decided on 2026-12-03: no warning, question 9); a lint outside the compiler; rounding of the oracle's result to
f32; `1e400`.

## What it owes downstream

The first sessions had access to `typeshade/typeshade` only. A later session searched two
repositories on 2026-12-03, on shallow clones, and changed nothing there. The search was for text
that says that a crossed clamp, a division by a constant zero, a shift amount past 31 or a
constant operation past the range of f32 is refused. The bullets below this list are the earlier
estimate. `radiance`, `typenn`, `typecv` and `typeaudio` were not searched. A path below is a
path of the downstream repository, not of this one.

- `typeshade/vscode-typeshade` at `db3f4171`:
  - plugins/typeshade/skills/typeshade/references/language.md, lines 638 to 639: "A constant
    shift of 32 or more, a constant zero divisor and a constant index out of range are compile
    errors."
  - plugins/typeshade/skills/typeshade/references/diagnostics.md, line 21: the `TS8003` row
    lists "a constant division by zero".
- `typeshade/typeshade.github.io` at `bca21345`:
  - src/i18n/en.ts, line 742, and src/i18n/ko.ts, line 772: the description of `TS8003` lists
    "a shift amount past 31, a divisor of 0, clamp bounds that cross, an f32 past its range".
  - Related, and not a claim of a refusal: src/i18n/function-lessons-en.ts, line 249, and
    src/i18n/function-lessons-ko.ts, line 236, say that a zero divisor of `mod` is invalid.

- `vscode-typeshade`: the skill and the docs text that say that one of these forms is refused
  follow the new text (**inference**, not searched). `compiler-changes.md` records 0168.
- `typeshade.github.io`: a page that shows one of these `TS8003` sentences as a refusal, or that
  quotes surface §22 or the f32 bullet of surface §52, follows the new text.
  `compiler-changes.md` records 0168. Not searched.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is expected, since no name, code, export or
  example changes (**inference**, not searched). A program of one of them that was refused for
  these forms compiles after the change.
- The pin that carries 0168 records the id in `compiler-changes.md` of each repository that pins
  the compiler (`scripts/downstream-impact.ts`). Actual downstream changes stay pending until
  the compiler work is implemented.
