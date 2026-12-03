---
id: '0156'
title: A constant outside a builtin's domain compiles, written in the call or passed through a helper, and no emitted function holds a constant expression that a target refuses
status: implemented
rules:
  - '11.27'
surface:
  - 38
  - 52
exports:
  - CODES
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: vscode-typeshade
    what: The skill's and the docs' text that says a constant call outside a builtin's domain is refused follows the new text. The repository was not searched (see What it owes downstream). compiler-changes.md records 0156
  - repo: typeshade.github.io
    what: A page that quotes the bullet of surface §52 on a constant call outside its domain (issue #613), or that shows its `TS8003` sentence as an example of a refusal, follows the new text. The repository was not searched (see What it owes downstream). compiler-changes.md records 0156
---

<!-- doc-refs: skip-file — the proposal names Rule 11.27, which its implementation adds -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0156, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Date and attribution          | 2026-12-02, UTC (the drafting date). A Claude Code agent (a single-task session) drafted it and made the measurements below on 2026-12-01 and 2026-12-02. The orchestrating session relayed the owner's decisions (below). This row is attribution, not approval.                                                                                                                                                                                                                                                                                                                                         |
| Applicability / Effectivity   | `src/core/passes/const-expr.ts` (`settleConstExprs`), `src/core/passes/opt/const-fold.ts`, the WGSL and the GLSL writers under `src/core/backends/`, `src/compiler/ts/loop-bound/const-proofs.ts` (`constCallOutsideDomain`), `src/compiler/ts/lower/const-call.ts` (`refuseConstCall`), `scripts/compile-gate.ts`, `scripts/mutant-arm-known.ts`, `scripts/gpu-differential.ts`, `src/core/cpu-runtime/builtin-tables.ts` (the oracle's `smoothstep`), `docs/language-design.md` (a new Rule 11.27), `docs/use-typeshade-surface.md` §52. Targets: WGSL and GLSL ES 3.00. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `64328857cd719ac8b5cffacb9cdf6dfb6a99b239`. The scope table was measured at `d82133f` on 2026-12-01 and again at the baseline on 2026-12-02, with the same result.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Review and revision authority | The pull request is #1845. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

Each statement below is labelled where the difference matters: **Fact** (measured, with its
configuration), **Inference**, **Proposal** or **Decision**.

**Measurement configuration (all facts below).** Google Chrome for Testing 158.0.8127.36 at
`/opt/pw-browsers/chromium`, with the launch arguments of `scripts/gate-browser.ts` (software:
SwiftShader for WebGPU and for ANGLE), a page served from loopback. WGSL was judged by
`createShaderModule` and `getCompilationInfo`. Values were read from a compute pipeline's storage
buffer (WGSL) and from an `RGBA32F` framebuffer (GLSL ES 3.00). The CPU oracle is `compile().eval`.
No hardware GPU and no D3D or Metal backend of Dawn was measured.

## What changes

### The defect (fact)

The front end refuses a builtin call whose constant arguments are outside its domain
(`TS8003`, `refuseConstCall` in `src/compiler/ts/lower/const-call.ts`, issue #613, Rule 12.6). It
reads the call as the author wrote it. When the constants reach the call through a helper function
or a class instance, the front end and the editor accept the program. At `O2`, the default level,
`specializeAndInline` and the constant passes then put the constants into the call. The WGSL holds
a constant expression, and Tint refuses it. The mutant arm of the compile gate (#1789) found the
first case on 2026-12-01: a mutant of `examples/gallery/mixin-surface` that changes a literal
`0.05` to `0`.

| Source (each with the same `@vertex` entry)                         | `compile()` | Language service | WGSL at `O2`                                   | Tint                                                                  |
| ------------------------------------------------------------------- | ----------- | ---------------- | ---------------------------------------------- | --------------------------------------------------------------------- |
| `smoothstep(0.25, 0.25, uv.x)` written in the entry                 | `TS8003`    | `TS8003`         | none                                           | not reached                                                           |
| `band(0.25, 0.25, uv.x)`, `band(lo, hi, x) = smoothstep(lo, hi, x)` | accepts     | accepts          | `smoothstep(0.25, 0.25, uv.x)`                 | refuses: `smoothstep called with 'low' (0.25) equal to 'high' (0.25)` |
| `new Band(0.25, 0.25).at(uv.x)`, the same call in a method          | accepts     | accepts          | `smoothstep(_i0_self_.lo, _i0_self_.hi, uv.x)` | accepts                                                               |
| `sqrt(-1.)` written in the entry                                    | `TS8003`    | `TS8003`         | none                                           | not reached                                                           |
| `root(-1.)`, `root(a) = sqrt(a)`                                    | accepts     | accepts          | `sqrt(-1.0)`                                   | refuses: `sqrt must be called with a value >= 0`                      |
| `new R(-1.).root()`, the same call in a method                      | accepts     | accepts          | `sqrt(-1.0)`                                   | refuses: `sqrt must be called with a value >= 0`                      |

- At `O0` and at `O1` (`emitModuleAt`) the helper stays a function, and Tint accepts each source.
  For a helper called with constants, the defect exists only at `O2`: `specializeAndInline` runs
  only there (`src/core/emit.ts`, `lowerFrom`).
- A local the author declares with `let` is a `var` in the WGSL at `O0`, `O1` and `O2`
  (`var k: f32 = -1.0; … sqrt(k)`), so Tint accepts `let k = -1.; sqrt(k)`, `k ** 0.5`,
  `smoothstep(lo, hi, x)` over two such locals and `a * b` past the range, at each level
  (measured 2026-12-02). The front end refuses the same call over a local `const` (`TS8003`).
- ANGLE compiles the GLSL ES 3.00 of each accepted source. For `sqrt(-1.0)` it warns:
  `'sqrt' : operation result is undefined for the values passed in`.
- The smallest class source for `smoothstep` keeps its instance in a local, so Tint accepts it. The
  mutant of `mixin-surface` itself was not reproduced here.

### The scope (fact)

48 programs passed constants to a helper `h` and compiled with no diagnostic in either half. Tint
refused the `O2` WGSL of 40. None was refused at `O0` or `O1`.

| Class                              | Reaches Tint at `O2` (the WGSL holds)                                                                                                                                                                                                       | Tint's message                                                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| D. Domain of a builtin             | `pow(-2.0, 0.5)`, `pow(0.0, 0.0)`, `sqrt(-1.0)`, `inverseSqrt(0.0)`, `log(0.0)` (also from `-0.`), `log2(-1.0)`, `acos(1.5)`, `asin(-1.5)`, `acosh(0.5)`, `atanh(1.0)`, `smoothstep(1.0, 1.0, uv.x)`, `normalize(vec2<f32>(0.0, 0.0))`      | the messages `const-proofs.ts` records                                                                                                          |
| R1. Range of `f32`, a builtin      | `exp(100.0)`, `exp2(200.0)`, `pow(10.0, 40.0)`, `cosh(100.0)`, `sinh(100.0)`, `ldexp(1.0, 200)`, `degrees(3e+38)`, `length`, `distance`, `cross`, `mix(0.0, 3e+38, 3.0)`, `fma(3e+38, 10.0, 0.0)`, `determinant` over components of `3e+38` | `… cannot be represented as 'f32'`                                                                                                              |
| R2. Range of `f32`, an operator    | `a * b`, `a + b` and `-a - b` arrive folded, as the literals `3e+39`, `6e+38` and `-6e+38`; `(1.0 / 0.0)`; `(1.0 % 0.0)`                                                                                                                    | `… cannot be represented as 'f32'` or `'abstract-float'`                                                                                        |
| M. One constant argument is enough | `ldexp(uv.x, 200)`; `extractBits(u32(uv.x), 30u, 5u)`; `insertBits(u32(uv.x), 1u, 30u, 5u)`; `vec2<f32>(1.0, uv.x)[2]`; `smoothstep` above                                                                                                  | `e2 must be less than or equal to 128`; `'offset' + 'count' must be less than or equal to the bit width of 'e'`; `index 2 out of bounds [0..1]` |
| B. `f16` and bit patterns          | `quantizeToF16(10000000000.0)`, `pack2x16float(vec2<f32>(10000000000.0, 0.0))`, `unpack2x16float(31744u)`, `bitcast<f32>(2139095040u)`, `bitcast<f32>(2143289344u)`                                                                         | `… cannot be represented as 'f16'`; `value inf` or `value nan cannot be represented as 'f32'`                                                   |

- Accepted, since the inliner kept the argument in a `let`: `smoothstep` over vectors, `dot`,
  `reflect`, `faceForward`, `refract`.
- Accepted, since `settleConstExprs` (#368) already settles them: a `clamp` with crossed bounds
  (emitted as `min(max(uv.x, 2.0), 1.0)`), an integer division by zero, a shift by 32.
- `vec2<f32>(1.0, uv.x)[2]` is also refused by ANGLE:
  `'[]' : vector field selection out of range`. It is the only class WebGL2 refuses.
- The front end's own checks cover class D (`constCallOutsideDomain`) and part of R1 and R2
  (`constF32OutOfRange`, surface §52) for a call the author wrote with constants. The section
  "Decision D8" gives the measured answer for each class, M and B included.

### WebGL2 folds the constant form to another value (fact)

ANGLE accepts the constant form, with a warning, and gives it a value the same operation does not
have at run time.

| GLSL ES 3.00 expression   | Constant operands | Operands in locals | CPU oracle                                                       |
| ------------------------- | ----------------- | ------------------ | ---------------------------------------------------------------- |
| `pow(-2.0, 2.0)`          | 0                 | 4                  | 4                                                                |
| `sqrt(-1.0)`              | 0                 | NaN                | NaN                                                              |
| `log(0.0)`                | 0                 | -Infinity          | -Infinity                                                        |
| `acos(1.5)`               | 0                 | NaN                | NaN                                                              |
| `inversesqrt(0.0)`        | 0                 | Infinity           | Infinity                                                         |
| `normalize(vec2(0.0)).x`  | 0                 | NaN                | NaN                                                              |
| `atanh(1.0)`              | 0                 | Infinity           | not measured                                                     |
| `1.0 / 0.0`, `exp(100.0)` | Infinity          | Infinity           | Infinity, 2.69e43 (the oracle did not round the second to `f32`) |

The first row has a finite, defined value, 4, and WebGL2 gives 0 on `main` today.

### The candidate emit forms (fact, hand-written WGSL)

One module held eleven operations of the scope: `sqrt(-1.0)`, `smoothstep(1.0, 1.0, x)`,
`ldexp(x, 200)`, `extractBits(u, 30u, 5u)`, `vec2(1.0, x)[2]`, `3e+38 * 10.0`, `1.0 / 0.0`,
`exp(100.0)`, `normalize(vec2(0.0, 0.0))`, `pow(-2.0, 2.0)` and `bitcast<f32>(2139095040u)`.

| Form                                                                | Tint                                                                                                                           | Does Tint evaluate through it | Cost                                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- | --------------------------------------------------------------------- |
| Today: constants in the operation                                   | refuses                                                                                                                        | yes                           | none                                                                  |
| (a) every constant operand bound to a `let` before the statement    | accepts all eleven                                                                                                             | no                            | one `let` for each operand, about 16 bytes of text each               |
| (a1) one constant operand bound to a `let`                          | accepts all eleven                                                                                                             | no                            | one `let` for each operation                                          |
| (a2) the whole call bound to a `let` (`let r = sqrt(-1.0);`)        | refuses                                                                                                                        | yes                           | none                                                                  |
| (b) a `var` in place of the `let`                                   | accepts all eleven                                                                                                             | no                            | as (a), and a variable where a value serves                           |
| (c) the helper stays a function                                     | accepts all eleven                                                                                                             | no                            | the specialization of `O2` is lost for that call                      |
| (d) the fold leaves the arguments as the inliner bound them         | the same text as (a): the inliner already writes `let _i0a0`                                                                   | no                            | as (a)                                                                |
| (e1) a module `const`, a local `const`, `select(-1.0, 1.0, false)`  | refuses                                                                                                                        | yes                           | none                                                                  |
| (e2) an `override`                                                  | accepts the module, refuses the pipeline (`An error occurred while generating SPIR-V … sqrt must be called with a value >= 0`) | at pipeline creation          | none                                                                  |
| (e3) a `var<private>` at module scope; an identity function `rt(v)` | accepts                                                                                                                        | no                            | a module declaration, or a function and a call, for what a `let` does |

Values read on SwiftShader, the same for (a), (a1), (b) and (c): `sqrt` NaN; `ldexp`, `3e+38 * 10.0`,
`1.0 / 0.0`, `exp(100.0)` and the `bitcast` Infinity; `normalize` NaN; `pow(-2.0, 2.0)` 4;
`extractBits(7u, 30u, 5u)` 0; `vec2(1.0, x)[2]` the last component; `smoothstep(1.0, 1.0, x)` 0
at `x = 0.5`, 0 at `x = 1`, 1 at `x = 1.5`. In GLSL ES 3.00, operands in locals give the run-time
values of the table above.

Not measured: the run-time cost of a `let` (**inference**: none, since a driver's compiler folds
it), and Dawn's D3D and Metal backends.

### Proposal: the behaviour after the change

- P1. A function of an emitted module holds no constant expression that its target refuses to
  evaluate (a module constant is P8), whether
  a pass of the compiler made it (decision D1) or the author wrote it (decision D8, and the
  section "Decision D8" below).
- P2. The emit form is (a1). `settleConstExprs` (`src/core/passes/const-expr.ts`), which runs after
  every optimizer tier, binds one constant operand of such an operation to a `let` declared before
  the statement that holds it (in GLSL ES 3.00, a local variable). The operand it binds is one
  whose binding makes the operation no constant expression. For a call of class M it is the
  constant argument the target checks (`e2`, `offset` or `count`, the index).
  - Reason for (a1) over (c): the helper's specialization stays. Reason over (b): a value serves,
    and `var-to-let` would rewrite a `var`. Reason over (e3): less text, no new declaration kind.
  - The pass binds constants only. A constant has no effect and one value, so its `let` is correct
    before any statement, also where the operation is in a guarded or a repeated position (an
    `else if` condition, an arm of a `select`, the right side of `&&` or `||`, a `for` header;
    `src/core/backends/glsl-legalize.ts` lists these for another hoist).
  - An operation in a position that takes no statement before it (a module constant's initializer,
    a module variable's initializer) cannot be bound. The implementation measures whether a pass
    can make one there. If it can, the proposal is amended before that case is implemented.
  - No pass runs after `settleConstExprs` that puts the constant back: `hoistGuardFetch` and the
    WGSL backend's `postLower` follow it, the GLSL backend declares no `postLower`, and no
    optimizer tier runs again (read by the independent reviewer; the body of `modOperandsOnce` was
    not read). `settleConstExprs` is also called from `lowerTimed` (`src/core/emit.ts`) and from
    the WGSL backend's `emitFuncs`; a test on the emitted text covers each path.
- P3. `constFold` (`src/core/passes/opt/const-fold.ts`) does not fold a float operation to a
  literal that no `f32` holds (class R2: `3e+39`). The operation stays, and P2 binds an operand.
- P4. Which operations P2 binds. The pass binds an operation whose checked operands are all
  constant unless it proves that the target accepts it. **Fact:** at the baseline the pass
  evaluates integer operations only (`evaluate` returns nothing for a float `binop`, and
  `builtinValue` knows `abs`, `sign`, `~`, `min`, `max` and `clamp`). The proof is new work:

  | Class | Checked operands                                                                                                                                                                              | The pass proves "accepted" by                                                                           |
  | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
  | D     | every argument; for `smoothstep` the two edges                                                                                                                                                | the table of domains, moved to `src/core/`, which `constCallOutsideDomain` also reads                   |
  | M     | `e2` of `ldexp`; `offset` and `count` of `extractBits` and `insertBits`; the index of a vector or a fixed array                                                                               | the bound Tint states: `e2` at most 128; `offset + count` at most the width; the index below the length |
  | R2    | both operands of `+`, `-`, `*`, `/`, `%`; the operand of unary `-`                                                                                                                            | a new evaluator in `f32` steps: the result is finite                                                    |
  | R1    | every argument of `exp`, `exp2`, `pow`, `cosh`, `sinh`, `ldexp`, `degrees`                                                                                                                    | the same evaluator, over the builtin's formula                                                          |
  | R1, B | every argument of `length`, `distance`, `cross`, `mix`, `fma`, `determinant`, `dot`, `reflect`, `faceForward`, `refract`, `quantizeToF16`, `pack2x16float`, `unpack2x16float`, `bitcast<f32>` | no proof in this proposal: the pass binds each such call whose arguments are all constant               |
  - The last row binds calls that Tint accepts, such as `length(vec2(3., 4.))` where no earlier
    pass folds it. **Inference:** Tint then does not fold that call, and a driver's compiler does.
  - Not measured: which of these calls `constFold` already folds to a literal at `O2`, and the
    number of examples and goldens the rule changes. Both are measured as the first step of the implementation (decision D7). If the count is large, an amendment narrows the last row with an evaluator.

- P5. WebGL2 (decision D3). The GLSL writer's text has the operation's run-time value: the binding
  of P2 is in the module both writers read, so `pow(-2.0, 2.0)` reaches ANGLE as an operand in a
  local, and gives 4. A constant form that only ANGLE folds to another value, and that Tint
  accepts, is not in the measured set; the implementation measures the builtins of class D and R1
  inside their domains on ANGLE (Rule 13.3) and records the result.
- P6. The author's source does not change. The front end no longer refuses a constant call outside
  a builtin's domain (decision D8). The section "Decision D8: the refusals that go and the refusals
  that stay" lists each refusal, its text and what the program compiles to.
- P8. A module constant is deferred. `const K: f32 = sqrt(-1.);` at module scope has no statement
  before it, so P2 cannot bind there, and WGSL evaluates a module `const` and a module `var`'s
  initializer when it creates the shader. This proposal does not compile that form:
  - A module constant whose initializer is a call outside the domain stays refused (`TS8003`). Its
    sentence changes to say that the form is not supported yet at module scope and that the call
    compiles inside a function (OD-9: "The compiler does not implement it yet, and the diagnostic
    says so"). The implementation writes the sentence and its test in both halves.
  - Why it is deferred: a module constant is read outside the pass. The oracle evaluates its
    `valueExpr` (`src/core/oracle.ts`), as does `src/core/cpu-codegen.ts`; the host face exports it
    (`src/compiler/ts/host-face.ts`); the language service reads it; another module constant may
    read it (`const L = K * 2`); and an array's length or a counted loop's bound may need its value
    at compile time. A form for all of these is a change of its own (follow-up F6).
  - A known gap stays: `const K: f32 = mix(0., 3e38, 3.);` compiles in both halves today and Tint
    refuses its WGSL (fact). The front end has no check for it, and P2 cannot bind it. It is an
    open deviation from P1 until follow-up F6.
- P7. The value at run time. A bound operation is evaluated by its target when the shader runs.
  `smoothstep` with equal edges has one value on each target and on the oracle (decision D4, and
  the section on that value below). For the other classes, the section "The other classes at run
  time" gives the device's value beside the oracle's. Where they differ, this proposal makes a
  program compile whose device value is not the oracle's. Decision D6 accepts that for this
  proposal, with follow-ups F1 and F2.

### Example before and after (OD-4)

The author's source is the same before and after:

```ts
function root(a: f32): f32 {
  return sqrt(a);
}
function band(lo: f32, hi: f32, x: f32): f32 {
  return smoothstep(lo, hi, x);
}
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  return vec4(root(-1) + band(0.25, 0.25, uv.x), 0, 0, 1);
}
```

|              | Before (fact, `O2` at the baseline)                                             | After (proposal; the local's name is the implementation's)                                                        |
| ------------ | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| WGSL         | `return vec4<f32>((sqrt(-1.0) + smoothstep(0.25, 0.25, uv.x)), 0.0, 0.0, 1.0);` | `let _c0 = -1.0;` `let _c1 = 0.25;` `return vec4<f32>((sqrt(_c0) + smoothstep(_c1, 0.25, uv.x)), 0.0, 0.0, 1.0);` |
| Tint         | refuses: `sqrt must be called with a value >= 0`                                | accepts (fact for this hand-written text, form (a1))                                                              |
| GLSL ES 3.00 | `_ret = vec4((sqrt(-1.0) + smoothstep(0.25, 0.25, uv.x)), 0.0, 0.0, 1.0);`      | `float _c0 = -1.0;` `float _c1 = 0.25;` and the same operands in the call                                         |
| ANGLE        | accepts with a warning; `sqrt(-1.0)` is 0                                       | accepts; `sqrt(_c0)` is NaN, as on WGSL and on the oracle                                                         |
| Both halves  | accept                                                                          | accept, unchanged                                                                                                 |

### Decision D4 and the value of `smoothstep` with equal edges

**Decision D4 (the owner, 2026-12-02, relayed by the orchestrating session).** Two principles
pointed different ways, and the first revision of this proposal put the question to the owner as
Q2 (`CLAUDE.md`, The language design rules are normative):

- Principle A. OD-9: "The only bound is the program's meaning: the same result, the same values the
  host sees". `changes/README.md`: "the GPU computes what the CPU oracle computes".
- Principle B. WGSL gives `smoothstep(low, high, x)` with `low` equal to `high` no defined result.
- The example shown (fact): `band(1, 1, x)` at `x = 1`. The oracle gives NaN. SwiftShader gives 0 in
  WGSL and in GLSL ES 3.00.

The owner chose "A: 컴파일러가 값을 정함" (A: the compiler fixes the value). The option not chosen
is B: the writers emit the bound call and the differential gates carry no claim on the value. Its
cost: a program may show another value at the edge on another device, and no gate reports it.

**The decision does not fix which value.** The candidates, measured with the edges read at run
time (`lo` and `hi` both 1):

| Candidate                                       | `x = 0.5` | `x = 1` | `x = 1.5` | Oracle today | WGSL form, measured on Tint                            | GLSL ES 3.00 form, measured on ANGLE                 |
| ----------------------------------------------- | --------- | ------- | --------- | ------------ | ------------------------------------------------------ | ---------------------------------------------------- |
| Today: the bare call                            | 0         | 0       | 1         | 0, NaN, 1    | `smoothstep(lo, hi, x)`                                | `smoothstep(lo, hi, x)`                              |
| C2: 1 above the edge, 0 at it and below         | 0         | 0       | 1         | 0, NaN, 1    | `select(smoothstep(lo, hi, x), f32(x > lo), lo == hi)` | `(lo == hi) ? float(x > lo) : smoothstep(lo, hi, x)` |
| C1: `step(lo, x)`, 1 at the edge and above      | 0         | 1       | 1         | 0, NaN, 1    | `select(smoothstep(lo, hi, x), step(lo, x), lo == hi)` | `(lo == hi) ? step(lo, x) : smoothstep(lo, hi, x)`   |
| C3: NaN at the edge, the oracle's formula today | 0         | NaN     | 1         | 0, NaN, 1    | none measured: WGSL lets a GPU compute a NaN otherwise | none measured                                        |

- Each form gave the values of its row in WGSL and in GLSL ES 3.00 (fact). With edges 0 and 1, and
  with crossed edges 2 and 1, C1's form and the bare call gave the same values (0.5 and 1; 1 and
  0.5), and the oracle gives the same for the crossed edges.
- **Recommendation (proposal): C2.** Reasons: it is what both measured targets compute today, so no
  program that runs today changes its value on them; the oracle changes at one input only, from
  NaN to 0; and it is the limit of `smoothstep(low, high, x)` as `high` comes down to `low` from
  above. Limits of this recommendation: only SwiftShader was measured, so "today" is one software
  device. The limit from the crossed side (`high` below `low`) gives the opposite step, 1 below the
  edge and 0 above (the crossed row of the next table), so the limit argument holds for edges in
  order only. C1 changes the value the measured targets give at `x = low` from 0 to 1. C3 cannot
  be held: `scripts/gpu-differential.ts` carries no claim on a NaN (`noClaim`), since WGSL lets a
  GPU give another value there.
- Crossed edges (`low` above `high`) are not settled by this proposal. Tint accepts them as
  constants, and the oracle and SwiftShader agreed on the two inputs measured.
- **Decision D5 (the owner, 2026-12-02, relayed by the orchestrating session).** The value is C2.
  Shown the four questions of this proposal with their recommendations, the owner answered
  "추천안 승인". The options not chosen: C1, which changes the value the measured targets give at
  the edge from 0 to 1, and C3, which no gate can hold.

What the settled form costs (proposal, with what is measured):

- Both edges constant and different: the bare call, as today. No cost.
- Both edges constant and equal (the defect's case): the pass writes the settled value alone,
  `f32(x > lo)`, and no `smoothstep`. P2's binding is not needed for this call. Tint accepted the
  form with a constant edge (fact, for C1's `step(1.0, x)`; C2's form with a constant edge is
  measured by the implementation).
- An edge the compiler cannot prove different from the other: the call goes through a helper
  function the writer emits once for each operand type, in the manner of Rule 11.12's helpers
  (`src/core/backends/glsl-int.ts`). The helper's body is the `select` form of the table. A helper
  evaluates each argument once and in place, so nothing is bound before the statement, and a call
  in a guarded or a repeated position keeps its place. The `select` form was measured inline, not
  inside a helper; the implementation measures the helper on Tint and ANGLE (Rule 13.3). The
  number of such calls in the examples and the goldens is unknown, not zero. **Inference:** the
  run-time cost is one comparison and one select for each such call. `docs/compiler-owns-performance.md`
  asks that a change makes no program slower without a signal; that cost is recorded here as a
  cost of decision D4.
- A `smoothstep` over vectors takes the same form for each component (`select` with a vector of
  `bool` in WGSL, `mix` with a `bvec` in GLSL ES 3.00). This form was not measured.
- The oracle: `smoothstep` of `src/core/cpu-runtime/builtin-tables.ts` gives the settled value
  where the edges are equal. This changes the oracle's definition at that input, from NaN.

### The other classes at run time (fact)

The same question was asked of each class: with the operands read at run time, does the device
give what the oracle gives? SwiftShader, WGSL from a compute pipeline, GLSL ES 3.00 where noted.

| Operation at run time                                                                                            | Oracle                                                | SwiftShader                             | Does principle A hold                                                             |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------- |
| `pow(-2, 2)`; `pow(0, 0)`; `extractBits(7, 30, 5)`                                                               | 4; 1; 0                                               | 4; 1; 0 (WGSL and GLSL)                 | yes                                                                               |
| `smoothstep(2, 1, x)`, crossed edges, at 0.5 and 1.5                                                             | 1; 0.5                                                | 1; 0.5                                  | yes                                                                               |
| `sqrt(-1)`, `normalize(0)`, `acos(1.5)`, `asin(-1.5)`                                                            | NaN                                                   | NaN                                     | equal here; the gate carries no claim on a NaN                                    |
| `log(0)`, `inverseSqrt(0)`, `atanh(1)`, `1 / 0`, the `bitcast`, `quantizeToF16(1e10)`, `unpack2x16float(0x7c00)` | an infinity                                           | the same infinity                       | equal here; the gate carries no claim on an infinity                              |
| `log2(-1)`                                                                                                       | NaN                                                   | 0 (WGSL and GLSL)                       | differs; no claim today, since the oracle's value is a NaN                        |
| `acosh(0.5)`                                                                                                     | NaN                                                   | 89.128…                                 | differs; no claim today, since the oracle's value is a NaN                        |
| `3e38 * 10`, `exp(100)`, `ldexp(0.5, 200)`                                                                       | `3e+39`, `2.69e+43`, `8.03e+59` from `compile().eval` | Infinity                                | the oracle's `eval` did not round to `f32` here; how the gate rounds was not read |
| `insertBits(7, 1, 30, 5)`                                                                                        | 1073741831                                            | 1073741824 after `f32(…)`               | not distinguished: the conversion to `f32` drops the low bits                     |
| `pack2x16float(vec2(1e10, 0))`                                                                                   | 31744                                                 | 65535 (the low 16 bits, after `f32(…)`) | **no**: both values are finite and they differ                                    |
| `vec2(1, x)[2]`, an index past the end                                                                           | `undefined`                                           | the last component (WGSL and GLSL)      | **no**: the oracle has no value                                                   |

- This proposal settles `smoothstep` with equal edges (decision D4) and nothing else in this table.
  Decision D6 accepts that for this proposal.
- Follow-up F1 (not in this proposal): `pack2x16float` of a value no `f16` holds, and an index past
  the end of a vector at run time, each have a finite or a missing oracle value that differs from
  the device. Each needs its own measurement and settled value. They are not made by this defect:
  the same difference exists with operands the author computes at run time.
- Follow-up F2 (not in this proposal, a question for the owner): the builtins whose oracle value is
  a NaN outside the domain (`log2`, `acosh` and the rest of class D) give another value on the
  device, and `scripts/gpu-differential.ts` carries no claim there (`noClaim`: "A value WGSL lets a
  GPU compute otherwise: NaN, an infinity, or an f32 subnormal"). Whether decision D4's principle
  asks the compiler to settle those too is not decided. It would touch every such builtin call with
  a run-time argument, which is much wider than this defect, so this proposal does not grow to it.

### Decision D8: the refusals that go and the refusals that stay

**Decision D8 (the owner, 2026-12-02, relayed by the orchestrating session).** Question 2 of this
proposal asked whether the front end keeps `TS8003` for a constant call the author wrote directly,
with two principles and no recommendation. Asked to choose, the owner asked "추천안은?" (what is
the recommendation?). The orchestrating session recommended that the refusal goes. The owner
answered "승인". Principle 2 of question 2 holds. The option not chosen: the refusal stays (Rule
12.6 and surface §52 as they are). Its cost: one program is refused or accepted by where its
constants are written. The cost of the choice, as shown to the owner: an author's mistake compiles
with no word, and the `TS8003` sentences and the text of surface §52 go. A cost the relayed record
does not name, and which the owner reads here: a directly written `log2(-1.)` and `acosh(0.5)`
compile to 0 and to 89.128… on the measured device, where the oracle gives NaN (The other classes
at run time). Decision D6 accepted the same values for the helper form. A warning in place of the
refusal was named as a separate question and is not part of this proposal (follow-up F3).

The grounds the orchestrating session gave, checked against `docs/owner-decisions.md` by the
drafting session:

- OD-9 ("A form is refused for one of two reasons only. The compiler does not implement it yet …
  Or no compilation can give it its meaning.") supports the decision directly: after P2 the
  compiler compiles the form.
- OD-3 ("a validation the compiler can satisfy by rewriting is the compiler's work") supports it
  directly.
- `CLAUDE.md` (The owner's decisions): "Where another document can be read against an entry, follow
  the entry and fix the other document". Rule 12.6 and surface §52 are the other documents.
- OD-5's sentence "A program never runs with a meaning JavaScript would not give it" is written
  about how an object is passed. Its use here is a reading, not the entry's subject. It also cuts
  both ways: `Math.sqrt(-1)` is NaN and the measured device gives NaN, but `Math.log2(-1)` is NaN
  and the measured device gives 0 (The other classes at run time). `smoothstep` has no JavaScript
  meaning. The decision does not need this ground, and this proposal does not rest on it.

#### What the front end says today (fact, measured 2026-12-02 at the baseline, both halves)

Each form was written in a `@fragment` entry and, where it reads no run-time value, as a module
constant `const K: f32 = …`. The language service gave the same diagnostics as `compile()` for
every row.

| Class | Form written directly                                                                                                                                                                               | In a function body                                                                                                   | As a module constant                                                            | The check                                                     |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| D     | `(-2.) ** 0.5`, `0. ** 0.`, `sqrt(-1.)`, `inverseSqrt(0.)`, `log(0.)`, `log2(-1.)`, `acos(1.5)`, `asin(-1.5)`, `acosh(0.5)`, `atanh(1.)`, `normalize(vec2(0., 0.))`, `smoothstep(0.25, 0.25, uv.x)` | `TS8003` `"…" is outside the domain of …`                                                                            | the same `TS8003`                                                               | `constCallOutsideDomain` through `refuseConstCall`            |
| R1    | `exp(100.)`, `exp2(200.)`, `10. ** 40.`, `cosh(100.)`, `sinh(100.)`, `ldexp(1., 200)`, `degrees(3e38)`, `fma(3e38, 10., 0.)`                                                                        | `TS8003` `"…" is about …, outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.` | the same `TS8003`                                                               | `constF32OutOfRange` through `refuseConstCall`                |
| R2    | `3e38 * 10.`, `3e38 + 3e38`; the literal `1e40`                                                                                                                                                     | the same range sentence                                                                                              | the same                                                                        | `constF32OutOfRange` in `src/compiler/ts/lower/expression.ts` |
| R2    | `1. / 0.`, `1. % 0.`, `uv.x / 0.`                                                                                                                                                                   | `TS8003` `Division by zero: "0." is 0 on every invocation. …`                                                        | the same                                                                        | Rule 7.4                                                      |
| R1    | `length(vec2(3e38, 3e38))`, `distance(…)`, `cross(…).x`, `mix(0., 3e38, 3.)`, `determinant(…)`                                                                                                      | **accepts; Tint refuses the WGSL**                                                                                   | `mix` accepts, and Tint refuses; the others are refused as no foldable constant | none                                                          |
| M     | `ldexp(uv.x, 200)`, `extractBits(u32(uv.x), 30, 5)`, `insertBits(u32(uv.x), 1, 30, 5)`                                                                                                              | **accepts; Tint refuses the WGSL**                                                                                   | not a constant                                                                  | none                                                          |
| M     | `vec2(1., uv.x)[2]`                                                                                                                                                                                 | `TS8016` `Index 2 is out of range for length 2.`                                                                     | not a constant                                                                  | the index check                                               |
| B     | `quantizeToF16(1e10)`, `pack2x16float(vec2(1e10, 0.))`, `unpack2x16float(0x7c00).x`, `bitcast<f32>(u32(0x7f800000))`                                                                                | **accepts; Tint refuses the WGSL**                                                                                   | refused as no foldable constant                                                 | none                                                          |
| —     | `clamp(uv.x, 2., 1.)`; `i32(uv.x) / 0`; `u32(uv.x) << 32`                                                                                                                                           | `TS8003` (crossed bounds; division by zero; shift amount)                                                            | not measured                                                                    | `crossedClampBounds`; Rule 7.4                                |

New fact from this table: twelve directly written forms compile in both halves today and are
refused by Tint (the rows in bold; `dot(vec2(3e38, 3e38), vec2(3e38, 3e38))` compiles and Tint
accepts it; measured on 2026-12-02 with the other rows, and not explained). The defect of this
proposal therefore exists with no helper too. P1 and P2 cover
these forms as they cover the helper forms, and no diagnostic changes for them. They are defects
on `main` today, so they are also recorded as an issue of their own (decision D11): #1876, which the
orchestrating session opened on 2026-12-02.

#### The refusals that go (proposal, from D8)

- Class D, all twelve forms and every other spelling `constCallOutsideDomain` refuses (a local
  `const` as the argument, a vector component: `in .y, …`). The sentences that go, each `TS8003`:
  `"<call>" is outside the domain of <builtin>: <why>. WGSL evaluates a call whose arguments are
all constant when it creates the shader, and refuses this one. <remedy>` and, for `smoothstep`,
  `… WGSL refuses two equal constant edges when it creates the shader, whatever x is. Give the
edges two different values.`
- The code that goes: the domain branch of `refuseConstCall`
  (`src/compiler/ts/lower/const-call.ts`) and `constCallOutsideDomain`
  (`src/compiler/ts/loop-bound/const-proofs.ts`, re-exported by `src/compiler/ts/loop-bound.ts`).
  The table of domains moves to `src/core/`, where the pass of P4 reads it; the front end no longer
  reads it.
- `TS8003` stays a code. No diagnostic code is added, removed or renumbered.

#### The refusals that stay

| Refusal                                                                                                | Why it stays                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The range sentence (`constF32OutOfRange`): `exp(100.)`, `10. ** 40.`, `3e38 * 10.`, the literal `1e40` | Decision D9: it stays refused in this proposal. The range sentence gives another reason ("there is no wider type here for it to take"). Whether it goes is follow-up F7.                                                             |
| A float or an integer division by a constant zero; a shift amount outside 0 to 31                      | Not in the scope of D8, and Rule 7.4 requires each today. It has the same shape as question 2: `h(1., 0.)` compiles (class R2, P2) and `1. / 0.` is refused. A change needs an edit of Rule 7.4, which is the owner's. Follow-up F5. |
| A `clamp` with crossed constant bounds (`crossedClampBounds`)                                          | Not in the measured scope of D8. It has the same shape as question 2: the helper form compiles today, since `settleConstExprs` settles it. Follow-up F4.                                                                             |
| `TS8016` for a constant index past the end                                                             | Decision D6 left the index out: the oracle has no value there (follow-up F1).                                                                                                                                                        |
| A module constant that is no foldable constant (`length(…)`, `bitcast<f32>(…)` as an initializer)      | Another refusal, with another reason. Not touched.                                                                                                                                                                                   |

#### Example before and after for a call the author wrote directly (OD-4)

```ts
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  return vec4(smoothstep(0.25, 0.25, uv.x), sqrt(-1), 0, 1);
}
```

|             | Before (fact, at the baseline)                                                                                                                                                                                                                                                                                                                                                                                                                                              | After (proposal)                                                                                                                                                                          |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Both halves | `TS8003: "smoothstep(0.25, 0.25, uv.x)" is outside the domain of smoothstep: the low and the high edge are both 0.25. WGSL refuses two equal constant edges when it creates the shader, whatever x is. Give the edges two different values.` and `TS8003: "sqrt(-1)" is outside the domain of sqrt: -1 is below 0. WGSL evaluates a call whose arguments are all constant when it creates the shader, and refuses this one. It has no value to write; change the argument.` | no diagnostic                                                                                                                                                                             |
| WGSL        | none                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `let _c0 = -1.0;` `return vec4<f32>(f32(uv.x > 0.25), sqrt(_c0), 0.0, 1.0);` (the names are the implementation's)                                                                         |
| Value       | none                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | red: 0 where `uv.x` is at or below 0.25, 1 above it (decision D5). green: `sqrt` of -1 at run time: NaN on the oracle and on SwiftShader; the differential gate carries no claim on a NaN |

The `smoothstep` cell shows decision D4's settled value, not P2's binding: with two equal constant
edges the pass writes the value alone. The helper form of the first example
(`band(0.25, 0.25, uv.x)`, `root(-1)`) compiles to the same operations and the same values.

Why the range sentence is kept apart from D8. `refuseConstCall` runs the domain check and then the
range check, surface §52's bullet covers both under "(issue #613)", and `10. ** 40.` is the same
`pow` call as `(-2.) ** 0.5`. The question put to the owner named "(#613)", so the answer can be
read as covering both. The drafting session did not read it that way: the two principles and the
example shown were about the domain, and the range sentence states another reason. The split is on
purpose, and the owner confirmed it (decision D9).

### The text of Rule 11.27 (proposal)

> **Rule 11.27.** A function of an emitted module must hold no constant expression that its target
> refuses to evaluate, or evaluates to another value than the operation
> has at run time: the pass that settles constant expressions binds an operand of such an
> operation to a `let`, and the operation is evaluated when the shader runs. `smoothstep` whose
> edges are equal must have one value on every target and on the oracle: 1 where `x` is above
> the edge, and 0 elsewhere.
>
> - Rationale: WGSL evaluates a constant expression when it creates the shader and makes one
>   outside a builtin's domain or past the range of its type an error; the compiler can give such an
>   operation its run-time value by evaluating it when the shader runs, so the form is not refused
>   (OD-9), whether the author wrote the constants in the call or passed them through a helper,
>   and the same source does not compile or fail by optimization level. A WebGL2 driver accepts
>   such an expression and folds it to a value of its own (`pow(-2.0, 2.0)` to 0).
> - Derives from: change `0156`; #368; #613; #1789; OD-3; OD-9.
> - Enforced by: named by the implementation (below, The tests).

The value in the rule's last sentence is candidate C2, which the owner chose (decision D5).

The number is 11.27 since `docs/language-design.md` ends at Rule 11.23 at the baseline, proposals
0042 and 0133 claim Rule 11.24, 0144 claims 11.25 and 0154 claims 11.26.

### The surface sentence that changes (proposal)

Surface §52, the bullet "A constant call of a builtin outside its domain is refused (issue #613)",
is rewritten (decision D8). The new text says: a constant call of a builtin outside its domain
compiles, written in the call or passed through a function, and is evaluated when the shader runs;
`smoothstep` with equal edges is 1 where `x` is above the edge and 0 elsewhere; a value the oracle
gives as a NaN or an infinity may differ by device. The sentences that list the refused calls and
quote `"pow(-2., 2.)" is outside the domain of pow: the base -2 is below 0` go. The bullet's
sentence on a constant call past the range of `f32` stays as it is (decision D9).

### The tests (not written in this proposal)

- Both halves, with `bothTake` of `src/testing/both-halves.ts`: each source of the defect table and
  one source for each class of the scope table is accepted by `compile()` and by the language
  service. The same for each directly written form of class D (decision D8), with `bothTake`, and
  `getHover` where the type is the point. `bothRefuse` holds the refusals that stay, each with its
  sentence: the range sentence, the division by a constant zero, the shift amount, the crossed
  `clamp` and `TS8016`.
- The tests that change: `src/compiler/ts/const-call-domain.test.ts` asserts the `TS8003` of each
  form of class D in both halves today; each of those cases becomes a case that both halves take,
  with the emitted operation and the value. `src/compiler/ts/loop-bound-fold.test.ts` tests
  `constCallOutsideDomain` directly; those cases move with the table of domains to its test in
  `src/core/`. `CHANGELOG.md` gains the entry.
- A directly written form that both halves accept today and Tint refuses (the twelve forms of
  "Decision D8") gets a case in the new leg of the compile gate.
- The pass, beside `src/core/passes/const-expr.test.ts`: for each class, the settled module holds
  the bound operand; an operation inside its domain is left as it is; `O0`, `O1` and `O2` each
  give a module with no refused constant expression.
- Tint and ANGLE (Rule 13.3): a new leg of `scripts/compile-gate.ts` beside the const-call leg
  judges the helper programs and the directly written programs as examples. Its instrument hands
  Tint the `O2` WGSL of the baseline for each class, which Tint must refuse with its recorded
  message. The const-call leg's `CONST_CALL_REFUSED` stays as an instrument; its comment, which
  says the front end refuses each source, follows the new text.
- The mutant arm: `KNOWN_REFUSALS` of `scripts/mutant-arm-known.ts` is empty at the baseline. If an
  entry for this cause is listed before the implementation merges, the implementation removes it.
- The WebGL2 value: a case of `scripts/gpu-differential.ts`, or a test beside the GLSL writer, holds
  `pow(-2.0, 2.0)` through a helper to 4 on WebGL2.
- `smoothstep` with equal edges: the oracle, the WGSL and the GLSL ES 3.00 each give the settled
  value at `x` below, at and above the edge, for constant edges and for edges read at run time, for
  a scalar and for a vector; `scripts/gpu-differential.ts` holds the devices to the oracle there.

## Why

**Decision D1 (the owner, 2026-12-01, relayed by the orchestrating session).** The orchestrating
session showed the owner the defect with three options and recommended option 1. The owner
answered "승인". Option 1, as shown: "The optimizer does not make a constant expression that Tint
refuses: after inlining and constant folding, where a builtin call has constant arguments outside
its domain, the writer emits that call in a form Tint accepts (for example, the arguments held in
`let`, so that Tint does not evaluate the call as a constant). Reason: the author gets no new
refusal (OD-3: the compiler's work is not pushed onto the author); calling a helper with arguments
is not the author's mistake. Risk shown: `smoothstep` with equal edges has no defined result in
WGSL, so the value at run time may differ by device, and the differential against the CPU oracle
must say how it treats that value."

The options the owner did not choose, with their costs:

- Option 2: check the optimized module and refuse with the existing `TS8003`. Cost: the same
  source is accepted or refused by optimization level, and the editor, which runs no optimizer,
  disagrees with `compile()` (Rule 12.7).
- Option 3: interprocedural constant propagation in the front end. Cost: a new, large pass.

**Decision D2 (the owner, 2026-12-02, relayed by the orchestrating session).** This session
reported that the scope is the five classes above and not only domain errors, and recommended
that the proposal covers all of them. The owner answered "추천대로". The option not chosen: cover
class D only. Cost: the other classes stay refusals of Tint, and the mutant arm finds them again.

**Decision D3 (the owner, 2026-12-02, relayed by the orchestrating session).** This session
reported that WebGL2 folds the constant form to another value, and recommended that the same
proposal covers it. The owner answered "추천대로". The option not chosen: a separate change. Cost:
WebGL2 keeps a value that differs from the oracle until that change, with the same cause and fix.

**Decision D4 (the owner, 2026-12-02, relayed by the orchestrating session).** `smoothstep` with
equal edges: the compiler fixes the value. The words, the option not chosen and its cost are in
"Decision D4 and the value of `smoothstep` with equal edges" above.
**Decisions D5, D6 and D7 (the owner, 2026-12-02, relayed by the orchestrating session).** Shown the
four questions of "The questions for the owner" below, the owner answered "추천안 승인" (the
recommended options, approved). That answer decides the three questions that had a recommendation:

- D5 (question 1): the value of `smoothstep` with equal edges is C2. Not chosen: C1 and C3.
- D6 (question 3): decision D4's principle does not extend to the other run-time differences in
  this proposal. F1 is an issue of its own, and F2 is a separate question. Not chosen: settle them
  here. Cost of the choice: after this change a program that Tint refused compiles and gives on
  the device a value that is not the oracle's, in the rows marked in The other classes at run time.
- D7 (question 4): the count of changed goldens is measured as the first step of the
  implementation, with an amendment if it is large. Not chosen: measure before acceptance.

Question 2 had no recommendation, so that answer did not decide it.

**Decision D8 (the owner, 2026-12-02, relayed by the orchestrating session).** Question 2: the
front end no longer refuses a constant call outside a builtin's domain. The words, the grounds as
checked against `docs/owner-decisions.md`, the option not chosen and its cost are in "Decision D8:
the refusals that go and the refusals that stay" above.

**Decisions D9 to D12 (the owner, 2026-12-02, relayed by the orchestrating session).** The
orchestrating session showed the owner the points this session reported after the widening, with
the cost added to the record of D8 (a directly written `log2(-1.)` and `acosh(0.5)` compile to 0
and to 89.128… on the device against the oracle's NaN) and the note that the owner could change D8
because of it, and four numbered items, each with a recommendation. The owner answered "승인". D8
was not changed.

- D9 (question 5): the range sentence (`constF32OutOfRange`: `exp(100.)`, `10. ** 40.`,
  `3e38 * 10.`) stays refused in this proposal. Whether it goes is a separate question, follow-up
  F7. Not chosen: remove it here under D8 (reading 1 of question 5).
- D10: Rule 7.4's refusals (a division by a constant zero, a shift amount) are not part of this
  proposal. Follow-up F5 records the example `h(1., 0.)` against `1. / 0.`. Not chosen: edit Rule
  7.4 here.
- D11: the twelve directly written forms that compile in both halves today and that Tint refuses
  are recorded as an issue of their own on `typeshade/typeshade`. Not chosen: leave them to this
  proposal's record alone.
- D12 (P8): a module constant is deferred. It stays `TS8003`, with a sentence that says the form is
  not supported yet at module scope. Not chosen: compile it in this proposal.

The session that drafted this text did not hear the owner. It records each decision as the
orchestrating session relayed it. The first report of this session gave the count of refused
programs as 38 of 48; the count is 40 of 48, measured again at the baseline.

**Why the pass and not the writers.** `settleConstExprs` already holds this duty for integer
operations and for `clamp` (#368, #578): "a constant expression the target would refuse to evaluate
is given its value at run time, whether the author's constants made it or the optimizer's"
(`src/core/emit.ts`). It runs after every tier and before both writers, so one change serves WGSL
and GLSL ES 3.00.

## Owner's decisions

- OD-3: a validation the compiler can satisfy by rewriting is the compiler's work. The author
  gets no new refusal and writes nothing new.
- OD-9: the emitted code need not look like the source; the bound is the program's meaning: the same
  result on each target. Decision D4 applies it to `smoothstep` with equal edges.
- OD-4: the example before and after is above, with the options and their costs.
- OD-11: the WebGL2 tier gets the same value by the compiler's work (decision D3).
- OD-6: no release is assigned, and no warning release is owed.

The proposal reverses no entry of `docs/owner-decisions.md`. It was checked against OD-1 to OD-11.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no diagnostic code and no surface form.
It adds Rule 11.27, which states a duty of the compiler, and the compiler does all of the work.
The author writes nothing. The question this section exists for, whether the compiler can do the
work in place of a refusal to the author, is the one decision D1 answers: it chose the compiler's
rewrite (option 1) over a refusal (option 2).

## What it touches

- Rule 11.27 (new): the duty of P1 and P5, with the place that enforces it.
- Surface §52: the bullet on a constant call outside its domain (issue #613) is rewritten (decision
  D8).
- Rule 12.6 ("A requirement the front end can check must be checked at the front end") is read, not
  edited: its text and its `Enforced by` list do not name the domain check. After D8 a call
  outside the domain is no requirement of the target that the author must meet, so the rule has
  nothing to check there (**inference**). The second review read the rule: its text and its list need no edit, and its
  rationale ("the earliest opportunity is the source line") reads against D8, which holds over
  it (`CLAUDE.md`, The owner's decisions).
- Also touched by the implementation: `AGENTS.md`, which says the front end refuses these calls;
  the `Why:` comment on the table of domains, which moves to `src/core/` with it (then
  `bun run bake:comment-baseline`); `reqs/rules/RULE-1206.md`, which links
  `src/compiler/ts/const-call-domain.test.ts` (then `bun run reqs:sync`,
  `python scripts/doorstop-check.py -C` and a `doorstop review` after a person reads it). The
  table `CONST_CALLS` of `src/compiler/ts/loop-bound/const-components.ts` stays for the range check.
- The front end: the domain branch of `refuseConstCall` and `constCallOutsideDomain` go
  (`src/compiler/ts/lower/const-call.ts`, `src/compiler/ts/loop-bound/const-proofs.ts`,
  `src/compiler/ts/loop-bound.ts`, and the callers in `src/compiler/ts/lower/expression-call.ts`
  and `src/compiler/ts/lower/expression.ts`, which keep the range check).
- Surface §38 (the determinism report): its table gives `smoothstep` as `inherited`, with the
  formula `t = clamp((x - edge0) / (edge1 - edge0), 0, 1)`. The row and
  `src/core/passes/determinism.ts` gain the equal-edge value.
- Rule 11.5 ("Where WGSL fixes a result and GLSL ES 3.00 does not, the oracle must follow WGSL") is
  read, not edited: WGSL fixes no result for equal edges, so the oracle's new value contradicts no
  text of it (the reviewer found no conflict).
- No export, diagnostic code, example or author-facing name changes.
- Implementation, in the compiler repository: `settleConstExprs` gains statement insertion (it
  rewrites expressions only at the baseline); `constFold` keeps a float operation whose result no
  `f32` holds; the table of domains moves to `src/core/`; the new leg of `scripts/compile-gate.ts`;
  `AGENTS.md` and `src/AGENTS.md`, which describe the gate and the pass; the goldens that a bound
  operand changes.

### Draft impact estimate

- Known: the pass has no statement insertion today. `src/core/passes/const-expr.ts` is 388 lines,
  under the limit of 400 (`CLAUDE.md`, File size), so the new code goes into files of its own.
- Known: `constCallOutsideDomain` reads a `LoweringScope` of `src/compiler/ts/`, which `src/core/`
  must not import. The shared part is the table of domains, not the function.
- Estimate, basis the tables above: no change for a program with no helper called with constants.
  The number of goldens and examples that change is unknown, not zero.
- Unknown: the bundle size change (`scripts/bundle-budget.json`), the duration of the work, and its
  cost.
- To resolve before acceptance: nothing is open. The follow-ups F1 to F7 are recorded and are not
  part of this proposal.

### Independent review record

Reviewer: a Claude Code sub-agent (Sonnet) that did not write this proposal, started by the
drafting session on 2026-12-02. Revision reviewed: commit `2e7e89e`. It read the proposal against
`docs/owner-decisions.md`, `changes/README.md`, the rules and the code the proposal names. It could
not repeat the Tint, ANGLE and SwiftShader measurements. The drafting session checked findings 2,
5 and 8 against the tree itself.

| #   | Severity   | Finding                                                                                                                                                                                                                      | Answer                                                                                                                                                                                    |
| --- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | blocking   | P6 keeps the `TS8003` of a directly written `smoothstep` with equal edges, while D4 gives that call a value. OD-9 allows a refusal only for a form not yet implemented or with no meaning. The proposal settled this itself. | Fixed: P6 no longer decides it. It is question 2 for the owner, with both principles and one example. Open until the owner answers.                                                       |
| 2   | should-fix | The declared surfaces omit `src/core/passes/determinism.ts` and surface §38, which give `smoothstep`'s formula.                                                                                                              | Fixed: `surface` lists 38, and What it touches names both. Rule 11.5 is read and not edited, with the reason. `AGENTS.md` has no front-matter field; it stays in the prose.               |
| 3   | should-fix | The `select` form bound a run-time operand before the statement. That is wrong in a guarded or a repeated position (`src/core/backends/glsl-legalize.ts`).                                                                   | Fixed: the pass binds constants only (P2), and the run-time form is a helper function that evaluates its arguments in place.                                                              |
| 4   | should-fix | P4 could not be implemented as written: the pass has no float evaluator, the checked operands were not listed, and the count of changed goldens is unknown.                                                                  | Fixed in part: P4 states the fact and lists the checked operands and the proof for each class. Open: the count, which is question 4 for the owner.                                        |
| 5   | should-fix | "Only at `O2`" was shown for helpers only. `constProp` is in `O1` and could put an author's `let` into a call.                                                                                                               | Fixed by measurement: an author's `let` is a `var` in the WGSL at each level, and Tint accepts the five programs measured. The facts section records it.                                  |
| 6   | should-fix | The change makes programs compile whose device value differs from the oracle (`log2(-1)`, `acosh(0.5)`, `pack2x16float(1e10)`, an index past the end). P7 contradicted principle A, and F1 and F2 were left as follow-ups.   | Fixed in part: P7 says so plainly. Open: question 3 for the owner. The proposal does not grow to them without the owner's word.                                                           |
| 7   | should-fix | Rule 11.27 stated the unconfirmed value C2 as text. The limit argument is one-sided, only software was measured, and crossed edges are not covered.                                                                          | Fixed: the value is in brackets in the rule and is question 1; the recommendation states its limits; crossed edges are named as not settled; the run-time cost is recorded.               |
| 8   | note       | `const-expr.ts` is 388 lines, not 380.                                                                                                                                                                                       | Fixed.                                                                                                                                                                                    |
| 9   | note       | `lowerTimed` and the WGSL backend's `emitFuncs` also call `settleConstExprs`.                                                                                                                                                | Fixed: P2 names both paths and asks for a test on the emitted text.                                                                                                                       |
| 10  | note       | Wording: an ambiguous sentence on the value; "local value", "local" and "`let`" for one thing; the section on why the compiler cannot do it did not cite D1.                                                                 | Fixed: the sentence is replaced, P2 says "`let`" and names GLSL's local variable once, and the section cites D1. Kept: "settle" for both the pass's name and the value, as the code does. |

The reviewer's answers to the five questions of `changes/README.md`:

1. An author learns nothing new to write. An author who reads the rule learns the value of
   `smoothstep` with equal edges.
2. The compiler does the work. It cannot choose the value of an undefined `smoothstep`; the owner
   does (D4, question 1).
3. Conflicts: OD-9 and OD-3 against P6 (finding 1, now question 2); principle A against P7
   (finding 6, now question 3). No entry of OD-1 to OD-11 is reversed.
4. The example before and after is clear. It shows constant edges, so it does not show the helper
   form of a run-time edge.
5. The change removes the difference between `O2` and `O0` for a helper called with constants,
   most refusals of Tint of that kind, and WebGL2's folded values.

Verified by the reviewer by reading: `settleConstExprs` runs after every tier and before both
writers; it rewrites expressions only; `specializeAndInline` runs only at `O2` or the default;
`KNOWN_REFUSALS` is empty; `noClaim` is as quoted; `scripts/gpu-differential.ts` skips a value where
the `f32` oracle differs from the `f64` one (counted as `rounded`), which explains the range rows
of The other classes at run time.

#### Second review, of the part widened by decision D8

Reviewer: a second Claude Code sub-agent (Sonnet) that did not write this proposal, started by the
drafting session on 2026-12-02. Revision reviewed: commit `e18488e`, the widened part only. It
could not repeat the measurements or check the relayed words of the owner against a record.

| #   | Severity   | Finding                                                                                                                                                                                                       | Answer                                                                                                                                          |
| --- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | should-fix | Rule 7.4's refusals were kept as binding with no question, while its rationale is the ground D8 set aside; `h(1., 0.)` compiles and `1. / 0.` does not.                                                       | Fixed: the cell states the shape, and follow-up F5 puts it to the owner. The proposal does not edit Rule 7.4.                                   |
| 2   | should-fix | The split between the domain and the range sentence is not explained, though one function, one bullet and one issue number cover both. The D8 cost omitted the device values of `log2(-1.)` and `acosh(0.5)`. | Fixed: the reason for the split is written after the example, and the cost is added to the record of D8. Open: question 5.                      |
| 3   | should-fix | P8 contradicted "the refusals that go", omitted the readers of a module constant, and left `mix(0., 3e38, 3.)` as a module constant uncovered by P1.                                                          | Fixed: P8 is an explicit deferral with its readers named; P1 and Rule 11.27 speak of a function; the gap is an open deviation and follow-up F6. |
| 4   | should-fix | P1 covered a constant the author wrote, and Rule 11.27 said "that a pass of the compiler made".                                                                                                               | Fixed: the rule's first sentence follows P1.                                                                                                    |
| 5   | note       | What it touches omitted `AGENTS.md`, the `Why:` comment that moves, `reqs/rules/RULE-1206.md` and `const-call.ts` in the applicability row.                                                                   | Fixed.                                                                                                                                          |
| 6   | note       | "`dot` written directly compiles and Tint accepts it" sits oddly with P4's last row.                                                                                                                          | Kept: it was measured with the other rows. The text now says it is measured and not explained.                                                  |
| 7   | note       | The example's `smoothstep` cell uses D4's value, not P2's binding. The title was a sentence of 60 words.                                                                                                      | Fixed: one sentence says so, and the title is shorter.                                                                                          |
| 8   | note       | "The second review tests it" was a placeholder.                                                                                                                                                               | Fixed: the sentence gives the review's result.                                                                                                  |

Verified by the second reviewer by reading: the quoted sentences of OD-9, OD-3 and OD-5 and of
`CLAUDE.md` are in those texts, and no entry OD-1 to OD-11 is reversed; Rule 12.6's text and list
do not name the domain check; `refuseConstCall` has the two branches; the front end has no check
for the twelve forms; the language service reuses the diagnostics of `compile()`; `scripts/changes.ts`
catches what the front matter declares.

### The questions for the owner

Each item gives its action, its reason, its risk and whether it can be undone. On 2026-12-02 the
owner answered questions 1, 3 and 4 as recommended (decisions D5, D6 and D7 in Why). The owner
decided question 2 on the same day after asking for a recommendation (decision D8). The owner
decided question 5 on the same day (decision D9). No question is open.

1. Decided (D5): C2. Confirm the value of `smoothstep` with equal edges. Recommended: C2 (1 above the edge, 0 at it
   and below).
   - Reason: it is what the measured targets give today, and the oracle changes at one input.
   - Risk: only SwiftShader was measured; a hardware device may give 1 at the edge today.
   - Undo: possible before the implementation; after it, a change of the value moves goldens.
2. Decided (D8): principle 2 holds, and the refusal of a call outside the domain goes. Decide whether the front end keeps `TS8003` for a call the author wrote with constants outside
   the domain (#613), now that the compiler can compile it. No recommendation: two principles point
   different ways (`CLAUDE.md`, The language design rules are normative).
   - Principle 1. Rule 12.6 and surface §52: the front end refuses, in the author's words, what
     Tint would refuse; a constant outside the domain "is most likely a mistake" (Rule 7.4's
     rationale, for the divisor).
   - Principle 2. OD-9: a form is refused only when the compiler does not implement it yet or no
     compilation can give it its meaning. OD-3: a validation the compiler can satisfy by rewriting
     is the compiler's work.
   - Example: `smoothstep(0.25, 0.25, uv.x)` written in the entry. Under principle 1 it stays
     `TS8003` ("Give the edges two different values"), while `band(0.25, 0.25, uv.x)` compiles to
     the same value. Under principle 2 both compile, the refusal and its text in §52 go, and
     `sqrt(-1.)` written directly compiles to a NaN.
   - Risk of 1: one program is refused or accepted by where its constants are written. Risk of 2:
     an author's mistake compiles with no word; the change removes refusals, so this proposal would
     declare it and its tests.
   - Undo: possible; no release exists (OD-6).
3. Decided (D6): as recommended. Decide whether decision D4's principle also covers the other differences of The other classes
   at run time. Recommended: no in this proposal, with F1 as an issue of its own and F2 as a
   separate question.
   - Reason: each of those differences exists today for operands computed at run time, so this
     defect does not make them. F2 would touch every call of such a builtin with a run-time argument.
   - Risk: after this change, a program that Tint refused compiles, and gives on the device a value
     that is not the oracle's (`log2(-1)`: 0 against NaN; `pack2x16float(vec2(1e10, 0))`: 65535
     against 31744). The gate makes no claim where the oracle's value is a NaN or an infinity.
   - Undo: possible; the follow-ups can join later by an amendment.
4. Decided (D7): as recommended. Choose when the count of changed goldens is measured (P4). Recommended: as the first step of the
   implementation, with an amendment if the count is large.
   - Reason: the count needs the pass, at least as a prototype.
   - Risk: the accepted text may need an amendment that narrows P4's last row.
   - Undo: possible.

5. Decided (D9): the range sentence stays in this proposal; follow-up F7. Decide whether decision D8 also removes the range sentence (`constF32OutOfRange`:
   `exp(100.)`, `10. ** 40.`, `3e38 * 10.`, the literal `1e40`). No recommendation: two readings
   point different ways.
   - Reading 1. OD-9 and decision D8: after P2 and P3 the compiler can compile `3e38 * 10.` and
     `exp(100.)` (the operation runs on the device and gives an infinity), so the refusal's reason
     "the target cannot take it" is gone, as for class D.
   - Reading 2. The sentence gives another reason: "there is no wider type here for it to take".
     OD-7: a number's type is inferred from its uses. In JavaScript `3e38 * 10` is `3e39`, a finite
     number; as `f32` it is an infinity. The refusal tells the author that the value does not fit,
     and OD-5's sentence ("a program never runs with a meaning JavaScript would not give it") reads
     against compiling it to an infinity.
   - Example: `const big = 3e38 * 10.;`. Under reading 1 it compiles, and `big` is an infinity on
     the device while JavaScript and the oracle's `eval` give `3e+39`. Under reading 2 it stays
     `TS8003`, while `scale(3e38, 10.)` through a helper compiles to the infinity (decision D1).
   - The literal `1e40` has no operation to bind, so no form of this proposal compiles it; under
     either reading it stays refused unless another change gives it a form.
   - Risk of 1: a value that JavaScript holds becomes an infinity with no word. Risk of 2: one
     program is refused or accepted by where its constants are written, for the range classes.
   - Undo: possible; no release exists (OD-6).

### Amendment A1. The measurement of decision D7, and what it shows (2026-12-02)

**Status of this amendment.** A Claude Code agent session drafted it on 2026-12-02 (UTC). That
session is the measurement session of decision D7. This line is attribution, not approval. The
owner decided questions Q1 to Q5 on 2026-12-02 (decisions D13 to D17, in A1.6). The corrections of
A1.3, the plan of A1.4 and the split of A1.5 are proposals. They become approved text when the
owner says "merge" for the pull request that carries this amendment (#1896). The status of the
proposal stays `accepted`. Decisions D1 to D12 and P1 to P8 are not changed by this amendment.

**Measurement configuration (A1.1 to A1.4).** Prototype branch `prototype/0156-settle-measurement`,
draft pull request #1884, head `27f4abd40cd37287751ea3d17facbcc02c04ad56`. Baseline: `main` at
`20422cddf93485be301722816cfc763698fa705f`. Date: 2026-12-02. Tools: Bun 1.4.4, Google Chrome for
Testing 158.0.8127.36 at `/opt/pw-browsers/chromium` (SwiftShader). Pull request #1884 is a
prototype. It stays a draft and is never merged. It does not pass the policy tests.

#### A1.1 The count of decision D7 (fact)

Command: `bun run bake:goldens` after each prototype commit.

| Prototype change                                                                                             | Golden files changed | Lines changed          |
| ------------------------------------------------------------------------------------------------------------ | -------------------- | ---------------------- |
| `constFold` keeps a float operation whose result no `f32` holds                                              | 0                    | 0                      |
| `settleConstExprs` binds a constant operand, with the last row of P4's table (no proof) and without that row | 0                    | 0                      |
| The `smoothstep` helper of decision D5                                                                       | 55                   | 377 added, 160 removed |
| The oracle change and the front-end change                                                                   | 0                    | 0                      |

- The 55 files of the helper are 24 `.wgsl`, 24 `.glsl` and 7 `.diff`.
- 245 of the 514 `smoothstep` calls of the goldens go through the helper.
- The count of 245 includes calls whose edge is a module constant (question Q2).
- Consequence for P4. P4 says: "If the count is large, an amendment narrows the last row with an
  evaluator." The measured answer is that the last row changes no golden. This amendment does not
  narrow it.

#### A1.2 The twelve forms of #1876 (fact)

Script: `experiments/0156-forms-on-tint.ts` of #1884.

- At the baseline, Tint refuses all twelve forms.
- At the prototype head, Tint accepts eleven.
- `determinant(mat2x2(3e38, 0., 0., 3e38))` stays refused. Tint says `'3e38 * 3e38' cannot be
represented as 'f32'` (digits shortened). The prototype's pass does not read a matrix constructor
  as a constant.
- ANGLE accepts the GLSL ES 3.00 of each form.
- Tint and ANGLE accept seven helper forms at the head: `root(-1.)`, `band(0.25, 0.25, uv.x)`,
  `a * b` over `3e38, 10.`, `a / b` over `1., 0.`, `a ** b` over `-2., 2.`, `exp(100.)` and
  `log2(-1.)`, each through a helper.
- Tint and ANGLE accept five directly written class D forms at the head: `sqrt(-1.)`,
  `smoothstep(0.25, 0.25, uv.x)`, `acos(1.5)`, `normalize(vec2(0., 0.)).x` and `(-2.) ** 0.5`.
- The script did not measure values on the device.
- `bun run gate:compile` ran at the baseline and at the head with
  `TYPESHADE_CHROMIUM=/opt/pw-browsers/chromium`. The exit code was 1 both times. The summary line
  was the same: 220 examples, WGSL on Tint 220, GLSL ES 3.00 on WebGL2 143, failures 279. The set
  of FAIL lines was the same. The failures are run-time legs of that container (a lost WebGPU
  instance), and they exist at the baseline.
- Not run: the unit suite, the policy tests, `scripts/gpu-differential.ts`, the user journeys, the
  Doorstop check, and any device value of the helper. The Rule 13.3 measurement of the helper is
  still owed.

#### A1.3 Corrections of fact to the accepted text (proposal for the owner)

Each correction follows from a measured fact. None is a design choice. Each needs the owner's
approval of this amendment.

- (a) P4, what "constant" covers. A matrix constructor of constants is a constant operand for P4,
  as a vector constructor is. Reason: without it, the `determinant` form of #1876 is not covered
  and the issue cannot close.
- (b) The sections "The refusals that go", "The code that goes" and "What it touches" say that
  `constCallOutsideDomain` (`src/compiler/ts/loop-bound/const-proofs.ts`) goes. They say that the
  front end no longer reads the table of domains. P8 keeps the `TS8003` of a module constant whose
  initializer is a call outside the domain. That refusal needs the check. Corrected text:
  `constCallOutsideDomain` stays. Only the initializer of a module constant calls it. The
  prototype tests `scope.owner() === undefined` in `refuseConstCall`. The front end and the pass
  share the table of domains from `src/core/`.
- (c) "What it touches" gains four items. The prototype made the two tests fail for the reason
  given.
  - The `grad` pass (`src/core/passes/grad.ts`): it differentiates `smoothstep`. Its value where
    the edges are equal was not read and not measured.
  - The lint rule `src/core/passes/lint/rules/smoothstep-edge-order.ts`: its message says that a
    constant `edge0 >= edge1` "is undefined in GLSL ES". The rule covers equal and crossed edges.
  - `src/core/dx-sweep.test.ts`, case X15: it expects the bare call `smoothstep(e, e, x)`. It
    failed on the prototype.
  - `src/core/intrinsic-coverage.test.ts`, the test "spells every portable id the same way on WGSL
    and on GLSL ES 3.00": it fails when the helper changes the text of `smoothstep`. It failed on
    the prototype.
- (d) P2's open measurement. The question: can a pass make a refused constant operation in the
  initializer of a module constant or a module variable? The probe of the prototype printed 0
  cases. It ran only over `src/core/passes/const-expr.test.ts`, `src/core/passes/opt` and scratch
  programs. Status: still open. Pull request 2 of A1.5 measures it over the whole suite and the
  goldens.

#### A1.4 The bundle sizes: an open cost, no rise proposed (fact)

Command: `bun scripts/bundle-boundary.ts`. Unit: bytes, minified and gzipped.

| Bundle                 | Budget (`scripts/bundle-budget.json`) | Ceiling (`scripts/bundle-ceiling.json`) | Baseline | After fold | After settle | Prototype head | Over the ceiling            |
| ---------------------- | ------------------------------------- | --------------------------------------- | -------- | ---------- | ------------ | -------------- | --------------------------- |
| `typeshade/runtime`    | 179792                                | 180484                                  | 179792   | 179833     | 181653       | 182161         | 1677                        |
| `typeshade/emit`       | 124800                                | 125895                                  | 124800   | 124829     | 126507       | 126944         | 1049                        |
| `typeshade/fuse`       | 123346                                | 124297                                  | 123346   | 123397     | 125142       | 125644         | 1347                        |
| `typeshade/algorithms` | 71386                                 | 71875                                   | 71376    | 71376      | 71376        | 71388          | inside (2 over the budget)  |
| `typeshade/random`     | 52782                                 | 53268                                   | 52782    | 52782      | 52782        | 52793          | inside (11 over the budget) |

- The split numbers also exceed their budgets: `runtime` total 183835 against 181628, `emit`
  126944 against 124800 (initial and total), `fuse` total 126165 against 123982.
- The prototype was not written for size.
- This amendment raises no number and proposes no rise.
- Plan (proposal). Pull request 2 first measures a size-reduced pass against the ceilings. Only if
  that fails does the question go to the owner (`CLAUDE.md`, Merging: a rise above a ceiling waits
  for the owner). Until then, the overage is an open cost of the proposal.

#### A1.5 The split of the implementation into pull requests (proposal)

The cost figures are estimates, not measurements. Each pull request carries `Change: 0156`.

1. The table of domains moves to `src/core/`. No change of behaviour. Goldens: 0. Estimate: 2 to 4
   US dollars.
2. `constFold` keeps the operation. `settleConstExprs` binds one constant operand (classes D, M,
   R1, R2, B). Rule 11.27's first sentence. The new leg of `scripts/compile-gate.ts`. The tests of
   the pass. First step: the size-reduced pass against the ceilings, and the module-scope
   measurement of P2. It closes #1876. Goldens: 0 expected. Estimate: 10 to 13.
3. `smoothstep` with equal edges. The settled value in the pass, the helper, the oracle, surface
   §38, `src/core/passes/determinism.ts`, the `scripts/gpu-differential.ts` case, the Rule 13.3
   measurement of the helper on Tint and ANGLE, Rule 11.27's last sentence. Goldens: 55 files as
   measured, fewer or more by the answers to Q1, Q2, Q3 and Q4. Estimate: 8 to 12. It waits for the
   owner's answers to Q1 to Q4.
4. The front end (decision D8). The domain refusal goes for a call in a function. P8's sentence for
   a module constant. Surface §52. `src/compiler/ts/const-call-domain.test.ts`.
   `reqs/rules/RULE-1206.md`. Goldens: 0. Estimate: 5 to 8. It merges after 2 and 3. Before them, a
   directly written form would reach Tint.

Total estimate: 25 to 37 US dollars.

#### A1.6 Questions for the owner (decided 2026-12-02: decisions D13 to D17)

Each item gives its action, its reason, its risk and whether it can be undone. A recommendation is
a proposal of the drafting session. It is not a decision. Where two rules or decisions conflict, the
item names both and gives no recommendation. No recommendation reverses an entry of
`docs/owner-decisions.md` or a decision D1 to D12.

**Decisions D13 to D17 (the owner, 2026-12-02, relayed by the orchestrating session).** The
orchestrating session showed the owner questions Q1 to Q5, each with its recommendation. The owner
answered "추천대로" (as recommended). Each recommendation holds, with its condition:

- D13 (Q1): option 1. The GLSL ES 3.00 helper for a scalar is the ternary of the accepted text.
  Not chosen: `mix(a, b, bool)`. Its cost: a value at equal edges that was not measured.
- D14 (Q2): option 2. A module constant, and a local that the optimizer bound to a constant, is a
  constant edge. Condition: pull request 3 measures the count of helper calls before it merges.
  Not chosen: literals only. Its cost: run-time work for a call whose edges are known.
- D15 (Q3): option 1. A vector call whose constant edges are equal in some components takes the
  helper for the whole call. Condition: Tint is measured on that constant form first. Not chosen:
  the bound `lo` with the bare call (it has no settled value for the equal component), and one
  scalar form for each component (more text).
- D16 (Q4): option 1. The helper is inserted at the writer or in `postLower`. Condition: the value
  of `grad` at equal edges is read and measured first. Not chosen: an IR rewrite before the
  analyses. Its cost: a larger IR, with an effect that was not measured.
- D17 (Q5): option 1. The pass binds when the exact value or the `f32` value is outside the
  domain. Condition: Tint is measured at the boundary. Not chosen: the `f32` value only, and the
  criterion of the front end. Their cost: a refused constant may remain at the boundary.

If a measurement that is a condition contradicts its decision, the implementing session stops and
reports to the owner before it goes on (`CLAUDE.md`, The language design rules are normative). The
session that drafted this text did not hear the owner. It records each decision as the
orchestrating session relayed it.

1. Decided (D13): option 1. Q1. The GLSL ES 3.00 form of the scalar helper.
   - Action: choose the text of the helper's body for GLSL ES 3.00.
   - Facts. The accepted text (table of decision D4, row C2) gives
     `(lo == hi) ? float(x > lo) : smoothstep(lo, hi, x)`. The prototype emits
     `mix(smoothstep(lo, hi, x), float((x > lo)), (lo == hi))`, because the writer spells the IR's
     `select` as `mix(a, b, bool)` for scalars too. ANGLE compiles the `mix` form. Its value at equal
     edges was not measured. The values of the ternary form are the ones the accepted text measured
     inline. From the GLSL ES 3.00 specification (not measured here): `mix` with a `bool` third
     argument evaluates both of its first two arguments, and a ternary evaluates one.
   - Example an author writes: `smoothstep(a, b, uv.x)`, with `a` and `b` uniforms.
   - Option 1. The ternary as accepted. It needs a special case in the GLSL writer, or a helper
     body written as text. Emit: the ternary above.
   - Option 2. `mix`, as the prototype. Emit: the `mix` form above. The Rule 13.3 measurement
     covers it.
   - Cost: not measured for either option.
   - Rests on: decision D5 (value C2) and Rule 13.3. Neither option reverses an entry.
   - Risk of 1: a second form in the writer. Risk of 2: an unmeasured value at equal edges.
   - Undo: possible before the implementation. After it, a change moves goldens.
   - **Recommendation (proposal): option 1.** Reason: it is the accepted text, and its values are
     measured.

2. Decided (D14): option 2. Q2. Which edges count as "constant and different", so that the call stays bare.
   - Action: choose what the compiler reads as a constant edge.
   - Fact. The accepted text says an edge "the compiler cannot prove different from the other"
     takes the helper. The prototype reads only literals, negated literals and constructors of
     literals as constant.
   - Example an author writes (from
     `examples/gallery/capsule-corp-namek-class/capsule-corp-namek-class.shade.ts`, golden
     `capsule-corp-namek-class`): `const MESA_R = 18;` and later
     `smoothstep(MESA_R, 30, length(x))`. The edge `MESA_R` is a module constant.
   - Option 1. Literals only, as the prototype. Emit for the example:
     `_ts_smoothstep_f32(MESA_R, 30.0, length(x))`. Measured: 245 of the 514 `smoothstep` calls of
     the goldens take the helper.
   - Option 2. Also a module constant, and a local that the optimizer bound to a constant (for
     example the CSE local `_cse0` of `b(vec2(.5,.5), vec2(.5,.5), uv)`). Emit for the example:
     `smoothstep(MESA_R, 30.0, length(x))`. Fewer helper calls; the number was not measured. It
     needs the pass to carry constant values to the writer, or the helper insertion to use the
     pass's evaluator.
   - Cost axis. Decision D4 records one comparison and one select at run time for each helper call
     (an inference there). `docs/compiler-owns-performance.md` asks that no program gets slower
     without a signal.
   - Sub-case. A CSE local holds two equal constant edges. Option 1 gives the helper, and its value
     at run time is correct. No option gives a wrong value. The question is cost only.
   - Rests on: OD-3 (the compiler's work), decision D5. Neither option reverses an entry.
   - Risk of 1: avoidable run-time cost. Risk of 2: more work in the pass; the effect is not
     measured.
   - Undo: possible; the choice changes no value.
   - **Recommendation (proposal): option 2**, with the count measured in pull request 3 before it
     merges. Reason: the cost of option 1 is run-time work for a call whose edges are known.

3. Decided (D15): option 1. Q3. Vector edges that are constant and equal in some components only.
   - Action: choose the form for a vector call whose constant edges are equal in some components.
   - Example an author writes: `smoothstep(vec2(0., 0.5), vec2(1., 0.5), uv)`.
   - Gap. The accepted text covers "both edges constant and equal" (the settled value alone) and
     "constant and different" (the bare call). It does not cover this form.
   - Not measured: the behaviour of Tint on this constant form. It is the first thing to measure.
   - Option 1. The helper for the whole call. Value C2 per component; one comparison and one select
     for each component.
   - Option 2. Bind `lo` to a `let` per P2 and keep the bare `smoothstep`. The prototype did this.
     **Inference:** Tint accepts it, as it accepts form (a1). The equal component then has no
     settled value. This reads against decision
     D5 and Rule 11.27's last sentence ("must have one value on every target and on the oracle").
     It is listed for completeness. It contradicts D5 for the equal component, so it is not
     recommendable.
   - Option 3. Write each component apart. Emit: one scalar form for each component.
   - Rests on: decision D5, Rule 11.27.
   - Risk of 1: run-time cost for the components that differ. Risk of 3: more text.
   - Undo: possible before the implementation.
   - **Recommendation (proposal): option 1**, after the Tint measurement above.

4. Decided (D16): option 1. Q4. Where the helper is inserted.
   - Action: choose the stage that inserts the helper.
   - Accepted text: "the call goes through a helper function the writer emits once for each
     operand type, in the manner of Rule 11.12's helpers". Surface §38's determinism row gives
     `smoothstep` as `inherited`, with the formula `t = clamp((x - edge0) / (edge1 - edge0), 0, 1)`.
     The proposal says that the row and `src/core/passes/determinism.ts` gain the equal-edge value.
   - Fact. The prototype inserts a function declaration in the `postLower` step of the backend
     (`src/core/backends/smoothstep-helper.ts` of #1884). That step runs after the optimizer,
     `grad`, the lint rules and the determinism analysis. These read the bare `smoothstep`.
   - Example an author writes: `smoothstep(a, b, uv.x)` in a function that `grad` differentiates.
   - Option 1. At the writer or in `postLower`, as the prototype. The analyses see `smoothstep`.
     Each must know the equal-edge value by itself: the determinism row, the `grad` derivative.
     The oracle already does.
   - Option 2. An IR rewrite before the analyses. They see the `select` form, and `grad`
     differentiates it as written. Cost: the optimizer and the inliner see a larger expression at
     every non-constant call. The effect on goldens and size was not measured.
   - Rests on: decision D4 and the accepted text for the helper. Option 1 is the accepted text.
     Option 2 changes where the text places the helper. It reverses no decision D1 to D12.
   - Risk of 1: an analysis disagrees with the writer. Risk of 2: larger IR, an unmeasured cost.
   - Undo: possible before the implementation.
   - **Recommendation (proposal): option 1**, with the value of `grad` at equal edges read and
     measured first. Reason: it is the accepted text, and the cost of option 2 is not measured.

5. Decided (D17): option 1. Q5. The criterion of the pass at a class D boundary.
   - Action: choose the criterion by which the pass decides that a class D operation is outside
     its domain.
   - Fact (read in `src/compiler/ts/loop-bound/const-proofs.ts`). `constCallOutsideDomain` folds
     each argument twice: once with the exact (f64) value, once with `Math.fround` at each step.
     It reports a call only when both values are outside the domain, in the same component. For
     `normalize` it requires both to be the zero vector. If either fold has no constant value, it
     reports nothing. The prototype's pass decides with `Math.fround` values only.
   - Example an author writes: `acos(1.0000000001)` through a helper. The f64 value is above 1.
     The f32 value is exactly 1.
   - Option 1. The pass binds when the exact value or the f32 value is outside the domain. It binds
     more. Binding a call inside the domain does not change the value, since the device evaluates
     it at run time. Cost: one `let`.
   - Option 2. The f32 value only, as the prototype.
   - Option 3. The criterion of the front end exactly: both values outside.
   - Not measured: which value Tint uses at this boundary. It decides which option leaves no
     refused constant.
   - Rests on: P1 (no refused constant expression remains). No rule found that forbids binding a
     call inside the domain. No entry is reversed.
   - Risk of 1: more `let` text. Risk of 2 and 3: a refused constant may remain at the boundary.
   - Undo: possible; the value does not change.
   - **Recommendation (proposal): option 1**, pending the Tint measurement.

#### A1.7 Deviations of the prototype from the accepted text

| Deviation                                                                                                          | Disposition                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| The GLSL ES 3.00 helper uses `mix`, not the ternary of row C2                                                      | Closed by D13: the implementation writes the ternary.                                                                                |
| The helper is inserted in `postLower`, not before the analyses                                                     | Closed by D16: the place of the prototype holds.                                                                                     |
| `constCallOutsideDomain` is kept                                                                                   | Proposed correction A1.3 (b).                                                                                                        |
| Matrix constants are not read as constants                                                                         | Proposed correction A1.3 (a). It is an implementation gap of the prototype.                                                          |
| The pass binds the first operand. The text says "one" operand                                                      | Closed: inside the text.                                                                                                             |
| The settled value of a vector is one vector comparison converted to float, `vec2<f32>((uv > vec2<f32>(0.5, 0.5)))` | Closed: the per-component value is the same. Tint and ANGLE accepted the scalar form. The value of the vector form was not measured. |

#### A1.8 Effect on the status of the proposal

- Status: `status: accepted` does not change.
- Decisions D1 to D12 and P1 to P8 stay as written. A1.3 proposes corrections of fact to P4 and to
  three sections. They take effect only when the owner approves them.
- Questions Q1 to Q5 are decided (D13 to D17). What stays open is listed in the first lines of
  "Open" in "Open items and out of scope".

### Amendment A2. The open deviations of step 2, and the questions they put (2026-12-02)

**Status of this amendment.** A Claude Code agent session drafted it on 2026-12-02 (UTC). This line
is attribution, not approval. A2.1 records facts. A2.2 to A2.5 are proposals and questions for the
owner. The owner decided the four questions on 2026-12-02 (decisions D18 to D21, in A2.7). The
decided text becomes approved text when the owner says "merge" for the pull request that carries
this amendment (#1911). The status of the proposal stays `accepted`. This amendment changes no text
of decisions D1 to D17, of P1 to P8 or of amendment A1.

#### A2.1 The status of the steps (fact)

Read on 2026-12-02 with `gh api` and from `origin/main` at
`5a397f81d6fa49d2d492c6d6b39f0fcb0129c3f7`.

| Item                                | Identifier                                                                                                                                          | Status      |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Step 1                              | #1903, merge commit `3596dd6b1e22fc63dd5a58b004364dd30115e653`                                                                                      | done        |
| Step 2                              | #1907, head `42f00e4f52f6d1db7cf15c3ee5965df41ca19a96`, merge commit `b9d01dd76618f63641fc1b19c1da14a230ef9803`                                     | done        |
| Step 3                              | `smoothstep` with equal edges, and the last sentence of Rule 11.27                                                                                  | not started |
| Step 4                              | The front end (decision D8), P8's sentence, surface §52                                                                                             | done        |
| Issue #1876                         | Closed on 2026-12-02 (13:34 UTC), after the merge of #1907                                                                                          | done        |
| Prototype #1884                     | A draft at `27f4abd40cd37287751ea3d17facbcc02c04ad56`. It is never merged                                                                           | open draft  |
| Amendment A2, deviations (a) to (f) | This amendment: (a) in A2.2, (b) in A2.3, (e) in A2.4, the four builtins of P5 in A2.5 as (f). Deviations (c) and (d) stay open until steps 3 and 4 | in progress |

- The delivery record ("Configuration and validation record") names #1904 as step 2, in progress.
  #1904 is closed and was not merged. #1907 replaced it: it holds the commits of #1904 (head
  `5d8ae5e727be302d9e991ad255dcbd1b06d48737`) and one commit of the orchestrating session. Where the
  record says "the merge of #1904", read "the merge of #1907".
- The ceiling of `typeshade/runtime` `bytes`. The owner raised it from 180484 to 180637 on
  2026-12-02, for step 2 only (the delivery record, Bundle sizes). #1907 carries the rise in
  `scripts/bundle-ceiling.json` and in `OWNER_RAISED` of `src/bundle-ceiling-policy.test.ts`.
- The room that is left, read from `scripts/bundle-budget.json` and `scripts/bundle-ceiling.json`
  at that commit of `origin/main`:

  | Number                            | Budget | Ceiling | Room (bytes) |
  | --------------------------------- | ------ | ------- | ------------ |
  | `typeshade/runtime` `bytes`       | 180637 | 180637  | 0            |
  | `typeshade/runtime` `split.total` | 182309 | 182611  | 302          |
  | `typeshade/emit` `bytes`          | 125563 | 125895  | 332          |
  | `typeshade/fuse` `bytes`          | 124180 | 124297  | 117          |
  | `typeshade/fuse` `split.total`    | 124694 | 124888  | 194          |

- Step 3 has no room. The `smoothstep` helper of the prototype #1884 added 508 bytes to
  `typeshade/runtime`, 437 to `typeshade/emit` and 502 to `typeshade/fuse` (A1.4, the column
  "Prototype head" less the column "After settle"). That is above the room of `typeshade/runtime`
  (0), of `typeshade/emit` (332) and of `typeshade/fuse` (117).
- Plan for step 3 (proposal). Step 3 first measures a size-reduced helper against the ceilings. It
  takes the measured number to the owner before it raises a number (`CLAUDE.md`, Merging: a rise
  above a ceiling waits for the owner). This amendment raises no number and proposes no rise.

**Measurement configuration (A2.2 to A2.5).** Date: 2026-12-02. Baseline: `origin/main` at
`5a397f81d6fa49d2d492c6d6b39f0fcb0129c3f7`. Tools: Bun 1.4.4, the Chromium of
`/opt/pw-browsers/chromium-1243/chrome-linux64/chrome` with the launch arguments of
`scripts/gate-browser.ts` (SwiftShader). Tint judged WGSL with `createShaderModule` and
`getCompilationInfo`. ANGLE judged GLSL ES 3.00 with `compileShader`. No hardware GPU was measured.
Sonnet sub-agents of the drafting session made the measurements. The drafting session ran again,
with the same results: the seven `bitcast<f32>` verdicts of A2.2, the eight WGSL values of A2.5,
`bun scripts/bundle-boundary.ts` on each prototype commit, and `bun run bake:goldens` on the two
commits of option 2. The prototypes are drafts that are never merged:

| Prototype                       | Pull request | Branch                                   | Commits                                                                                 |
| ------------------------------- | ------------ | ---------------------------------------- | --------------------------------------------------------------------------------------- |
| Option 1 of A2.4 (an evaluator) | #1913        | `prototype/0156-a2-option1-evaluator`    | `c523785d` (reuses the oracle's table), `1ed793ba` (a table of its own, the head)       |
| Option 2 of A2.4 (a binding)    | #1914        | `prototype/0156-a2-option2-bind-unknown` | `5d3a6495` (variant 2a), `caada0b9` (variant 2b, the head; it replaces the logic of 2a) |

#### A2.2 Deviation (a): `bitcast<f32>` of a constant is bound with a proof (proposal for the owner)

**Proposal.** In P4's table, `bitcast<f32>` leaves the last row ("no proof"). Its new row reads:
checked operand, the argument; the pass proves "accepted" when the bits are no infinity and no NaN
(the exponent field, bits 23 to 30, is not all ones). The pass binds the call only when the bits are
an infinity or a NaN. This is what step 2 delivered (`checkedOperand` of
`src/core/passes/const-bind.ts`).

**Facts.**

- Tint on a constant `bitcast<f32>` in a function body, hand-written WGSL:

  | Constant                    | The bits          | Tint                                                 |
  | --------------------------- | ----------------- | ---------------------------------------------------- |
  | `bitcast<f32>(1065353216u)` | 1.0               | accepts                                              |
  | `bitcast<f32>(2147483648u)` | -0.0              | accepts                                              |
  | `bitcast<f32>(2139095039u)` | the largest `f32` | accepts                                              |
  | `bitcast<f32>(1u)`          | a subnormal       | accepts                                              |
  | `bitcast<f32>(2139095040u)` | an infinity       | refuses: `value inf cannot be represented as 'f32'`  |
  | `bitcast<f32>(4286578688u)` | minus infinity    | refuses: `value -inf cannot be represented as 'f32'` |
  | `bitcast<f32>(2143289344u)` | a NaN             | refuses: `value nan cannot be represented as 'f32'`  |

- The example an author writes. The compiler makes the finite constants itself: the identity of a
  reduction, which a kernel reads through its bits.

  ```ts
  export function k(xs: array<f32>): f32 {
    let s: f32 = 0;
    for (let i: u32 = 0; i < xs.length; i++) {
      s += xs[i];
    }
    return s;
  }
  ```

  |                          | With the proof (delivered)                    | With no proof (P4's last row as accepted)                            |
  | ------------------------ | --------------------------------------------- | -------------------------------------------------------------------- |
  | WGSL of the kernel entry | `var _i0_s: f32 = bitcast<f32>(2147483648u);` | `let _c29 = 2147483648u;` and `var _i0_s: f32 = bitcast<f32>(_c29);` |
  | Tint                     | accepts                                       | accepts                                                              |

- With no proof, `bun scripts/bake-common-modules.ts` rewrites `src/algorithms/face.ts` (3 lines,
  each a baked module). Four tests then fail:
  `src/core/passes/kernel-lower-entries.test.ts` "is -0 for an f32 sum, through its bits" and "is
  the largest finite f32 for an f32 min, and its negative for a max, through their bits",
  `src/fuse.test.ts` "holds a vec4f scratch array in the helper of a group that ends in a reduction
  (F6)", and `src/core/fuse-entry.test.ts` "runs the calls before the last as a prologue of the
  helper, which takes the index as its parameter". The delivery record names a fifth, the baked
  algorithms face of `src/common-modules.test.ts`. This measurement baked the face again first, so
  that test passed here; it was not run against the face of `main`.
- An author can also write the call: `bitcast<f32>(u32(0x3f800000))`. With the proof the WGSL holds
  `bitcast<f32>(1065353216u)`, and Tint accepts it.

**A deviation that the independent review found (fact): the vector form is not bound.** The
drafting session measured it again on `origin/main` at `5a397f81`.

- `checkedOperand` tests `fn === 'bitcastF32'` only. The front end also makes `bitcastVec2F32`,
  `bitcastVec3F32` and `bitcastVec4F32` (`src/compiler/ts/lower/expression-call/bit-builtins.ts`).
  P4's table names `bitcast<f32>` only.
- The example an author writes: `b(0x7f800000)` with
  `function b(x: u32): f32 { return bitcast<vec2>(vec2u(x, 0)).x; }`. Both halves accept it.
- The WGSL of `main`: `bitcast<vec2<f32>>(vec2<u32>(2139095040u, 0u)).x`, with no `let`. Tint
  refuses it: `value inf cannot be represented as 'f32'`.
- This is deviation (g) of step 2: P1 is not met for a vector `bitcast` whose constant bits hold an
  infinity or a NaN. Status: open. Next action: the row of Q6 covers each component of a vector
  `bitcast` too, and a pull request with `Change: 0156` binds it, when the owner accepts Q6. The
  cost in bytes was not measured; `typeshade/runtime` `bytes` has no room (A2.1).
- **Inference**, read in the prototypes and not run: option 2a of A2.4 binds this form, and options
  1 and 2b do not.

**The item for the owner.**

1. Decided (D18): accept, for the scalar form as shown. Q6. Accept the proof as part of P4, for the scalar form and for each component of a vector form.
   - Action: approve the new row above.
   - Reason: P4's first sentence already says that the pass binds "unless it proves that the target
     accepts it". Tint accepts every finite bit pattern that was measured. With no proof, the pass
     binds calls that need no binding and changes the baked modules.
   - Risk: four finite bit patterns were measured, not every one. **Inference:** Tint refuses a
     scalar `bitcast<f32>` only for an infinity or a NaN, as its three messages say. The vector
     form is a deviation of its own (below).
   - Undo: possible. The other form has the same value and Tint accepts it.
   - Rests on: P1, P4 (first sentence), OD-3. It reverses no entry of `docs/owner-decisions.md` and
     no decision D1 to D17.
   - **Recommendation (proposal): accept.** No two rules or decisions point different ways here.

#### A2.3 Deviation (b): the `let` is declared at the top of the function (proposal for the owner)

**Proposal.** P2's words "a `let` declared before the statement that holds it" read: "a `let`
declared at the top of the function that holds it". The rest of P2 stays.

**Facts.**

- The example an author writes:

  ```ts
  function root(a: f32): f32 {
    return sqrt(a);
  }
  @fragment
  export function fs(uv: location<0, vec2>): vec4 {
    let c = uv.x * 2;
    if (uv.y > 0.5) {
      for (let i = 0; i < 3; i++) {
        c = c + root(-1) * f32(i);
      }
    }
    return vec4(c, 0, 0, 1);
  }
  ```

- Before, the text P2 describes (hand-written from the delivered text; Tint accepts it):

  ```wgsl
  var c: f32 = (uv.x * 2.0);
  if ((uv.y > 0.5)) {
    let _c3 = -1.0;
    let _cse0 = sqrt(_c3);
    c = (c + (_cse0 * 0.0));
    c = (c + _cse0);
    c = (c + (_cse0 * 2.0));
  }
  return vec4<f32>(c, 0.0, 0.0, 1.0);
  ```

- After, the text step 2 emits (Tint accepts it):

  ```wgsl
  let _c3 = -1.0;
  var c: f32 = (uv.x * 2.0);
  if ((uv.y > 0.5)) {
    let _cse0 = sqrt(_c3);
    c = (c + (_cse0 * 0.0));
    c = (c + _cse0);
    c = (c + (_cse0 * 2.0));
  }
  return vec4<f32>(c, 0.0, 0.0, 1.0);
  ```

- The GLSL ES 3.00 has the same place: `float _c3 = -1.0;` is the first statement of `main`.
- The delivery record says "The choice is for size." No measured number is recorded for the
  difference, in the record or in the bodies of #1904 and #1907. This amendment did not measure it.
- **Inference:** the size meant is the size of the compiler. A `let` at the top needs no code that
  finds the statement of an operation and inserts before it in a nested block.

**The item for the owner.**

1. Decided (D19): accept. Q7. Accept the top of the function as the place of P2.
   - Action: approve the new words above.
   - Reason: P2 already says that a constant "has no effect and one value, so its `let` is correct
     before any statement". The top of the function is before every statement.
   - Risk: the emitted text is harder to read, since the `let` is far from its use. OD-9 records
     that cost already ("the emitted code does not have to look like the source"). No value changes.
   - Undo: possible. It changes no value and, as measured in step 2, no golden.
   - Rests on: P2, OD-9. It reverses no entry and no decision D1 to D17.
   - **Recommendation (proposal): accept.** No two rules or decisions point different ways here.

#### A2.4 Deviation (e): a constant call that the evaluator does not know (question for the owner)

**The defect (fact).** The pass reads an operand as a constant only when `constValue`
(`src/core/passes/const-value.ts`) gives it a value. For a float builtin, `constValue` knows `exp`,
`exp2`, `pow`, `cosh`, `sinh`, `ldexp` and `degrees`, and the domains of class D. An operand such as
`sin(0.)` has no value, so the pass does not check the call that holds it. Both halves accept the
programs below, and Tint refuses the WGSL of `main`. P1 and the first sentence of Rule 11.27 are not
met for them.

```ts
function h(a: f32): f32 {
  return sqrt(sin(a) - 2);
}
function g(a: f32): f32 {
  return acos(sqrt(a));
}
// in the entry: h(0) and g(4)
```

| Call   | WGSL on `main`           | Tint on `main`                                                                 |
| ------ | ------------------------ | ------------------------------------------------------------------------------ |
| `h(0)` | `sqrt((sin(0.0) - 2.0))` | refuses: `sqrt must be called with a value >= 0`                               |
| `g(4)` | `acos(sqrt(4.0))`        | refuses: `acos must be called with a value in the range [-1 .. 1] (inclusive)` |

Two in-domain calls show what each option does to a program that works today: `w(1)` with
`w(a) = sin(a) * 2`, and `v(0)` with `v(a) = sqrt(cos(a))`.

**The options, as measured.** Each prototype changes only the pass. ANGLE accepted every text below.

| Option                                                                                                | WGSL of `h(0)`; of `g(4)`                                                     | WGSL of `w(1)`; of `v(0)`                                              | Tint on the two examples | Still refused by Tint (measured)                                              |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------- |
| 1. A general evaluator: `constValue` gives a value to the float builtins, in `f32` steps (`1ed793ba`) | `let _c1 = (sin(0.0) - 2.0);` `sqrt(_c1)`; `let _c1 = sqrt(4.0);` `acos(_c1)` | unchanged: `(sin(1.0) * 2.0)`; `sqrt(cos(0.0))`                        | accepts both             | `g(1.0000000001)`: the text `acos(sqrt(1.0000000001))`                        |
| 2a. Bind the last argument of any float builtin call over constants that has no value (`5d3a6495`)    | `let _c1 = 0.0;` `sqrt((sin(_c1) - 2.0))`; `let _c1 = 4.0;` `acos(sqrt(_c1))` | `let _c1 = 1.0;` `(sin(_c1) * 2.0)`; `let _c1 = 0.0;` `sqrt(cos(_c1))` | accepts both             | none found                                                                    |
| 2b. Bind an operand of no value only where the pass checks the call that holds it (`caada0b9`)        | as option 1                                                                   | `(sin(1.0) * 2.0)` unchanged; `let _c1 = cos(0.0);` `sqrt(_c1)`        | accepts both             | `(cos(1.0) + 3.0) * 3e+38 * 10.0` and `1.0 / sin(0.0)`, each through a helper |
| 3. Leave it, as a recorded limit with an issue                                                        | as on `main`                                                                  | unchanged                                                              | refuses both             | both examples                                                                 |

- The form option 1 leaves. The evaluator rounds each step to `f32`, so `sqrt(1.0000000001)` is 1
  for it, inside the domain of `acos`. Tint evaluates the literals more exactly and refuses:
  `acos must be called with a value in the range [-1 .. 1] (inclusive)`. Decision D17 has the same
  boundary for one call; here it is nested. **Inference:** an evaluator that also keeps the exact
  value at each step would close it. That was not tried.
- Option 1 leaves these builtins with no value (read in the code of `1ed793ba`, not run):
  `pack…` and `unpack…`, `quantizeToF16`, `determinant`, `transpose`, `refract`, `modf`, `frexp`, a
  vector conversion, and the integer builtins other than `abs`, `sign`, `min`, `max`, `clamp` and
  `~`. A nested call over one of them stays as on `main`.
- The forms option 2b leaves. It does not look at a float operator whose operand has no value.
  Tint's messages: `value 10620906917604418588973852943679657869312.0 cannot be represented as
'f32'` and `'1.0 / 0.0' cannot be represented as 'abstract-float'`. **Inference:** a 2b that also
  binds for an operator comes close to 2a in the goldens it changes. That was not tried.
- Option 2a accepted each form that 2b and option 1 leave. The independent reviewer ran
  `g(1.0000000001)` on it: the WGSL is `let _c1 = 1.0000000001;` and `acos(sqrt(_c1))`, and Tint
  accepts it.

**The measured cost.** `bun scripts/bundle-boundary.ts`, gzip bytes; `bun run bake:goldens`.

| Number                                                     | `main` (budget) | Ceiling | Option 1 (`1ed793ba`) | Option 2a (`5d3a6495`)           | Option 2b (`caada0b9`)     |
| ---------------------------------------------------------- | --------------- | ------- | --------------------- | -------------------------------- | -------------------------- |
| `typeshade/runtime` `bytes`                                | 180637          | 180637  | 181231 (594 over)     | 180802 (165 over)                | 180858 (221 over)          |
| `typeshade/runtime` `split.total`                          | 182309          | 182611  | 182845 (234 over)     | 182438 (inside)                  | 182484 (inside)            |
| `typeshade/emit` `bytes`                                   | 125563          | 125895  | 126049 (154 over)     | 125703 (inside)                  | 125731 (inside)            |
| `typeshade/fuse` `bytes`                                   | 124180          | 124297  | 124694 (397 over)     | 124296 (inside, 1 left)          | 124340 (43 over)           |
| `typeshade/fuse` `split.total`                             | 124694          | 124888  | 125190 (302 over)     | 124776 (inside)                  | 124847 (inside)            |
| Golden files changed                                       | 0               |         | 0                     | 47 (178 lines added, 85 removed) | 38 (108 added, 50 removed) |
| `src/algorithms/face.ts` baked                             | no change       |         | not run               | changes (3 lines)                | no change                  |
| Tests of `src/core/passes` and the const-bind tests (2067) | pass            |         | pass                  | 10 fail                          | 3 fail                     |

- "Over" and "inside" are against the ceiling. Each of the options 1, 2a and 2b is over the budget of
  each number it raises. Option 3 changes no number.
- `typeshade/algorithms` and `typeshade/random` do not change under any option.
- Option 1 with the oracle's table (`c523785d`) measures 194608 bytes for `typeshade/runtime`,
  13971 over the ceiling. The table of its own (`1ed793ba`) is the smaller form.
- The 47 files of option 2a are 21 `.wgsl`, 20 `.glsl` and 6 `.diff`. The 38 files of option 2b are
  16, 16 and 6. An example of 2a, from the golden `bit-bump`: `let toLight = normalize(vec3<f32>(-0.4,
0.5, 0.75));` becomes `let _c31 = vec3<f32>(-0.4, 0.5, 0.75);` and `let toLight = normalize(_c31);`.
  An example of 2b, from `capsule-corp-namek-class`: `sqrt((1.0 - (BELLY_Y * BELLY_Y)))` becomes
  `let _c43 = (1.0 - (BELLY_Y * BELLY_Y));` and `sqrt(_c43)`.
- The failing tests of 2a and 2b expect the text of `main` (for example
  `bitcast<f32>(bitcast<u32>(0.0))` of the `fp64` lowering). An implementation changes those
  expectations or narrows the binding. Neither was done. The prototypes were not written for size.
- Not run for any option: the whole unit suite, `bun run gate:compile` over the examples,
  `scripts/gpu-differential.ts`, and any device value.

**The cost at run time of a bound in-domain call.** Under 2a, a call over constants that Tint
folds today (`normalize(vec3<f32>(-0.4, 0.5, 0.75))`, `sin(1.0)`) is evaluated when the shader runs.

- **Inference:** the cost is one evaluation of the builtin for each run of the statement, unless the
  compiler of the driver folds the `let`. No device time was measured. The accepted text makes the
  same inference for one `let` ("a driver's compiler folds it", The candidate emit forms).
- **Fact (A2.5):** for `acos`, `exp`, `cosh` and `sinh` the value at run time differs from the
  folded value by 2 to 388 units in the last place on SwiftShader. A bound in-domain call therefore
  may change its value in the last bits. The goldens hold text, not values, so they do not show it.
- `docs/compiler-owns-performance.md` proposes that a program "never becomes slower without a
  signal". It is a proposal, not a rule (that document: "No rule states the other half").

**What each option rests on, its risk and its undo.**

| Option | Rests on                                                                                                                 | Risk                                                                                                                                                                                                                              | Undo                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1      | P1 and Rule 11.27; OD-3 and OD-9 (the compiler does the work); P4 ("the same evaluator, over the builtin's formula")     | Five numbers of the table go over their ceilings. A nested call at a boundary stays refused, and so does a call over a builtin with no value. P1 is still not met in full                                                         | Possible. It changes no golden and no value                          |
| 2a     | P1 and Rule 11.27; OD-3 and OD-9; form (a1) of the accepted text                                                         | One number goes over its ceiling. 47 goldens change. In-domain calls move to run time, with the cost and the last-bit change above                                                                                                | Possible. The goldens are baked again                                |
| 2b     | P1 and Rule 11.27 in part; OD-3 and OD-9                                                                                 | Two numbers go over their ceilings. 38 goldens change. The operator forms stay refused, so P1 is still not met                                                                                                                    | Possible. The goldens are baked again                                |
| 3      | The ceilings (`CLAUDE.md`, Merging: "Never raise a number of `scripts/bundle-ceiling.json`"; a rise waits for the owner) | Both halves accept a program that fails when the device creates the shader, with Tint's words and no diagnostic of TypeShade. OD-9 allows a refusal only with a diagnostic that says so. The mutant arm (#1789) can find it again | Possible. An issue records the limit, and an option can follow later |

**The item for the owner.**

1. Decided (D21): option 1 as the base, with two additions and a condition (A2.7). Q8. Choose how the compiler treats a constant call that its evaluator does not know.
   - Action: choose option 1, 2a, 2b or 3.
   - **No recommendation.** An accepted rule and a limit that only the owner changes point
     different ways (`CLAUDE.md`, The language design rules are normative). The independent review
     reads this as a rule against a cost, not as a rule against a rule (A2.8, finding 4). Both
     readings leave the choice to the owner.
     - Rule 11.27 and P1: "A function of an emitted module must hold no constant expression that its
       target refuses to evaluate". OD-3 and OD-9 make this the compiler's work. Options 1, 2a and
       2b follow it. Only 2a met it for every form that was measured.
     - The ceilings of `scripts/bundle-ceiling.json`, which only the owner raises (`CLAUDE.md`,
       Merging). `typeshade/runtime` `bytes` has 0 bytes of room, so options 1, 2a and 2b each need a
       rise: 594, 165 or 221 bytes as the prototypes measure. Only option 3 needs no rise.
     - A rise is no reversal of a rule. It is a path that exists: the owner raised this ceiling by
       153 bytes for step 2 on 2026-12-02. Options 1, 2a and 2b therefore reverse no rule and no
       entry; each needs the owner's approval of its measured number.
     - Option 3 leaves the first sentence of Rule 11.27 false for these forms, knowingly. The rule
       stays as written, and the gap is recorded as open work with an issue. Option 3 proposes no
       design: it is the state of `main` today.
   - The example for each side: `h(0)` above. Under Rule 11.27 it compiles and Tint accepts it, at
     the cost of the row of the option. Under the ceilings it stays as on `main`: both halves accept
     it and Tint refuses the WGSL.
   - A second question follows from 2a and is the owner's too: 2a moves in-domain calls to run
     time (47 goldens). No rule forbids it; the proposal of `docs/compiler-owns-performance.md`
     reads against it.
   - If the owner chooses 1, 2a or 2b: the implementing pull request first measures a size-reduced
     form, and takes the measured number to the owner before it raises a ceiling. This amendment
     raises no number.
   - Checked against OD-1 to OD-12. Options 1, 2a and 2b reverse no entry. Option 3 reads against
     OD-9: a form is refused "and the diagnostic says so", and under option 3 both halves accept the
     form and Tint fails it with its own words. It is listed as what holding the ceilings costs, not
     as a design. `CLAUDE.md` (The owner's decisions): a cost that an entry makes "never becomes a
     reason to change the design against the entry"; by that sentence the bytes are a cost of OD-9
     and of Rule 11.27. Which option carries that cost is still the owner's choice. OD-12 speaks of
     a form the front end refuses; no option adds a refusal.
   - Other forms, named by the independent review and not measured:
     - Reduce size elsewhere by the bytes an option needs (165 for 2a), and take the option with no
       rise. The owner was shown this path for step 2. Step 3 wants the same room (A2.1).
     - Option 2a, narrowed so that it does not bind a call whose arguments are all literals and
       whose value needs no check. **Inference:** fewer than 47 goldens change.
     - Option 1 with an evaluator that keeps the exact value and the `f32` value. **Inference:** it
       closes `g(1.0000000001)` and costs more than the 594 bytes of option 1.
     - The helper stays a function for such a call (form (c) of the accepted text). The pass needs
       the same test to find the call, and P2 chose (a1) over (c).
     - A diagnostic of the front end for the form. Not realistic: the source is valid until the
       inliner puts the constant in, and decision D1 did not choose a refusal by optimization level.
   - Undo: each option can be undone, as its row says. No release exists (OD-6).

#### A2.5 (f): a constant call inside its domain is folded to another value in the last bits (question for the owner)

**Facts.**

- The delivery record measured four builtins on ANGLE (P5: the values inside the domains). This
  amendment measured the same four in WGSL, from a compute pipeline on SwiftShader, as a constant
  and with the argument read from a storage buffer:

  | Call        | WGSL constant      | ANGLE constant (the record) | Run time, WGSL and GLSL ES 3.00 | Constant against run time | `Math.fround` of the exact value |
  | ----------- | ------------------ | --------------------------- | ------------------------------- | ------------------------- | -------------------------------- |
  | `acos(0.5)` | 1.0471975803375244 | 1.0471975803375244          | 1.0471513271331787              | 388 units (4.63e-5)       | 1.0471975803375244               |
  | `exp(1.)`   | 2.7182817459106445 | 2.7182817459106445          | 2.7182822227478027              | 2 units                   | 2.7182817459106445               |
  | `cosh(1.)`  | 1.5430806875228882 | 1.5430805683135986          | 1.5430808067321777              | 1 unit (WGSL), 2 (ANGLE)  | 1.5430806875228882               |
  | `sinh(1.)`  | 1.175201177597046  | 1.175201177597046           | 1.175201416015625               | 2 units                   | 1.175201177597046                |

  A unit is one unit in the last place of an `f32` at that value.

- Tint folds too. The difference is not one that "only ANGLE" makes, as P5 words it. For `cosh(1.)`
  the two targets fold to values one unit apart.
- On Tint the folded value is the more exact one: for each call, Tint's constant equals
  `Math.fround` of the exact value. On ANGLE that holds for `acos`, `exp` and `sinh`; ANGLE's
  constant for `cosh(1.)` is one unit below it, as far from it as the run-time value is. The delivery record wrote "a few units in the last place"; for `acos(0.5)` the
  measured difference is 388 units.
- The stated accuracy, WGSL (https://www.w3.org/TR/WGSL/, section 15.7.4 "Floating Point Accuracy",
  the table of concrete floating point built-in functions, read on 2026-12-02), for `f32`:
  - `acos(x)`: "The worse of: Absolute error 6.77×10⁻⁵; Inherited from atan2(sqrt(1.0 - x \* x), x)".
  - `exp(x)`: "3 + 2 \* |x| ULP".
  - `cosh(x)`: "Inherited from (exp(x) + exp(-x)) \* 0.5". `sinh(x)`: "Inherited from (exp(x) -
    exp(-x)) \* 0.5".
- The stated accuracy, GLSL ES 3.00 (The OpenGL ES Shading Language 3.00, section 4.5.1 "Range and
  Precision"). The Khronos registry refused the request (HTTP 403), so the text was read from the
  copy in `KhronosGroup/OpenGL-Registry` on GitHub (`specs/es/3.0/GLSL_ES_Specification_3.00.pdf`):
  - `exp (x), exp2 (x)`: "(3 + 2 \* |x|) ULP".
  - "Built-in functions not listed above and not defined as equations of the above have undefined
    precision. These include, for example, the trigonometric functions and determinant."
  - Section 8.1 gives `sinh` and `cosh` as equations of `exp`, and gives `acos` no accuracy.
    **Inference:** `sinh` and `cosh` inherit the bound of `exp`, and `acos` has no stated bound.
- Each measured value is inside the WGSL bound. `acos(0.5)` at run time is 4.62e-5 from the exact
  value, below 6.77e-5. `exp(1.)` at run time is 2 units from the rounded exact value, inside 5. For
  `cosh` and `sinh` the bound is an expression. **Inference:** about 6 units at 1; the measured 1
  and 2 are inside.
- The oracle calls `LIBM.acosF64` and its like (`src/core/cpu-runtime/builtin-tables.ts`). Its
  `f32` value for the four calls was not measured here.
- What the options of A2.4 do to these four calls. Option 2a binds `acos(0.5)`, since `acos` inside
  its domain has no value in the pass: through a helper it emits `let _c1 = 0.5;` and `acos(_c1)`.
  It does not bind `exp(1.)` and `cosh(1.)`, since the pass evaluates them (fact: the independent
  reviewer ran the three on `5d3a6495`; `sinh(1.)` was not run). Options 1, 2b and 3 bind none of
  the four (**inference**, read in the code of the prototypes, not run).

**The item for the owner.**

1. Decided (D20): option 2, with a condition (A2.7). Q9. Decide whether such a constant call is inside P5 and Rule 11.27.
   - Action: choose option 1 or option 2.
   - Option 1. Bind these too. The pass binds an operand of every constant float builtin call
     whose folded value can differ from its run-time value. The author's `acos(0.5)` emits
     `let _c0 = 0.5;` and `acos(_c0)`, and gives 1.0471513271331787 on the measured device, where
     it gives 1.0471975803375244 today.
   - Option 2. Leave them, and narrow the words. P5 and Rule 11.27 say "evaluates to another value
     than the operation has at run time". The new words: "evaluates to a value outside what the
     stated accuracy of the operation allows at run time". The author's `acos(0.5)` emits
     `acos(0.5)` as today, with the folded value. `pow(-2.0, 2.0)` folded to 0 stays inside the
     rule: the operation has the value 4.
   - Cost of 1: not measured. **Inference:** at least the 47 goldens of option 2a of A2.4, more
     bytes in the pass, and each such call evaluated when the shader runs. Cost of 2: an edit of
     the sentence of Rule 11.27 and of P5, in the pull request of step 3 or step 4; no code changes.
   - **No recommendation: two texts point different ways.**
     - Rule 11.27 as written: a function holds no constant expression that its target "evaluates to
       another value than the operation has at run time". Read by the letter, 388 units are
       another value, and option 1 follows.
     - Principle A of decision D4 (OD-9: "the same result, the same values the host sees";
       `changes/README.md`: "the GPU computes what the CPU oracle computes"). On Tint the folded
       value is the exactly rounded one, and the run-time value is the less exact one. Option 1
       replaces the first with the second. (For `cosh(1.)` on ANGLE the two are equally far.) The stated accuracy of WGSL allows both values, so neither is wrong
       for the target. Option 2 follows.
   - Risk of 1: the value of a program that runs today changes in the last bits, towards the less
     exact value, and by device. Risk of 2: one program gives two values for one call, by whether
     its argument is a constant or a value of run time; the difference was 388 units for `acos(0.5)`
     on the measured device. No gate reports it today.
   - Tie to Q8: under option 2a of A2.4, `acos(0.5)` is bound and `exp(1.)` is not, so 2a answers
     Q9 for some builtins and not for others. If the owner chooses 2a, Q9 decides whether that is
     wanted.
   - Decision D6 bears on this, and it can be read two ways. D6: decision D4's principle "does not
     extend to the other run-time differences in this proposal", since each of them exists today
     for operands computed at run time. Reading 1: D6 covers Q9 too, and it leans to option 2, with
     a follow-up in the manner of F2. Reading 2: D6 speaks of the device against the oracle; Q9 is
     about a constant against a run-time value on one device, which D6 did not have before it. This
     amendment does not choose between the readings.
   - The origin of the words of Rule 11.27. The clause "or evaluates to another value than the
     operation has at run time" was written for `pow(-2.0, 2.0)` folded to 0 against 4 (P5, decision
     D3). No last-bit difference was measured when the owner accepted it.
   - Other forms, named by the independent review and not measured:
     - The compiler folds such a call itself, to the oracle's value (OD-9, addition of 2026-11-17:
       "What the compiler can decide at compile time, it may evaluate and replace with a constant").
       It needs the evaluator of option 1 of A2.4. A run-time argument still gives the other value.
     - Bind only a builtin whose stated bound is large, such as `acos`. It needs a threshold, and no
       document gives one.
     - Option 2 with a follow-up, in the manner of F2 of decision D6.
   - Checked against OD-1 to OD-12 and D1 to D17: neither option reverses an entry. D6 is named
     above.
   - Undo: possible for both. Option 2 changes a sentence. Option 1 changes goldens.

#### A2.6 Effect on the status of the proposal

- Status: `status: accepted` does not change.
- Decisions D1 to D17, P1 to P8 and amendment A1 stay as written. A2.2 and A2.3 propose new words
  for one row of P4 and for one clause of P2. They take effect when the owner approves them.
- The four questions as this amendment put them: Q6 (A2.2, recommended: accept), Q7 (A2.3,
  recommended: accept), Q8 (A2.4, no recommendation: Rule 11.27 against the ceilings), Q9 (A2.5, no
  recommendation: the letter of Rule 11.27 against principle A, with two readings of decision D6).
  The owner decided each on 2026-12-02 (decisions D18 to D21, in A2.7). No question of A2 is open.
- Deviations of the delivery record after the decisions:
  - (a) is made part of the approved text by D18, for the scalar form.
  - (b) is made part of the approved text by D19.
  - (c) and (d) are open until steps 3 and 4.
  - (e) is open. D21 gives the design. Next action: the prototype that is the condition of D21.
  - (g), the vector `bitcast` of A2.2, is new and open. The owner was not shown it (A2.7).
- The four builtins of P5 are closed by D20: they stay folded. Open from D20: the edit of the
  sentence of Rule 11.27 and of P5, and the measurement of the oracle's value (A2.7).
- The independent review of this amendment is recorded in A2.8.

#### A2.7 Decisions D18 to D21 (the owner, 2026-12-02, relayed by the orchestrating session)

**How the decisions were made, as relayed.** The orchestrating session showed the owner the four
questions as A2 states them. The owner said: "흠.. 정답이 있을 것 같은데" (there seems to be a right
answer). The orchestrating session then gave its recommendation, labelled as one. The owner
answered: "승인" (approved). For Q6 and Q7 the recommendation is the one of this amendment. For Q8
and Q9 this amendment gave none; the recommendation came from the orchestrating session, after the
owner asked. The session that drafted this text did not hear the owner. It records each decision as
the orchestrating session relayed it.

- **D18 (Q6): accept.** `bitcast<f32>` of a constant is bound only when the bits are an infinity or a
  NaN. P4's row for `bitcast<f32>` reads as A2.2 proposes. Not chosen: the row as accepted (bind
  every such call). Its cost: calls that need no binding are bound, and the baked modules change.
- **D19 (Q7): accept.** The `let` is declared at the top of the function. P2 reads as A2.3 proposes.
  Not chosen: the `let` directly before the statement. Its cost: code in the pass that finds the
  statement, with no change of a value.
- **D20 (Q9): option 2.** A constant call inside its domain stays folded.
  - The reason given to the owner, as relayed: the folded value is the exactly rounded one and the
    run-time value is the less exact one; Rule 11.27 was written to stop a wrong value
    (`pow(-2.0, 2.0)` folded to 0), not a more exact one; binding would do work to replace the
    better value with the worse, against principle A of decision D4.
  - The words of P5 and of Rule 11.27 narrow to "a value outside what the stated accuracy of the
    operation allows at run time". The text of the rule changes in the implementing pull request of
    step 3 or step 4 (A2.5, option 2).
  - Condition: the oracle's `f32` value for the four calls is not measured. An implementing pull
    request measures it, against the folded value and the run-time value.
  - Not chosen: option 1 (bind these too). Its cost: goldens change, and the value of a working
    program moves in the last bits, by device.
- **D21 (Q8): option 1 as the base, with two additions.**
  - The principle, as relayed: where the pass knows the value, it binds only what the target really
    refuses, so no golden and no value of a working program changes.
  - Addition (i). Where an operand holds a builtin with no value in the pass, the pass binds only if
    the call that holds it is one the pass checks. This is the manner of option 2b, as an exception
    path only.
  - Addition (ii). A nested call at a boundary follows the criterion of decision D17 (the exact
    value or the `f32` value outside the domain binds), carried through the nesting.
  - Not chosen: option 2a. It moves in-domain calls that fold correctly today to run time, which
    D20 decided against. Not chosen: option 3. Both halves would accept a program that fails on the
    device with no diagnostic of TypeShade (OD-9). Option 2b alone is not chosen: it is used as the
    exception path of (i).
  - Condition: this combination has no prototype. Before the implementation, a prototype measures
    its bundle sizes, written for size, and its count of changed goldens. The measured numbers go
    to the owner, with the question of the ceiling, before any ceiling rises. The inference to
    test: close to 0 goldens, and fewer bytes than the 594 over the ceiling that option 1 measured.
    If the numbers differ from that inference, the question returns to the owner.
- **The ceilings.** The owner approved no new rule. An implementing pull request measures a
  size-reduced form and takes the number to the owner, as now. This amendment raises no number.

**What the decisions did not have before them (fact).** The orchestrating session relayed the
decisions at 14:53 UTC, on the text of commit `70f660eed7907a612cceb1eb89dc0ae8fc6aba51`. The
independent review (A2.8) was folded into the text after that, in commit
`25f40e2988ade13a006dc3caac43c2c0de286a0d`. Three of its findings bear on a decision:

- D20's reason says that the folded value is the exactly rounded one. That is measured on Tint for
  the four calls, and on ANGLE for `acos`, `exp` and `sinh`. ANGLE's constant for `cosh(1.)` is one
  unit from it, as far as the run-time value is (A2.5). The reason holds for seven of the eight
  measured constants.
- D18 was shown the scalar `bitcast<f32>`. The vector form (deviation (g), A2.2) was found by the
  review. **Inference:** a vector `bitcast` whose constant bits hold an infinity or a NaN is bound
  by the same row, for each component; the owner was not asked. Under D21, addition (i) does not
  cover it: the pass knows the bits. It is a gap of the check of step 2.
- D21's reason against option 3 is the one the review states too (OD-9). Q9's two readings of
  decision D6 were added after the decision; D20 is the first of them in effect.

Next action: the orchestrating session shows the owner these three points with the final text,
before it asks for "merge".

#### A2.8 Independent review record of amendment A2

Reviewer: a Claude Code sub-agent (Sonnet) that did not write this amendment, started by the
drafting session on 2026-12-02 at the request of the orchestrating session. Revision reviewed:
commit `70f660eed7907a612cceb1eb89dc0ae8fc6aba51` of #1911. It read A2 against
`docs/owner-decisions.md`, `changes/README.md`, the code of step 2 and the diffs of #1913 and #1914.
The drafting session measured finding 1 again itself. It answered the findings of fact and chose
nothing on Q8 or Q9.

| #   | Severity   | Finding                                                                                                                                                                                                                     | Answer                                                                                                                                                                                            |
| --- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | should-fix | A vector `bitcast` of constant bits that hold an infinity is not bound, and Tint refuses it. Neither P4 nor A2.2 covers it.                                                                                                 | Fixed as a record: A2.2 states it as deviation (g), open, with the measured text. Q6 names the vector form. No code changes in this amendment.                                                    |
| 2   | should-fix | A2.5 and Q9 do not name decision D6, which answered a related question.                                                                                                                                                     | Fixed: Q9 states D6 and both readings of it, and chooses neither.                                                                                                                                 |
| 3   | should-fix | "The folded value is the exactly rounded one" holds for Tint. ANGLE's constant for `cosh(1.)` is one unit from it.                                                                                                          | Fixed: the fact and the sentence of Q9 name Tint, and state the `cosh` case of ANGLE.                                                                                                             |
| 4   | should-fix | "Two rules point different ways" overstates Q8. A rise of a ceiling is an existing path that the owner used for step 2. The choice is an accepted rule against a measured cost. Option 3 leaves Rule 11.27 false knowingly. | Fixed in part: Q8 states that a rise reverses no rule and that option 3 leaves the rule's sentence false. Kept: no recommendation, since the orchestrating session asked for none on Q8.          |
| 5   | should-fix | Option 3 reads against OD-9, and `CLAUDE.md` forbids an option that reverses an entry.                                                                                                                                      | Fixed: Q8 states that option 3 reads against OD-9, that it is the state of `main` and no design, and the sentence of `CLAUDE.md` on a cost of an entry. Open for the owner: whether to strike it. |
| 6   | should-fix | Q8 omits "reduce size elsewhere first", and other forms.                                                                                                                                                                    | Fixed: Q8 and Q9 each list the other forms that the review named, as not measured.                                                                                                                |
| 7   | note       | "Open items" has sentences from before A2: issue #1876 as open, "a few units", deviations (a) to (e) as open.                                                                                                               | Fixed: the first bullet of Open names each of them. The earlier bullets stay as written.                                                                                                          |
| 8   | note       | The cost table of A2.4, the room table of A2.1 and the figures 508, 437 and 502 are consistent.                                                                                                                             | No change.                                                                                                                                                                                        |
| 9   | note       | `g(1.0000000001)` was not run on option 2a. The reviewer ran it: Tint accepts.                                                                                                                                              | Fixed: A2.4 gives the measured text.                                                                                                                                                              |
| 10  | note       | The bound of about 6 units for `cosh` and `sinh` is an inference, and the reviewer did not read the two specifications again.                                                                                               | Kept: the text labels the inference. The drafting session checked one quoted bound of WGSL (the absolute error of `acos`) against the page.                                                       |
| 11  | note       | "Four bit patterns were measured" beside a table of seven rows.                                                                                                                                                             | Fixed: "four finite bit patterns".                                                                                                                                                                |
| 12  | note       | Q7 is sound by reading; the motive "for size" is not measured.                                                                                                                                                              | No change: A2.3 says so.                                                                                                                                                                          |

The reviewer's answers to the five questions of `changes/README.md`:

1. An author learns nothing new. Each item changes the emitted text or the pass.
2. The compiler does the work in every option. The author writes no new form.
3. Conflicts: Q8 (Rule 11.27 and P1 against the cost of the ceilings; the reviewer reads it as a
   cost) and Q9 (the letter of Rule 11.27 against principle A; decision D6 bears on it). A2 resolves
   neither. No proposal or recommendation of A2 reverses an entry OD-1 to OD-12 or a decision D1 to
   D17. The reviewer is not certain of that for option 3 of Q8 (finding 5).
4. Each item has its example before and after.
5. Q6 and Q7 remove nothing. Options 1, 2a and 2b of Q8 remove refusals of Tint. Option 2 of Q9
   removes the claim of Rule 11.27 for a difference in the last bits.

Verified by the reviewer by measurement (2026-12-02, the Chromium of the configuration above):
`bun scripts/bundle-boundary.ts` on `5d3a6495` gives the five numbers of the column of option 2a; the
budgets and ceilings at `5a397f81` are those of A2.1; the arithmetic of every "over" figure of the
three columns is exact; Tint accepts `bitcast<f32>(1065353216u)` and `bitcast<f32>(2139095039u)` and
refuses the infinity and the NaN with the messages of A2.2; on `5d3a6495` the WGSL of `h(0)` and of
`g(4)` is the text of the table and Tint accepts both; on `70f660ee` Tint refuses `h(0)`.

Verified by the reviewer by reading: the proof in `checkedOperand`; the `let`s at the top in
`settleConstExprs`; the builtins that `constValue` knows; the quoted sentences of P2, P4, Rule 11.27,
`CLAUDE.md`, `docs/compiler-owns-performance.md`, OD-9 and `changes/README.md`, each verbatim; the
units of the table of A2.5.

Not checked by the reviewer: the numbers of options 1 and 2b, the counts of goldens and of failing
tests, the run-time values of A2.5, ANGLE, the two specifications, the facts read with `gh api`, and
the baked modules of A2.2.

### Approval and plan record

- Decision. The orchestrating session showed the owner the final list of this proposal: the helper
  form and the direct form before and after, what stays refused, the follow-ups F1 to F7, what was
  not measured, and the recorded cost of `log2(-1.)` and `acosh(0.5)`. It asked to merge #1845.
  The owner answered on 2026-12-02: "머지 승인" (merge approved). The orchestrating session relayed
  the answer; the drafting session did not hear the owner.
- Review. The owner's go-ahead in the conversation is the review (`CLAUDE.md`, Merging). The two
  independent reviews are recorded above.
- Approved revision. The text of commit `da5716f7e2b4268bece3c2842a4f9da4ad0e7919` of pull request
  #1845, which the owner was shown. The commit that sets `status: accepted` changes the status,
  the document-control row and this record only.
- Approved scope. P1 to P8, decisions D1 to D12, Rule 11.27 and the changes of surface §38 and §52,
  as written above. The follow-ups F1 to F7 are not approved work of this proposal.
- Scope widened on 2026-12-02. The front matter declares the export `CODES`: the summary of
  `SD0108` (`src/core/diagnostics/codes.ts`) changes from "edge0 >= edge1" to "edge0 > edge1". The
  lint rule `smoothstep-edge-order` then fires for crossed edges only, since equal edges have one
  value (decision D5). The owner approved that decision on the lint rule on 2026-12-02 with the
  word "승인" (approved, decision D23), and this widening on the same day with the word "추천대로"
  (as recommended). The orchestrating session relayed the answer; the
  session that wrote this line did not hear the owner. No diagnostic code is added, removed or
  renumbered, so `codes` stays empty.
- Merge. The orchestrating session checks the required checks on the head and merges #1845. The
  merge record of #1845 is the evidence of acceptance; this text does not state its commit.
- Responsibilities and milestones. Unassigned. No duration or cost estimate is established.
- Required validation at implementation: the tests of "The tests", the count of changed goldens
  first (decision D7), the measurement of P5 on ANGLE and of the helper form of the settled
  `smoothstep` on Tint and ANGLE (Rule 13.3), and the document audit (`bun run docs:impact`,
  `bun run docs:refs`, `bun run reqs:sync`).

### Configuration and validation record

**Status of this record.** The record is partial. It covers steps 1 and 2 of A1.5. Steps 3 and 4
are not delivered, and nothing below claims them.

**Configuration items.**

| Item   | Identifier                                                                                                                                                     | Status      |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Step 1 | #1903, merge commit `3596dd6b1e22fc63dd5a58b004364dd30115e653`. The table of domains moves to `src/core/builtin-domain.ts`.                                    | done        |
| Step 2 | #1904, branch `claude/0156-settle-const-operand`, the head of #1904. The commit that holds this record cannot name itself, so the record gives no hash for it. | in progress |
| Step 3 | `smoothstep` with equal edges, and the last sentence of Rule 11.27.                                                                                            | done        |
| Step 4 | The front end (decision D8), P8's sentence, surface §52.                                                                                                       | done        |

**Measurement configuration (facts below).** Date: 2026-12-02. Baseline: `origin/main` at
`3596dd6b1e22fc63dd5a58b004364dd30115e653`. Head: the head of #1904 at `703b84c1`, with the
change that adds the tests, the gate leg, Rule 11.27 and this record (not committed when measured).
Tools: Bun 1.4.4, Google Chrome for Testing 158.0.8127.36 at `/opt/pw-browsers/chromium`
(SwiftShader, the launch arguments of `scripts/gate-browser.ts`). Tint judged WGSL with
`createShaderModule` and `getCompilationInfo`. ANGLE judged GLSL ES 3.00 with `compileShader`. No
hardware GPU was measured.

**What step 2 delivers.**

- `constFold` (`src/core/passes/opt/const-fold.ts`) keeps a float operation whose result no `f32` holds (P3).
- `settleConstExprs` (`src/core/passes/const-expr.ts`) binds one constant operand of an operation of
  class D (without `smoothstep`), M, R1, R2, the no-proof row and B to a `let _cN` (P2, P4).
  `src/core/passes/const-bind.ts` holds the choice of operand. `src/core/passes/const-value.ts`
  holds the evaluator.
- The first sentence of Rule 11.27, with its rationale, its "Derives from" and its "Enforced by".
- The tests: `src/core/passes/const-bind.test.ts`, `src/core/passes/const-bind-emit.test.ts`,
  `src/core/backends/glsl-const-bind.test.ts`, `src/compiler/ts/const-bind-forms.test.ts` and
  `src/compiler/ts/const-bind-refusals.test.ts`, with `src/testing/const-bind-sources.ts`.
- The const-bind leg of `scripts/compile-gate.ts`.
- The measurements below. P2's module-scope case (A1.3 d), D17's boundary and P5 are closed by them,
  where each says so.

**Validation (facts, with the configuration above).**

| Check                                                                                       | Result                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run bake:goldens`                                                                      | 0 files changed (decision D7 and A1.1: 0 expected).                                                                                                                                                                                                                                                                                       |
| `bun scripts/bake-common-modules.ts`                                                        | No change, with the proof of deviation (a). Without the proof, five tests failed (deviation (a)).                                                                                                                                                                                                                                         |
| The twelve forms of #1876 on Tint and ANGLE                                                 | Tint and ANGLE accept all twelve. `determinant(mat2x2(3e38, 0., 0., 3e38))` is among them (A1.3 a). At the baseline Tint refused all twelve (A1.2). Each helper form of the scope table is accepted too, except `smoothstep` with equal edges (deviation (c)).                                                                            |
| D17's boundary on Tint (decision D17, condition)                                            | Tint refuses the literals `acos(1.0000000001)` and `acos(1.0000001)`, and `const K: f32 = 1.0000001; acos(K)`. Tint accepts `acos(1.0)`, `const K: f32 = 1.0000000001; acos(K)` and `let c = 1.0000000001; acos(c)`. This does not contradict D17 option 1: the pass binds when the exact value or the `f32` value is outside the domain. |
| P2's module-scope case (A1.3 d)                                                             | 0 cases that a pass made, over `bun run bake:goldens` and `bunx vitest run src examples`. The probe logs list only the two declarations that `src/core/passes/const-bind.test.ts` writes by hand. The probe is not in the tree, and this session did not run it again.                                                                    |
| Compile gate at the baseline, `bun run gate:compile`                                        | Exit 1. `222 examples · WGSL on Tint: 222 · GLSL ES 3.00 on WebGL2: 143 · render pipelines on Tint: 134 · failures: 279`.                                                                                                                                                                                                                 |
| Compile gate at the head                                                                    | Exit 1. `224 examples · WGSL on Tint: 224 · GLSL ES 3.00 on WebGL2: 145 · render pipelines on Tint: 136 · failures: 279`. The 279 FAIL lines are the same set as the baseline's, after the port and the line number of `entries.js` are masked. The new leg adds 2 examples, and both pass on Tint, WebGL2 and the pipeline.              |
| Instrument of the const-bind leg                                                            | Tint refused each of 18 WGSL spellings that the baseline emitted, with its recorded message. The leg can fail.                                                                                                                                                                                                                            |
| Tests of the pass and of both halves                                                        | `const-bind.test.ts` and `const-bind-emit.test.ts` 26 tests; `const-bind-forms.test.ts` 46; `const-bind-refusals.test.ts` 6; `glsl-const-bind.test.ts` 2. All pass.                                                                                                                                                                       |
| P5 on ANGLE: `pow(-2.0, 2.0)` through a helper                                              | The value read from an `RGBA32F` framebuffer is 0 for the GLSL that the baseline emits and 4 for the GLSL of the head.                                                                                                                                                                                                                    |
| P5 on ANGLE: builtins of class D and R1 inside their domains                                | See "P5: the values inside the domains" below.                                                                                                                                                                                                                                                                                            |
| `bun scripts/bundle-boundary.ts`                                                            | Fails on the budgets, as expected. See "Bundle sizes" below.                                                                                                                                                                                                                                                                              |
| `bun run docs:refs`, `bun scripts/changes.ts`, `bun scripts/ifchange.ts --base origin/main` | 0 dead references. `scripts/changes.ts` reports Rule 11.27 touched, with surface §38 and §52 still to do. Every touched `LINT.IfChange` block has its targets changed.                                                                                                                                                                    |
| `python scripts/doorstop-check.py -C`                                                       | Clean. The orchestrating session read Rule 11.27 and its nine references, then ran `doorstop review RULE-1127`.                                                                                                                                                                                                                           |

**Other gates run on the head (facts).**

- `bun run build`, `bun run lint` and `bun run format:check`: pass.
- `bunx vitest run`: 9 tests fail in 2 files, `scripts/affected-tests.test.ts` (5) and
  `scripts/doc-test-selection.test.ts` (4). The same 9 tests fail at the baseline in this container.
  21500 tests pass.
- The policy tests `scripts/file-size-policy.test.ts`, `scripts/comment-policy.test.ts`,
  `scripts/code-shape/layer-policy.test.ts`, `src/both-halves-policy.test.ts`,
  `src/vitest-isolation-policy.test.ts`, `src/bundle-ceiling-policy.test.ts` and `src/reqs.test.ts`: pass.
- `bun run gate:differential`: exit 1. The libm arms pass. The GPU arm stops with
  `createDevice(): no tier of prefer opened (webgpu: there is no WebGPU device)`. The arm did not run
  to its end in this container, so it is not a result for this change.
- `bun run gate:journeys`: exit 1 with 238 `FAIL` lines, the same set as at the baseline after the
  port and the script name are masked. The lines come from a lost WebGPU instance. It is not a result
  for this change.

**P5: the values inside the domains (fact).** Each builtin was written as a constant form, as locals
that a literal initializes, and as uniforms (the run-time value). The framebuffer is `RGBA32F`.

| Builtin                                                              | Constant form and locals                    | Uniforms (run time) | Equal |
| -------------------------------------------------------------------- | ------------------------------------------- | ------------------- | ----- |
| `sqrt(4.)`, `pow(2., 3.)`, `log(1.)`, `asin(0.5)`, `inverseSqrt(4.)` | 2, 8, 0, 0.5235987901687622, 0.5            | the same            | yes   |
| `atanh(0.5)`, `acosh(2.)`, `log2(8.)`, `exp2(3.)`                    | 0.5493061542510986, 1.316957950592041, 3, 8 | the same            | yes   |
| `acos(0.5)`                                                          | 1.0471975803375244                          | 1.0471513271331787  | no    |
| `exp(1.)`                                                            | 2.7182817459106445                          | 2.7182822227478027  | no    |
| `cosh(1.)`                                                           | 1.5430805683135986                          | 1.5430808067321777  | no    |
| `sinh(1.)`                                                           | 1.175201177597046                           | 1.175201416015625   | no    |

- For `acos`, `exp` and `sinh`, the constant form equals `Math.fround` of the exact value. The
  difference is a few units in the last place.
- ANGLE also folds a local that a literal initializes: its value equals the constant form's. Only a
  value that ANGLE cannot see (a uniform) shows the run-time value.
- The pass does not bind a call inside its domain, so these four calls reach ANGLE as constants.
  **Inference:** this is a difference of the last bits, not of the kind that P5 describes (`pow` to
  0). P5 says that a constant form that only ANGLE folds to another value "is not in the measured set".
  The four builtins are such forms. Whether the owner accepts them is an open question (Open items).

**Bundle sizes (fact).** Command: `bun scripts/bundle-boundary.ts`, on the head. Unit: gzip bytes.

| Bundle              | Bytes  | Budget | Ceiling | Split initial | Split total (budget) |
| ------------------- | ------ | ------ | ------- | ------------- | -------------------- |
| `typeshade/runtime` | 180637 | 179792 | 180484  | 52294         | 182309 (181628)      |
| `typeshade/emit`    | 125563 | 124800 | 125895  | 125563        | 125563 (124800)      |
| `typeshade/fuse`    | 124180 | 123346 | 124297  | 17769         | 124694 (123982)      |

- `typeshade/runtime` `bytes` is 153 bytes above the ceiling of 180484. The owner decided on
  2026-12-02 to raise that ceiling to the measured size for this proposal. The orchestrating session
  showed three options (raise the ceiling to the measured number; drop behaviour; reduce size
  elsewhere first) and the owner answered: "승인" (approved), for the first. The decision covers
  step 2 only; step 3 asks again with its own measured number.
- #1904 raises the ceiling of `typeshade/runtime` `bytes` to 180637 (`scripts/bundle-ceiling.json`,
  and `OWNER_RAISED` of `src/bundle-ceiling-policy.test.ts`). No other ceiling changes.
- #1904 raises each exceeded number of `scripts/bundle-budget.json` to the measured number of the
  table (`CLAUDE.md`, Merging: a rise inside a pull request that implements an accepted proposal).

**Deviations of step 2 from the approved text.**

| Deviation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Disposition                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Step 1 (#1903) carries `Change: none`. A1.5 says each pull request carries `Change: 0156`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Closed. The step moves a table with no change of behaviour.                                                                                                   |
| (a) `bitcast<f32>` of a constant is bound only with a proof: the exponent field is all ones. P4's last row says the pass binds each such call with constant arguments. Without the proof, five tests failed: `src/core/passes/kernel-lower-entries.test.ts` "is -0 for an f32 sum" and "is the largest finite f32 …", `src/fuse.test.ts` "holds a vec4f scratch array …", `src/core/fuse-entry.test.ts` "runs the calls before the last as a prologue …", and the baked algorithms face of `src/common-modules.test.ts`. A1.1's count of 0 changed goldens did not cover `bun scripts/bake-common-modules.ts`. | Open. Next action: the owner decides whether an amendment makes the proof part of P4.                                                                         |
| (b) The `let` is declared at the top of the function, not directly before the statement that holds the operation (P2). The value is the same, since a constant has no effect. The choice is for size.                                                                                                                                                                                                                                                                                                                                                                                                          | Open. Next action: the orchestrating session decides whether an amendment makes the place part of P2.                                                         |
| (c) `smoothstep` with equal constant edges through a helper is still refused by Tint after step 2: `smoothstep called with 'low' (0.25) equal to 'high' (0.25)`. P1 is not met for that call.                                                                                                                                                                                                                                                                                                                                                                                                                  | Open until step 3. The const-bind leg leaves the call out of its accepted programs.                                                                           |
| (d) Rule 11.27 has its first sentence only. The sentence on `smoothstep` with equal edges waits for step 3. The rationale's words "so the form is not refused" are fully true only after step 4, since the front end still refuses a class D call written in the entry (`TS8003`).                                                                                                                                                                                                                                                                                                                             | Open until steps 3 and 4.                                                                                                                                     |
| (e) An all-constant call that the evaluator does not know is not read as a constant, so it is not bound. Measured on Tint at the head: `h(0.)` with `h(a) = sqrt(sin(a) - 2.)` emits `sqrt((sin(0.0) - 2.0))` and Tint refuses it (`sqrt must be called with a value >= 0`). `g(4.)` with `g(a) = acos(sqrt(a))` emits `acos(sqrt(4.0))` and Tint refuses it (`acos must be called with a value in the range [-1 .. 1] (inclusive)`).                                                                                                                                                                          | Open. A known limit, not fixed in step 2. P1 is not met for such a call. Next action: the orchestrating session decides between an amendment and a follow-up. |

#### Decision D21 and deviation (g): the measured prototype (2026-12-02)

**Configuration.** Date 2026-12-02. Base: `origin/main` at `6b22e9e082c3595831dc7439bcf4c1c4d13d38f3`.
Bun 1.4.4. Chromium: Chrome for Testing 158.0.8127.36 (`/opt/pw-browsers/chromium`, launch settings
of `scripts/gate-browser.ts`). This pull request is a draft. It raises no number of
`scripts/bundle-budget.json` or `scripts/bundle-ceiling.json`. `bun scripts/bundle-boundary.ts` is red
by the measured amount below.

**Delivered (fact).**

- `constValue` reads a float call and a float operator over constants when the environment has a
  `round` function. Two environments exist: `Number` (the exact value) and `Math.fround` (the `f32`
  value). `checkedOperand` binds when either environment gives a component that `f32` cannot hold
  (`1 / Math.fround(v) === 0`).
- NaN is a constant that the pass has no value for. Infinity is a value that the target refuses. A
  float operator whose result is NaN while no operand is NaN is refused, as before.
- A call with a domain (`OUTSIDE_DOMAIN`) or in `R1` (`exp`, `exp2`, `pow`, `cosh`, `sinh`, `ldexp`,
  `degrees`, `f32`) is refused when an argument has no value (addition (i)). A call with no function and no
  domain gives no value and is not bound. `round` is left without a value, since WGSL rounds ties to
  even. `normalize` is refused when every component is zero in either mode, else it has no value.
- A call whose function has the name of an own property of `Math` uses that function. No builtin of
  the IR has the name of another function of `Math` (checked against `random`, `hypot`, `fround`,
  `cbrt`, `log10`, `log1p`, `expm1`, `imul`, `clz32`).
- Deviation (g): `checkedOperand` binds `bitcastF32`, `bitcastVec2F32`, `bitcastVec3F32` and
  `bitcastVec4F32` when the bits of any component have the exponent field `255`. The owner approved
  this on 2026-12-02, as the orchestrating session relayed it: "승인" to the request "벡터의 bitcast도
  무한대나 NaN의 성분이 있으면 묶습니다".
- The integer paths of `const-value.ts` and `const-expr.ts` keep their behaviour. Two pure changes
  save bytes: one conversion function of a float to an integer, and a shorter `settleNode` and
  `settleRight`.

**Round 2: two owner decisions, relayed by the orchestrating session; the implementing session did
not hear the owner.** Both are of 2026-12-02. The owner answered "승인" to numbered requests that
carried a recommendation.

- Decision R2-1: the ceilings of `typeshade/runtime` `bytes` and `typeshade/fuse` `bytes` rise to the
  numbers measured on the final head of this pull request. If either is more than 150 bytes above
  its present ceiling (180637; 124297), the question returns to the owner. The orchestrating session
  pushes that commit. This pull request edits no file of `scripts/bundle-ceiling.json`,
  `scripts/bundle-budget.json` or `OWNER_RAISED`.
- Decision R2-2: the exception path (i) of D21 also covers an operator. Where an operand has no value
  in the pass and the operation that holds it is one the pass checks (a call or an operator), the
  pass binds. Example shown to the owner: `1. / (inverseSqrt(1.0) - 1.0)` through a helper.

**Round 2 delivered (fact).**

- A float `+ - * / %` over an operand that has no value gives Infinity, so `checkedOperand` binds its
  first operand. Comparisons never give NaN, so they are not bound. A unary minus is not bound: it
  cannot overflow.
- Measured on Tint: each of the five operators can be refused with an unknown operand (for example
  `inverseSqrt(1.0) * 3e38 * 10.0`), so the set is all five. Binding only `/` and `%` leaves the
  other three refused forms. Goldens: `bun run bake:goldens` changes 0 files with the set of all five.
  A first run changed 2 files (`capsule-corp-namek-class.wgsl` and `.fragment.glsl`: `(vec2(0.0, 0.0)
  - 0.5) / f32(AA)`was bound), because the conversion`f32(...)`had no value.`f32`now has the
value of its argument, and the count is 0. With only`/`and`%` the count was also 2 before that
    fix.
- The `Math` fallback is an allowlist (`SAME` in `const-value.ts`): `abs acos acosh asin asinh atan
atan2 atanh ceil cos floor log log2 max min sign sin sqrt tan tanh trunc`, each with the WGSL
  meaning and its argument count (the IR names the two-argument arctangent `atan2`; `atan` takes one
  argument). `exp`, `pow`, `cosh`, `sinh`, `exp2`, `ldexp`, `degrees` and `f32` are in `R1`. A name
  outside both has no value. A test holds it (`hypot`, `round`, `fract`, `toString`, `cbrt`).
- The integer case `ldexp(1.0, extractBits(200, 0u, 32u))` is not reached: an integer builtin with
  no value has no value in the integer path, and that path is unchanged. Tint refuses it. It stays a
  residual.
- Bytes (gzip, runtime / emit / fuse): the allowlist with `f32` cost +73 / +57 / +66 over the head of
  round 1 (before the operator rule). The operator rule, written as `v !== v ? Infinity : R(v)`,
  costs about 0 (it removed two comparisons of the lane: -31 / -28 / -20 against its first form).

**Measured (fact; gzip bytes; `bun scripts/bundle-boundary.ts` at the head of round 2).**

| Bundle                 | Bytes  | Budget | Ceiling | Split initial | Budget | Split total | Budget | Ceiling |
| ---------------------- | ------ | ------ | ------- | ------------- | ------ | ----------- | ------ | ------- |
| `typeshade/runtime`    | 180805 | 180637 | 180637  | 52288         | 52335  | 182476      | 182309 | 182611  |
| `typeshade/emit`       | 125728 | 125563 | 125895  | 125728        | 125563 | 125728      | 125563 | 125895  |
| `typeshade/fuse`       | 124367 | 124180 | 124297  | 17768         | 17770  | 124858      | 124694 | 124888  |
| `typeshade/algorithms` | 71376  | 71386  | 71875   | 70323         | 70341  | 70323       | 70341  | 70844   |
| `typeshade/random`     | 52782  | 52782  | 53268   | 51819         | 51889  | 51819       | 51889  | 52353   |

- Over the ceiling: `runtime` `bytes` by 168 and `fuse` `bytes` by 70. The `runtime` excess is above
  the 150 bytes of decision R2-1, so the question returned to the owner. The owner decided on
  2026-12-02: the orchestrating session showed the 168 bytes, their cause (the allowlist of `Math`
  functions, 73 bytes) and the alternative (drop the allowlist), with the recommendation to raise,
  and the owner answered "추천대로" (as recommended). The pull request that replaces #1921 raises
  the ceiling of `typeshade/runtime` `bytes` to 180805 and of `typeshade/fuse` `bytes` to 124367
  (`scripts/bundle-ceiling.json`, and `OWNER_RAISED` of `src/bundle-ceiling-policy.test.ts`), and
  each exceeded budget to its measured number. On `main` `5b0bedb6`, whose `typeshade/emit` budget is
  125645, `typeshade/emit` measures 125811; the other numbers are those of the table.
- Over the budget: `runtime` `bytes` by 168 and `split.total` by 167; `emit` by 165 on each number;
  `fuse` `bytes` by 187 and `split.total` by 164.
- Goldens: `bun run bake:goldens` and `bun scripts/bake-common-modules.ts` change 0 files.

**Deviations found (fact; each is open).**

- The pass binds a call or an operator over an operand that has no value, also when the result is
  inside the domain: `sqrt(inverseSqrt(0.25))` is bound (`let _c1 = inverseSqrt(0.25)`). Tint
  accepts both forms. This is the letter of addition (i) and decision R2-2.
- An integer builtin with no value as `e2` of `ldexp` is not bound: `ldexp(1.0, extractBits(200, 0u,
32u))` is refused by Tint (`value 1.6069380442589903e+60 cannot be represented as 'f32'`).
- The early commits of this pull request lack a `Docs-Impact` trailer. History is not rewritten.
- Cases that no text of D17, D21 or R2-2 covers: none found.

Disposition of each: open, as recorded limits of step A. The ceiling question is closed by the
owner's decision above.

#### Step 3: `smoothstep` with equal edges (draft pull request, measured for size)

**Status.** This is the record of step 3 on its draft pull request. The pull request is a draft. It
raises no number of `scripts/bundle-budget.json`, `scripts/bundle-ceiling.json`,
`scripts/file-size-baseline.json` or `scripts/comment-baseline.json`. The bundle check
(`bun scripts/bundle-boundary.ts`) is red by the measured amount below. The new text of Rule 11.27
(`RULE-1127`) is not reviewed: no `doorstop review` was run, and `python scripts/doorstop-check.py -C`
reports `RULE-1127: unreviewed changes`. A person reads the rule, then reviews it.

**Configuration (facts).** Date: 2026-12-02. Baseline: `origin/main` at
`6b22e9e082c3595831dc7439bcf4c1c4d13d38f3`. Tools: Bun 1.4.4, Chromium at `/opt/pw-browsers/chromium`
(SwiftShader, the launch arguments of `scripts/gate-browser.ts`). Tint judged WGSL with
`createShaderModule` and `getCompilationInfo`. ANGLE judged GLSL ES 3.00 with `compileShader`. Values
come from a compute pipeline's storage buffer (WGSL) and an `RGBA32F` framebuffer (GLSL ES 3.00). No
hardware GPU was measured.

**What step 3 delivers.**

- `smoothstepEqualEdges` (`src/core/backends/smoothstep-helper.ts`). Constant and equal edges in
  every component write `f32(x > lo)` and no `smoothstep`. Constant edges that differ in every
  component keep the bare call. Any other call goes through `_smoothstep_f32`, `_smoothstep_vec2`,
  `_smoothstep_vec3` or `_smoothstep_vec4`, a function declaration added once for each operand type.
- Where it runs (decision D16). WGSL: `postLower` of `wgslBackend` and `emitFuncs`. GLSL ES 3.00: the
  GLSL lowering (`src/core/backends/glsl/lowering.ts`), after `selectAsMix`. Two paths call
  `settleConstExprs` through `lowerForBackend` (`lowerFrom` and `lowerTimed`), and both reach
  `postLower`. `emitFuncs` calls `settleConstExprs` itself and does not reach `postLower`, so it calls
  the pass too. The GLSL backend declares no `postLower`: `selectAsMix` runs after `lowerForBackend`
  and would turn the scalar ternary into `mix`, so the pass runs after it.
- A constant edge (decision D14) is read by `constValue` with the module constants (`constTable` of
  `src/core/passes/const-expr.ts`) and, for this proof only, the locals (`Env.locals`). A `var`, and a
  name that two blocks declare, is not a constant.
- The oracle (`smoothstep` of `src/core/cpu-runtime/builtin-tables.ts`) gives 1 above the edge and 0
  elsewhere for equal edges.
- The `note` of the `smoothstep` row of the determinism report (`src/core/passes/determinism/accuracy.ts`
  and `determinism.accuracy-table.json`) states the equal-edge value.
- Rule 11.27 gains its second sentence, and its first sentence takes the words of decision D20.
- The message of the lint rule `smoothstep-edge-order` says that equal edges give 1 above the edge and
  0 elsewhere, and that a reversed order is undefined in GLSL ES. The rule fires as before.
- Tests: `smoothstep-helper.test.ts` (the settle logic), `smoothstep-equal-edges.test.ts` (both halves,
  each emit path, the oracle). `dx-sweep.test.ts` X15 and `intrinsic-coverage.test.ts` read the helper.
- Goldens: 55 files changed (24 `.wgsl`, 24 `.glsl`, 7 `.diff`; 375 lines added, 158 removed).

**Bundle sizes (fact).** Command: `bun scripts/bundle-boundary.ts`, on the head. Unit: gzip bytes.

| Bundle                 | Bytes (budget, ceiling) | Split initial (budget, ceiling) | Split total (budget, ceiling) |
| ---------------------- | ----------------------- | ------------------------------- | ----------------------------- |
| `typeshade/runtime`    | 181245 (180637, 180637) | 52294 (52335, 52563)            | 182904 (182309, 182611)       |
| `typeshade/emit`       | 126095 (125563, 125895) | 126095 (125563, 125895)         | 126095 (125563, 125895)       |
| `typeshade/fuse`       | 124772 (124180, 124297) | 17768 (17770, 17780)            | 125285 (124694, 124888)       |
| `typeshade/algorithms` | 71384 (71386, 71875)    | 70333 (70341, 70844)            | 70333 (70341, 70844)          |
| `typeshade/random`     | 52789 (52782, 53268)    | 51826 (51889, 52353)            | 51826 (51889, 52353)          |

- Rise over the baseline: `runtime` +608 / 0 / +595; `emit` +532 each; `fuse` +592 / -1 / +591;
  `algorithms` +8 / +10 / +10; `random` +7 / +7 / +7.
- Over a budget: `runtime` bytes and total, `emit` all three, `fuse` bytes and total, `random` bytes
  (by 7). Over a ceiling: `runtime` bytes (by 608) and total (by 293), `emit` all three (by 200),
  `fuse` bytes (by 475) and total (by 397).
- The oracle's `smoothstep` is in `algorithms` and `random` only: +8 and +7 bytes there, 0 in the
  other three bundles.

**What was tried (fact; gzip bytes over the baseline, `runtime` bytes / initial / total).**

| Variant                                                                             | `runtime`               | `emit` | `fuse` bytes / total          |
| ----------------------------------------------------------------------------------- | ----------------------- | ------ | ----------------------------- |
| IR helper, two statement walks for the locals                                       | +650 / -1 / +607        | +566   | +607 / +589                   |
| Helper body as `raw` text for each writer                                           | +684 / -1 / +661        | +597   | +658 / +654                   |
| IR helper, one shared `settled` constructor                                         | +640 / -2 / +607        | +557   | +603 / +610                   |
| IR helper, locals read in one pass (shipped shape, before the oracle)               | +611 / -4 / +595        | +538   | +596 / +591                   |
| The same routing inside `settleConstExprs` (not shipped)                            | +641 / +1 / +625        | +557   | +596 / +605                   |
| Shipped, no check of the helper name against the module's names (not shipped)       | -24 against the shipped | -21    | -34 total against the shipped |
| Shipped, no module constants as constant edges (not shipped; D14 needs them)        | -54 against the shipped | -20    | -62 against the shipped       |
| Shipped, a more compact helper constructor                                          | +8 against the shipped  | +8     | +6 / +4                       |
| Shipped, equal constants through the helper (no settled branch)                     | +3 against the shipped  | +7     | -8 / -24                      |
| Merge of the two `clamp` branches of `settleNode` (`const-expr.ts`, same behaviour) | -8 against the shipped  | +6     | -13 / -32                     |

- The settled form shares its constructor with the helper's body, so removing it saves no bytes.
- The scalar and the vector helper are one routine for every operand type, so no variant with one
  routine for each type was tried.
- The oracle: `a === b ? +(v > a) : …` inside `t` costs `algorithms` +8 and `random` +7; the same test
  outside `t` costs +9 and +8.
- The merge of the `clamp` branches changes the numbers in both directions (`emit` rises), so no pure
  byte win in `const-expr.ts` was found, and the commit that would carry one does not exist.
- The GLSL scalar helper must keep the ternary of decision D13. `selectAsMix` rewrites a float
  `select` with a scalar condition to `mix(a, b, bool)` for every call, so a helper that `postLower`
  put in the module before it was written as `mix`. The pass runs after `selectAsMix`.

**Decisions and their conditions (facts).**

| Decision | Condition                                                               | Measured                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D13      | The GLSL scalar helper is the ternary. The `mix` form was not measured. | The scalar helper is `((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x))`. ANGLE accepts it. ANGLE gave 0, 0, 1 for lo = hi = 1 at x = 0.5, 1, 1.5, the oracle's values. The vector helper is `mix` with a `bvec` (`vec2(greaterThan(x, lo))`, `equal(lo, hi)`). ANGLE accepts it for 2, 3 and 4 lanes. ANGLE gave 0.5, 0 / 0.5, 0 / 0.5, 1 for edges (0, 0.5) and (1, 0.5) at x = (0.5, 0.25), (0.5, 0.5), (0.5, 0.75), the oracle's values. |
| D14      | Count the helper calls before the merge.                                | `bun run bake:goldens`: 338 `smoothstep` calls in the goldens at the baseline (180 WGSL, 158 GLSL). After: 143 go through the helper, 181 stay bare, 14 are the settled form. The prototype with literal edges only had 245 of 514.                                                                                                                                                                                                               |
| D15      | Tint is measured on the bare constant form first.                       | Tint refuses `smoothstep(vec2<f32>(0.0, 0.5), vec2<f32>(1.0, 0.5), uv)`: `smoothstep called with 'low' (0.5) equal to 'high' (0.5)`. ANGLE accepts the same call. Through the helper, Tint and ANGLE accept it. The condition holds.                                                                                                                                                                                                              |
| D16      | The value of `grad` at equal edges is read and measured first.          | The derivative is `6 * u * (1 - u) * (dt / w)` with `w = edge1 - edge0`, `u = saturate((x - edge0) / w)` and `dt` the derivative of `x` less the edge terms. At equal edges (constant 1, 1 and run-time `lo`, `lo`) it is NaN for x = 0.5, 1 and 1.5 on the oracle: `0 * inf`. `grad` is not changed. The condition result is a NaN everywhere at equal edges. The owner decides what `grad` gives there.                                         |
| D20      | The oracle's `f32` value of four calls.                                 | The oracle returns the `f64` value, not an `f32`, with a constant and with a run-time argument alike: `acos(0.5)` 1.0471975511965979, `exp(1.)` 2.7182818284590455, `cosh(1.)` 1.5430806348152437, `sinh(1.)` 1.1752011936438014. `Math.fround` of each is 1.0471975803375244, 2.7182817459106445, 1.5430806875228882, 1.175201177597046. The folded values of A2.5 (Tint) equal the `fround` values for `acos`, `exp` and `sinh`.                |

**Validation (facts, with the configuration above).**

| Check                                                                                    | Result                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tint, settled forms `f32(x > 0.25)`, `vec2<f32>(x > vec2(0.5))`, `f32(0.3 > 0.25)`       | accepts all three. ANGLE accepts `float(x > 0.25)` and `vec2(greaterThan(x, vec2(0.5)))`.                                                                                                                                            |
| Tint and ANGLE, the helper with run-time edges, scalar, `vec2`, `vec3`, `vec4`           | accept all four, with a declaration and a call.                                                                                                                                                                                      |
| Tint and ANGLE, the helper with constant arguments                                       | accept: scalar, `vec2` with (0, 0.5), (1, 0.5), `vec3`, `vec4`, and all-constant `vec2` arguments.                                                                                                                                   |
| Device values, WGSL from a storage buffer, GLSL from `RGBA32F`                           | lo = hi = 1 at x = 0.5, 1, 1.5: 0, 0, 1. Edges 0 and 1 at x = 0.5: 0.5. Crossed 2 and 1 at x = 0.5 and 1.5: 1 and 0.5. The vector helper: 0.5 with 0, 0, 1 for the equal lane. Both targets equal the oracle in each of the 9 cases. |
| `bunx vitest run src/core src/compiler/ts/const-bind-forms.test.ts` and the policy tests | See the pull request. Two tests failed on the first run (`dx-sweep.test.ts` X15, `intrinsic-coverage.test.ts`) and were fixed.                                                                                                       |
| `bun scripts/bake-common-modules.ts`                                                     | No change.                                                                                                                                                                                                                           |

**Owner decisions of 2026-12-02 for step 3, relayed by the orchestrating session; the implementing session did not hear the owner.**

- D22 (decision 3, the owner's word "승인"). `grad` gives the derivative 0 for `smoothstep` at equal edges. It was NaN. Reason shown to the owner: C2 is a step function, whose derivative is 0 off the edge; the value and the derivative come from one definition; at the edge itself 0 is a convention.
  Implemented in `src/core/passes/grad/tangent-types.ts`: the derivative is selected as 0 where `abs(edge1 - edge0)` is not above 0. Measured on the oracle: 0 at x = 0.5, 1 and 1.5 for constant edges 1, 1 and for run-time edges 1, 1; edges 0, 1 at x = 0.5 still give 1.5. Tint accepts the emitted derivative for run-time equal edges (`band_d_x`) and for constant equal edges through a helper function (`at_d_x` calls `band_jvp(1.0, 1.0, x, ...)`). The emitted text is `var _sel0: f32; ... _sel0 = ((6.0 * _cse0) * (1.0 - _cse0)) * (1.0 / _cse1); ... else _sel0 = 0.0;`. The change costs 0 gzip bytes in `runtime`, `emit` and `fuse`.
- D23 (decision 4, the owner's word "승인"). The lint rule `smoothstep-edge-order` no longer fires for equal edges; it fires for crossed edges (`lo > hi`) only, and the summary of `SD0108` in `codes.ts` and in `docs/language-design.md` is corrected. Status: implemented after #1926 widened the proposal. Before #1926, `bun scripts/changes.ts` printed: "export `CODES` is changed here but not declared by Change: 0156".

**Reconciliation of the golden count (fact).** A1.1 says 245 of 514. The prototype counted every text occurrence of the word `smoothstep` in all golden files (`.wgsl`, `.glsl`, `.diff`, `.json`), with each helper definition and each line of a `.diff` counted. The step 3 count is call sites in the `.wgsl` and `.glsl` files at the baseline: 338. At the baseline the word occurs 439 times in all golden files (180 `.wgsl`, 158 `.glsl`, 66 `.diff`, 35 `.json`). At this head it occurs 549 times, 243 of them in a helper name, which is near the 245 of A1.1. The call-site count is the one for decision D14: 143 of 338 go through the helper.

**Deviations of step 3 from the approved text.**

| Deviation                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Disposition                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| (f) The bundle check is red and `typeshade/runtime` is above its ceiling (+608). Decision D4's cost is measured, and no number is raised in this draft.                                                                                                                                                                                                                                                                                                                        | closed by decision D24      |
| (g) The value of `grad` at equal edges was NaN (D16's condition). Decision D22 below fixes it at 0, and the commit of round 2 implements it.                                                                                                                                                                                                                                                                                                                                   | closed by decision D22      |
| (h) The lint rule `smoothstep-edge-order` fired for equal edges. Decision D23 says it fires for crossed edges only. The proposal declares the export `CODES` since #1926, and the commit after the merge of `origin/main` at `6680e2bf` implements the decision: the rule tests `edge0 > edge1`, and the summary of `SD0108` says so.                                                                                                                                          | closed by decision D23      |
| (i) The oracle returns the `f64` value for `acos`, `exp`, `cosh` and `sinh`. D20's text does not say whether the oracle rounds to `f32`.                                                                                                                                                                                                                                                                                                                                       | closed by decision D25      |
| (j) Only an `f32` `smoothstep` takes the helper. An `f16` `smoothstep` with equal edges is not covered by the text.                                                                                                                                                                                                                                                                                                                                                            | open: follow-up (D25)       |
| (k) A helper name is checked against the names of the functions, constants, structs, bindings and module variables of the module. The text names no rule for a clash.                                                                                                                                                                                                                                                                                                          | closed by decision D25      |
| (l) The routing of the GLSL helper is in the GLSL lowering, after `selectAsMix`, not in a `postLower`. D16 says "at the writer or in `postLower`".                                                                                                                                                                                                                                                                                                                             | made part of the text (D25) |
| (m) The change of Rule 11.27 (the narrowed words of D20, the sentence on `smoothstep`) and of `RULE-1127` is not in this branch after round 2. Round 1 committed it with `doorstop` uninstalled, which bypassed the pre-commit check. Round 2 takes it out, with the five `Verifies` and `Implements` markers that trace to it. It goes to the orchestrating session as a patch in the body of the pull request, and returns after a person reads the rule and it is reviewed. | closed: see below           |
| (n) Surface §38 has no per-function row of `smoothstep`. The `note` of the report's row, in `accuracy.ts`, carries the equal-edge value. Surface §52 is step 4.                                                                                                                                                                                                                                                                                                                | closed by step 4            |

**Owner decisions of 2026-12-02 on the delivery of step 3.** The orchestrating session put three numbered requests to the owner, each with its reason, its risk and whether it can be undone, and with the example before and after of the pull request. The owner answered: "승인" (approved). The orchestrating session heard the owner and wrote these lines.

- D24. The ceilings of `scripts/bundle-ceiling.json` rise to the sizes measured on step 3 merged with `main` `b3a9abbe` (`bun scripts/bundle-boundary.ts`, 2026-12-02, Bun 1.4.4): `typeshade/runtime` `bytes` 180805 to 181426 and `split.total` 182611 to 183077; `typeshade/emit` `bytes` 125895 to 126357; `typeshade/fuse` `bytes` 124367 to 124933 and `split.total` 124888 to 125450. `typeshade/emit` is one chunk, so its `split.initial` and `split.total` are the same measurement as its `bytes`, and the file holds 126357 for all three; the request to the owner named `bytes` only. The table `OWNER_RAISED` of `src/bundle-ceiling-policy.test.ts` holds each number. Cost of decision D4: 0.26% to 0.46% of each bundle. Undo: one pull request that sets the numbers back.
- D25. The dispositions of deviations (i) to (n):
  - (i) stays as delivered: the oracle returns the `f64` value for `acos`, `exp`, `cosh` and `sinh`. The orchestrating session told the owner that this rests on an inference (the value is inside the accuracy that D20 states) and that it did not measure it again.
  - (j) The sentence of Rule 11.27 on `smoothstep` covers a `smoothstep` of `f32` operands, scalar or vector. An `f16` `smoothstep` with equal edges is a follow-up with an issue and a pull request of its own. Risk shown to the owner: until then its value at equal edges can differ by target.
  - (k) stays as delivered: a helper name is checked against the names of the functions, constants, structs, bindings and module variables of the module. Where the name is taken, the helper takes the name with `_` appended until it is free (`smoothstepEqualEdges`, pinned by `src/core/backends/smoothstep-helper.test.ts`).
  - (l) D16 reads "at the writer, in `postLower` or in the lowering of the backend". The routing of the GLSL helper stays in the GLSL lowering, after `selectAsMix`.
  - (n) stays open until step 4, which edits surface §52 and adds the row of `smoothstep`.
- The owner approved the merge of step 3 when the required checks are green on its head.

**Deviation (m), closed.** The orchestrating session applied the change of Rule 11.27 with the sentence on `smoothstep` narrowed to `f32` (D25), restored the five `Verifies` and `Implements` markers, read the rule and its item against the delivered code and tests, and reviewed `RULE-1127` with `doorstop review`, with Doorstop 3.2 installed.

#### Step 4: the front end takes a class D call written in a function (draft pull request #1933)

**Configuration (facts).** Date: 2026-12-02. Baseline: `origin/main` at `7527d363154732ad4cd9b93a9474fbec5cf2f524`. Branch `claude/0156-step4-front-end`, pull request #1933, a draft. The commit that holds this record cannot name itself; the code was measured at `ff2de65e`. Tools: Bun 1.4.4, Doorstop 3.2, Google Chrome for Testing 158.0.8127.36 (SwiftShader, the launch arguments of `scripts/gate-browser.ts`). The owner approved the start of the step on 2026-12-02 ("승인"), relayed by the orchestrating session; the implementing session did not hear the owner.

**What is delivered.**

- `refuseConstCall` (`src/compiler/ts/lower/const-call.ts`) runs the domain check only where `scope.atModuleConstant()` is true. In a function, a class D call lowers and compiles in both halves. The range check is unchanged (decision D9). `TS8003` stays a code.
- The sentence of P8 (decision D12), `TS8003`: `"<call>" is outside the domain of <builtin>: <why>. A module constant with such a call is not supported yet. The call compiles inside a function, where it is evaluated when the shader runs.` The two old tails and the three remedies are gone.
- Tests. `src/compiler/ts/const-call-domain-takes.test.ts` (new): each class D form with `bothTake`, the bound operand in the WGSL and the GLSL ES 3.00, `O0`, `O1` and `O2`, the oracle's value, and `getHover` of a local. `src/compiler/ts/const-call-domain.test.ts`: the module constant and the range sentence with `bothRefuse`. `src/compiler/ts/const-bind-refusals.test.ts` loses its case of `sqrt(-1.)` in the entry, which both halves now take.
- The compile gate. The const-bind leg gains the program `const-bind/domain`: 18 class D calls written in the entry (the twelve forms of the table of decision D8, a local `const` as the argument, `sqrt(vec2(1., -1.)).y`, `Math.pow(-2., 2.)`, `Math.sqrt(-4.)`, a module constant as the argument, two equal module constants as the edges of `smoothstep`) and 13 neighbours inside the domain (Rule 13.3). The sources are `CLASS_D_FORMS` and `CLASS_D_NEIGHBOURS` of `src/testing/const-bind-sources.ts`.
- `CHANGELOG.md`, `AGENTS.md` and `src/AGENTS.md`.

**Example before and after (facts).** Each form is written as `y = <form>` in a `@fragment` entry. Both halves gave the same text in every row.

| Form                                       | `origin/main` `7527d363`, both halves                                                                                                                                                                                                        | This branch                                                                                                                                                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sqrt(-1.)`                                | `TS8003: "sqrt(-1.)" is outside the domain of sqrt: -1 is below 0. WGSL evaluates a call whose arguments are all constant when it creates the shader, and refuses this one. It has no value to write; change the argument.`                  | no diagnostic. WGSL `let _c2 = -1.0;` and `sqrt(_c2)`. GLSL ES 3.00 `float _c2 = -1.0;` and `sqrt(_c2)`. Oracle: NaN                                                                                          |
| `smoothstep(0.25, 0.25, uv.x)`             | `TS8003: "smoothstep(0.25, 0.25, uv.x)" is outside the domain of smoothstep: the low and the high edge are both 0.25. WGSL refuses two equal constant edges when it creates the shader, whatever x is. Give the edges two different values.` | no diagnostic. WGSL `f32((uv.x > 0.25))`. GLSL ES 3.00 `float((uv.x > 0.25))`. Oracle at 0.1, 0.25, 0.5: 0, 0, 1                                                                                              |
| `exp(100.)`                                | `TS8003: "exp(100.)" is about 2.69e+43, outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.`                                                                                                           | the same (decision D9)                                                                                                                                                                                        |
| `1. / 0.`                                  | `TS8003: Division by zero: "0." is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 leaves it undefined.`                                                                                                                             | the same (decision D10)                                                                                                                                                                                       |
| `const K: f32 = sqrt(-1.)` at module scope | the sentence of the first row                                                                                                                                                                                                                | `TS8003: "sqrt(-1.)" is outside the domain of sqrt: -1 is below 0. A module constant with such a call is not supported yet. The call compiles inside a function, where it is evaluated when the shader runs.` |

**Verification (facts, 2026-12-02).**

| Check                                                                                                    | Result                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bunx tsc --noEmit`, `bun run lint`, `bun run format:check`                                              | pass                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `bunx vitest run src/compiler/ts` and the policy tests of both halves, file size, comments and isolation | 462 files, 9131 tests pass, 1 todo                                                                                                                                                                                                                                                                                                                                                                                                               |
| `bun run build`, then `bun scripts/bundle-boundary.ts`                                                   | pass. `typeshade/runtime` 181384 (ceiling 181426), `typeshade/emit` 126357 (126357), `typeshade/fuse` 124933 (124933). No number changes                                                                                                                                                                                                                                                                                                         |
| `bun run bake:goldens`                                                                                   | no drift                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `bun run docs:refs`, `bun scripts/changes.ts`, `python3 scripts/doorstop-check.py -C -e -F`              | pass on the branch, which holds no change of a rule or of the surface                                                                                                                                                                                                                                                                                                                                                                            |
| `bun run gate:compile`, the const legs                                                                   | `const-bind/domain`, `const-bind/helpers`, `const-bind/direct`, `const-bind/nested` and `const-call/neighbours`: Tint ok, WebGL2 ok, pipeline ok. Both instruments pass: Tint refuses the 7 spellings of #613 and the 26 spellings of the baseline                                                                                                                                                                                               |
| `bun run gate:compile`, the whole gate                                                                   | exit 1 with 279 failures, in the WebGPU run legs of other examples (`Instance dropped error in getCompilationInfo`, `A valid external Instance reference no longer exists`). The gate on `origin/main` `7527d363` in the same container: exit 1 with 279 failures. The failures are the container's, not this change's (**inference** from the equal count and the same first failures); CI judges the whole gate when the pull request is ready |

**Finding: a module variable (fact).** `let v: f32 = sqrt(-1.)` at module scope was refused on `origin/main` `7527d363` with the `TS8003` of the first row above. On this branch both halves take it, the WGSL holds `var<private> v: f32 = sqrt((-1.0));`, and Tint refuses it: `sqrt must be called with a value >= 0`. The same holds for `let v: f32 = smoothstep(1., 1., 0.5)` (`smoothstep called with 'low' (1.0) equal to 'high' (1.0)`) and for `let v: f32 = (-2.) ** 0.5`. ANGLE compiles each with a warning. The neighbour `let v: f32 = sqrt(4.)` is accepted. The initializer of a module variable is lowered in a scope of its own (`src/compiler/ts/module-vars.ts`), where `atModuleConstant()` is false. P2 and P8 name a module variable's initializer as a position that cannot be bound; P8's refusal and decision D12 name a module constant only. The question went to the owner (deviation (q)), and decision D26 below answers it.

**Deviations of step 4 from the approved text.**

| Deviation                                                                                                                                                                                                                                                                                                                                        | Disposition                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (o) `constCallOutsideDomain` (`src/compiler/ts/loop-bound/const-proofs.ts`) stays, and the front end still reads the table of domains. "The refusals that go" says both go. The refusal of P8 needs the check and its `why` clause. Its tests in `src/compiler/ts/loop-bound-fold.test.ts` stay where they are.                                  | open for follow-up F6. This disposition is the orchestrating session's, an implementing detail; it is not the owner's word                                                                                                                                                                                            |
| (p) The change of surface §52 and §38, and the marker `Verifies: Rule 11.27` of `src/compiler/ts/const-call-domain-takes.test.ts`, are not in the branch. `python3 scripts/doorstop-check.py` asks for `doorstop clear SURF-038 SURF-052` and `doorstop review RULE-1127`, which a person runs after reading. The body of #1933 holds the patch. | closed: the orchestrating session applied the patch, read surface §38 and §52 against the tests, narrowed both sentences on `smoothstep` to `f32` operands (decision D25), and ran `doorstop clear SURF-038`, `doorstop clear SURF-052` and `doorstop review` of `RULE-1127`, `SURF-038` and `SURF-052` on 2026-12-03 |
| (q) A module variable whose initializer is a class D call compiles and Tint refuses its WGSL (the finding above). P1 is not met for that form, and `main` refuses it today.                                                                                                                                                                      | closed by decision D26: the front end refuses the form, and the const-call test holds it                                                                                                                                                                                                                              |
| (r) Rule 11.27 and Rule 12.6 are not edited. The rationale of Rule 11.27 already says "so the form is not refused"; it is true for a function after this step. The proposal reads Rule 12.6 and does not edit it.                                                                                                                                | closed                                                                                                                                                                                                                                                                                                                |
| (c) of step 2                                                                                                                                                                                                                                                                                                                                    | closed by step 3 (#1931): the const-bind leg accepts `smoothstep` with equal constant edges through a helper and written in the entry                                                                                                                                                                                 |
| (d) of step 2                                                                                                                                                                                                                                                                                                                                    | closed by steps 3 and 4 for a function. A module constant and a module variable stay refused (decisions D12 and D26)                                                                                                                                                                                                  |
| (n) of step 3                                                                                                                                                                                                                                                                                                                                    | closed: surface §38 has the paragraph on `smoothstep` with equal edges, and the bullet of surface §52 is rewritten                                                                                                                                                                                                    |

**Decision D26 (the owner, 2026-12-03, relayed by the orchestrating session).** The orchestrating session showed the owner the finding with three options and recommended option 1. The owner answered: "머지까지 승인" (approved, through the merge). The orchestrating session heard the owner; the implementing session did not, and records the decision as relayed.

- D26: option 1. A module variable whose initializer holds a class D call stays refused, as a module constant does, with `TS8003`. Decision D12 now reads "a module constant and a module variable". The sentence: `"<call>" is outside the domain of <builtin>: <why>. A module variable with such a call is not supported yet. The call compiles inside a function, where it is evaluated when the shader runs.`
- Not chosen: option 2, the form compiles and the refusal of Tint is an open deviation of P1 (its cost: both halves take a program that fails on the device, where `main` gives a diagnostic). Not chosen: option 3, the compiler gives the variable its value another way in this step (not designed, not measured, outside what the proposal declares).
- Implemented in `2e9034e4`, on `origin/main` `d90cfaba` merged in `addc5b37`. `LoweringScope` (`src/compiler/ts/context.ts`) records which module initializer it reads, `'constant'` or `'variable'`; `createLoweringScope` takes the kind; `refuseConstCall` runs the domain check for either and names it in the sentence. The whole-pair rule of a float binary (`isWholeF32Pair`) stays for a module constant only. A `let`, and a mutable `static` field, at module scope use that one scope.
- Tests: `src/compiler/ts/const-call-domain.test.ts` holds `let v: f32 = sqrt(-1.)`, `let v: f32 = smoothstep(1., 1., 0.5)` and `let v: f32 = (-2.) ** 0.5` with `bothRefuse` and the full sentence, and the neighbour `let v: f32 = sqrt(4.)` with `bothTake`. No test names a mutable `static` field.

**Verification after decision D26 (facts, 2026-12-03, the tree of `2e9034e4`, Bun 1.4.4, Doorstop 3.2, Chrome for Testing 158.0.8127.36).**

| Check                                                                                                                         | Result                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `bunx tsc --noEmit`, `bun run lint`, `bun run format:check`                                                                   | pass                                                                                                                 |
| `bunx vitest run src/compiler/ts` and the policy tests of both halves, file size, comments, isolation and the bundle ceilings | 464 files, 9148 tests pass, 1 todo                                                                                   |
| `bun run build`, then `bun scripts/bundle-boundary.ts`                                                                        | exit 0. `typeshade/runtime` 181384, `typeshade/emit` 126357, `typeshade/fuse` 124933, as before. No number changes   |
| `bun run bake:goldens`                                                                                                        | no drift                                                                                                             |
| `bun run reqs:sync`                                                                                                           | no change under `reqs/`                                                                                              |
| `bun run gate:compile`, the const legs                                                                                        | each of the five legs: Tint ok, WebGL2 ok, pipeline ok. Both instruments pass                                        |
| `bun run gate:compile`, the whole gate                                                                                        | exit 1, the WebGPU run legs of the container, as on `origin/main` (above). The failures were not counted in this run |

**Status of the steps.** Step 1: done (#1903). Step 2: done (#1907). Step 3: done (#1931, merged in `7527d363`). Step 4: delivered in the draft #1933, not merged; deviation (o) is open for follow-up F6, and deviation (p) is open until the orchestrating session applies the patch.

**Delivered configuration (2026-12-03).** The compiler repository's work of this proposal is complete on `main` at `f58bb99b`. Step 1: #1903. Step 2: #1907. Step 3: #1927 (the nested constant call and the vector `bitcast`) and #1931 (`smoothstep` with equal edges). Step 4: #1934 (the front end, surface §38 and §52). The four required checks were green on the head of each pull request before its merge; the section of each step holds the checks that ran and the checks that did not. Open after delivery: deviation (o) (`constCallOutsideDomain` stays, follow-up F6), the follow-ups F1 to F7 (F1 is issue #1941). The downstream work is not part of this status.

**Correction of deviation (j) (2026-12-03, fact).** No `f16` `smoothstep` can exist today. The IR has no `f16` scalar (`Scalar` of `src/core/ir/types/shader-type.ts` is `f32`, `i32`, `u32` or `bool`), Rule 4.7 keeps `f16` and the `h` spellings out of what an author writes, and both halves refuse an `f16` operand with `TS8002` (measured on `main` `7cd87ccc`). So `smoothstepEqualEdges` already routes every float `smoothstep` that a module can carry, and the sentence of Rule 11.27 on `f32` operands is true of every program. Deviation (j) and decision D25 (j) rested on the orchestrating session's assumption that an `f16` `smoothstep` is reachable; that assumption was wrong, and the owner was told. Disposition: closed, with no change of code or rule. When Rule 4.7 is lifted (`docs/roadmap.md`, After 1.0), the work that adds `f16` extends the helper and the rule's sentence. Issue #1932 is closed with this record.

## Open items and out of scope

Open:

- Amendment A2 (2026-12-02) put four items to the owner, and the owner decided them on that day
  (decisions D18 to D21, A2.7). No question for the owner is open. Open after A2:
  - The prototype that is the condition of D21: the evaluator with the exception path and the
    nested criterion of D17, measured for bundle size and for goldens. Its numbers go to the owner
    before a ceiling rises. Until it is implemented, deviation (e) stays open.
  - The condition of D20: the oracle's `f32` value for `acos(0.5)`, `exp(1.)`, `cosh(1.)` and
    `sinh(1.)`. The edit of the sentence of Rule 11.27 and of P5, in the pull request of step 3 or 4.
  - Deviation (g): a vector `bitcast` whose constant bits hold an infinity or a NaN is not bound,
    and Tint refuses it (A2.2). Next action: the orchestrating session shows it to the owner, then
    a pull request with `Change: 0156` binds it.
  - Step 3 has no room under the ceilings (A2.1). It measures a size-reduced helper first.
- The bullets below were written before A2, and A2 holds where they differ: step 2 is #1907 and not
  #1904 (A2.1); issue #1876 is closed (A2.1); deviations (a) and (b) are closed by D18 and D19; the
  four builtins of P5 are decided by D20, and their difference is 1 to 388 units in the last place,
  not "a few" (A2.5).
- No question for the owner is open: the owner decided Q1 to Q5 of amendment A1 on 2026-12-02
  (decisions D13 to D17). The follow-ups below are recorded, each out of scope here.
- Amendment A1 leaves open: the measurements that are conditions of D14 to D17; the measurement of
  P2 at module scope (A1.3 d); and the bundle sizes above their ceilings (A1.4). Next action: pull
  requests 2 and 3 of A1.5 make them. Status after step 2 (#1904):
  - The measurement of P2 at module scope (A1.3 d) is made: 0 cases that a pass made. It closes on
    the merge of #1904.
  - The condition of D17 is measured, and it does not contradict option 1. It closes on the merge
    of #1904.
  - The conditions of D13, D14, D15 and D16 are for step 3. They stay open.
  - `typeshade/runtime` measured 153 bytes above its ceiling (180637 against 180484). Closed: the
    owner raised that ceiling to 180637 on 2026-12-02 (the delivery record above). Step 3 has no
    room on `typeshade/runtime` and asks the owner again with its measured number.
- Follow-up F7 (decision D9): whether the range sentence (`constF32OutOfRange`) goes, with the two
  readings of question 5. A separate question for the owner.
- Issue #1876 (decision D11) is open. The implementation of this proposal closes it. After step 2
  the twelve forms are accepted by Tint and ANGLE, so the merge of #1904 closes the issue.
- Deviations (a) to (e) of the delivery record above are open as that record states. Deviation (e),
  an all-constant call that the evaluator does not know, is a case where P1 is not met.
- P5's measurement found four builtins inside their domains (`acos`, `exp`, `cosh`, `sinh`) whose
  constant form ANGLE folds to a value that differs from the run-time value by a few units in the
  last place. The pass does not bind them. Next action: the owner decides whether this is inside P5.
- Follow-up F3 (decision D8): whether a warning takes the place of the refusal that goes. A
  separate question for the owner; out of scope here.
- Follow-up F4: a `clamp` with crossed constant bounds is refused where the author writes it and
  compiles through a helper. It has the shape of question 2. Next action: the orchestrating
  session asks the owner, or opens an issue.
- Follow-up F5 (decision D10): Rule 7.4's refusals of a division by a constant zero and of a shift
  amount have the shape of question 2: `h(1., 0.)` with `h(a, b) = a / b` compiles after this
  change, and `1. / 0.` is refused. A change needs an edit of Rule 7.4.
- Follow-up F6 (P8, decision D12): a module constant whose initializer is outside the domain, and the module
  constant `mix(0., 3e38, 3.)` that Tint refuses today. Next action: an issue, then a proposal or
  an amendment.
- Follow-up F1 (decision D6). Next action: the orchestrating session opens an issue.
- Follow-up F2 (decision D6). Next action: the orchestrating session asks the owner as a separate
  question.
- Not measured: a hardware GPU, Dawn's D3D and Metal backends, and the value of an index past a
  vector's end in GLSL ES 3.00 with the index in a local.

Out of scope:

- The refusals listed under "The refusals that stay": the range sentence (decision D9, follow-up F7), Rule
  7.4's division and shift (follow-up F5), the crossed `clamp` (follow-up F4), `TS8016`.
- A module constant outside the domain (P8, follow-up F6).
- A warning in place of the refusal that goes (follow-up F3).
- `smoothstep` with crossed edges.
- Interprocedural constant propagation in the front end (option 3).
- A check of the optimized module that refuses (option 2).
- Rounding of the oracle's result to `f32` (`3e+39` against Infinity).

## What it owes downstream

- `typeshade.github.io`: expected work is a page that quotes surface §52's bullet on #613, if one
  exists. This session has access to `typeshade/typeshade` only, so the repository was not
  searched; the search is pending. The pin that carries 0156 records the id in `compiler-changes.md`.
- `vscode-typeshade`, `radiance`, `typenn`, `typecv`, `typeaudio`: no work is expected, since no
  name, code, export or example changes (**inference**, not searched). A program of one of them
  that Tint refused for this cause compiles after the change.
