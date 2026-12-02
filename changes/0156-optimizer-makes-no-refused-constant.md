---
id: '0156'
title: A program that passes constants to a helper compiles on Tint and has its run-time value on WebGL2, since the optimizer leaves no constant expression that a target refuses or folds to another value
status: draft
rules:
  - '11.27'
surface:
  - 52
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: A page that quotes the bullet of surface §52 on a constant call outside its domain (issue #613) follows the new text. The repository was not searched (see What it owes downstream). compiler-changes.md records 0156
---

<!-- doc-refs: skip-file — the proposal names Rule 11.27, which its implementation adds -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0156, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Date and attribution          | 2026-12-02, UTC (the drafting date). A Claude Code agent (a single-task session) drafted it and made the measurements below on 2026-12-01 and 2026-12-02. The orchestrating session relayed the owner's decisions (below). This row is attribution, not approval.                                                                                                                                                                                                                                                                              |
| Applicability / Effectivity   | `src/core/passes/const-expr.ts` (`settleConstExprs`), `src/core/passes/opt/const-fold.ts`, the WGSL and the GLSL writers under `src/core/backends/`, `src/compiler/ts/loop-bound/const-proofs.ts` (`constCallOutsideDomain`), `scripts/compile-gate.ts`, `scripts/mutant-arm-known.ts`, `scripts/gpu-differential.ts`, `src/core/cpu-runtime/builtin-tables.ts` (the oracle's `smoothstep`), `docs/language-design.md` (a new Rule 11.27), `docs/use-typeshade-surface.md` §52. Targets: WGSL and GLSL ES 3.00. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `64328857cd719ac8b5cffacb9cdf6dfb6a99b239`. The scope table was measured at `d82133f` on 2026-12-01 and again at the baseline on 2026-12-02, with the same result.                                                                                                                                                                                                                                                                                                                                                            |
| Review and revision authority | The pull request is #1845. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                                                                                                                                                                                                                                                             |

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
  The defect exists only at `O2`.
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
  (`constF32OutOfRange`, surface §52) for a call the author wrote with constants. Whether it has
  a check for each row of M and B was not read.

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

- P1. An emitted module holds no constant expression that a pass of the compiler made and that the
  module's target refuses to evaluate. This is the text of the owner's decision D1 below.
- P2. The emit form is (a1). `settleConstExprs` (`src/core/passes/const-expr.ts`), which runs after
  every optimizer tier, binds one constant operand of such an operation to a local value declared
  before the statement that holds it: a `let` in WGSL, a local in GLSL ES 3.00. The operand it
  binds is one whose binding makes the operation no constant expression. For a call of class M it
  is the constant argument the target checks (`e2`, `offset` or `count`, an edge, the index).
  - Reason for (a1) over (c): the helper's specialization stays. Reason over (b): a value serves,
    and `var-to-let` would rewrite a `var`. Reason over (e3): less text, no new declaration kind.
  - An operation in a position that takes no statement before it (a module constant's initializer,
    a module variable's initializer) cannot be bound. The implementation measures whether a pass
    can make one there. If it can, the proposal is amended before that case is implemented.
- P3. `constFold` (`src/core/passes/opt/const-fold.ts`) does not fold a float operation to a
  literal that no `f32` holds (class R2: `3e+39`). The operation stays, and P2 binds an operand.
- P4. Which operations P2 binds. The pass binds an operation whose checked operands are all
  constant unless it proves that the target accepts it:
  - class D and class M, by one table of domains in `src/core/` that `constCallOutsideDomain`
    also reads, so that the front end's refusal and the pass's binding cannot drift
    (`LINT.IfChange` or one shared module; the implementation chooses and says which);
  - classes R1, R2 and B, by evaluating the operation on its constant operands where the pass has
    an evaluator, and by binding where it has none.
    **Inference:** the second item binds some calls that Tint would accept. The count over the
    examples and the goldens is unknown; the implementation measures it and records it.
- P5. WebGL2 (decision D3). The GLSL writer's text has the operation's run-time value: the binding
  of P2 is in the module both writers read, so `pow(-2.0, 2.0)` reaches ANGLE as an operand in a
  local, and gives 4. A constant form that only ANGLE folds to another value, and that Tint
  accepts, is not in the measured set; the implementation measures the builtins of class D and R1
  inside their domains on ANGLE (Rule 13.3) and records the result.
- P6. The author's source does not change, and no diagnostic changes. The front end still refuses
  a call the author wrote with constants outside the domain (`TS8003`, Rule 12.6): there the
  author sees the constants at the call, and the refusal names the edit.
- P7. The value at run time. The bound operation has the value its target computes at run time.
  `smoothstep` with equal edges is settled to one value on each target and on the oracle (decision
  D4, and the section on that value below). The section "The other classes at run time" gives the
  measured value of each other class beside the oracle's, and names what this proposal does not
  settle.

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
- **Recommendation (proposal): C2.** Reasons: it is the limit of `smoothstep(low, high, x)` as
  `high` comes down to `low` (at `x = low` the ramp's parameter is 0, so the value is 0); it is
  what both measured targets compute today, so no program that runs today changes its value on
  them; the oracle changes at one input only, from NaN to 0. C1 changes the value the measured
  targets give at `x = low` from 0 to 1. C3 cannot be held: `scripts/gpu-differential.ts` carries no
  claim on a NaN (`noClaim`), since WGSL lets a GPU give another value there.
- The owner confirms the value when reading this proposal. Until then the value is not approved.

What the settled form costs (proposal, with what is measured):

- Both edges constant and different: the bare call, as today. No cost.
- Both edges constant and equal (the defect's case): the pass writes the settled value alone,
  `f32(x > lo)`, and no `smoothstep`. P2's binding is not needed for this call. Tint accepted the
  form with a constant edge (fact, for C1's `step(1.0, x)`; C2's form with a constant edge is
  measured by the implementation).
- An edge the compiler cannot prove different from the other: the `select` form of the table, about
  35 bytes more than the bare call, with `lo`, `hi` and `x` each evaluated once (the pass binds one
  that is not a name or a literal). The number of such calls in the examples and the goldens is
  unknown, not zero; the implementation measures it. **Inference:** the run-time cost is one
  comparison and one select for each such call.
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

### The text of Rule 11.27 (proposal)

> **Rule 11.27.** An emitted module must hold no constant expression that a pass of the compiler
> made and that its target refuses to evaluate, or evaluates to another value than the operation
> has at run time: the pass that settles constant expressions binds an operand of such an
> operation to a local value, and the operation is evaluated when the shader runs. `smoothstep` whose
> edges are equal must have one value on every target and on the oracle: 1 where `x` is above the
> edge, and 0 elsewhere.
>
> - Rationale: WGSL evaluates a constant expression when it creates the shader and makes one
>   outside a builtin's domain or past the range of its type an error; the front end refuses one
>   the author wrote (Rule 12.6), but a helper called with constants is no mistake of the author,
>   and the same source must not compile or fail by optimization level. A WebGL2 driver accepts
>   such an expression and folds it to a value of its own (`pow(-2.0, 2.0)` to 0).
> - Derives from: change `0156`; #368; #613; #1789; OD-3; OD-9.
> - Enforced by: named by the implementation (below, The tests).

The value in the rule's last sentence is candidate C2. It follows the owner's confirmation of the
value (decision D4).

The number is 11.27 since `docs/language-design.md` ends at Rule 11.23 at the baseline, proposals
0042 and 0133 claim Rule 11.24, 0144 claims 11.25 and 0154 claims 11.26.

### The surface sentence that changes (proposal)

Surface §52, the bullet "A constant call of a builtin outside its domain is refused (issue #613)",
gains one sentence: a call that takes such constants through a function or a method compiles, and
is evaluated when the shader runs. Its last sentence, "A call with a run-time argument is no
constant and passes, as Tint takes it", stays.

### The tests (not written in this proposal)

- Both halves, with `bothTake` of `src/testing/both-halves.ts`: each source of the defect table and
  one source for each class of the scope table is accepted by `compile()` and by the language
  service. `bothRefuse` holds that the directly written calls keep `TS8003` and its sentence.
- The pass, beside `src/core/passes/const-expr.test.ts`: for each class, the settled module holds
  the bound operand; an operation inside its domain is left as it is; `O0`, `O1` and `O2` each
  give a module with no refused constant expression.
- Tint and ANGLE (Rule 13.3): a new leg of `scripts/compile-gate.ts` beside the const-call leg
  judges the helper programs as examples. Its instrument hands Tint the `O2` WGSL of the baseline
  for each class, which Tint must refuse with its recorded message.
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
"Decision D4 and the value of `smoothstep` with equal edges" above. The value itself (candidate
C2) is this proposal's recommendation, and the owner has not confirmed it.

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
The author writes nothing.

## What it touches

- Rule 11.27 (new): the duty of P1 and P5, with the place that enforces it.
- Surface §52: one sentence on a call that takes its constants through a function.
- No export, diagnostic code, example or author-facing name changes.
- Implementation, in the compiler repository: `settleConstExprs` gains statement insertion (it
  rewrites expressions only at the baseline); `constFold` keeps a float operation whose result no
  `f32` holds; the table of domains moves to `src/core/`; the new leg of `scripts/compile-gate.ts`;
  `AGENTS.md` and `src/AGENTS.md`, which describe the gate and the pass; the goldens that a bound
  operand changes.

### Draft impact estimate

- Known: the pass has no statement insertion today. `src/core/passes/const-expr.ts` is 380 lines,
  under the limit of 400 (`CLAUDE.md`, File size), so the new code goes into files of its own.
- Known: `constCallOutsideDomain` reads a `LoweringScope` of `src/compiler/ts/`, which `src/core/`
  must not import. The shared part is the table of domains, not the function.
- Estimate, basis the tables above: no change for a program with no helper called with constants.
  The number of goldens and examples that change is unknown, not zero.
- Unknown: the bundle size change (`scripts/bundle-budget.json`), the duration of the work, and its
  cost.
- To resolve before acceptance: the owner's confirmation of the value of `smoothstep` with equal
  edges (candidate C2 is recommended), and the independent review.

### Independent review record

Not yet performed as of 2026-12-02. `changes/README.md` (Independent review) requires one review by
an agent or a person that did not write this proposal before the owner decides. The record of its
findings and the answers goes here.

### Approval and plan record

This record does not yet apply. Acceptance will require: the owner's decision on this text and on
the value of `smoothstep` with equal edges, the pull request that merges it as `accepted`, the approved revision, and
the assigned responsibilities.

### Configuration and validation record

This record does not yet apply. Delivery will require: the implementation commits and pull
requests, the delivered configuration, the result of each test named above with its tested
commit, the count of changed goldens, the measurement of P2's module-scope case and of P5 on
ANGLE, and each deviation with its disposition.

## Open items and out of scope

Open:

- The value of `smoothstep` with equal edges: C2 is recommended and not confirmed. Next action: the
  owner confirms or names another candidate.
- Follow-up F1 and follow-up F2 (The other classes at run time). Next action: the orchestrating
  session opens an issue for F1 and asks the owner about F2.
- The independent review. Next action: the orchestrating session assigns a reviewer.
- Not read: how `scripts/gpu-differential.ts` rounds the oracle's value to `f32` before it compares
  (the range rows of The other classes at run time).
- Not measured: a hardware GPU, Dawn's D3D and Metal backends, and the value of an index past a
  vector's end in GLSL ES 3.00 with the index in a local.

Out of scope:

- The front end's refusals of a call the author wrote with constants (`TS8003`, #613). They stay.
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
