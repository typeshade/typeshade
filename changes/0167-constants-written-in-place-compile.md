---
id: '0167'
title: A crossed clamp, a division by zero, a shift amount past 31 and a constant past the range of f32 compile where the author writes the constants, as they do through a function
status: draft
rules:
  - '7.4'
  - '11.27'
  - '12.6'
surface:
  - 22
  - 52
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: vscode-typeshade
    what: The skill's and the docs' text that says a crossed clamp, a division by a constant zero, a shift amount past 31 or a constant operation past the range of f32 is refused follows the new text. The repository was not searched (see What it owes downstream). compiler-changes.md records 0167
  - repo: typeshade.github.io
    what: A page that shows the TS8003 sentence of one of these forms as a refusal, or that quotes surface §22 or the bullet of surface §52 on the f32 range, follows the new text. The repository was not searched (see What it owes downstream). compiler-changes.md records 0167
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0167, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Date and attribution          | 2026-12-03, UTC (the drafting date). A Claude Code agent drafted it from measurements that the orchestrating session made and checked on the same day. The orchestrating session chose the design that this text records as proposals. This row is attribution, not approval.                                                                                                                                                                                                                                           |
| Applicability / Effectivity   | `src/compiler/ts/loop-bound/const-proofs.ts`, `src/compiler/ts/lower/expression.ts`, `src/compiler/ts/lower/expression/operand-reads.ts`, `src/compiler/ts/lower/expression-call.ts`, `src/compiler/ts/lower/statement/bitwise-assign.ts`, `src/compiler/ts/lower/const-call.ts`, `src/compiler/ts/module-names.ts`, the tests that pin these refusals, `docs/language-design.md` (Rules 7.4, 11.27, 12.6), `docs/use-typeshade-surface.md` §22 and §52. Targets: WGSL and GLSL ES 3.00. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `7cd87cccecd19ae8628e0c87e5157b0170479590`. The measurements are of commit `7cd87ccc`.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Review and revision authority | The pull request is #1948. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                                                                                                                                                                                                      |

Each statement below is labelled where the difference matters: **Fact** (measured, with its
configuration), **Inference**, **Proposal**, **Decision** or **Question**. This proposal records
no decision of the owner. Every question is open.

**Measurement configuration (all facts below).** Date 2026-12-03. Commit `7cd87ccc`. Bun 1.4.4.
Chromium 158.0.8127.36 with the launch arguments of `scripts/gate-browser.ts`: SwiftShader for
WebGPU and for ANGLE, no hardware GPU, no D3D or Metal backend of Dawn. WGSL was judged by Tint
(`createShaderModule`), GLSL ES 3.00 by ANGLE. Values were read from a compute pipeline's storage
buffer (WGSL, column W) and from an `RGBA32F` framebuffer (GLSL, column G). The CPU oracle is
`compile().eval`. "JS" is the value that JavaScript gives the same expression.

## What changes

### The subject (fact)

