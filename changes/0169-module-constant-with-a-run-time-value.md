---
id: '0169'
title: A module constant and a module variable whose initializer needs a run-time value compile
status: draft
rules:
  - '6.3'
  - '6.5'
  - '11.27'
surface:
  - 12
  - 24
  - 52
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: vscode-typeshade
    what: The skill's and the docs' text that says a module constant or a module variable with a call outside the domain of its builtin, a division by a constant zero or a value past the range of f32 is refused follows the new text. The repository was not searched (see What it owes downstream). compiler-changes.md records 0169
  - repo: typeshade.github.io
    what: A page that shows the module-scope TS8003 sentence of one of these forms as a refusal, or that quotes surface §12, §24 or the module-scope sentence of §52, follows the new text. The repository was not searched (see What it owes downstream). compiler-changes.md records 0169
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0169, `status: draft`. The front matter is the identity and lifecycle authority. This proposal is follow-up F6 of proposals 0156 and 0168.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Date and attribution          | 2026-12-03, UTC (the drafting date). A Claude Code agent drafted it from measurements that the same agent made on the same day, in a scratch worktree, as the orchestrating session asked. The owner decided on 2026-12-03 (question 10 of proposal 0168, "추천대로") that a separate proposal for F6 is drafted with design E. The orchestrating session relayed that decision. This row is attribution, not approval.                                                                                                                                                                                                                                                                                                   |
| Applicability / Effectivity   | `src/compiler/ts/module-const.ts`, `src/compiler/ts/module-names.ts`, `src/compiler/ts/module-vars.ts`, `src/compiler/ts/lower/const-call.ts`, `src/compiler/ts/lower/expression.ts`, `src/compiler/ts/lower/expression/operand-reads.ts`, `src/compiler/ts/loop-bound/const-proofs.ts`, `src/core/passes/const-expr.ts` and a new file of `src/core/passes/` (shape E), the tests that pin the module-scope refusals, `docs/language-design.md` (Rules 6.3, 6.5, 11.27 and the sentence of section 6.1), `docs/use-typeshade-surface.md` §12, §24 and §52, `reqs/` (derived), `CHANGELOG.md`. Targets: WGSL, GLSL ES 3.00, the WebGL2 pass program of a `@compute` entry, the CPU oracle. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `0340ade6cc47f334d2d1325bc4ba4ad581eddf24`. Every measurement below is of this commit plus the scratch branch named in "The prototype record".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Review and revision authority | The pull request is #1962. Git records revisions. PR review and merge records establish decisions. No approval of this proposal exists at this revision.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Each statement below is labelled where the difference matters: **Fact** (measured, with its
configuration), **Inference**, **Estimate**, **Proposal**, **Decision** or **Question**. A device
value is a fact about SwiftShader and about nothing else.

**Measurement configuration (all facts below).** Date 2026-12-03. Base commit `0340ade`. Bun
1.4.4. Chromium 158.0.8127.36, the headless shell of the pre-installed Playwright build, launched
with the arguments of `scripts/gate-browser.ts` for the software backend: `--enable-unsafe-webgpu`,
`--enable-unsafe-swiftshader`, `--use-angle=swiftshader`, `--use-vulkan=swiftshader`,
`--enable-features=Vulkan`. There is no hardware GPU, and no D3D or Metal backend of Dawn.
**Every device value in this text is a value of SwiftShader.** GLSL ES 3.00 does not promise an
infinity or a NaN, and this text claims none for a hardware GPU. WGSL was judged by Tint
(`createShaderModule` and `getCompilationInfo()`), and GLSL ES 3.00 by ANGLE (`compileShader` and
`linkProgram`). Values were read from a render pipeline into an `rgba32float` texture (column W)
and from an `RGBA32F` framebuffer (column G), each of one pixel. The CPU oracle is
`compile().eval`. "Both halves" are `compile()` and the language service
(`bothHalves` of `src/testing/both-halves.ts`).

## What changes

### The subject (fact)

WGSL and GLSL ES 3.00 evaluate a module `const`, and the initializer of a module `var`, when the
shader is created. A module-scope initializer has no statement before it, where the pass of
change 0156 (`settleConstExprs`, Rule 11.27) could bind an operand to a `let`. So a module
constant or a module variable whose initializer holds an operation that the pass binds in a
function is refused today. Proposal 0156 decided this in its P8 and its decisions D12 and D26.
Proposal 0168 repeated it in its P5. The owner decided on 2026-12-03 that this separate proposal
is drafted with design E of 0168 (question 10 of 0168): a lift inside `settleConstExprs`, A' for a
module constant (one `let` at the top of each function that reads it) and B for a module variable
(`var<private>` with no initializer, and an assignment at the top of each entry).

The proposal removes refusals and adds no form. The author writes the same source.

### How 0169 depends on 0168 (fact)

- Proposal 0168 is `accepted` on `main` at `0340ade`. It is not implemented. Its implementation is
  pending.