Change 0156 made a constant call outside a builtin's domain compile, written in the call or
passed through a function. It left four groups of forms refused where the author writes the
constants, and kept the function form compiling. Its decisions D9 and D10 (the owner's decisions
about 0156's scope, relayed by the orchestrating session) deferred them. They are the follow-ups
F3 to F7 of 0156's "Open items". This proposal is the follow-up that those decisions name.

The groups: F4 is a `clamp` with crossed constant bounds (P1, question 1). F5 is a division or
remainder by a constant zero and a shift amount past 31 (P2, P5, question 2). F7 is a constant
operation past the range of f32 and the literal `1e40` (P3, P4, questions 3 and 4). F3 asks
whether a warning takes the place of a refusal that goes (question 5). F6 is a module constant or
a module variable that needs a run-time value (the section "Follow-up F6", question 6).

One record carries one change. F6 changes where a declaration lives, so a separate proposal
carries it. This proposal compares the F6 designs only, and the owner decides whether that
proposal is drafted (question 6).

### What the front end does today (fact)

Each form was written in three placements: (a) in a function body, the entry; (b) through a helper
function `h`, so that the constants reach the operation as arguments; (c) as a module constant,
where the form reads no run-time value. "compiles" means that both halves accept the program and
that Tint accepts the WGSL at `O0`, `O1` and `O2`. "not measured" means that no such cell was
built. `S1` to `S13` are the sentences below the table.

| Form                            | (a) written in the entry | (b) through a helper | (c) module constant |
| ------------------------------- | ------------------------ | -------------------- | ------------------- |
| `clamp(uv.x, 2., 1.)` (F4)      | `TS8003` S1              | compiles             | not measured        |
| `clamp(0.5, 2., 1.)` (F4)       | `TS8003` S2              | compiles             | `TS8003` S2         |
| `clamp(i32(uv.x), 2, 1)` (F4)   | `TS8003` S3              | compiles             | not measured        |
| `const K: i32 = clamp(5, 2, 1)` | `TS8003` S4              | compiles             | `TS8003` S4         |
| `1. / 0.` (F5)                  | `TS8003` S5              | compiles             | `TS8003` S5         |
| `1. % 0.` (F5)                  | `TS8003` S5              | compiles             | `TS8003` S5         |
| `uv.x / 0.` (F5)                | `TS8003` S5              | compiles             | not measured        |
| `i32(uv.x) / 0` (F5)            | `TS8003` S6              | compiles             | `TS8003` S6         |
| `i32(uv.x) % 0` (F5)            | `TS8003` S6              | compiles             | `TS8003` S6         |
| `u32(uv.x) << 32` (F5)          | `TS8003` S7              | compiles             | `TS8003` S7         |
| `u32(uv.x) >> 32` (F5)          | `TS8003` S7              | compiles             | `TS8003` S7         |
| `1 << 40` (F5)                  | `TS8003` S8              | compiles             | `TS8003` S8         |
| `x <<= 32` (F5)                 | `TS8003` S7              | compiles             | not measured        |
| `x /= 0` (F5)                   | `TS8003` S6              | compiles             | not measured        |
| `exp(100.)` (F7)                | `TS8003` S9              | compiles             | `TS8003` S9         |
| `10. ** 40.` (F7)               | `TS8003` S10             | compiles             | `TS8003` S10        |
| `3e38 * 10.` (F7)               | `TS8003` S11             | compiles             | `TS8003` S11        |
| `3e38 + 3e38` (F7)              | `TS8003` S12             | compiles             | `TS8003` S12        |
| the literal `1e40` (F7)         | `TS8003` S13             | `TS8003` S13         | `TS8003` S13        |
| the literal `-1e40` (F7)        | `TS8003` S13             | `TS8003` S13         | `TS8003` S13        |

The editor gave the same text as `compile()` in every cell above.

The sentences. S2 is S1 with `min(max(0.5, 2.), 1.)`. S3 is S1 for integers (`bound 2`, `bound 1`) with
`min(max(i32(uv.x), 2), 1)`. S4 is S3 with `min(max(5, 2), 1)`. S8 is S7 with `got 40`. S10, S11 and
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

The direct forms are refused, so no emit of them exists. "Tint" and "ANGLE" are measured on
hand-written text of the direct form. "Emitted", "oracle" and "device" are measured on the helper
form (b), at the inputs the cell names.

| Form                            | Emitted WGSL of the helper form (the level at which the pass binds) | Tint, hand-written direct form                                                      | ANGLE, hand-written direct form                                     | Oracle (helper form)     | Device W / G (helper form)         | JS                     |
| ------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------ | ---------------------------------- | ---------------------- |
| `clamp(uv.x, 2., 1.)`           | `min(max(uv.x, 2.0), 1.0)` (none)                                   | refuses: `clamp called with 'low' (2.0) greater than 'high' (1.0)`                  | accepts, 1                                                          | 1; 1; 1 at x 0.5, 1.5, 3 | 1 / 1 at each of the three x       | 1, 1, 1                |
| `clamp(0.5, 2., 1.)`            | `1.0` (none)                                                        | refuses, as above                                                                   | accepts, 0, warning `operation result is undefined`                 | 1                        | 1 / 1                              | 1                      |
| `clamp(i32(uv.x), 2, 1)`        | `f32(min(max(i32(uv.x), 2), 1))` (none)                             | refuses: `clamp called with 'low' (2) greater than 'high' (1)`                      | accepts, 1                                                          | 1                        | 1 / 1 at x 3                       | 1                      |
| `const K: i32 = clamp(5, 2, 1)` | `1.0` (none)                                                        | refuses, as the row above                                                           | accepts, 0, warning as above                                        | 1                        | 1 / 1                              | 1                      |
| `1. / 0.`                       | `let _c1 = 1.0;` and `(_c1 / 0.0)` (`O2`)                           | refuses: `'1.0 / 0.0' cannot be represented as 'abstract-float'`                    | accepts, Infinity, warning `Divide by zero during constant folding` | Infinity                 | Infinity / Infinity                | Infinity               |
| `1. % 0.`                       | `let _c1 = 1.0;` and `(_c1 % 0.0)` (`O2`)                           | refuses: `'1.0 % 0.0' cannot be represented as 'abstract-float'`                    | not applicable                                                      | NaN                      | NaN / **1**                        | NaN                    |
| `uv.x / 0.`                     | `(uv.x / 0.0)` (none)                                               | accepts                                                                             | accepts, Infinity                                                   | Infinity                 | Infinity / Infinity                | Infinity               |
| `i32(uv.x) / 0`                 | `f32(i32(uv.x))` (none)                                             | refuses: `integer division by zero is invalid`                                      | accepts, 0                                                          | 7                        | 7 / 7 at x 7                       | Infinity               |
| `i32(uv.x) % 0`                 | `f32(0)` (none)                                                     | refuses, as above                                                                   | accepts, 0                                                          | 0                        | 0 / 0 at x 7                       | NaN                    |
| `u32(uv.x) << 32`               | `f32((u32(uv.x) << 0u))` (none)                                     | refuses: `shift left value must be less than the bit width of the lhs, which is 32` | accepts, 0                                                          | 3                        | 3 / 3 at x 3                       | 3                      |
| `u32(uv.x) >> 32`               | `f32((u32(uv.x) >> 0u))` (none)                                     | refuses: the same with `shift right`                                                | accepts, 0                                                          | 3                        | 3 / 3 at x 3                       | 3                      |
| `1 << 40`                       | `f32((1 << 8u))` (none)                                             | refuses, as for `<< 32`                                                             | accepts, 0, warning `Undefined shift`                               | 256                      | 256 / 256                          | 256                    |
| `x <<= 32`                      | `_i0_x <<= 0u;` (none)                                              | refuses, as for `<< 32`                                                             | accepts, 0                                                          | 3                        | 3 / 3 at x 3                       | 3                      |
| `x /= 0`                        | `_i0_x /= 1;` (none)                                                | refuses: `integer division by zero is invalid`                                      | accepts, 0                                                          | 7                        | 7 / 7 at x 7                       | Infinity               |
| `exp(100.)`                     | `let _c1 = 100.0;` and `exp(_c1)` (`O2`)                            | refuses: `value 2.688e+43 cannot be represented as 'f32'`                           | accepts, Infinity                                                   | 2.6881171418161356e+43   | Infinity / Infinity                | 2.6881171418161356e+43 |
| `10. ** 40.`                    | `let _c1 = 40.0;` and `pow(10.0, _c1)` (`O2`)                       | refuses: `value 1e+40 cannot be represented as 'f32'`                               | accepts, Infinity                                                   | 1e+40                    | Infinity / Infinity                | 1e+40                  |
| `3e38 * 10.`                    | `let _c1 = 3e+38;` and `(_c1 * 10.0)` (`O2`)                        | refuses: `value 3e+39 cannot be represented as 'f32'`                               | accepts, Infinity, warning `overflowed to infinity`                 | 3e+39                    | Infinity / Infinity                | 3e+39                  |
| `3e38 + 3e38`                   | `let _c1 = 3e+38;` and `(_c1 + 3e+38)` (`O2`)                       | refuses: `value 6e+38 cannot be represented as 'f32'`                               | accepts, Infinity, warning `overflowed to infinity`                 | 6e+38                    | Infinity / Infinity                | 6e+38                  |
| the literal `1e40`              | none: refused in every placement                                    | refuses: `value 1e+40 cannot be represented as 'f32'`                               | accepts, Infinity, warning `Float overflow`                         | not applicable           | no WGSL / Infinity (hand-written)  | 1e+40                  |
| the literal `-1e40`             | none: refused in every placement                                    | refuses: `value -1e+40 cannot be represented as 'f32'`                              | accepts, -Infinity, warning `Float overflow`                        | not applicable           | no WGSL / -Infinity (hand-written) | -1e+40                 |

### Facts that the design rests on

- **M1.** `settleConstExprs` (`src/core/passes/const-expr.ts`) already rewrites four of the forms
  when they reach it as constants: an integer `/ 0` to the numerator (`settleRight`), an integer
  `% 0` to 0, a shift amount of 32 or more to `amount & 31`, and a crossed `clamp` to
  `min(max(x, low), high)` (`settleClamp`). It binds a float `/ 0.` and an f32 overflow to a `let`
  (`checkedOperand`, `src/core/passes/const-bind.ts`). The oracle, WGSL and GLSL agree on the
  rewritten integer values and on the clamp value (rows 1 to 14 of the second table).
- **M2.** A hand-written run-time GLSL form gives 0 for an integer `/ 0` and for a shift by 32 on
  SwiftShader, where WGSL gives `x` and the amount modulo 32 (`i32(uv.x) / 0`: W 7, G 0;
  `u32(uv.x) << 32`: W 3, G 0). The rewrite of M1 makes the targets agree.
- **M3.** `uv.x / 0.` is refused by the front end though Tint and ANGLE both accept it and give
  Infinity. The refusal does not stand for a Tint error (Rule 13.3).
- **M4.** `1. % 0.` through a helper is NaN on WGSL and on the oracle, and 1 on GLSL (the GLSL
  text is `(_c1 - 0.0 * trunc(_c1 / 0.0))`). The difference exists today. It was not traced.
- **M5.** The overflow forms give Infinity on both devices. The oracle gives the unrounded f64
  value (`3e+39`). 0156 lists "Rounding of the oracle's result to f32" as out of scope.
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

### Proposal: the behaviour after the change

The behaviours below are **Proposals**. Each depends on the question that it names.

- P1 (F4, question 1). `clamp(e, low, high)` with constant bounds that cross compiles, written
  in a function. Its value is `min(max(e, low), high)` on every target and on the oracle. That is
  the value of the helper form today: 1, 1, 1 at x = 0.5, 1.5, 3 with low 2 and high 1.
- P2 (F5, question 2). A division or remainder by a constant zero, and a shift amount outside 0
  to 31, compile, written in a function and in a compound assignment. The value is the value of
  the same operation with a run-time operand (Rule 7.4's rationale, Rule 11.12):
  - integer `x / 0` is `x`, and `x % 0` is 0, where an operand has a declared integer type;
  - the amount is taken modulo 32 (also JavaScript's value: `1 << 40` is 256);
  - a float `/ 0.` and `% 0.` are evaluated when the shader runs.
  - **Not measured, and the first measurement of the implementation:** the case of Rule 7.4 where
    no operand has a declared type and a position that states an integer type reads the quotient.
    The owner's decision of 2026-11-17 (Amendment A8 of change 0134) gives TypeScript's value 0
    there. The implementation measures what a constant divisor does in that case, and stops and
    reports if the value differs from 0.
- P3 (F7, operations, question 3). `exp(100.)`, `10. ** 40.`, `3e38 * 10.` and `3e38 + 3e38`
  compile, written in a function, and are evaluated when the shader runs. They are Infinity on
  the measured devices, as the helper forms are today.
- P4 (F7, the literal, question 4). A decimal literal whose value is finite and past the range of
  f32 (`1e40`) stays refused. It is refused in every placement, so it is outside the subject: no
  operation exists to evaluate at run time. This proposal does not decide it. It is question 4.
- P5 (module scope, in this change). An integer module constant whose initializer is one of the
  F5 integer forms or a crossed clamp of constants has a value that the compiler knows, so the
  front end folds it to that value. `const K: i32 = 1 << 40` is 256. `const K: i32 = clamp(5, 2, 1)`
  is 1. An integer division by zero is folded the same way where an operand has a declared
  integer type. A module constant or a module variable that needs a run-time value stays
  refused until F6: `const K: f32 = 1. / 0.`, `const K: f32 = exp(100.)`. Its sentence takes the
  form of 0156's P8 (OD-9: "The compiler does not implement it yet, and the diagnostic says
  so"). The wording is the implementation's, within Rule 12.1:
  `"1. / 0." is evaluated when the shader runs, and a module constant has no such time. A module constant with this form is not supported yet. The form compiles inside a function.`
- P6 (bundles). No code of `src/core/` changes for P1 to P3 (**inference** from the helper forms,
  to be confirmed by the implementation: M1 shows the pass already settles each form). The
  expected change of `typeshade/emit`, `typeshade/fuse` and `typeshade/runtime` is 0 bytes,
  against room of 0, 0 and 42 bytes (M8). If the implementation measures a rise, it stops, and
  the number goes to the owner. If the owner chooses that `1e40` compiles (question 4, option 2),
  a spelling of an infinity is new code in `src/core/backends/`, and the rise is not estimated
  here.

### Example before and after (OD-4)

Each source is written in a `@fragment` entry as `y = <form>`, or in the shown statement. "Before"
is a fact at the baseline, the sentence in full. "After" is a **Proposal**: the WGSL line is the
text of the helper form today (the pass sees the same IR; **inference**), and the implementation
measures the direct form at each level.

**F4, a crossed clamp (P1).** `return clamp(uv.x, 2., 1.);`

|             | Before (fact)                                                                                                                                                                                                                                                                | After (proposal)                                                    |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Both halves | `TS8003: Crossed clamp bounds: the low bound 2. is above the high bound 1. on every invocation. WGSL refuses the pair when both are constant, and GLSL ES 3.00 leaves the result undefined. Swap them, or write min(max(uv.x, 2.), 1.) for the answer a crossed pair gives.` | no diagnostic                                                       |
| WGSL        | none                                                                                                                                                                                                                                                                         | `return min(max(uv.x, 2.0), 1.0);`                                  |
| Value       | none                                                                                                                                                                                                                                                                         | 1 at x = 0.5, 1.5 and 3, on WGSL, on GLSL ES 3.00 and on the oracle |

**F5, a division by zero (P2).** `return f32(i32(uv.x) / 0);` and `return 1. / 0.;`

|             | Before (fact)                                                                                                                                                                | After (proposal)                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Both halves | `TS8003: Division by zero: "0" is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 leaves it undefined.` for the integer form, and the same with `"0."` for `1. / 0.` | no diagnostic                                                                                    |
| WGSL        | none                                                                                                                                                                         | `return f32(i32(uv.x));` and `let _c1 = 1.0;` then `return (_c1 / 0.0);`                         |
| Value       | none                                                                                                                                                                         | 7 at x = 7 on WGSL, GLSL ES 3.00 and the oracle (JavaScript: Infinity); Infinity on every target |

**F5, a shift amount (P2).** `return f32(u32(uv.x) << 32);`

|             | Before (fact)                                                                                         | After (proposal)                                            |
| ----------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Both halves | `TS8003: A shift amount must be between 0 and 31, got 32: a 32-bit integer has no bit to shift into.` | no diagnostic                                               |
| WGSL        | none                                                                                                  | `return f32((u32(uv.x) << 0u));`                            |
| Value       | none                                                                                                  | 3 at x = 3 on WGSL, GLSL ES 3.00, the oracle and JavaScript |

**F7, an operation past the range (P3).** `return 3e38 * 10.;`

|             | Before (fact)                                                                                                                    | After (proposal)                                                           |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Both halves | `TS8003: "3e38 * 10." is about 3e+39, outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.` | no diagnostic                                                              |
| WGSL        | none                                                                                                                             | `let _c1 = 3e+38;` then `return (_c1 * 10.0);`                             |
| Value       | none                                                                                                                             | Infinity on WGSL and GLSL ES 3.00; `3e+39` on the oracle and in JavaScript |

**F7, the literal (P4, question 4).** `return 1e40;`

|                       | Before (fact)                                                                                                | After, option 1 (stays refused)         | After, option 2 (compiles)                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Both halves           | `TS8003: 1e+40 is outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.` | the same sentence, now stated by a rule | no diagnostic                                                                                              |
| WGSL and GLSL ES 3.00 | none                                                                                                         | none                                    | an infinity; the spelling does not exist and is new code, not designed here                                |
| Value                 | none                                                                                                         | none                                    | Infinity on the measured devices (ANGLE: `Float overflow` warning); the oracle and JavaScript hold `1e+40` |

**F6, a module constant (follow-up, not this change).** `const K: f32 = 1. / 0.;`

|             | Before (fact)                                                                                                    | After this change (proposal, P5)                                                                                             | After the follow-up, design E (proposal)                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Both halves | `TS8003: Division by zero: "0." is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 leaves it undefined.` | `TS8003` with the P5 sentence: `A module constant with this form is not supported yet. The form compiles inside a function.` | no diagnostic                                                                             |
| WGSL        | none                                                                                                             | none                                                                                                                         | `let _k_K = (_c1 / 0.0);` at the top of each function that reads `K` (hand-written shape) |
| Value       | none                                                                                                             | none                                                                                                                         | Infinity (inference; not measured)                                                        |

### The text of Rule 7.4 (proposal, pending question 2)

Rule 7.4 reads today: "A shift amount the compiler can fold must be in 0 to 31; a divisor the
compiler can prove to be zero must be refused where the division is lowered." This is the
proposed new statement:

> **Rule 7.4.** A shift amount past 31 is taken modulo 32, and an integer division or remainder
> by zero has the value that WGSL gives a divisor that is zero at run time, whether the amount or
> the divisor is a constant or not: `x / 0` is `x` and `x % 0` is 0 where an operand has a
> declared integer type. A float division or remainder by a constant zero is evaluated when the
> shader runs.

The rationale changes in one place. These words go: "a program Tint refuses should not compile,
and a divisor that is certainly zero or an amount certainly past the width is most likely a
mistake". These words come in: the compiler gives the constant form the value of the run-time
form, so the form is not refused (OD-9, Rule 11.27). The sentences on a run-time amount, on a
run-time divisor and on the case of Amendment A8 stay as they are. `Derives from` gains
`changes/0167-constants-written-in-place-compile.md`. `Enforced by` loses the `TS8003` clause
and the module-constant clause, and gains `settleConstExprs` and the test files that P2 owes.
The present text names `src/compiler/ts/lower/statement.ts` and `src/compiler/ts/module-const.ts`.
The files that hold those checks at the baseline are `src/compiler/ts/lower/statement/bitwise-assign.ts`
and `src/compiler/ts/module-names.ts` (M7). The implementation corrects the paths.

### The other rule and surface text that changes (proposal)

- Rule 11.27: its statement needs no new sentence. Its rationale, `Derives from` and
  `Enforced by` gain this change.
- Rule 12.6: the `Enforced by` clause on "a `clamp` whose bounds cross (#373) and an `f32` value
  past the range (#374)" is rewritten. The crossed clamp goes. The f32 value stays for the
  literal only, if question 4 takes option 1.
- Surface §22: the three paragraphs on a shift amount, a divisor and a crossed `clamp` say that
  the form compiles and what its value is. The paragraph on the generated zero test stays.
- Surface §52: the bullet on a decimal literal past the f32 range keeps its first sentence
  (question 4, option 1) and loses its sentence on arithmetic over literals and constants. The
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

### Follow-up F6: the design a separate proposal would carry (not part of this change)

This section compares designs. It proposes no change. The owner decides in question 6 whether a
separate proposal is drafted. **All WGSL below is hand-written. Tint and ANGLE were not run on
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
`h(1., 0.)` with `h(a, b) = a / b` compiles, and `1. / 0.` does not. The first table shows 18
forms with this shape. The compiler and the language service give the same refusal, so the
difference is the language's, not a tool's. Each refusal reports an error that Tint reports when
it evaluates a constant expression at shader creation. M1 shows that the pass already gives four
of the forms their run-time value.

**Alternatives (proposal).** (1) The refusals go, and the forms take the value of their run-time
form (P1 to P3): the author writes what TypeScript accepts (OD-12). (2) The refusals stay, and
the difference stays with them. (3) A warning takes the place of a refusal that goes (question 5).

**Assumptions (inference).** The values of the second table hold at `O0` and `O1` for the direct
forms (M1: the pass runs after every tier). A hardware GPU gives the values of SwiftShader for the
rewritten integer forms, since the rewritten text has no undefined case. Neither was measured.

**Unresolved.** Questions 1 to 6, and the forms inside a module constant (P5, F6).

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`:

- OD-3. A validation that the compiler can satisfy by rewriting is the compiler's work. The
  rewrite exists for each form (M1) or follows from the helper form.
- OD-9. A form is refused only when the compiler does not implement it yet or no compilation can
  give it its meaning. P1 to P3 give each form a meaning. P5's sentence is the "not supported
  yet" diagnostic OD-9 asks for.
- OD-12. A form that TypeScript accepts is not refused for the compiler's convenience. A refusal
  stands only when a rule refuses it for the program's meaning on the GPU, and it cites the rule.
  TypeScript accepts `1 / 0`, `1 << 40` and `3e38 * 10`. TypeScript's value for `clamp` with
  crossed bounds does not exist, since TypeScript has no `clamp`; `Math.min(Math.max(x, 2), 1)`
  is 1.
- OD-4. The example before and after, and the options with their costs, are in this text.
- OD-6. Nothing is released, so no warning release is owed for a refusal that goes.

Question 4 also names OD-7 (a number's type is inferred from its uses) and OD-5's sentence "A
program never runs with a meaning JavaScript would not give it", as 0156's question 5 does.
Decisions D9 and D10 of 0156 deferred these questions. They are decisions about 0156's scope,
relayed by the orchestrating session. They are not decisions about the questions of this
proposal, and this proposal does not read them as such.

The proposal reverses no entry. It was checked against OD-1 to OD-12.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no rule, no diagnostic code and no
surface form. It removes refusals. The text of Rule 7.4 changes, and Rule 11.27 and Rule 12.6 are
edited, so a rule changes (a criterion of `changes/README.md`), but no rule is added. The
compiler does all of the work. The author writes nothing new.

## What it touches

- Rule 7.4 (`rules`): the statement and the rationale change (proposed text above).
- Rule 11.27 (`rules`): `Derives from`, the rationale and `Enforced by` gain this change.
- Rule 12.6 (`rules`): the `Enforced by` clause on the crossed clamp and the f32 range is
  rewritten. The text of the rule is not edited.
- Surface §22 (`surface`): the three paragraphs on a shift amount, a divisor and a crossed
  `clamp`. Surface §52 (`surface`): the f32 bullet and one sentence of the bullet on a constant
  call outside its domain.
- No export, code, example or name changes. `TS8003` stays a code.
- The implementation also touches `AGENTS.md` and `src/AGENTS.md` where they say that the front
  end refuses these forms; `reqs/rules/RULE-0704.md` and `reqs/rules/RULE-1206.md` (then
  `bun run reqs:sync`, `python scripts/doorstop-check.py -C` and a `doorstop review` after a
  person reads them); `CHANGELOG.md`; and the front end (M7), where the checks of the five groups
  go or narrow and the module constant branch keeps P5.
- If question 4 takes option 1, Rule 5.4 gains one sentence and `rules` gains `'5.4'` by an
  amendment to this proposal, in its own commit.
- Evidence the implementation owes: the tests above; the const legs of the compile gate;
  `bun scripts/bundle-boundary.ts` with the three numbers of M8 unchanged; `bun run bake:goldens`
  with no drift; `bun run docs:impact`, `bun run docs:refs` and `bun scripts/changes.ts`.

### Draft impact estimate

- Known: the front end removes or narrows five checks in six files (M7), and five test files
  change. Rule 7.4, Rule 11.27, Rule 12.6, surface §22 and surface §52 change in text.
- Estimate (basis: M1 and the helper forms of the second table): no change of `src/core/`, so no
  change of the three bundles. P6 states the stop condition.
- Estimate: no golden changes. Every example compiles today, so none holds a form that is
  refused today (**inference**). A grep of `examples/` for these spellings is not conclusive and
  was not used as evidence. `bun run bake:goldens` is the check, and it was not run.
- Not measured: GLSL at `O0` and `O1` for the direct forms; compute entries; a hardware GPU.
  Unknown: the duration of the work and its cost.
- To resolve before acceptance: questions 1 to 6, and the independent review.

### Independent review record

The review has not run at this revision. The proposal is not ready for the owner's decision until
it has. The orchestrating session will run it and add the record here: the reviewer, the date,
the revision reviewed, each finding and the answer to it.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision on each question,
with its date; the review or merge record of the pull request that merges the proposal as
`accepted`; and the approved scope, milestones and responsibilities.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted revision and the implementing
commits; functional verification (the tests of both halves, the value on both CPU engines, the
const legs of the compile gate with both instruments, `bun scripts/bundle-boundary.ts`,
`bun run bake:goldens`), each with its command, date, commit, tool versions and result; the
document audit (`bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts` and the
`reqs/` check), kept apart; and each deviation with its disposition.

### The questions for the owner

Each item gives its action, its reason, its risk and whether it can be undone. The
recommendation of each item is first and is a **proposal** of the drafting session. It is not a
decision. No question is decided. Each was checked against the entries OD-1 to OD-12. Where two
principles point different ways, `CLAUDE.md` ("The language design rules are normative") asks that
the agent does not choose, names both, shows one example under each and asks. Questions 1, 2 and
4 are of that kind.

1. **F4. Decide whether a crossed clamp of constant bounds compiles.**
   - Recommended: the refusal goes, and the form has the value `min(max(x, low), high)` (P1).
   - Principle for compiling: OD-9 (the compiler can give the form its meaning), OD-12, OD-3. The
     helper form compiles today (first table, rows 1 to 4, column (b)).
   - Principle against: Rule 12.6's `Enforced by` (#373) refuses it at the front end, and a crossed
     pair is most likely an author's mistake.
   - Example, `return clamp(uv.x, 2., 1.);`. Under the refusal it is `TS8003` S1, while the same
     call through a helper gives 1 on every target. Under compiling both give 1.
   - Risk: a mistake compiles with no word. Undo: possible, since nothing is released (OD-6).
   - Rests on: OD-3, OD-9, OD-12, OD-6. Neither option reverses an entry.
2. **F5. Decide whether a division by a constant zero and a shift amount past 31 compile.**
   - A rule and an owner decision point different ways. Rule 7.4 says "must be refused where the
     division is lowered", and its rationale says "most likely a mistake". OD-9 and OD-12 say
     that TypeScript accepts `1 / 0` and `1 << 40`, and that a refusal stands only for the
     program's meaning on the GPU. The rationale of Rule 7.4 is not about meaning: WGSL gives
     each run-time form a value (M1, M2).
   - Reading A: Rule 7.4 refuses for the program's meaning (a divisor that is certainly zero), so
     OD-12 lets it stand. Reading B: its stated reason is Tint and a likely mistake, so OD-12
     does not let it stand. The agent does not choose between them. The owner does.
   - Example, `u32(uv.x) << 32`, `1. / 0.` and `h(1., 0.)`. Under Rule 7.4 as it is, the first
     is `TS8003` S7, the second is `TS8003` S5, and `h(1., 0.)` compiles to Infinity. Under
     OD-9 and OD-12 all three compile, and `u32(uv.x) << 32` is `u32(uv.x)`, 3 at x = 3.
   - Recommended first: Rule 7.4 changes and the forms compile (P2), since `CLAUDE.md` says that
     an entry holds over another document and that the other document is the one to fix.
   - Risk: a mistake compiles with no word. Integer `7 / 0` has the value 7 on the GPU where
     JavaScript gives Infinity. That is true today of every run-time divisor. `1. % 0.` is NaN
     on WGSL and 1 on GLSL (M4), an existing difference that this change widens to the direct
     form. The A8 case is not measured (P2).
   - Also note: the refusal of `uv.x / 0.` is measured as an over-refusal. Tint and ANGLE accept
     it (M3, Rule 13.3). Under the refusal it stays an over-refusal.
   - Undo: possible (OD-6). Rests on: OD-3, OD-9, OD-12, OD-6.
3. **F7. Decide whether the operations past the range of f32 compile.**
   - Recommended: they compile and are evaluated when the shader runs (P3).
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
   - Risk: the same difference exists today through a helper and for a run-time operand. Undo:
     possible (OD-6). Rests on: OD-3, OD-9, OD-12, OD-5, OD-6.
4. **F7, the literal. Decide whether `1e40` compiles.**
   - Option 1, recommended: it stays refused (P4).
     - Reason: it is refused the same in every placement. The author names a value that f32 does
       not hold, so no compilation gives it that meaning (OD-9's second reason).
     - OD-12 asks that a refusal cite a rule. No numbered rule states this refusal today. Only
       Rule 12.6's `Enforced by` names it. The proposal therefore adds one sentence to Rule 5.4
       ("A literal must fit the type it takes"): a float literal whose value is finite and past
       the range of f32 is refused as written. Rule 5.4's rationale ("an out-of-range literal has
       no value in the type") already covers it. This is a proposal of the drafting session after
       it read §5 of `docs/language-design.md`. The owner may name another rule.
     - Counter-argument, stated as it stands: under option 1, `3e38 * 10.` compiles to an
       infinity (question 3) while `1e40` is refused. Both name a number that f32 does not hold.
       The difference is that the operation has an f32 operand and a run-time value, and the
       literal has neither.
   - Option 2: it compiles to an infinity, as IEEE rounding gives and as ANGLE does. Cost: a value
     that JavaScript holds as finite becomes an infinity with no word; a spelling of an infinity
     is new code in `src/core/backends/` (M6); and the bundle rises above a ceiling (M8). The
     rise is not estimated.
   - Example, `return 1e40;`. Under option 1 it is `TS8003` S13. Under option 2 it is an infinity
     on the device and `1e+40` on the oracle.
   - Risk of 1: the same refusal in every placement stays, with one more sentence in Rule 5.4.
     Risk of 2: as the cost above. Undo of 1: possible. Undo of 2: possible before the
     implementation; afterwards it removes code.
   - Rests on: OD-9, OD-12, OD-7 and OD-5's sentence (as in 0156's question 5), OD-3. Neither
     option reverses an entry.
5. **F3. Decide whether a warning takes the place of a refusal that goes.**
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
6. **F6. Decide whether a separate proposal for a module constant and a module variable is
   drafted, with design E.**
   - Recommended: yes, with design E (A' for a module constant, B for a module variable, as a lift
     inside `settleConstExprs`; see the section "Follow-up F6").
   - Cost it will bring: about 0.8 to 1.1 kB (an estimate, not measured) in `src/core/`, against
     0 bytes of room on `typeshade/emit` and `typeshade/fuse`. A ceiling of
     `scripts/bundle-ceiling.json` must rise, or core bytes must be deleted. Both are the
     owner's decision. This question does not ask for either.
   - Until then, a module constant and a module variable that need a run-time value stay refused
     with the "not supported yet" sentence (P5).
   - Risk: the form stays refused at module scope while it compiles in a function, a difference
     that OD-12 calls a gap to close. The proposal records the gap as open work (OD-12). Undo:
     not applicable, since the question starts nothing.
   - Rests on: OD-3, OD-9, OD-12. It reverses no entry.

## Open items and out of scope

Open, each with its reason and its next action:

- The literal `1e400` passes the front end, `compile()` fails with `TS8015` (`SD0017`), and the
  editor says nothing (M6). Next action: an issue of its own, opened by the orchestrating session.
- `1. % 0.` through a helper is NaN on WGSL and the oracle and 1 on GLSL (M4). It exists today and
  was not traced. Next action: an issue, or the trace as the first measurement of P2.
- The oracle does not round an f32 result (`3e+39` against Infinity, M5), as in 0156.
- The case of Rule 7.4 where no operand has a declared type was not measured (P2). Next action:
  the first measurement of the implementation.
- Not measured: GLSL at `O0` and `O1` for the direct forms; compute entries; a hardware GPU; the
  three bundle sizes again (M8); the F6 bundle cost; Tint and ANGLE on any F6 candidate.
- Downstream repositories were not searched (below).
- The independent review is pending. The proposal is not ready for the owner's decision until it
  has run.

Out of scope: a module constant or a module variable that needs a run-time value (F6, a separate
proposal); a warning (question 5); a lint outside the compiler; rounding of the oracle's result to
f32; `1e400`.

## What it owes downstream

This session has access to `typeshade/typeshade` only. No downstream repository was searched. The
search is pending.

- `vscode-typeshade`: the skill and the docs text that say that one of these forms is refused
  follow the new text (**inference**, not searched). `compiler-changes.md` records 0167.
- `typeshade.github.io`: a page that shows one of these `TS8003` sentences as a refusal, or that
  quotes surface §22 or the f32 bullet of surface §52, follows the new text.
  `compiler-changes.md` records 0167. Not searched.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is expected, since no name, code, export or
  example changes (**inference**, not searched). A program of one of them that was refused for
  these forms compiles after the change.
- The pin that carries 0167 records the id in `compiler-changes.md` of each repository that pins
  the compiler (`scripts/downstream-impact.ts`). Actual downstream changes stay pending until
  the compiler work is implemented.