- 0156 is implemented. Today the class D calls (`sqrt(-1.)`, `acos(1.5)`, `normalize(vec2(0., 0.))`
  and the rest of Rule 11.27's list) compile inside a function. At module scope they are refused
  with the "not supported yet" sentence (`refuseConstCall` in
  `src/compiler/ts/lower/const-call.ts`, `constCallOutsideDomain` in
  `src/compiler/ts/loop-bound/const-proofs.ts`).
- The forms that 0168 owns are `1. / 0.`, `1. % 0.`, `exp(100.)`, `10. ** 40.`, `3e38 * 10.` and
  `3e38 + 3e38`. They are refused today in a function and at module scope alike (`TS8003`, table
  below). Until 0168 is implemented, the front end refuses them before the IR holds them, and no
  lift can see them.
- `const K: f32 = mix(0., 3e38, 3.)` compiles in both halves today, and Tint refuses its WGSL
  (0156's known gap, follow-up F6). This proposal closes it.
- **Proposal (dependency).** The implementation of 0169 for the class D forms and the `mix` form
  does not wait for 0168. The implementation for the six forms that 0168 owns follows the
  implementation of 0168, since it needs the front end of 0168 to let them through (question 3).
- **Fact (what the prototype did about the dependency).** The prototype stubs the module-scope
  part of the 0168 checks only (the divisor check, the f32 range check, the foldable check of
  `isFoldableValueExpr`), so that the lift can be measured on the six forms. Those stubs are not
  0168's implementation. In a function the six forms are still refused in the prototype.

### What the front end does today (fact)

Each form is written in `const K: f32 = <form>;` or in `let K: f32 = <form>;` at module scope and
read in a `@fragment` entry. The editor gave the same text as `compile()` in every cell
(`bothHalves`, base commit `0340ade`). `S-D` is the sentence below the table, with the call, the
domain and the module kind in it.

| Form                | Module constant (`const`) today                        | Module variable (`let`) today                      |
| ------------------- | ------------------------------------------------------ | -------------------------------------------------- |
| `sqrt(-1.)`         | `TS8003` S-D, "A module constant with such a call"     | `TS8003` S-D, "A module variable with such a call" |
| `acos(1.5)`         | `TS8003` S-D                                           | `TS8003` S-D                                       |
| `mix(0., 3e38, 3.)` | both halves accept; Tint refuses the WGSL (fact below) | both halves accept                                 |
| `1. / 0.`           | `TS8003` S5                                            | `TS8003` S5                                        |
| `1. % 0.`           | `TS8003` S5                                            | `TS8003` S5                                        |
| `exp(100.)`         | `TS8003` S9                                            | `TS8003` S9                                        |
| `10. ** 40.`        | `TS8003` S10                                           | `TS8003` S10                                       |
| `3e38 * 10.`        | `TS8003` S11                                           | `TS8003` S11                                       |
| `3e38 + 3e38`       | `TS8003` S12                                           | `TS8003` S12                                       |

The sentences, as the base commit prints them.

| Id  | Text                                                                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S-D | `"sqrt(-1.)" is outside the domain of sqrt: -1 is below 0. A module constant with such a call is not supported yet. The call compiles inside a function, where it is evaluated when the shader runs.` (`acos(1.5)`: `1.5 is outside [-1, 1]`) |
| S5  | `Division by zero: "0." is 0 on every invocation. WGSL refuses it and GLSL ES 3.00 leaves it undefined.`                                                                                                                                      |
| S9  | `"exp(100.)" is about 2.69e+43, outside the range of f32 (about ±3.4e38), and there is no wider type here for it to take.`                                                                                                                    |
| S10 | the same sentence for `"10. ** 40."`, about `1e+40`                                                                                                                                                                                           |
| S11 | the same sentence for `"3e38 * 10."`, about `3e+39`                                                                                                                                                                                           |
| S12 | the same sentence for `"3e38 + 3e38"`, about `6e+38`                                                                                                                                                                                          |

The module variable gives S-D with "A module variable with such a call" in place of "A module
constant with such a call". The module constant `const K: f32 = mix(0., 3e38, 3.);` gives WGSL
`const M: f32 = mix(0.0, 3e+38, 3.0);`. Tint refuses it: `value
900000000000000111965549931454372249600.0 cannot be represented as 'f32'`. ANGLE accepts the
GLSL and gives Infinity.

### What stays refused, and the rule that states it (fact, base commit `0340ade` and the prototype)

The prototype ran each program in both halves. The sentence is the one the front end gives; the
prototype's front end changes do not change it. `N` is an integer constant whose initializer needs
a run-time value: `const N: i32 = i32(sqrt(-1.))`.

| Form                                               | Both halves give                                                                                                                       | The rule or sentence that states the refusal                                                                                                                                                                                         |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| the integer constant `N` read in an entry          | `TS8003`: `Module const "N" must be constant: a literal, a whole earlier module const, a constructor over those, …` (same in both)     | Surface §12 ("The value must be **constant**: …"). Rule 6.3 says a scalar "must fold to one value". No rule says why an integer that is read only as a value must fold.                                                              |
| `@compute([N])` with `N` as above                  | the `TS8003` above, then `TS8037` (`"[N]" is not a workgroup shape`)                                                                   | Rule 8.7: the size is "positive whole-number literals, integer module constants or `u32` override names". A workgroup size is fixed when the pipeline is created, so no compilation gives it a run-time value (OD-9, second reason). |
| `@compute([K])` with `K: f32`                      | `TS8037`                                                                                                                               | Rule 8.7 (the same).                                                                                                                                                                                                                 |
| `new Array<f32>(N)`, `a[N]` with a list of three   | the `TS8003` above, then `TS8099` or `TS8002`                                                                                          | No rule of `docs/language-design.md` found. Surface §63 and the sentence "a length that is no constant … is not supported yet here" (surface, array constructors) say "not supported yet".                                           |
| `case N:` in a `switch`                            | the `TS8003` above                                                                                                                     | No rule found. Surface §12 (the enum paragraph) says a member "may … stand in a `switch` case, because a constant is what those need". 0168 records that a `case` label can be rewritten as an `if` chain, so it is a gap.           |
| `for (let i = 0; i < N; i++)`                      | the `TS8003` above                                                                                                                     | No rule found. A loop bound may read a run-time value (Rule 7.5).                                                                                                                                                                    |
| an `override` default that reads a lifted constant | `TS8014`: `override "O" default must be a literal; the declaration each backend emits carries it.` (the editor adds `typescript 1039`) | Rule 6.4 gives the form `const x: override<T> = default`. No rule found that says the default is a literal. The sentence is `TS8014`'s.                                                                                              |
| a scalar `f64` constant with such an initializer   | not changed by this proposal                                                                                                           | Surface §12 (scalar `f64` constants): "Division by zero, declared-function calls, resources, field or element reads and nonconstant operands retain …". Not designed here.                                                           |

**Inference.** Under OD-12 a refusal stands only when a rule refuses the form for the program's
meaning on the GPU, or an owner decision does. The workgroup size has that rule (Rule 8.7) and the
reason of OD-9. The integer constant, the array length, the `case` label and the `override`
default have none. They are gaps. This proposal records them as open work (Open items), and does
not close them (question 6).

### The design E in this tree (proposal)

The word "tainted" below means: the initializer holds, or reads a constant that holds, an
operation for which `checkedOperand` (`src/core/passes/const-bind.ts`) names an operand to bind in
a function. This is 0168's rule: a declaration is lifted when the pass would bind the same
expression in a function.

- P1 (module constant). A tainted module constant is no module `const` in the emitted text. Each
  function that reads it, directly or through another tainted constant, starts with one
  `let _k_<name> = <initializer>` for each such constant, in declaration order. A read is a read of
  that `let`. The pass of 0156 then binds the operands inside those `let`s, so that
  `let _k_K = sqrt(_c5);` follows `let _c5 = -1.0;`. The names `_k_` and `_c` are the
  implementation's.
- P2 (module variable). A tainted module variable is `var<private> v: f32;` with no initializer.
  Each entry starts with `v = <initializer>;`, in declaration order, before its other statements.
  A variable with an untainted initializer prints as today. In GLSL the variable is a global
  with the zero initializer the writer already gives (`float v = 0.0;`).
- P3 (readers). `compile()` returns the module as the front end built it. The oracle, the CPU
  codegen, the host export, the language service and an imported constant read it. They need no
  change (shape E; shape F differs, see question 1).
- P4 (untainted declarations). A declaration that is not tainted prints as today. **Fact:** the
  emit goldens (`examples/emit-goldens.test.ts`, 70 tests) pass on the prototype of shape E and of
  shape F.
- P5 (front end). The module-scope refusal of a call outside its domain goes (the module branch of
  `refuseConstCall`). So does its sentence, and `constCallOutsideDomain`, which no other code
  reads (**fact**, by search of `src/`). `valueExprConst` accepts a scalar. The scalar path
  stores no value for a result that is not finite in f32: the `mix` form folds to a finite double,
  and a value of 9e38 is no f32. `foldConstValue` stores no value for an out-of-domain call
  (`(-2.) ** 2.`: see fact F8). Deviation (o) of 0156 closes with this change.
- P6 (the refusals that stay). The table above stays as it is. The implementation adds no
  sentence, since each refusal keeps the sentence it has.

### The prototype record (fact)

The prototype is a **local scratch branch**, `scratch/f6-design-e`, made from `origin/main`
`0340ade`. It is never pushed and never proposed for merge. It gives numbers and device facts for
this text, and nothing else. It has no tests, no documents and no comment policy. The numbers of a
real implementation are higher (see the estimate below).

| Commit    | What it holds                                                                                                                                                                                            | `git diff --stat`                                                                                |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `5e5e49d` | F1. The front end lets the module-scope forms through: five edits (below). Shared by every shape.                                                                                                        | `src/compiler/`: 5 files, 9 insertions, 3 deletions. `src/core/`: none.                          |
| `5172d2f` | E. The lift inside `settleConstExprs`: a new file `const-lift` of 76 lines in `src/core/passes/` and a call in `src/core/passes/const-expr.ts`.                                                          | `src/core/`: 2 files, 84 insertions, 5 deletions, against F1. `src/compiler/`: none, against F1. |
| `edd6141` | A revert of E, so that F starts from F1.                                                                                                                                                                 |                                                                                                  |
| `9d68658` | F. The same lift as a front-end pass: a new file `lift-run-time-constants` (83 lines) in `src/compiler/ts/`, called in `compileTsSource` before the WGSL of the front end is made, and `source-file.ts`. | `src/core/`: none, against F1. `src/compiler/`: 2 files, 95 insertions, against F1.              |

The five edits of F1: `refuseConstCall` returns at module scope; the zero-divisor refusal and
`refuseF32OutOfRange` do not apply at module scope; the divisor test of `isFoldableValueExpr` skips
an `f32` divisor; `valueExprConst` accepts a scalar; the scalar path of `module-const.ts` takes
`valueExprConst` when the folded `f32` is not finite. These five edits stub the module-scope
checks of 0168 as the section above says. They are not its implementation.

**Estimate (lower bound).** A real implementation of E adds more than the prototype: the call of
the lift in the pass chain of the WebGL2 pass program (fact F5), the guard of fact F8, the tests'
helpers, the rule that an exported constant keeps its host view. The prototype has 76 lines in
`src/core/`. The estimate for a real E is 100 to 130 lines. At the measured 4.5 to 5.0 bytes
for each added line, that is 450 to 650 bytes in each cell that E raises. The basis is the
measurement in the next table. The estimate is not a measurement.

### The bundle numbers (fact)

Measured with `bun scripts/bundle-boundary.ts` (about 21 s) on the base commit and on each shape.
The check prints "over budget" for a cell above `scripts/bundle-budget.json`; the numbers below are
the measured sizes in bytes, minified and gzipped. Nothing in `scripts/bundle-ceiling.json` or
`scripts/bundle-budget.json` was edited.

| Bundle and cell    | Ceiling today | Measured today (`0340ade`) | Shape E, measured | Shape F, measured |
| ------------------ | ------------- | -------------------------- | ----------------- | ----------------- |
| runtime, `bytes`   | 181937        | 181937                     | 182335 (+398)     | 181937 (+0)       |
| runtime, `initial` | 52563         | 52270                      | 52273 (+3)        | 52270 (+0)        |
| runtime, `total`   | 183500        | 183500                     | 183919 (+419)     | 183500 (+0)       |
| emit, `bytes`      | 126357        | 126357                     | 126734 (+377)     | 126357 (+0)       |
| emit, `initial`    | 126357        | 126357                     | 126734 (+377)     | 126357 (+0)       |
| emit, `total`      | 126357        | 126357                     | 126734 (+377)     | 126357 (+0)       |
| fuse, `bytes`      | 125499        | 125499                     | 125922 (+423)     | 125499 (+0)       |
| fuse, `initial`    | 17780         | 17768                      | 17768 (+0)        | 17768 (+0)        |
| fuse, `total`      | 125958        | 125958                     | 126335 (+377)     | 125958 (+0)       |

- **Fact.** Shape E is over its ceiling in seven cells (every cell with a room of 0). Two cells
  stay under: `runtime` `initial` (room 293 bytes before, 290 after) and `fuse` `initial` (room 12
  bytes before and after).
- **Fact.** Shape F changes no byte, since it changes no file of `src/core/`.
- **Shape G** (E, and delete the core bytes that only the module-scope refusal uses). **Fact, by
  reading:** nothing of `src/core/` exists for the refusal alone. `OUTSIDE_DOMAIN` of
  `src/core/builtin-domain.ts` is read by `src/core/passes/const-value.ts`, which `checkedOperand`
  needs. `constCallOutsideDomain` is the only reader of it in `src/compiler/`, and that file is no
  part of a bundle. So G frees 0 bytes in the three bundles. No G was built, and G has no row.
  The front-end lines that go (the module branch, `constCallOutsideDomain`, its `show`) are about
  60 to 80 (**estimate** of proposal 0168, not measured).
- **Inference.** Shape E needs fewer lines if the front end marks the declaration as tainted and
  the core lift reads the mark (shape E2, not built). That removes the function that finds the
  taint (about 20 of the 76 lines), about 90 to 100 bytes (**estimate**, at 4.5 to 5.0 bytes for
  each line). E2 adds a field to `ConstDecl` and `ModuleVarDecl`. It is not measured.
- **Precedent (fact).** The owner raised ceilings of `scripts/bundle-ceiling.json` before: for
  `typeshade/emit` on 2026-12-02 (change 0156) and for `typeshade/runtime` on 2026-12-03 (change
  0161), as `OWNER_RAISED` of `src/bundle-ceiling-policy.test.ts` records.

### Facts that the design rests on

- **F1. The lift works at every level (E).** The module of the larger test program (below) was
  emitted at `O0`, `O1` and `O2` (`emitModuleAt`). Each text holds `let _k_K = sqrt(_c…)`, and
  Tint accepts each. The pass runs after every tier (0168 M10), so it does at every level.
- **F2. The same source gives the same values in both shapes (E, F).** The device values below are
  the same in E and in F. The WGSL differs only in names and in the order the optimizer gave
  the lets in a helper (`_gv0` for a repeated `K * 2.0` in F).
- **F3. The goldens do not move.** `examples/emit-goldens.test.ts`: 70 tests pass on E and on F.
- **F4. The front end holds the readers.** `compile()` accepts `const L = K * 2` after a lifted
  `K`, since `isFoldableValueExpr` accepts a `constref` and `foldConstNumber` finds no value for
  `K`. A vector constant (`vec2(sqrt(-1.), 1.)`) and an array constant
  (`array<f32, 2>(acos(1.5), 2.)`) lift the same way. Tint and ANGLE accept both and the values
  are `NaN, 1, NaN, 2`.
- **F5. The WebGL2 pass program (E fails, F passes).** `buildGlCompute(compile(src).module, 'k')`
  for a `@compute` entry that reads a lifted variable throws `GlComputeError: a private variable
whose initializer is not a literal` on shape E. The lift of E runs in the emit, and the pass
  program does not call it. **Fact (baseline):** `let v: f32 = sqrt(4.)` and a `@compute` entry
  give the same error on `origin/main` `0340ade` today. So the gap exists already for any
  non-literal initializer. In shape F the pass program holds the entry with its assignment, and
  `buildGlCompute` gives a vertex program with `v = acos(_c2);` in the first phase, which ANGLE
  accepts and Tint accepts for the WGSL. The values of that pass program were not read (the
  executor was not run). OD-11 makes this a gap of the design, not of the tier.
- **F6. A fused entry and a kernel function.** A kernel function that reads a module variable has
  no GPU face on `origin/main` today (`face.noGpu`: `it reaches "v", which the call does not
pass`). So a fused entry never needs the assignment of a variable. A kernel function that
  reads a lifted constant keeps its GPU face: on shape F its WebGL2 kernel text holds `float _c5 =
-1.0;` and `float _k_K = sqrt(_c5);`. On shape E the kernel face was **not measured**. A fused
  entry was **not built** on either shape.
- **F7. Uniformity.** A: `if (K > 0.) { return textureSample(t, smp, uv); }` with a lifted `K`
  gives `let _k_K = sqrt(_c3);` and an unchanged `textureSample`. Tint accepts it, since a `let`
  of constants is uniform. B: the same guard over `let v: f32 = acos(1.5)` gives
  `let hoist_gx_h1 = dpdx(...)` ahead of the `if`, and `textureSampleGrad` inside it. Tint accepts
  it. The hoist is `hoistGuardFetch`, which exists today for any read of a module variable: a
  control with `let v: f32 = 5` is rewritten the same way. This answers 0168's open item (1) and
  contradicts its sentence that a `private` read "would be refused".
- **F8. The guard of `foldConstValue`.** For `const K: f32 = (-2.) ** 2.; const L = K * 2;` the
  prototype lifts `K` (`let _k_K = pow(-2.0, _c2);`) and prints `const L: f32 = 8.0;`, since the
  front end folds `(-2.) ** 2.` to 4 in JavaScript and `L` to 8. The device runs `pow(-2.0, 2.0)`
  at run time. So `foldConstValue` must give no value for an out-of-domain call. The prototype
  has no such guard. 0168 names the guard. The implementation needs it.
- **F9. The cost of shape F.** (a) The host view of a lifted constant is lost. `export const K: f32 =
sqrt(-1.)` gives `never` (`the host view does not describe this kind of export`) on F and
  `const K` on E. (b) A host-facing call of a function that is no entry and reads a lifted
  variable sees 0 on F (`eval('readV')` is `0`) and NaN on E, where the oracle starts the variable
  from its initializer (surface §24, "On the CPU"). E keeps the module unmodified, so E has neither
  cost.
- **F10. What the prototype did not do.** No integer constant with a run-time value (the front end
  refuses it, table above). No `f64` constant. No class static or namespace member (they reach the
  IR as the same `constref`; not run). No `@compute` execution on the WebGL2 tier.

### Examples before and after (OD-4)

The text of each "After" is **prototype output of shape E** (commit `5172d2f`), unless the cell
says otherwise. It is not the output of a finished implementation. The device values are the same
for E and F (F2). Oracle values are `compile().eval`; a NaN or an infinity prints as a word.

**Program A and B: a module constant and a module variable.** Source:

```ts
"use typeshade";
const K: f32 = sqrt(-1.);
const L = K * 2;
let v: f32 = acos(1.5);
@fragment export function fs(uv: location<0, vec2>): vec4 { v = v + 1; return vec4(K, L, v, 1); }
```

|              | Before (fact, `0340ade`)                                                                                                                                                                                                                                                                                                                                 | After (prototype output, shape E)                                                                                                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Both halves  | `TS8003: "sqrt(-1.)" is outside the domain of sqrt: -1 is below 0. A module constant with such a call is not supported yet. …` and `TS8003: "acos(1.5)" is outside the domain of acos: 1.5 is outside [-1, 1]. A module variable with such a call is not supported yet. …` (the same two in the editor)                                                  | no diagnostic in either half                                                                                                                                                                           |
| WGSL         | none                                                                                                                                                                                                                                                                                                                                                     | `var<private> v: f32;` then in `fs`: `let _c5 = (-1.0);` `let _c6 = 1.5;` `let _k_K = sqrt(_c5);` `let _k_L = (_k_K * 2.0);` `v = acos(_c6);` `v = (v + 1.0);` `return vec4<f32>(_k_K, _k_L, v, 1.0);` |
| GLSL ES 3.00 | none                                                                                                                                                                                                                                                                                                                                                     | `float v = 0.0;` and in `main`: `float _c5 = (-1.0);` `float _c6 = 1.5;` `float _k_K = sqrt(_c5);` `float _k_L = (_k_K * 2.0);` `v = acos(_c6);` `v = (v + 1.0);` `_ret = vec4(_k_K, _k_L, v, 1.0);`   |
| Tint, ANGLE  | not run for this source (the front end refused it). **Control (fact):** with the front end relaxed and no lift (commit `5e5e49d`), the WGSL holds `const K: f32 = sqrt((-1.0));`, Tint refuses it (`sqrt must be called with a value >= 0`), and ANGLE accepts it and gives `K = 0`, `L = 0` and `v = 1` (ANGLE folds `sqrt(-1.0)` and `acos(1.5)` to 0) | Tint accepts, ANGLE accepts and links. The device program of this check has the entry `fs(vo: VsOut)` and a vertex entry; the statements of `fs` are the ones above                                    |
| Value        | none                                                                                                                                                                                                                                                                                                                                                     | oracle: `NaN, NaN, NaN, 1`. W (SwiftShader): `NaN, NaN, NaN, 1`. G (SwiftShader): `NaN, NaN, NaN, 1`. The `v` of 1 under the control (above) is the value of ANGLE's own fold                          |

**Program C: a module constant that compiles today and that Tint refuses (`mix`).** Source:
`const M: f32 = mix(0., 3e38, 3.);` read as `vec4(M, 0, 0, 1)`.

|             | Before (fact, `0340ade`)                                                                                      | After (prototype output, shape E; with `L` and a helper, program `p3`)                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Both halves | no diagnostic                                                                                                 | no diagnostic                                                                                               |
| WGSL        | `const M: f32 = mix(0.0, 3e+38, 3.0);`                                                                        | `let _c14 = 3.0;` `let _k_M = mix(0.0, 3e+38, _c14);` at the top of each function that reads `M`            |
| Tint, ANGLE | Tint refuses: `value 900000000000000111965549931454372249600.0 cannot be represented as 'f32'`. ANGLE accepts | Tint accepts, ANGLE accepts                                                                                 |
| Value       | oracle `9.000000000000001e+38`; W none (Tint refuses); G Infinity                                             | oracle `9.000000000000001e+38`; W Infinity; G Infinity. The oracle and the device differ (OD-5, 2026-12-03) |

**Programs D1 to D6: the six forms of 0168 at module scope.** The sources are
`const K1: f32 = 1. / 0.;` and the five like it. **Depends on the implementation of 0168** (see
"How 0169 depends on 0168"): today each is refused. The "After" column is prototype output with the
module-scope checks of 0168 stubbed. It is the output that the lift gives once the front end lets the
form through.

| Form          | Before (fact, `0340ade`; both halves) | After: both halves (prototype) | After: WGSL of the lifted `let` (prototype, shape E) | Oracle                 | W (SwiftShader) | G (SwiftShader)                                |
| ------------- | ------------------------------------- | ------------------------------ | ---------------------------------------------------- | ---------------------- | --------------- | ---------------------------------------------- |
| `1. / 0.`     | `TS8003` S5                           | no diagnostic                  | `let _c5 = 1.0;` `let _k_K1 = (_c5 / 0.0);`          | Infinity               | Infinity        | Infinity                                       |
| `1. % 0.`     | `TS8003` S5                           | no diagnostic                  | `let _c6 = 1.0;` `let _k_K6 = (_c6 % 0.0);`          | NaN                    | NaN             | **1** (GLSL: `(_c6 - 0.0 * trunc(_c6 / 0.0))`) |
| `exp(100.)`   | `TS8003` S9                           | no diagnostic                  | `let _c6 = 100.0;` `let _k_K2 = exp(_c6);`           | 2.6881171418161356e+43 | Infinity        | Infinity                                       |
| `10. ** 40.`  | `TS8003` S10                          | no diagnostic                  | `let _c7 = 40.0;` `let _k_K3 = pow(10.0, _c7);`      | 1e+40                  | Infinity        | Infinity                                       |
| `3e38 * 10.`  | `TS8003` S11                          | no diagnostic                  | `let _c8 = 3e+38;` `let _k_K4 = (_c8 * 10.0);`       | 3e+39                  | Infinity        | Infinity                                       |
| `3e38 + 3e38` | `TS8003` S12                          | no diagnostic                  | `let _c5 = 3e+38;` `let _k_K5 = (_c5 + 3e+38);`      | 6e+38                  | Infinity        | Infinity                                       |

Tint accepted every WGSL text and ANGLE linked every GLSL text. The `1. % 0.` row repeats fact M4
of 0168: SwiftShader takes `0.0 * trunc(inf)` as 0. The difference exists today for `h(1., 0.)`.

**Program E: the module variable with each of the nine forms** (`let v: f32 = <form>;` and an
entry `v = v + 1; return vec4(v, 0, 0, 1);`). Before: `TS8003` (the table above) for the eight forms
that are refused, no diagnostic for `mix`. After (prototype, forms of 0168 stubbed): no
diagnostic in either half, and Tint and ANGLE accept all nine. The values of `v` after `v + 1` are:
`sqrt(-1.)`, `acos(1.5)`: NaN on oracle, W and G; `mix`: oracle `9.000000000000001e+38`, W and G
Infinity; `1. / 0.`, `exp(100.)`, `10. ** 40.`, `3e38 * 10.`, `3e38 + 3e38`: oracle Infinity or the
unrounded value (`2.6881171418161356e+43`, `1e+40`, `3e+39`, `6e+38`), W and G Infinity; `1. % 0.`:
oracle NaN, W NaN, G 2 (the GLSL remainder of 1, plus 1).

**Program F: a helper and a second entry (the larger test program, `p2`).** Source: the constants
`K`, `L`, `M` and `v` of programs A to C, a helper `readK(x)` with a loop that reads `K`, `L` and `M`
(so that the inliner does not take it), a `@vertex` entry `vs` that reads `L`, `M` and writes `v`,
and a `@fragment` entry `fs` that reads `K`, `L`, writes `v` and calls `readK`. **Fact (prototype,
shape E):** `readK`, `vs` and `fs` each begin with the `let`s of the constants that they read
(`readK`: `K`, `L`, `M`; `vs`: `K`, `L`, `M` and `v = acos(_c8)`; `fs`: `K`, `L` and `v = acos(_c6)`).
The helper computes its three constants again on each call. Tint accepts the WGSL at `O0`, `O1`
and `O2`, and ANGLE accepts the GLSL. The oracle runs it (`NaN` values).

### The text of the rules and the surface that changes (proposal)

The old sentence is copied word for word from `docs/language-design.md` and
`docs/use-typeshade-surface.md` at `0340ade`. The new sentence is a proposal. The owner has not
read these words.

**Section 6.1 (a definition paragraph, no rule number).**

- Old: "A _module constant_ is a value fixed at compile time; an _override_ is one fixed at pipeline
  creation; a _module variable_ is memory the module owns."
- New: "A _module constant_ is a value that the program fixes before any invocation reads it: the
  compiler computes it, or, where its target refuses to compute it when it creates the shader, each
  invocation computes it when the shader runs (Rule 11.27); an _override_ is one fixed at pipeline
  creation; a _module variable_ is memory the module owns."

**Rule 6.3.** The first sentence reads today: "A top-level `const` is a module constant: a scalar
must fold to one value carried at double precision for the oracle and at the target's precision for
emit, and a vector, array, or struct must carry a constant-foldable expression every backend
evaluates." New text, added after it:

> A constant whose initializer holds an operation that Rule 11.27 binds in a function (or that
> reads such a constant) has no value at compile time: the oracle computes it at double precision,
> and each function that reads it computes it when the shader runs. Its value on the device may
> differ from the oracle's.

The rationale of Rule 6.3 reads today: "a module constant must be one value on every backend, and
the dual-precision scalar is how the oracle stays exact where the target rounds." The proposal
changes it to: "a module constant is one value in the program on every backend where the target
can compute it; where the target refuses to compute it when it creates the shader, the compiler
gives it the value of its run-time form (OD-9, Rule 11.27), which is the value a function gets for
the same expression, and the dual-precision scalar is how the oracle stays exact where the target
rounds." `Derives from` gains `changes/0169-module-constant-with-a-run-time-value.md`.
`Enforced by` gains the lift (a new file `const-lift` of `src/core/passes/` in shape E) and its test.

**Rule 6.5.** The text reads today: "A top-level `let` is a module variable in the per-invocation
(`private`) address space; workgroup memory must be written `let x: workgroup<T>`; a module variable
must take no `declare`. A sized array in workgroup memory may use a scalar integer override as its
outer element count; its default is the count used by the CPU oracle, and the selected override
specializes the WGSL array." New text, added after the first sentence:

> A module variable whose initializer holds an operation that Rule 11.27 binds in a function is set
> from that initializer at the start of each entry, in declaration order.

**Rule 11.27.** The statement reads today: "A function of an emitted module must hold no constant
expression that its target refuses to evaluate, or evaluates to a value outside what the stated
accuracy of the operation allows at run time: …". New first words: "An emitted module must hold, in
a function and at module scope, no constant expression that its target refuses to evaluate, …" and
a sentence at the end:

> A declaration at module scope that holds such an expression is lifted into the functions that
> read it (a module constant) or into the entries (a module variable), and the operation is
> evaluated when the shader runs.

The rationale gains: "A module constant and a module variable are no exception: the lift gives
their initializer the statement that WGSL's module scope lacks." `Derives from` gains this
proposal. `Enforced by` gains the lift and drops the module-scope sentence of 0156's P8.

**Surface §12 (module constants).** Old: "A scalar one folds to a single value at declaration; a
**vector or array** one carries its value as an expression every backend emits and evaluates:".
New: the same, then: "A constant whose value needs the shader to run (`const K: f32 = sqrt(-1.)`)
has no value at declaration; each function that reads it computes it."
Old: "The value must be **constant**: a literal, a **whole** constant declared earlier in the file, a
constructor over those, arithmetic over those with a divisor that is not zero, or a **math builtin**
over those". New: the divisor clause reads "arithmetic over those", and a sentence follows that
says an integer constant must still have a value at compile time (the refusals that stay).

**Surface §24 (module variables).** Old: "a non-constant initializer, an initializer of another
type, and a type the space cannot hold are TS8033 with the fix." Unchanged for a non-constant
initializer. New paragraph under "In the IR and the emit": "A variable whose initializer holds a
constant operation that WGSL refuses at module scope (`let v: f32 = acos(1.5)`) is declared with no
initializer, and each entry sets it first. On the CPU the variable still starts from its
initializer."

**Surface §52, the bullet on a constant call outside its domain.** Old: "A module constant or a
module variable whose initializer is such a call is not supported yet and is refused (`TS8003`):
the sentence names the call and its domain as before, and ends `A module constant with such a call
is not supported yet. The call compiles inside a function, where it is evaluated when the shader
runs.` (`A module variable …` for a `let` at module scope.)" New: "A module constant or a module
variable whose initializer is such a call compiles. Each function that reads the constant computes
it when the shader runs, and each entry sets the variable first." Proposal 0168 edits the
neighbouring sentences of this bullet (the sentence on a call past the range of f32) when its
implementation lands. The implementation of 0169 reads the text of that moment.

No other rule changes. Rule 12.6's `Enforced by` is edited by 0168 and not by this proposal.

## Why

**Problem (fact).** One program is accepted or refused by where a constant is written. `sqrt(-1.)`
compiles in a function and is refused at module scope. `mix(0., 3e38, 3.)` is accepted by both halves
and refused by Tint. The first table shows the refused forms, and the refusal sentence at module
scope says "not supported yet". That is OD-9's first reason, and OD-12 calls it a gap to close.

**Alternatives that 0168 weighed (fact, as 0168 records them).** A, inline at each use. A', one
`let` per used constant in each reading function. B, a `var<private>` and an assignment in each
entry. C, a generated function per constant. D, the compiler's own f32 evaluator writes the bits.
The owner decided on 2026-12-03 for E, A' for a constant and B for a variable. This proposal
carries E. **Shapes of E** (the place of the lift in the pipeline) are not new designs: E, F and
the variants of the bundle table give the same A' and B text. They differ in which readers see the
lift and in the bytes (question 1).

**Assumptions (inference).** The device values are values of SwiftShader. The oracle's f64 values
(`2.69e+43`, `9e+38`) differ from the device's Infinity: OD-5's addition of 2026-12-03 says a number's
value on the device may differ from JavaScript's value, and decision D6 of 0156 accepted the same
difference for a function.

**Unresolved.** The six questions below. The proposal has no recommendation where two rules or
principles point different ways and no decision settles them.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3. The lift is the compiler's work. The author writes the source that TypeScript accepts, and
  nothing new. No name, form, code or rule is added.
- OD-4. Each form of this text has one example before and after. The questions give the options
  with their costs.
- OD-5, with its addition of 2026-12-03. "A number's value on the device may differ from
  JavaScript's f64 value." The oracle gives `exp(100.)` as `2.6881171418161356e+43` and the device
  Infinity. The sentence "A program never runs with a meaning JavaScript would not give it" is
  about how an object is passed. So the difference is a cost, and the text of Rule 6.3 says it.
- OD-9. A form is refused for two reasons only. The compiler does not implement it yet and says
  so, or no compilation gives it its meaning. The module-scope refusal is the first reason. This
  proposal removes it for the forms above. The workgroup size has the second reason (Rule 8.7).
- OD-11. The WebGL2 tier is TypeShade's work to provide. Fact F5 is a gap of shape E on that tier,
  so the implementation provides the lift for the pass program, and the gap is open work.
- OD-12. A form that TypeScript accepts is not refused for the compiler's convenience. A refusal
  stands only when a rule refuses it for the program's meaning on the GPU, or an owner decision
  does. The table "What stays refused" lists each refusal that stays, with its rule or with "no
  rule found". The refusals with no rule are gaps and stay on the list of open work.
- OD-6. Nothing is released, so no warning release is owed for a refusal that goes.
- The owner's decision of 2026-12-03 on question 10 of 0168: this proposal is drafted with design E.
  The words are "추천대로". The orchestrating session relayed them.
- Precedence of `docs/owner-decisions.md` (item 2): where another document can be read against an
  entry, the entry holds and the other document is the one to fix. Question 2 applies it.

**Check against the entries.** The proposal was checked against OD-1 to OD-12. No option in the
questions reverses an entry. Every option compiles the forms. Question 1 offers a ceiling rise and
shapes that cost no core bytes, and no option keeps a refusal or drops a tier.

## Why the compiler cannot do it

Not applicable: the proposal adds no author-facing name, no diagnostic code and no surface form. It
removes refusals. It edits three rule paragraphs (Rules 6.3, 6.5 and 11.27), which is a criterion
of `changes/README.md`, and adds one sentence to each of Rules 6.3, 6.5 and 11.27. Those sentences
state what the compiler does. The compiler does all of the work, and the author writes the source
that is accepted in a function today.

## What it touches

- Rule 6.3 (`rules`): a sentence on a constant with no compile-time value, and its rationale.
- Rule 6.5 (`rules`): a sentence on the start of an entry.
- Rule 11.27 (`rules`): the words "A function of", a sentence on module scope, the rationale,
  `Derives from` and `Enforced by`.
- Surface §12, §24 and §52 (`surface`): the sentences of "The text of the rules and the surface
  that changes". The definition sentence of section 6.1 is no rule paragraph and is no front-matter
  entry. It changes with Rule 6.3.
- No export, code, example or name. `TS8003` and `TS8014` stay codes.
- `reqs/` (derived, never edited by hand): `bun run reqs:sync` after the edit of Rules 6.3, 6.5 and
  11.27 changes `RULE-0603.md`, `RULE-0605.md` and `RULE-1127.md`, and marks the surface items of
  §12, §24 and §52 suspect. `python scripts/doorstop-check.py -C` then fails until a person reads
  each flagged item (`reqs/README.md`).
- `AGENTS.md`: the `bun run gate:compile` paragraph names the const-bind leg. It gains the module
  forms. `src/AGENTS.md` was not searched for these refusals.
- `CHANGELOG.md`: an `Unreleased` entry, with the bundle sizes if any moves.
- The front end: the module branch of `refuseConstCall`, `constCallOutsideDomain`, the module-scope
  tests of `src/compiler/ts/const-call-domain.test.ts` and `loop-bound-fold.test.ts`, the five edits of
  F1 (made as real changes of 0168's implementation for the six forms), `valueExprConst`, the
  scalar path of `module-const.ts`, and the guard of F8.
- `src/core/passes/` (shape E): a new file for the lift, a call in `const-expr.ts`, and a call in the
  pass chain of the WebGL2 pass program (F5).
- Evidence the implementation owes: the tests below; `bothTake` and `bothRefuse` of
  `src/testing/both-halves.ts` for each form and each refusal that stays (Rule 12.7); the value on
  both CPU engines and on the oracle; the const-bind leg of `scripts/compile-gate.ts` with the
  module forms, and Tint on each emitted text (Rule 13.3); the WebGL2 pass program run for a
  lifted variable; `bun scripts/bundle-boundary.ts` with the numbers of the bundle table;
  `bun run bake:goldens` with no drift; `bun run docs:impact`, `bun run docs:refs`,
  `bun scripts/changes.ts` and the `reqs/` check.

**The tests (not written in this proposal).** A test of each form at module scope in both halves.
A test that `L = K * 2` after a lifted `K` keeps no folded value (F8, with `(-2.) ** 2.`). A test
of a vector and an array constant. A test of a helper that reads a lifted constant. A test of an
entry that sets a lifted variable. A test of the WebGL2 pass program for a lifted variable. A test
that an untainted declaration prints as today.

### Draft impact estimate

- Known (facts): the lift prototype has 76 lines in `src/core/passes/` and a call of 8 changed lines
  in `const-expr.ts` (shape E), or 83 and 12 lines in `src/compiler/ts/` (shape F). The bundle table
  has the measured bytes. The front-end checks that go or narrow are in six files of "What it
  touches". Three rules and three surface sections change in text. The emit goldens do not move
  (F3).
- Estimate (basis: 4.5 to 5.0 bytes for each added line, measured on the 84 lines of E): a real E
  adds 450 to 650 bytes to each cell that the table marks. 0168's own estimate for F6 was 0.8 to
  1.1 kB, from a count of 90 to 110 lines and 10 lines of wiring. The prototype measured 377 to 423
  bytes, which is lower. The prototype lacks the pass-program call (F5), the guard (F8) and the
  tests' helpers.
- Estimate: E2 saves 90 to 100 bytes (about 20 lines). Not built.
- Not measured: a hardware GPU, Dawn's D3D and Metal backends, GLSL values on any real driver, the
  values of the WebGL2 pass program, a fused entry, the kernel face on shape E, a class static or a
  namespace member, the run-time cost of a helper that recomputes its constants, the goldens of
  the six forms of 0168 (the forms are not on `main`).
- Unknown: the duration and the cost of the work.
- To resolve before acceptance: questions 1 to 6.

### Independent review record

Not yet applicable: the independent review of `changes/README.md` has not run on this revision.
The review runs before the owner decides. It will record the reviewer, the date, the revision
reviewed, each finding and the author's answer to it.

### Approval and plan record

This record does not yet apply. The proposal is a draft. Acceptance will require the owner's
decision on the questions below, the independent review, the pull request evidence (#1962), the
approved proposal revision and scope, assigned responsibilities and agreed milestones, and the
finalized impact declarations. The proposal must be merged as `accepted` before the implementation
(`changes/README.md`).

### Configuration and validation record

This record does not yet apply. The proposal is a draft, not accepted and not implemented. Delivery
will require the accepted revision and the implementing commits. It will require functional
verification (the tests of both halves, the value on both CPU engines and the oracle, the const legs
of the compile gate with both instruments, `bun scripts/bundle-boundary.ts`, `bun run
bake:goldens`) with the command, date, commit, tool versions and result of each. It will require the
document audit (`bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts` and the `reqs/`
check), kept apart from the functional verification, and each deviation with its disposition.

## The questions for the owner

Each question gives its action, its reason, its risk and whether it can be undone. The
recommendation comes first where one is allowed. Where two rules or principles point different ways
and no entry or accepted proposal decides it, the question names both with their sources, shows one
example under each, and gives no recommendation. Each question was checked against OD-1 to OD-12.
No option reverses an entry.

1. **Bundle size: decide how the design meets the ceilings of `scripts/bundle-ceiling.json`.** No
   recommendation. The decision is the owner's alone (`CLAUDE.md`, Merging).
   - **Two principles.** Rule 11.11 and the ceilings of `scripts/bundle-ceiling.json` hold the size of
     the three bundles (the ceilings are 1% above the numbers at `c4a12d3f`, raised by the owner
     for 0156 and 0161). OD-9 and OD-12 (with the decision of 0168, question 10, for design E)
     say that the forms compile, and shape E needs bytes in `src/core/`. The two do not meet in
     the cells where the room is 0.
   - **Example under the size principle.** Today `emit` is `126357` bytes against a ceiling of
     `126357`. Shape E measures `126734`. The implementation PR could not merge on the
     "approved in advance" rule for a rise inside an accepted proposal, since the rise is above
     the ceiling (`CLAUDE.md`, Merging, last paragraph of the rises).
   - **Example under OD-12.** `const K: f32 = mix(0., 3e38, 3.)` is accepted by both halves today and
     Tint refuses its text. Shape F gives the same device text with no byte.
   - **The cells (fact, from the bundle table).** For each cell: ceiling today, measured today,
     measured with E.

     | Cell              | Ceiling today | Measured today | Measured with E |
     | ----------------- | ------------- | -------------- | --------------- |
     | runtime `bytes`   | 181937        | 181937         | 182335          |
     | runtime `initial` | 52563         | 52270          | 52273           |
     | runtime `total`   | 183500        | 183500         | 183919          |
     | emit `bytes`      | 126357        | 126357         | 126734          |
     | emit `initial`    | 126357        | 126357         | 126734          |
     | emit `total`      | 126357        | 126357         | 126734          |
     | fuse `bytes`      | 125499        | 125499         | 125922          |
     | fuse `initial`    | 17780         | 17768          | 17768           |
     | fuse `total`      | 125958        | 125958         | 126335          |

   - **The shapes, with their costs elsewhere.**
     1. Shape E and a rise of seven ceilings: by 398, 419, 377, 377, 377, 423 and 377 bytes for the
        prototype, and by an estimate of 450 to 650 bytes each for a real implementation. Action:
        the owner raises the ceilings, and `OWNER_RAISED` of `src/bundle-ceiling-policy.test.ts`
        records each. Cost elsewhere: none in behaviour. Risk: three bundles grow, and each later
        form that needs core bytes meets the same limit. Undo: the owner can lower a ceiling
        again, and a smaller code can follow (shape E2).
     2. Shape E2 (front end marks the taint; core lift reads the mark). Inference: 90 to 100 bytes
        fewer than E. Still above the ceilings in the same cells. Not built.
     3. Shape F (the lift in the front end, 0 bytes in `src/core/`, measured). Cost elsewhere (F9):
        the host export of a lifted constant is `never`, and the oracle gives a host-facing call of
        a non-entry that reads a lifted variable the value 0 in place of the initializer (surface
        §24). F passes the WebGL2 pass program (F5). Undo: a later change can add the core hook.
     4. Shape F with a core hook (the front end keeps the constant and the variable in the module,
        and the writers skip them). It removes both costs of F. It adds core bytes in the writers.
        Not built. The size is unknown (an estimate would be a guess, since the writer's code
        was not read for it).
     5. Shape G (E, and delete core bytes that only the refusal uses). Measured by reading: 0 bytes
        freed (the section "The bundle numbers"). Another place to delete core bytes was not
        searched.
   - Risk of the question: none by itself. Undo: the question starts nothing.
   - Rests on: OD-9, OD-12, Rule 11.11, `CLAUDE.md` (Merging).

2. **Rule 6.3, section 6.1, Rule 6.5 and Rule 11.27: confirm the words.** Recommended: apply the new
   sentences of "The text of the rules and the surface that changes" in the implementing pull
   request.
   - **Two principles.** Rule 6.3's rationale says "a module constant must be one value on every
     backend", and section 6.1 says a module constant is "a value fixed at compile time". Rule 1.6
     says TypeShade code "gives the same answer on every target". OD-9, OD-12 and OD-5's addition of
     2026-12-03 say that TypeScript's forms are not refused for the compiler's convenience and that a
     number's value on the device may differ from JavaScript's.
   - **Example under Rule 6.3.** `const K: f32 = exp(100.)` is `2.6881171418161356e+43` on the oracle
     and Infinity on the device (SwiftShader). It is not one value on every backend.
   - **Example under OD-9 and OD-12.** `h(100.)` with `h(a) = exp(a)` compiles today and gives the
     same pair of values (decision D6 of 0156). TypeScript accepts `const K = Math.exp(100)`.
   - **What decides it (the entries).** `docs/owner-decisions.md`, Precedence item 2: "Where another
     document can be read against an entry, the entry holds, and the other document is the one to
     fix." OD-12 names a refusal that stands: a rule that refuses the form for the program's meaning
     on the GPU. The rationale of Rule 6.3 gives "one value on every backend" as its reason. With the
     narrow reading of OD-5 (2026-12-03) and decision D6 of 0156, the entries hold, so the rationale
     is the sentence to fix. The proposal's words do that. Decision 0168 question 10 decided design E,
     whose cost is this difference.
   - Risk: the oracle and the device give different values for a module constant, as they do for a
     function (recorded cost, OD-5 addition). Undo: a later change to the text is a pull request.
   - Rests on: OD-5, OD-9, OD-12, OD precedence.

3. **The order of the implementation against 0168.** Recommended: implement the class D forms and the
   `mix` form now, and the six forms of 0168 when 0168 is implemented.
   - Reason: the class D forms compile in a function today, so the module-scope gap is OD-12's gap
     with no dependency. The six forms are refused in a function today, and a module scope that
     accepted them before a function would be a new difference.
   - Alternative: wait for 0168's implementation and do all forms in one pull request. It costs a
     longer gap for the forms that already compile in a function. It keeps one set of tests.
   - Risk of the recommendation: two implementation pull requests of one proposal. The second adds
     the six forms, a small change since the lift sees any operation `checkedOperand` binds. Undo:
     each pull request reverts alone.
   - Rests on: OD-9, OD-12. It reverses no entry.

4. **A helper function computes a lifted constant again on each call.** Recommended: accept the cost.
   - **Two principles.** `docs/compiler-owns-performance.md` (a design note, not a rule) says "The
     same source gives the same values with a later compiler, and runs as fast or faster". Rule
     1.6 says the same answer. Decision D19 of 0156 and question 10 of 0168 chose the `let` at the
     top of each function that reads the constant (A'), and 0168 records "A helper function
     computes them again on each call" as its cost.
   - **Example.** `readK` of program F has a loop and reads `K`, `L` and `M`. It computes
     `sqrt(_c13)`, `mix(...)` and `(_k_K * 2.0)` at each call. A call of it in a loop of 1000
     iterations computes them 1000 times unless the driver folds them (**inference**: a driver's
     compiler folds a `let` of constants, as 0156 says; not measured).
   - Decided: 0168 question 10 (accepted proposal) chose A' for a constant. This question asks
     the owner to accept the recorded cost, so that the implementation does not re-open it.
   - Risk: a hot helper is slower than a literal would be. The compiler can improve this without
     a change of source (an optimization that passes the constant in or hoists it). That work is
     not part of this proposal. Undo: a later optimization changes no source.
   - Rests on: 0168 question 10, decision D19 of 0156, OD-3.

5. **A module variable is set at the start of each entry (B).** Recommended: accept B.
   - **Two principles.** The uniformity rule (Rule 8.5): a derivative or `textureSample` must be in
     uniform control flow, and a read of a `private` variable is not uniform. Design E's choice of B
     (0168, question 10): the variable keeps its state, and each entry sets it.
   - **Example.** `if (v > 0.) { return textureSample(t, smp, uv); }` over `let v: f32 =
acos(1.5)`. Fact F7: the compiler hoists the derivatives (`hoistGuardFetch`) and Tint accepts
     it. The text changes from `textureSample` to `textureSampleGrad` for any module variable, with
     or without this proposal.
   - Decided: 0168 question 10 chose B for a module variable. The measurement shows no refusal.
   - Risk: a compute entry on the WebGL2 tier needs the lift in its pass program, which shape E lacks
     today (F5). OD-11 makes that work, not a limit. A fused entry and a kernel function need no
     assignment (F6). Undo: the lift can move to another shape (question 1).
   - Rests on: 0168 question 10, OD-9, OD-11.

6. **Integer constants with a run-time value, a `case` label and an array length: separate follow-up.**
   Recommended: record them as open work and draft one proposal for them after this one.
   - Reason: OD-12 says a refusal with no rule is a gap to keep on the list of open work. The table
     "What stays refused" finds no rule for the integer constant, the array length, the `case` label
     and the `override` default. Rule 8.7 and OD-9 refuse the workgroup size. This proposal covers the
     scalar, vector, array and struct constants that WGSL evaluates itself; an integer that a
     position needs at compile time is a second design (a value the compiler must know, or a
     rewrite such as an `if` chain for `case`).
   - Risk: the gap stays for a time, and the refusal sentence for an integer is the generic one of
     §12. Undo: the follow-up proposal closes it.
   - Rests on: OD-9, OD-12. It reverses no entry. No option keeps the refusal for the compiler's
     convenience.

## Open items and out of scope

Open, each with its reason and its next action:

- Proposal 0168 is accepted and not implemented. The six forms wait for it (question 3). Next
  action: the owner decides question 3.
- Shape E lacks the lift in the WebGL2 pass program (F5). Reason: the pass program does not run the
  pass. The same error exists today for any non-literal initializer. Next action: the implementation
  calls the lift in the pass chain and measures the pass program's values (OD-11).
- The values of the WebGL2 pass program were not read, and no fused entry was built. Next action:
  the implementation runs both.
- The kernel face on shape E was not measured. Next action: the implementation measures it.
- The guard of `foldConstValue` for an out-of-domain call is not in the prototype (F8). Next action:
  the implementation adds it with a test.
- The numbers of a real implementation are an estimate. Next action: the implementation measures
  each cell, and stops if a cell is above its ceiling (question 1).
- A hardware GPU, Dawn's D3D and Metal backends were not measured. A device value is a value of
  SwiftShader.
- `1. % 0.` is 1 on GLSL on SwiftShader and NaN on WGSL and the oracle (0168, M4). It holds for a
  lifted constant too. Next action: 0168's issue holds the GLSL value.
- The oracle does not round an `f32` result (`3e+39` against Infinity), as in 0156 and 0168. Out of
  scope.
- The integer constant, the array length, the `case` label and the `override` default are gaps
  (question 6). Next action: the follow-up proposal.
- The run-time cost of a helper that recomputes its constants is not measured (question 4).
- The independent review has not run. Next action: the orchestrating session runs it before the owner
  decides.
- Downstream repositories were not searched (below).

Out of scope: a scalar `f64` constant with such an initializer; a call of a declared function in a
module initializer; a `workgroup` variable with an initializer; a warning; rounding of the oracle's
result to `f32`; design D (the compiler's f32 evaluator writes the bits), which reads against
decision D6 of 0156.

## What it owes downstream

This session had access to `typeshade/typeshade` only. No downstream repository was searched. The
search is pending.

- `vscode-typeshade`: the skill and the docs text that say a module constant or a module variable
  with a constant call outside its domain, a division by a constant zero or a value past the range
  of `f32` is refused follow the new text (**inference**, not searched). `compiler-changes.md`
  records 0169.
- `typeshade.github.io`: a page that shows the module-scope `TS8003` sentence of one of these
  forms as a refusal, or that quotes surface §12, §24 or the module-scope sentence of §52,
  follows the new text (**inference**, not searched). `compiler-changes.md` records 0169.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is expected, since no name, code, export or
  example changes (**inference**, not searched). A program of one of them that was refused for
  these forms compiles after the change.
- The pin that carries 0169 records the id in `compiler-changes.md` of each repository that pins
  the compiler (`scripts/downstream-impact.ts`). Actual downstream changes stay pending until the
  compiler work is implemented.
