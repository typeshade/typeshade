---
id: '0169'
title: A module constant and a module variable whose initializer needs a run-time value compile
status: implemented
rules:
  - '6.3'
  - '6.5'
  - '7.4'
  - '8.13'
  - '11.27'
surface:
  - 12
  - 22
  - 24
  - 26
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
    what: A page that shows the module-scope TS8003 sentence of one of these forms as a refusal, or that quotes surface §12, §24, §26 or the module-scope sentence of §52, follows the new text. The repository was not searched (see What it owes downstream). compiler-changes.md records 0169
---

<!-- doc-refs: skip-file — a proposal that names src/compiler/ts/lower/const-call.ts and its functions, which its own implementation removed -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0169, `status: implemented`. The front matter is the identity and lifecycle authority. This proposal is follow-up F6 of proposals 0156 and 0168. Pull request #1962 merged this file with `status: accepted` (merge `9eebb0f7`, 2026-12-04). Pull request #2011 (merge `919b1c13`, 2026-12-07) delivered the compiler repository's work. The Configuration and validation record holds the delivered configuration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Date and attribution          | 2026-12-03, UTC (the drafting date). A Claude Code agent drafted the text from measurements that the same agent made on the same day. The measurements ran in a scratch worktree, as the orchestrating session asked. The owner decided on 2026-12-03 that a separate proposal for F6 is drafted with design E (question 10 of proposal 0168, "추천대로"). The orchestrating session relayed that decision. This row is attribution, not approval.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Revisions and reviews         | A reviewing agent reviewed revision `8d10fec` on 2026-12-03 (see "Independent review record"). A later revision re-measured each fact that depends on `main` after 0168 was implemented (see "Re-measurement record"). That revision changed no decision. It widened the list of edits: Rule 7.4, surface §22, surface §12, the `gate:compile` paragraph and `CONST_BIND_MODULE_REFUSED`. A second review of that revision made twelve findings. This revision applies them (see "Second independent review record"). No third independent review of the final revision ran (see "Approval and plan record").                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Applicability / Effectivity   | `src/compiler/ts/module-const.ts`, `src/compiler/ts/module-names.ts`, `src/compiler/ts/module-vars.ts`, `src/compiler/ts/lower/const-call.ts`, `src/compiler/ts/lower/expression.ts`, `src/compiler/ts/lower/expression/operand-reads.ts`, `src/compiler/ts/lower/expression/module-zero-division.ts`, `src/compiler/ts/lower/module-run-time-sentence.ts`, `src/compiler/ts/loop-bound/const-proofs.ts`, the lift (a new file; its place depends on question 1: in shape E it is a file of `src/core/passes/` with a call in `src/core/passes/const-expr.ts`), the tests that pin the module-scope refusals, `docs/language-design.md` (Rules 6.3, 6.5, 7.4, 11.27, the rationale of Rule 8.13 and the sentence of section 6.1), `docs/use-typeshade-surface.md` §12, §22, §24, §26 and §52, `AGENTS.md` (the `ConstDecl.valueExpr` bullet and the `gate:compile` paragraph), `scripts/compile-gate.ts` (`CONST_BIND_MODULE_REFUSED` and a new job), `src/AGENTS.md` (the rows of `const-expr.ts` and of the lift), `reqs/` (derived), `CHANGELOG.md`. Targets: WGSL, GLSL ES 3.00, the WebGL2 pass program of a `@compute` entry, the CPU oracle. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `f2b1eefbe10ad3c664f9b9871586dc5401951642`, which the branch merged on 2026-12-03. The prototype measurements are of `0340ade6cc47f334d2d1325bc4ba4ad581eddf24` plus the scratch branch named in "The prototype record". The facts about `main` were measured at `bbfbf65c` ("Re-measurement record"). The reviewer and this revision re-ran the module-scope forms at `f2b1eefb` with the same result. The approved revision is the text at `ac75c985e`. The branch merged `origin/main` `25abbbe1` after it, with no change to the proposal text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Review and revision authority | The pull request is #1962. Git records revisions. PR review and merge records establish decisions. The owner's approval is recorded in "Approval and plan record" (2026-12-04).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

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

### Re-measurement record (fact)

The first revisions of this text were measured on `0340ade`, before proposal 0168 was implemented.
This revision re-measured each statement that depends on `main`.

- **Configuration.** Date 2026-12-03 (`date -u`: 23:12 UTC). Commit: `origin/main` at `bbfbf65c`
  (the merge of pull request #1994, `status: implemented` of 0168). Bun 1.4.4. The branch of this
  proposal was already up to date with it.
- **What 0168 delivered (fact).** The merge commits of its pull requests are on `main`: #1964
  `88f1566b`, #1977 `76da0e44`, #1988 `1dfdfc8a`, #1989 `c757c12f`, #1996 `2f828dae`, #1997
  `ef8d3658`, #1994 `bbfbf65c` (`git log origin/main --merges`).
- **Method.** A scratch probe ran `bothHalves` of `src/testing/both-halves.ts` (`compile()` and the
  language service) on each program of the tables below. The probe was not committed. It also read
  `result.wgsl` and called `buildGlCompute` for F5. `bun scripts/bundle-boundary.ts` ran once, and
  `scripts/bundle-ceiling.json`, `scripts/bundle-budget.json` and `OWNER_RAISED` of
  `src/bundle-ceiling-policy.test.ts` were read. `bunx vitest run examples/emit-goldens.test.ts`
  ran once: 70 passed.
- **Not re-measured.** The prototype numbers of shape E (`5172d2f`) stay with their configuration
  (`0340ade` and the scratch branch). Two later branches exist on `origin`:
  `claude/measure-0169-shape-e` (head `fd8ed2ec`) and `claude/measure-0169-shape-h` (head
  `e98799b2`). The bundle numbers and the three differences of shape H are those that the owner was
  shown on 2026-12-03 (see "Shape H, built and measured"). This revision read the file list and the
  head of the H branch only. The prototype outputs (the "After" columns, F1 to F11)
  stay with their configuration (`0340ade` and the scratch branch). No Tint, ANGLE or device run was
  repeated: a text that this revision shows as unchanged was compared as text only.
- **Result.** In the text, a statement that changed says "`bbfbf65c`". The findings of the
  re-measurement are below. Findings 1 and 2 touched the design as drafted. The orchestrating
  session asked on 2026-12-03 for the record of what the decided design touches to be completed,
  and this revision does that. It changes no decision and no question option.

  1. **P5 named too few refusal sites. Resolved.** P5 and "What it touches" now name each site and
     the tests that pin S-M (five at this revision; the second review found a sixth, see P5 (k)), with what the implementing pull request does to each.
  2. **Texts that this proposal makes false were not on its edit list. Resolved.** "The text of the
     rules and the surface that changes" now gives the before and after of Rule 7.4 and its
     `Enforced by` line, of surface §22, of surface §12 (the sentence on a float division) and of
     the `AGENTS.md` paragraph of `gate:compile`. "What it touches" names
     `CONST_BIND_MODULE_REFUSED`. The front matter names Rule 7.4 and surface §22. Surface §14 is
     not added: no sentence of §14 says that a module-scope form is refused (probe and search of
     the section, `bbfbf65c`).
  3. **The "Before" of programs D1 to D6 differs.** The refusal sentence is S-M, not the first
     revision's S5 and S9 to S12. This corrects a fact and changes no decision.
  4. **Nothing else undermined a decision.** The forms that the proposal lifts are still refused at
     module scope on `bbfbf65c`, `mix` still compiles in both halves, the bundle numbers and ceilings
     equal those of `0340ade`, and each rule quote that the proposal calls "old" holds word for word
     (the quote of surface §12 edit 2 drifted, which is a quote and no decision).

## What changes

### The subject (fact)

WGSL and GLSL ES 3.00 evaluate a module `const`, and the initializer of a module `var`, when the
shader is created. A module-scope initializer has no statement before it, where the pass of
change 0156 (`settleConstExprs`, Rule 11.27) could bind an operand to a `let`. So a module
constant or a module variable whose initializer holds an operation that the pass binds in a
function is refused today. Proposal 0156 decided this in its P8 and its decisions D12 and D26.
Proposal 0168 repeated it in its P5. The owner decided on 2026-12-03 that this separate proposal
is drafted with design E of 0168 (question 10 of 0168, "추천대로"). The decision line of 0168 says only
that. The description of E is what the owner was shown with the recommendation (0168, "Follow-up
F6"): a lift inside `settleConstExprs`, A' for a module constant (one `let` at the top of each
function that reads it) and B for a module variable (`var<private>` with no initializer, and an
assignment at the top of each entry).

The proposal removes refusals and adds no form. The author writes the same source.

### How 0169 depends on 0168 (fact)

- **Fact (`bbfbf65c`).** Proposal 0168 is `implemented` on `main`. Its pull requests are #1964,
  #1977, #1988, #1989, #1996, #1997 and #1994 (Re-measurement record). The text of the next
  bullets as drafted at `0340ade` said "not implemented"; the bullets below are corrected.
- 0156 is implemented. Today (`bbfbf65c`) the class D calls (`sqrt(-1.)`, `acos(1.5)`,
  `normalize(vec2(0., 0.))` and the rest of Rule 11.27's list) compile inside a function. At module
  scope they are refused with the "not supported yet" sentence (`refuseConstCall` in
  `src/compiler/ts/lower/const-call.ts`, `constCallOutsideDomain` in
  `src/compiler/ts/loop-bound/const-proofs.ts`). Re-measured on `bbfbf65c`.
- The forms that 0168 owns are `1. / 0.`, `1. % 0.`, `exp(100.)`, `10. ** 40.`, `3e38 * 10.` and
  `3e38 + 3e38`. **Fact (`bbfbf65c`, probe).** They compile in a function in both halves with no
  diagnostic. For example `const a = 1. / 0.; const c = exp(100.); const e = 3e38 * 10.` in an entry
  emits `let _c7 = 1.0;` and `let a = (_c7 / 0.0);`, `let _c9 = 100.0;` and `let c = exp(_c9);`,
  `let _c11 = 3e+38;` and `let e = (_c11 * 10.0);`. At module scope each is refused with the
  sentence S-M (`TS8003`, table below), for a `const` and for a `let`. The front end refuses them
  before the IR holds them, so no lift can see them. **Fact (`0340ade`, history).** Before 0168 was
  implemented they were refused in a function too.
- `const K: f32 = mix(0., 3e38, 3.)` compiles in both halves today, and Tint refuses its WGSL
  (0156's known gap, follow-up F6). This proposal closes it.
- **Decision (dependency, question 3, 2026-12-03).** The implementation of 0169 is one pull
  request, for the class D forms, the `mix` form and the six forms that 0168 owns. Pull request
  #1964 (0168) has merged. The text of this section that describes two pull requests is the record
  of the earlier recommendation. **Fact (`bbfbf65c`).** Every pull request of 0168 has merged, so
  the dependency no longer exists in any form.
- **Fact (what the prototype did about the dependency; `0340ade`, history).** The prototype stubs
  the module-scope part of the 0168 checks only (the divisor check, the f32 range check, the
  foldable check of `isFoldableValueExpr`), so that the lift can be measured on the six forms.
  Those stubs are not 0168's implementation. In a function the six forms were still refused in the
  prototype, since 0168 was not implemented on its base. **Fact (`bbfbf65c`).** The sites of these
  checks moved when 0168 was implemented. The division check is `moduleZeroDivision`
  (`src/compiler/ts/lower/expression/module-zero-division.ts`), the range check is
  `refuseF32OutOfRange` (`src/compiler/ts/lower/expression/operand-reads.ts`) and the module
  branches of `refuseConstCall`, and the sentence is `moduleRunTimeSentence`
  (`src/compiler/ts/lower/module-run-time-sentence.ts`). `isFoldableValueExpr` still refuses a
  divisor that folds to zero (`foldsToZero`, `src/compiler/ts/module-names.ts`).

### What the front end does today (fact, `bbfbf65c`, re-measured 2026-12-03)

Each form is written in `const K: f32 = <form>;` or in `let K: f32 = <form>;` at module scope and
read in a `@fragment` entry. The editor gave the same text as `compile()` in every cell
(`bothHalves`, `bbfbf65c`). `S-D` and `S-M` are the sentences below the table, with the call or the
form and the module kind in them. The cells of the six forms differ from the first revision, which
measured `0340ade`: they gave the sentences S5 and S9 to S12 there (below).

| Form                | Module constant (`const`) today                        | Module variable (`let`) today                      |
| ------------------- | ------------------------------------------------------ | -------------------------------------------------- |
| `sqrt(-1.)`         | `TS8003` S-D, "A module constant with such a call"     | `TS8003` S-D, "A module variable with such a call" |
| `acos(1.5)`         | `TS8003` S-D                                           | `TS8003` S-D                                       |
| `mix(0., 3e38, 3.)` | both halves accept; Tint refuses the WGSL (fact below) | both halves accept                                 |
| `1. / 0.`           | `TS8003` S-M                                           | `TS8003` S-M                                       |
| `1. % 0.`           | `TS8003` S-M                                           | `TS8003` S-M                                       |
| `exp(100.)`         | `TS8003` S-M                                           | `TS8003` S-M                                       |
| `10. ** 40.`        | `TS8003` S-M                                           | `TS8003` S-M                                       |
| `3e38 * 10.`        | `TS8003` S-M                                           | `TS8003` S-M                                       |
| `3e38 + 3e38`       | `TS8003` S-M                                           | `TS8003` S-M                                       |

The sentences, as the base commit prints them.

| Id  | Text                                                                                                                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S-D | `"sqrt(-1.)" is outside the domain of sqrt: -1 is below 0. A module constant with such a call is not supported yet. The call compiles inside a function, where it is evaluated when the shader runs.` (`acos(1.5)`: `1.5 is outside [-1, 1]`)                                                                            |
| S-M | `"1. / 0." is evaluated when the shader runs, and a module constant has no such time. A module constant with this form is not supported yet. The form compiles inside a function.` (the quoted text is the source of the refused operation: `"1. % 0."`, `"exp(100.)"`, `"10. ** 40."`, `"3e38 * 10."`, `"3e38 + 3e38"`) |

The module variable gives S-D with "A module variable with such a call" in place of "A module
constant with such a call", and S-M with "a module variable has no such time. A module variable
with this form" in place of the module constant's words. **History (`0340ade`, first revision).**
The six forms gave S5 (`Division by zero: "0." is 0 on every invocation. WGSL refuses it and GLSL ES
3.00 leaves it undefined.`) and, for the four forms past the range of f32, a sentence of the shape
`"exp(100.)" is about 2.69e+43, outside the range of f32 (about ±3.4e38), and there is no wider type
here for it to take.` Pull request #1964 replaced them with S-M. The sentence S-M is
`moduleRunTimeSentence` (`src/compiler/ts/lower/module-run-time-sentence.ts`). The module constant `const K: f32 = mix(0., 3e38, 3.);` gives WGSL
`const M: f32 = mix(0.0, 3e+38, 3.0);` (`bbfbf65c`: the text is unchanged; the Tint verdict below was
measured at `0340ade` and not repeated). Tint refuses it: `value
900000000000000111965549931454372249600.0 cannot be represented as 'f32'`. ANGLE accepts the
GLSL and gives Infinity.

### What stays refused, and the rule that states it (fact, the prototype at `0340ade`; today's sentences at `bbfbf65c` below the table)

The prototype ran each program in both halves. The sentence is the one the front end gives; the
prototype's front end changes do not change it. `N` is an integer constant whose initializer needs
a run-time value: `const N: i32 = i32(sqrt(-1.))`.

| Form                                               | Both halves give                                                                                                                       | The rule or sentence that states the refusal                                                                                                                                                                                                                                                 |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the integer constant `N` read in an entry          | `TS8003`: `Module const "N" must be constant: a literal, a whole earlier module const, a constructor over those, …` (same in both)     | Surface §12 ("The value must be **constant**: …"). Rule 6.3 says a scalar "must fold to one value". No rule says why an integer that is read only as a value must fold.                                                                                                                      |
| `@compute([N])` with `N` as above                  | the `TS8003` above, then `TS8037` (`"[N]" is not a workgroup shape`)                                                                   | Rule 8.7: the size is "positive whole-number literals, integer module constants or `u32` override names". A workgroup size is fixed when the pipeline is created, so no compilation gives it a run-time value (OD-9, second reason).                                                         |
| `@compute([K])` with `K: f32`                      | `TS8037`                                                                                                                               | Rule 8.7 (the same).                                                                                                                                                                                                                                                                         |
| `new Array<f32>(N)`, `a[N]` with a list of three   | the `TS8003` above, then `TS8099` or `TS8002`                                                                                          | No rule of `docs/language-design.md` found. Surface §63 and the sentence "a length that is no constant … is not supported yet here" (surface, array constructors) say "not supported yet".                                                                                                   |
| `case N:` in a `switch`                            | the `TS8003` above                                                                                                                     | No rule found. Surface §12 (the enum paragraph) says a member "may … stand in a `switch` case, because a constant is what those need". 0168 records that a `case` label can be rewritten as an `if` chain, so it is a gap.                                                                   |
| `for (let i = 0; i < N; i++)`                      | the `TS8003` above                                                                                                                     | No rule found. A loop bound may read a run-time value (Rule 7.5).                                                                                                                                                                                                                            |
| an `override` default that reads a lifted constant | `TS8014`: `override "O" default must be a literal; the declaration each backend emits carries it.` (the editor adds `typescript 1039`) | Rule 6.4 gives the form `const x: override<T> = default`. Surface §15 says "the default must be a literal of that type, since the declaration each backend emits carries it". That is the compiler's reason, and no rule of `docs/language-design.md` states it. The sentence is `TS8014`'s. |
| a scalar `f64` constant with such an initializer   | not changed by this proposal (existing behaviour, quoted below the table)                                                              | Surface §12 (scalar `f64` constants): "A division or remainder by a proven zero gets the "not supported yet" refusal of §22." No rule of `docs/language-design.md` found. It is a gap under OD-12 (open items).                                                                              |

**Fact (`bbfbf65c`, probe; every program has `N = i32(sqrt(-1.))` unless said).** The "both halves give" column is what the prototype's relaxed front end gave. On `main` the module-scope
sentence S-D comes first, since the front end refuses the initializer before it asks whether the
declaration is constant. The integer constant read in an entry, `a[N]`, `case N:` and the `for` bound give S-D
only. `@compute([N])`, `@compute([K])` and the `override` default give S-D (for the `override`, the constant `K`) and then
`TS8037` or `TS8014`, with the sentences of the table. `new Array<f32>(N)` gives S-D and then `TS8099`
(`"new Array<f32>(N)" makes an array of holes in JavaScript, and a hole is not supported yet. Fill it:
new Array(N).fill(v).`). The editor gave the same list in each case. `const N: i32 = i32(1. / 0.)`
and `i32(exp(100.))` give S-M. `const N: i32 = i32(mix(0., 3e38, 3.))` gives the i32 range sentence
(`i32(9.000000000000001e+38) is out of range: …`), so `mix` gives no run-time form in an integer
position. A scalar `f64` constant `f64(1.) / f64(0.)` gives S-M (deviation D-h of 0168), as the last row says.
**Fact (`f2b1eefb`, probe; the two existing `f64` sentences).** The `f64` refusals are existing
behaviour. This proposal leaves them as they are, and the implementation touches no `f64` path
(P5 (j)). `divisorIsZero` of `operand-reads.ts` tells an `f64` constant from an `f32` one through
`scope.preservesConstantF32()`. Two sentences are in force.
(1) `const K: f64 = f64(1.) / f64(0.)` gives S-M: `"f64(1.) / f64(0.)" is evaluated when the shader
runs, and a module constant has no such time. A module constant with this form is not supported
yet. The form compiles inside a function.` The same division in a function compiles.
(2) `const K: f64 = sqrt(f64(-1.))` and `const K: f64 = f64(3e38) * f64(10.)` give `Module const "K"
is f64, but its value cannot be represented by two finite f32 words. Use a finite value within the
emulated double's f32 range.` The sentence (2) is not part of this change.
The sentence "must be constant: a literal, a whole earlier module const, a constructor over those,
or arithmetic over those. It may call a math builtin over those, …" is the one of
`src/compiler/ts/module-const.ts` today. Pull request #1997 removed "with a divisor that is not
zero" from it. The text of the first column keeps its elision.

**Fact (prototype `5172d2f`, probe of 2026-12-03; the mechanism that keeps an integer constant
refused).** Each program is `const N: i32 = <form>;` read as `f32(N + 1)` in an entry. On the
prototype, with hunk 4 (`isValueExprType` accepts a scalar), `i32(sqrt(-1.))`, `i32(1. / 0.)` and
`const K: f32 = sqrt(-1.); const N: i32 = i32(K)` give `TS8003` "must be constant" in both halves.
`i32(exp(100.))` and `i32(mix(0., 3e38, 3.))` give the i32 range sentence. `const N: i32 = 7 / 0`
gives "is declared i32 but its value is f32". The mechanism, read with a debug print of the
initializer (fact): the initializer is a `call` with `fn` equal to `i32`. In `valueExprConst`
(`module-const.ts`), `isFoldableValueExpr` (line 356) runs before `isValueExprType` (line 372).
`isFoldableValueExpr` accepts a `call` only when `isConstEvaluableMathFn(e.fn)` holds, and `i32` is
no math builtin. So the refusal comes from line 356, and hunk 4 is never reached for this form. This
is a property of the guard order. A change that makes a conversion foldable would open the case,
so a test pins the refusal (the tests list, question 6).

**Inference.** Under OD-12 a refusal stands only when a rule refuses the form for the program's
meaning on the GPU, or an owner decision does. The workgroup size has that rule (Rule 8.7) and the
reason of OD-9. The integer constant, the array length, the `case` label and the `override`
default have none (the `override` default has surface §15's sentence, whose reason is the emitted
declaration). They are gaps. This proposal records them as open work (Open items), and does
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
- P3 (readers). On every shape that question 1 offers, the oracle, the CPU codegen, the host
  export, the language service and an imported constant see the constant and the variable start
  from the initializer. They need no lift and no change. Shape E gives this because `compile()`
  returns the module as the front end built it. Shape F as built does not (fact F9).
- P4 (untainted declarations). A declaration that is not tainted prints as today. **Fact:** the
  emit goldens (`examples/emit-goldens.test.ts`, 70 tests) pass on the prototype of shape E and of
  shape F.
- P5 (front end). The implementing pull request removes the module-scope refusal of each form that
  the lift takes. The bullets below give each site and what the pull request does to it.
  - **Fact (search of `src/` at `0340ade`, repeated at `bbfbf65c`).** `constCallOutsideDomain` has
    three readers: `refuseConstCall` (`src/compiler/ts/lower/const-call.ts`), its re-export in
    `src/compiler/ts/loop-bound.ts` and `src/compiler/ts/loop-bound-fold.test.ts`. <!-- doc-refs: skip — the file as it was; since series S13 it is the directory src/compiler/ts/loop-bound/ -->
  - **Fact (`bbfbf65c`).** The module-scope refusals that 0168 added live in `moduleZeroDivision`
    (a float divisor of zero), `refuseF32OutOfRange` (a value past the range of f32), the range
    branch of `refuseConstCall` and `foldsToZero` of `isFoldableValueExpr`. Question 3 (decided)
    makes one pull request take all of them.
  - (a) `refuseConstCall`: remove the domain branch and the range branch at module scope. The
    function has two callers: `power.ts` (line 48, the `**` form) and `expression-call.ts` (line
    834). Both keep their function-scope behaviour. The implementation then removes
    `constCallOutsideDomain`, or keeps it for the guard of (i). It edits the re-export and the
    test.
  - (b) `refuseF32OutOfRange`: it has two call sites, in `expression.ts` (lines 567 and 633). It
    refuses at module scope only. Remove the refusal and the function with its two calls.
  - (b1) **Fact (`f2b1eefb`, probe).** A literal past the range of f32 (`const K: f32 = 1e40`) is
    refused at module scope and in a function with the same sentence: `1e+40 is outside the range
of f32 (about ±3.4e38), and there is no wider type here for it to take.` It is no operation, so
    the lift does not take it. It stays refused (`src/compiler/ts/f32-const-range.test.ts` and
    `src/compiler/ts/lower/expression/numeric-literal.ts` hold it).
  - (c) `moduleZeroDivision`: keep the fold of an integer division or remainder by a zero to its
    value. Remove the refusal of a float one, a vector one included. Keep the refusal while
    `scope.preservesConstantF32()` is true, that is, for a scalar `f64` constant (`divisorIsZero`
    of `operand-reads.ts` tells the two apart).
  - (d) `foldsToZero` in `isFoldableValueExpr` (`src/compiler/ts/module-names.ts`): let a float
    divisor of zero be foldable, a vector divisor included, so that the declaration reaches the
    lift. An integer divisor keeps its refusal. The prototype tests a scalar divisor only (hunk 6),
    so an integer vector divisor was not measured.
  - (e) `moduleRunTimeSentence` (`src/compiler/ts/lower/module-run-time-sentence.ts`): it stays,
    since the `f64` refusal of (c) uses it.
  - (f) `isValueExprType` (`src/compiler/ts/module-const.ts`, line 328): accept a scalar (hunk 4).
  - (g) The scalar path of `lowerOne` (`module-const.ts`): route a scalar to `valueExprConst` when
    its folded `f32` value is not finite in f32 (hunk 5). **Fact (code, `bbfbf65c`).**
    `foldConstNumber` returns no value for a non-finite result (`fold-const.ts`, line 92). A finite
    double past the range of f32 (`exp(100.)` is about 2.69e+43, `mix(0., 3e38, 3.)` is about 9e+38)
    is stored as a scalar value today. So (g) needs the hunk.
  - (h) `src/compiler/ts/module-vars.ts`: the initializer test `folds` of a module variable calls
    `isFoldableConstExpr`, which is `isFoldableValueExpr`. **Inference (code reading).** The change
    of (d) reaches a module variable through it, and `module-vars.ts` needs no edit of its own. A
    test (an entry that sets a lifted variable) confirms it.
  - (i) The guard of fact F8. Today `foldConstValue` stores no value for a non-finite result only.
    A finite result of an out-of-domain call, `(-2.) ** 2.` as 4, is stored. The implementation
    adds a guard so that such a call gives no value. Deviation (o) of 0156 closes with this change.
  - (j) `f64` constants. **Fact.** The refusals of an `f64` constant are existing behaviour that this
    proposal leaves as it is (the table "What stays refused", last row). The implementation touches
    no `f64` path.
  - (k) Tests. Six test files pin the sentence S-M or S-D at module scope:
    `src/compiler/ts/module-scope-forms.test.ts`, `src/compiler/ts/module-const-invariants.test.ts`,
    `src/compiler/ts/zero-divisor.test.ts`, `src/compiler/ts/const-call-domain.test.ts`,
    `src/compiler/ts/module-const-value.test.ts` and `src/compiler/ts/module-const-f64.test.ts`.
    The first five change each module-scope case of a form that compiles into a `bothTake` case,
    with its emit and its value. They keep each case of a refusal that stays.
    `module-const-value.test.ts` asserts `toContain('is evaluated when the shader runs')` for
    `vec3(1. / 0., …)`, `vec3(1. % 0., …)` and `A / vec3(1., 0., 1.)` (two tests). Those cases
    become accepted. `module-const-f64.test.ts` keeps its refusal.
- P6 (the refusals that stay). The table above stays as it is. The implementation adds no
  sentence, since each refusal keeps the sentence it has.
- P7 (names). **Fact (code, `bbfbf65c`; the reviewer).** `sanitizeVariableNames` runs in
  `preOptimize` (`src/core/backends/wgsl.ts`, line 128; `glsl-sanitize.ts`, line 48).
  `settleConstExprs` runs after the optimizer (`src/core/emit.ts`, line 553; `wgsl.ts`, line 222).
  A name made inside the lift is never seen by the sanitizer, so the sanitizer cannot give the lift
  collision avoidance. **Proposal.** The lift chooses each of its names (`_k_<name>` and `_c<n>`)
  so that it equals no name in the function and no name in the module. It checks the names that
  exist when it runs. It does not rely on the sanitizer. The reason is the order of the passes: a
  lift that ran before the sanitizer would need the sanitizer to know the lift's names, and it
  would change the order that 0156 and 0168 fixed. **Acceptance condition.** A test of a local, a
  parameter and a module name equal to `_k_K` beside a lifted `K` (fact F11), and of a local named
  `_c2`, compiles to a program whose values are those of the oracle.

### The prototype record (fact)

The prototype is a **scratch branch**, made from `origin/main` `0340ade`. It is pushed as
`claude/proposal-0169-prototype` (head `9d68658`), as a measurement record. Shape H is built on a
later branch (see "Shape H, built and measured"). It has no pull request and is never proposed for merge. Its commits are `5e5e49d`
(F1), `5172d2f` (shape E), `edd6141` (the revert of E) and `9d68658` (shape F). It gives numbers and device facts for
this text, and nothing else. It has no tests, no documents and no comment policy. The numbers of a
real implementation are higher (see the estimate below).

| Commit    | What it holds                                                                                                                                                                                            | `git diff --stat`                                                                                |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `5e5e49d` | F1. The front end lets the module-scope forms through: six hunks in five files (below). Shared by every shape.                                                                                           | `src/compiler/`: 5 files, 9 insertions, 3 deletions. `src/core/`: none.                          |
| `5172d2f` | E. The lift inside `settleConstExprs`: a new file `const-lift` of 76 lines in `src/core/passes/` and a call in `src/core/passes/const-expr.ts`.                                                          | `src/core/`: 2 files, 84 insertions, 5 deletions, against F1. `src/compiler/`: none, against F1. |
| `edd6141` | A revert of E, so that F starts from F1.                                                                                                                                                                 |                                                                                                  |
| `9d68658` | F. The same lift as a front-end pass: a new file `lift-run-time-constants` (83 lines) in `src/compiler/ts/`, called in `compileTsSource` before the WGSL of the front end is made, and `source-file.ts`. | `src/core/`: none, against F1. `src/compiler/`: 2 files, 95 insertions, against F1.              |

The six hunks of F1 (**fact**, `git show 5e5e49d`):

1. `refuseConstCall` (`src/compiler/ts/lower/const-call.ts`) returns at module scope.
2. The zero-divisor refusal of `lowerBinary` (`src/compiler/ts/lower/expression.ts`) does not apply
   to an `f32` divisor at module scope.
3. `refuseF32OutOfRange` (`src/compiler/ts/lower/expression/operand-reads.ts`) returns at module
   scope.
4. `isValueExprType` (`src/compiler/ts/module-const.ts`) accepts a scalar.
5. The scalar path of `lowerOne` (`src/compiler/ts/module-const.ts`) takes the `valueExprConst`
   path when the folded `f32` is not finite.
6. The divisor test of `isFoldableValueExpr` (`src/compiler/ts/module-names.ts`) skips an `f32`
   divisor.

These hunks stub the module-scope checks of 0168 as the section above says. They are not its
implementation. **Fact (`bbfbf65c`).** The hunks name sites of `0340ade`. Hunk 2 is now
`moduleZeroDivision` (`src/compiler/ts/lower/expression/module-zero-division.ts`) and hunk 3 is
`refuseF32OutOfRange`, which `operand-reads.ts` still holds. Hunks 1, 4, 5 and 6 are in the files
that the hunks name: `refuseConstCall`, `isValueExprType` (`module-const.ts`, line 328), `lowerOne`
and `isFoldableValueExpr`. The prototype branch was not rebased.

**Estimate (lower bound).** A real implementation of E adds more than the prototype: the call of
the lift in the pass chain of the WebGL2 pass program (fact F5), the guard of fact F8, the tests'
helpers, the rule that an exported constant keeps its host view. The prototype has 76 lines in
`src/core/`. The estimate for a real E is 100 to 130 lines. At the measured 4.5 to 5.0 bytes
for each added line, that is 450 to 650 bytes in each cell that E raises. The basis is the
measurement in the next table. The estimate is not a measurement.

### The bundle numbers (fact)

Measured with `bun scripts/bundle-boundary.ts` (about 21 s) on the base commit and on each shape.
**Fact (`bbfbf65c`, re-measured 2026-12-03).** The check passes on `origin/main`, and each number
of the column "Measured today" below, of the two tables of this section and of the table of question 1, is
equal at `bbfbf65c` to its value at `0340ade`. The ceiling file, the budget file and `OWNER_RAISED`
are equal too. The columns of shape E and shape F are prototype numbers (`0340ade` and the
scratch branches), not re-measured.
The check prints "over budget" for a cell above `scripts/bundle-budget.json`; the numbers below are
the measured sizes in bytes, minified and gzipped. Nothing in `scripts/bundle-ceiling.json` or
`scripts/bundle-budget.json` was edited.

| Bundle and cell    | Ceiling today | Measured today (`0340ade`; equal at `bbfbf65c`) | Shape E, measured | Shape F, measured |
| ------------------ | ------------- | ----------------------------------------------- | ----------------- | ----------------- |
| runtime, `bytes`   | 181937        | 181937                                          | 182335 (+398)     | 181937 (+0)       |
| runtime, `initial` | 52563         | 52270                                           | 52273 (+3)        | 52270 (+0)        |
| runtime, `total`   | 183500        | 183500                                          | 183919 (+419)     | 183500 (+0)       |
| emit, `bytes`      | 126357        | 126357                                          | 126734 (+377)     | 126357 (+0)       |
| emit, `initial`    | 126357        | 126357                                          | 126734 (+377)     | 126357 (+0)       |
| emit, `total`      | 126357        | 126357                                          | 126734 (+377)     | 126357 (+0)       |
| fuse, `bytes`      | 125499        | 125499                                          | 125922 (+423)     | 125499 (+0)       |
| fuse, `initial`    | 17780         | 17768                                           | 17768 (+0)        | 17768 (+0)        |
| fuse, `total`      | 125958        | 125958                                          | 126335 (+377)     | 125958 (+0)       |

- **Fact.** Shape E is over its ceiling in seven cells (every cell with a room of 0). Two cells
  stay under: `runtime` `initial` (room 293 bytes before, 290 after) and `fuse` `initial` (room 12
  bytes before and after).
- **Fact (the budget file).** The gate `bun scripts/bundle-boundary.ts` checks
  `scripts/bundle-budget.json`, not the ceiling file. The budget file holds the ceiling's number in
  every cell of the table except two: `split.initial` is 52335 for `runtime` (ceiling 52563) and
  17770 for `fuse` (ceiling 17780). Under E the measured 52273 and 17768 leave 62 and 2 bytes of
  budget room, against 290 and 12 of ceiling room.
- **Fact (the other two bundles).** The orchestrating session measured `typeshade/algorithms` and
  `typeshade/random` on shape E (`5172d2f`) on 2026-12-03. Both are unchanged from `0340ade`.

  | Cell                  | Ceiling today | Measured today (`0340ade`; equal at `bbfbf65c`) | Shape E, measured |
  | --------------------- | ------------- | ----------------------------------------------- | ----------------- |
  | algorithms, `bytes`   | 71875         | 71834                                           | 71834 (+0)        |
  | algorithms, `initial` | 70844         | 70781                                           | 70781 (+0)        |
  | algorithms, `total`   | 70844         | 70781                                           | 70781 (+0)        |
  | random, `bytes`       | 53268         | 53252                                           | 53252 (+0)        |
  | random, `initial`     | 52353         | 52252                                           | 52252 (+0)        |
  | random, `total`       | 52353         | 52252                                           | 52252 (+0)        |

- **Fact (how many cells).** Seven cells are measured over their ceilings in the prototype. The
  prototype has no real implementation's bytes. **Inference:** a real implementation could put
  `runtime` `initial` and `fuse` `initial` over their budget or ceiling too, so the count is seven
  measured and up to nine. The estimate of 450 to 650 bytes applies to the deferred chunks. How
  much of it lands in an initial chunk was +3 and +0 in the prototype.
- **Fact (what was not read).** The numbers of the reference commit `c4a12d3f` were not read: the
  file has another path there. Each of the seven ceilings is an owner-raised value or
  `floor(reference * 1.01)`, as `src/bundle-ceiling-policy.test.ts` computes it. `OWNER_RAISED` of
  that test has an entry for each of the seven cells (set for 0156 and 0161); a rise replaces the
  entry's `ceiling`, `decided` and `change`. It has no entry for `runtime` `split.initial` and
  `fuse` `split.initial`, the two cells that could be added.
- **Fact (shape F, measured, not offered).** Shape F changes no byte, since it changes no file of
  `src/core/`. It stays in this text as the measurement that the lift costs 0 bundle bytes when no
  file of `src/core/` changes. **Shape F as built is not an option.** OD-9's last bullet bounds the
  compiler by "the same values the host sees". Fact F9 shows the host view `never` for
  `export const K` and the oracle value 0 where the initializer gives NaN. Those are two costs read
  against OD-9. F also departs from the placement of 0168's question 10 ("a lift inside
  `settleConstExprs`"). It was measured because the task of the ceiling asked for a shape with fewer
  core bytes.
- **Shape F with a hook** (the front end keeps the constant and the variable in the module, and the
  writers skip them) is a shape that could keep the host's values. It is not built.
- **Shape H, built and measured (fact).** The branch is `origin/claude/measure-0169-shape-h` (head
  `e98799b25c48595ae647a935e41b89fda69328a0`). A measuring session made it from `main` `76da0e44`.
  It lifts in the front end (the file lift-run-time-constants.ts in `src/compiler/ts/` of that branch, 83 lines; the branch
  changes 13 files, 321 insertions and 49 deletions, read from the file list and the head only).
  `compile().module` stays as the front end built it, for the oracle, the host view and the
  language service. A lifted copy goes to the writers and the manifest. **Fact (measured on `main`
  `76da0e44`, Bun 1.4.4, 2026-12-03; shown to the owner at 11:13 UTC).** Shape H is +0 bytes in
  all 15 cells. Shape E on the same commit is +398 (runtime `bytes`), +419 (runtime `split.total`),
  +377 in each of the three emit cells, +423 (fuse `bytes`) and +377 (fuse `split.total`). **The H
  bundle numbers were re-run by the measuring session's orchestrator, not by this session or by
  the measuring session.** On 12 examples, E and H give the same diagnostics, WGSL, GLSL and oracle
  values. Not run: a hardware GPU, the full test suite, a fused entry, the WebGL2 executor. **Three
  differences between E and H (fact, as shown to the owner).**
  1. `emitModule(compile().module)` called directly gives, on H, the unlifted `const K: f32 =
sqrt((-1.0));`, and Tint refuses it. E gives valid text. `scripts/compile-gate.ts` (22 places)
     and `examples/print.ts` call it so.
  2. H has two IRs when a declaration is tainted. A real defect met while building it: a kernel
     function read a `K` that had no declaration (fixed there).
  3. A local named `_k_K` collides on E and on H. The implementation fixes it (F11, P7).
     **Fact (the reviewer's import crawl, earlier):** `src/emit.ts`, `src/fuse.ts` and `src/runtime.ts`
     each reach `src/core/passes/const-expr.ts`.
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
- **Decision and approved cost of question 1 (2026-12-03).** The owner chose shape E and a raise of
  the seven ceiling cells ("남은 결정은 추천안대로"). The options were those that the
  orchestrating session showed at 11:13 UTC (question 1, "Options as shown"). Shape H, the
  alternative not taken, measured +0 bytes in all 15 cells, and gives `emitModule(compile().module)`
  an unlifted module that Tint refuses (above). The measurement is of `main` `76da0e44` with Bun
  1.4.4. The approved cost is the raise of these seven cells of `scripts/bundle-ceiling.json`:
  - runtime `bytes`: 182335 against a ceiling of 181937.
  - runtime `split.total`: 183919 against 183500.
  - emit `bytes`, `split.initial` and `split.total`: 126734 against 126357 (three cells).
  - fuse `bytes`: 125922 against 125499.
  - fuse `split.total`: 126335 against 125958.

  The implementing pull request sets each of the seven cells to the number that it measures. The
  extent shown to the owner on 2026-12-03 is an estimate of 450 to 650 bytes over the present
  ceilings. The cap of each cell is its ceiling plus 650 bytes (the upper end of that extent). A
  measured number above its cap goes back to the owner.

  | Cell                  | Ceiling today | Cap (ceiling + 650) |
  | --------------------- | ------------- | ------------------- |
  | runtime `bytes`       | 181937        | 182587              |
  | runtime `split.total` | 183500        | 184150              |
  | emit `bytes`          | 126357        | 127007              |
  | emit `split.initial`  | 126357        | 127007              |
  | emit `split.total`    | 126357        | 127007              |
  | fuse `bytes`          | 125499        | 126149              |
  | fuse `split.total`    | 125958        | 126608              |

  `OWNER_RAISED` of `src/bundle-ceiling-policy.test.ts` records each of the seven cells with
  `decided: '2026-12-03'` and `change: '0169'`. The cells of `scripts/bundle-budget.json` move with
  the ceilings: the gate checks that file, and the policy test requires each budget to stay at or
  under its ceiling. `scripts/bundle-ceiling.json` takes the same numbers. The pull request also
  changes one contract that `const-bind.test.ts` pins. The implementation fixes the `_k_K` name
  collision that the prototype has wrong (F11, P7).

  **Deviation D-cap (2026-12-07), made part of the approved text.** Between the approval and the
  merge, `main` raised these ceilings for other changes (pull requests #1800, #1916, #2046 and
  #2048). The implementation was measured on `main` at `a7c5949e` merged with its head. Three cells
  are above the caps of the table: runtime `bytes`, runtime `split.total` and the three emit cells.
  The rise that belongs to this change is at most 521 bytes in each cell, inside the 650 bytes shown
  to the owner. The orchestrating session showed the owner two options on 2026-12-05: (1) set the
  cells to the measured numbers and amend this table, recommended; (2) remove bytes from the
  implementation. The owner's word on 2026-12-07: "진행하세요". The orchestrating session read
  it as option 1. `OWNER_RAISED` records the seven cells with `decided: '2026-12-07'`.

  | Cell                  | `main` at `a7c5949e` | Set by this change | Rise of this change |
  | --------------------- | -------------------- | ------------------ | ------------------- |
  | runtime `bytes`       | 182649               | 183170             | +521                |
  | runtime `split.total` | 184169               | 184690             | +521                |
  | emit `bytes`          | 126505               | 127025             | +520                |
  | emit `split.initial`  | 126505               | 127025             | +520                |
  | emit `split.total`    | 126505               | 127025             | +520                |
  | fuse `bytes`          | 125499               | 126005             | +506                |
  | fuse `split.total`    | 125958               | 126457             | +499                |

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
  give the same error on `origin/main` `0340ade` and on `bbfbf65c` (probe, 2026-12-03). So the gap exists already for any
  non-literal initializer. In shape F the pass program holds the entry with its assignment, and
  `buildGlCompute` gives a vertex program with `v = acos(_c2);` in the first phase, which ANGLE
  accepts and Tint accepts for the WGSL. The values of that pass program were not read (the
  executor was not run). OD-11 makes this a gap of the design, not of the tier. The error is
  thrown at `src/core/passes/gl-compute/lanes.ts`, line 145 (`0340ade` and `bbfbf65c`).
  **Proposal (acceptance condition).** The implementing pull request is not complete until a test
  runs the WebGL2 pass program of a `@compute` entry that reads a lifted variable, and reads the
  values it gives.
- **F6. A fused entry and a kernel function.** A kernel function that reads a module variable has
  no GPU face on `origin/main` today (`face.noGpu`: `it reaches "v", which the call does not
pass`). So a fused entry never needs the assignment of a variable. A kernel function that
  reads a lifted constant keeps its GPU face: on shape F its WebGL2 kernel text holds `float _c5 =
-1.0;` and `float _k_K = sqrt(_c5);`. On shape E the kernel face was **not measured**. A fused
  entry was **not built** on either shape.
- **F7. Uniformity, and the order of the passes.** A: `if (K > 0.) { return textureSample(t, smp,
uv); }` with a lifted `K` gives `let _k_K = sqrt(_c3);` and an unchanged `textureSample`. Tint
  accepts it, since a `let` of constants is uniform. B: the same guard over `let v: f32 =
acos(1.5)` gives `let hoist_gx_h1 = dpdx(...)` ahead of the `if`, and `textureSampleGrad` inside
  it. Tint accepts it.
  - **Fact (code, read at `0340ade`; the same line numbers at `bbfbf65c`).** The pass that makes `hoist_gx…` and `textureSampleGrad` is
    `rewriteDerivatives` (`src/core/passes/derivative-rewrite.ts`). `compileTsSource` calls it in
    `src/compiler/ts/source-file.ts` (line 398), before any lift. `hoistGuardFetch`
    (`src/core/passes/fp64-lower/guard.ts`) is the fp64 guard fetch and is not this pass.
  - **Fact (code).** `rewriteDerivatives` refuses with the reason `memory` when a function reads a
    module variable that some function writes (`checkMemory` in
    `src/core/passes/derivative-rewrite/purity.ts`, line 27).
  - **Inference.** The result of B depends on the order of the passes. The rewrite sees the
    variable before B adds the assignment at the start of each entry, so no function writes it yet.
  - **Not measured.** (a) A guard inside a helper that is not inlined and that reads the variable.
    (b) The order of `rewriteDerivatives` against the lift on shape E. The first revision of this
    text reported the same rewrite for a control with `let v: f32 = 5`. It named the wrong pass,
    and the control was not run again against `rewriteDerivatives`.
  - This answers 0168's open item (1) for A'. 0168's sentence that a `private` read "would be
    refused" is about candidate B applied to a constant. E applies A' to a constant, so F7 neither
    supports nor contradicts that sentence.
- **F8. The guard of `foldConstValue`.** For `const K: f32 = (-2.) ** 2.; const L = K * 2;` the
  prototype lifts `K` (`let _k_K = pow(-2.0, _c2);`) and prints `const L: f32 = 8.0;`, since the
  front end folds `(-2.) ** 2.` to 4 in JavaScript and `L` to 8. The device runs `pow(-2.0, 2.0)`
  at run time. So `foldConstValue` must give no value for an out-of-domain call. The prototype
  has no such guard. 0168 names the guard. The implementation needs it. **Fact (`bbfbf65c`).**
  `src/compiler/ts/loop-bound/fold-const.ts` holds no domain test, and `(-2.) ** 2.` at module
  scope is refused with S-D today, so the guard is not reached until the module-scope refusal goes.
  **Later revision, 2026-12-24** (change 0216, Rule 5.6). The compiler writes 4 for `(-2.) ** 2.`, so no
  device computes it, and the front end holds the value: `L` is 8. The guard stays for a call with an
  operand of type `f32`, such as `f32(-2.) ** 2.`. Disposition: closed.
- **F9. The cost of shape F.** (a) The host view of a lifted constant is lost. `export const K: f32 =
sqrt(-1.)` gives `never` (`the host view does not describe this kind of export`) on F and
  `const K` on E. (b) A host-facing call of a function that is no entry and reads a lifted
  variable sees 0 on F (`eval('readV')` is `0`) and NaN on E, where the oracle starts the variable
  from its initializer (surface §24, "On the CPU"). E keeps the module unmodified, so E has neither
  cost. Both costs read against OD-9's last bullet, "the same values the host sees", so shape F as
  built is not offered (the bundle section, question 1).
- **F10. What the prototype did not do.** No integer constant with a run-time value: the front end
  refuses it before the lift, as the table above shows. No `f64` constant. No class static or
  namespace member (they reach the IR as the same `constref`; not run). No struct-typed constant
  (no one ran it). No `@compute` execution on the WebGL2 tier.
- **F11. Name collisions (fact, shape E at `5172d2f`, probe of 2026-12-03; and shape F at
  `9d68658`).** Source: `const K: f32 = sqrt(-1.);` and, in the entry,
  `let _k_K = 2.; _k_K = _k_K + uv.x; return vec4(K, _k_K, 0, 1);`. Shape E emits
  `let _k_K = sqrt(_c4);` and then `var _k_K: f32 = 2.0;` and `return vec4<f32>(_k_K, _k_K, 0.0, 1.0);`.
  The name is declared twice, and the read of `K` reads the wrong one. Neither half gives a
  diagnostic. A local named `_c2` did not collide in the same probe (`let _c3 = (-1.0);` for the
  lift, `var _c2: f32 = 2.0;`). On shape F the same local gives `Backend emit failed … [SD0112]
no-shadowed-local`. So the collision is a defect of shape E, and P7 answers it.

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

|              | Before (fact, `0340ade`; the two sentences are the same at `bbfbf65c`)                                                                                                                                                                                                                                                                                   | After (prototype output, shape E)                                                                                                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Both halves  | `TS8003: "sqrt(-1.)" is outside the domain of sqrt: -1 is below 0. A module constant with such a call is not supported yet. …` and `TS8003: "acos(1.5)" is outside the domain of acos: 1.5 is outside [-1, 1]. A module variable with such a call is not supported yet. …` (the same two in the editor)                                                  | no diagnostic in either half                                                                                                                                                                           |
| WGSL         | none                                                                                                                                                                                                                                                                                                                                                     | `var<private> v: f32;` then in `fs`: `let _c5 = (-1.0);` `let _c6 = 1.5;` `let _k_K = sqrt(_c5);` `let _k_L = (_k_K * 2.0);` `v = acos(_c6);` `v = (v + 1.0);` `return vec4<f32>(_k_K, _k_L, v, 1.0);` |
| GLSL ES 3.00 | none                                                                                                                                                                                                                                                                                                                                                     | `float v = 0.0;` and in `main`: `float _c5 = (-1.0);` `float _c6 = 1.5;` `float _k_K = sqrt(_c5);` `float _k_L = (_k_K * 2.0);` `v = acos(_c6);` `v = (v + 1.0);` `_ret = vec4(_k_K, _k_L, v, 1.0);`   |
| Tint, ANGLE  | not run for this source (the front end refused it). **Control (fact):** with the front end relaxed and no lift (commit `5e5e49d`), the WGSL holds `const K: f32 = sqrt((-1.0));`, Tint refuses it (`sqrt must be called with a value >= 0`), and ANGLE accepts it and gives `K = 0`, `L = 0` and `v = 1` (ANGLE folds `sqrt(-1.0)` and `acos(1.5)` to 0) | Tint accepts, ANGLE accepts and links. The device program of this check has the entry `fs(vo: VsOut)` and a vertex entry; the statements of `fs` are the ones above                                    |
| Value        | none                                                                                                                                                                                                                                                                                                                                                     | oracle: `NaN, NaN, NaN, 1`. W (SwiftShader): `NaN, NaN, NaN, 1`. G (SwiftShader): `NaN, NaN, NaN, 1`. The `v` of 1 under the control (above) is the value of ANGLE's own fold                          |

**Program C: a module constant that compiles today and that Tint refuses (`mix`).** Source:
`const M: f32 = mix(0., 3e38, 3.);` read as `vec4(M, 0, 0, 1)`.

|             | Before (fact, `0340ade`; the same at `bbfbf65c`)                                                              | After (prototype output, shape E; with `L` and a helper, program `p3`)                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Both halves | no diagnostic                                                                                                 | no diagnostic                                                                                               |
| WGSL        | `const M: f32 = mix(0.0, 3e+38, 3.0);`                                                                        | `let _c14 = 3.0;` `let _k_M = mix(0.0, 3e+38, _c14);` at the top of each function that reads `M`            |
| Tint, ANGLE | Tint refuses: `value 900000000000000111965549931454372249600.0 cannot be represented as 'f32'`. ANGLE accepts | Tint accepts, ANGLE accepts                                                                                 |
| Value       | oracle `9.000000000000001e+38`; W none (Tint refuses); G Infinity                                             | oracle `9.000000000000001e+38`; W Infinity; G Infinity. The oracle and the device differ (OD-5, 2026-12-03) |

**Programs D1 to D6: the six forms of 0168 at module scope.** The sources are
`const K1: f32 = 1. / 0.;` and the five like it. **Fact (`bbfbf65c`).** 0168 is implemented. Each
form compiles in a function and is refused at module scope with S-M (see "How 0169 depends on
0168"). The "After" column is prototype output (`0340ade`) with the module-scope checks of 0168
stubbed. It is the output that the lift gives once the front end lets the form through. The "Before"
column of the table below names the sentence of `bbfbf65c`; the first revision named S5 and S9 to S12.

| Form          | Before (fact, `bbfbf65c`; both halves) | After: both halves (prototype) | After: WGSL of the lifted `let` (prototype, shape E) | Oracle                 | W (SwiftShader) | G (SwiftShader)                                |
| ------------- | -------------------------------------- | ------------------------------ | ---------------------------------------------------- | ---------------------- | --------------- | ---------------------------------------------- |
| `1. / 0.`     | `TS8003` S-M                           | no diagnostic                  | `let _c5 = 1.0;` `let _k_K1 = (_c5 / 0.0);`          | Infinity               | Infinity        | Infinity                                       |
| `1. % 0.`     | `TS8003` S-M                           | no diagnostic                  | `let _c6 = 1.0;` `let _k_K6 = (_c6 % 0.0);`          | NaN                    | NaN             | **1** (GLSL: `(_c6 - 0.0 * trunc(_c6 / 0.0))`) |
| `exp(100.)`   | `TS8003` S-M                           | no diagnostic                  | `let _c6 = 100.0;` `let _k_K2 = exp(_c6);`           | 2.6881171418161356e+43 | Infinity        | Infinity                                       |
| `10. ** 40.`  | `TS8003` S-M                           | no diagnostic                  | `let _c7 = 40.0;` `let _k_K3 = pow(10.0, _c7);`      | 1e+40                  | Infinity        | Infinity                                       |
| `3e38 * 10.`  | `TS8003` S-M                           | no diagnostic                  | `let _c8 = 3e+38;` `let _k_K4 = (_c8 * 10.0);`       | 3e+39                  | Infinity        | Infinity                                       |
| `3e38 + 3e38` | `TS8003` S-M                           | no diagnostic                  | `let _c5 = 3e+38;` `let _k_K5 = (_c5 + 3e+38);`      | 6e+38                  | Infinity        | Infinity                                       |

**Programs D7 and D8: a vector with a zero divisor (review finding 6).** The sources are
`const Y = vec3(1. / 0., 1., 1.);` (D7) and `const A = vec3(1., 2., 3.); const Y = A / vec3(1., 0.,
1.);` (D8), each read as `vec4(Y.x, 0, 0, 1)`.

| Form                       | Before (fact, `f2b1eefb`; both halves)              | After: both halves (prototype `5172d2f`)                                                                                                                                                         | After: WGSL (prototype, shape E)                                                              |
| -------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| D7 `vec3(1. / 0., 1., 1.)` | `TS8003` S-M with the text `"1. / 0."`              | no diagnostic                                                                                                                                                                                    | `let _c2 = 1.0;` `let _k_Y = vec3<f32>((_c2 / 0.0), 1.0, 1.0);`                               |
| D8 `A / vec3(1., 0., 1.)`  | `TS8003` S-M with the text `"A / vec3(1., 0., 1.)"` | **not prototyped**: the prototype refuses it with the sentence of `0340ade` (`Division by zero: "vec3(1., 0., 1.)" is 0 on every invocation. …`), since hunk 2 skips a scalar `f32` divisor only | none. The plan: (c) and (d) of P5 take a vector float divisor. The implementation measures it |

Tint, ANGLE and the device values were not run for D7 and D8. The text of D7 is prototype output
only. D8 is an open item (a test in the plan).

Tint accepted every WGSL text and ANGLE linked every GLSL text. The `1. % 0.` row repeats fact M4
of 0168: SwiftShader takes `0.0 * trunc(inf)` as 0. The difference exists today for `h(1., 0.)`.

**Program E: the module variable with each of the nine forms** (`let v: f32 = <form>;` and an
entry `v = v + 1; return vec4(v, 0, 0, 1);`). Before (`bbfbf65c`, re-measured): `TS8003` (the table above, S-D or S-M) for the eight forms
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

The old sentence is copied word for word from `docs/language-design.md`, `docs/use-typeshade-surface.md`,
`AGENTS.md` and `src/AGENTS.md`. **Fact (`bbfbf65c`).** Each old sentence was compared with the text
of `bbfbf65c`. The quotes of section 6.1, Rules 6.3, 6.5 and 8.13, the statement of Rule 11.27,
surface §12 (edit 1 and edit 3), §24, §26 and §52 and the `AGENTS.md` bullet are word for word.
The quote of surface §12 edit 2 drifted (below), and so did each line number. The new sentences are
as before. The new sentence is a proposal. On 2026-12-03 (question 2a) the owner read, word for
word, the section 6.1 sentence with its older first clause, the Rule 6.3 addition and the Rule 6.5
addition. The owner has not read the other new words below. For Rules 11.27 and 8.13 the owner was
shown a pointer to this section only. The rule text says what the program means. It names no shape: the oracle and the host
see the constant and the variable start from the initializer on every shape that question 1 offers.
The file that holds the lift is written "the lift (its file depends on question 1)".

**Section 6.1 (a definition paragraph, no rule number).**

- Old: "A _module constant_ is a value fixed at compile time; an _override_ is one fixed at pipeline
  creation; a _module variable_ is memory the module owns."
- New (this revision): "A _module constant_ is a value that is the same for every invocation: the
  compiler computes it, or, where its target refuses to compute it when it creates the shader, each
  invocation computes it when the shader runs (Rule 11.27); an _override_ is one fixed at pipeline
  creation; a _module variable_ is memory the module owns."
- Accepted wording before this revision (question 2a): "A _module constant_ is a value that the
  program fixes before any invocation reads it: the compiler computes it, or, where its target
  refuses to compute it when it creates the shader, each invocation computes it when the shader
  runs (Rule 11.27); …". **Reason for the change (review finding 3).** The second branch is not
  "fixed before any invocation reads it". The meaning that the owner accepted stays: a module
  constant is one value for the program, the compiler computes it, or each invocation computes it
  when the shader runs. Only the first clause changes. The owner has not read the new clause.

**Rule 6.3.** The first sentence reads today: "A top-level `const` is a module constant: a scalar
must fold to one value carried at double precision for the oracle and at the target's precision for
emit, and a vector, array, or struct must carry a constant-foldable expression every backend
evaluates." The sentence holds for a constant that has no operation of the next sentence. New text,
added after it:

> A constant whose initializer holds an operation that Rule 11.27 binds in a function (or that
> reads such a constant) has no value at compile time. The oracle and the host compute it from its
> initializer at double precision. Each function that reads it computes it when the shader runs. Its
> value may differ between the oracle and a target. It may differ between targets where Rule
> 11.27's run-time form does.

The rationale of Rule 6.3 reads today: "a module constant must be one value on every backend, and
the dual-precision scalar is how the oracle stays exact where the target rounds." The proposal
changes it to: "a module constant is one value in the program on every backend where the target
can compute it; where the target refuses to compute it when it creates the shader, the compiler
gives it the value of its run-time form (OD-9, Rule 11.27), which is the value a function gets for
the same expression, and the dual-precision scalar is how the oracle stays exact where the target
rounds." `Derives from` gains `changes/0169-module-constant-with-a-run-time-value.md`.
`Enforced by` gains the lift (its file depends on question 1) and its test.

**Rule 6.5.** The text reads today: "A top-level `let` is a module variable in the per-invocation
(`private`) address space; workgroup memory must be written `let x: workgroup<T>`; a module variable
must take no `declare`. A sized array in workgroup memory may use a scalar integer override as its
outer element count; its default is the count used by the CPU oracle, and the selected override
specializes the WGSL array." New text, added after the first sentence:

> A module variable whose initializer holds an operation that Rule 11.27 binds in a function starts
> from that initializer on every target, as every module variable does. Where the target refuses to
> compute it when it creates the shader, each entry sets it from that initializer at its start, in
> declaration order.

**Rule 7.4 (the paragraph on module scope and the `Enforced by` line).** **Proposal.** The owner
decided question 2a on the words of section 6.1 and of Rules 6.3 and 6.5 (read word for word) and
of Rule 11.27 (a pointer only). These words carry the same decision into Rule 7.4 and the owner has
not read them. Old (`docs/language-design.md`,
line 691): "At module scope the float forms of the last sentence are not implemented yet. They are
refused with the "not supported yet" sentence of surface §22 until F6 of
`changes/0168-constants-written-in-place-compile.md` (OD-9). The GLSL value of the float remainder
by zero is open work: it is NaN on WGSL and on the oracle and 1 on GLSL on SwiftShader." New: "At
module scope the float forms of the last sentence compile too: a module constant that holds one is
computed in each function that reads it, and a module variable that holds one is set at the start
of each entry (Rule 11.27, change 0169). A scalar `f64` constant divided by a proven zero is not
supported yet (surface §22). The GLSL value of the float remainder by zero is open work: it is NaN
on WGSL and on the oracle and 1 on GLSL on SwiftShader." Old `Enforced by` clause: "`moduleZeroDivision`,
which gives an integer division or remainder by a zero at module scope its value and refuses a
float one with the "not supported yet" sentence". New clause: "`moduleZeroDivision`, which gives an
integer division or remainder by a zero at module scope its value, and the lift of change 0169
(its file depends on question 1), which gives a float one its run-time form; the front end still
refuses the `f64` constant with the "not supported yet" sentence". The list of pinning tests gains
the test of the lift.

**Rule 8.13 (the rationale only).** Old: "one no code writes folds as a top-level `const` does".
New: "one no code writes is a module constant as a top-level `const` is". Reason: a static field
that is lifted (Rule 6.3) has no folded value. Fact F10 says that a static was not run. The rule's
statement and its `Enforced by` do not change.

**Rule 11.27.** The statement reads today: "A function of an emitted module must hold no constant
expression that its target refuses to evaluate, or evaluates to a value outside what the stated
accuracy of the operation allows at run time: the pass that settles constant expressions binds an
operand of such an operation to a `let`, and the operation is evaluated when the shader runs. A
`smoothstep` of `f32` operands (a scalar or a vector) whose edges are equal must have one value on
every target and on the oracle: 1 where `x` is above the edge, and 0 elsewhere." The new statement
in full:

> An emitted module must hold no constant expression, in a function or at module scope, that its
> target refuses to evaluate, or evaluates to a value outside what the stated accuracy of the
> operation allows at run time. In a function, the pass that settles constant expressions binds an
> operand of such an operation to a `let`, and the operation is evaluated when the shader runs. At
> module scope, a module constant that holds such an expression is lifted into each function that
> reads it, and a module variable that holds one is set at the start of each entry. The expression
> is then in a function, and the same bind applies. A `smoothstep` of `f32` operands (a scalar or a
> vector) whose edges are equal must have one value on every target and on the oracle: 1 where `x`
> is above the edge, and 0 elsewhere.

The rationale gains: "A module constant and a module variable are no exception: the lift gives
their initializer the statement that WGSL's module scope lacks." `Derives from` gains this
proposal. `Enforced by` gains the lift (its file depends on question 1) and its test.

**Fact (the P8 sentence).** The `Enforced by` text of Rule 11.27 at `0340ade` holds no sentence of
0156's P8, and at `bbfbf65c` it names the in-place and module-scope legs of 0168 and holds no sentence of P8 either. The module-scope refusal of P8 lives in `refuseConstCall`
(`src/compiler/ts/lower/const-call.ts`) and in surface §52. The implementation removes it there. **Fact (`bbfbf65c`).** Rule 7.4, surface §22 and surface §12 hold the
sentence of 0168 that says the same for the float forms. The edits below remove it there. Rule 11.27 loses no sentence.

**Surface §12 (module constants), four edits.**

1. Old: "A scalar one folds to a single value at declaration; a **vector or array** one carries its
   value as an expression every backend emits and evaluates:". New: the same, then: "A constant
   whose value needs the shader to run (`const K: f32 = sqrt(-1.)`) has no value at declaration;
   each function that reads it computes it."
2. Old (`bbfbf65c`, line 1120; the text drifted): "The value must be **constant**: a literal, a
   **whole** constant declared earlier in the file, a constructor over those, arithmetic over those,
   or a **math builtin** over those (`const K: f32 = sin(1.)`, `const UP: vec3 = normalize(vec3(1.,
1., 0.))`, `const N: i32 = max(i32(4), 8))`)." Pull request #1989 had already removed the divisor
   clause that the first revision quoted ("with a divisor that is not zero"). New: the same
   sentence, then this sentence in full: "An integer constant must still have a value at compile
   time: `const N: i32 = i32(sqrt(-1.))` is refused, since a conversion to an integer is no math
   builtin over constants." **Reason.** Question 6 (decided) leaves integer constants to a
   follow-up proposal, and P5 gives the mechanism of the refusal. The sentence that follows in the
   same paragraph ("A typed integer divisor that is zero folds … A float division or remainder by a
   constant zero is not supported yet in a module constant (§22).") is edit 4. **Fact
   (`bbfbf65c`).** Its second sentence is false after this proposal.
3. Old (lines 1123 to 1126 at `bbfbf65c`; unchanged text): "Except for a scalar `f64` constant described below, a
   constant that calls a builtin is emitted as the call, since a builtin over constants is a
   constant expression in WGSL and in GLSL ES 3.00, so the GPU computes its own `sin(1.0)`; the
   front end still knows the value, so an integer one can bound a loop, and the CPU oracle
   computes the same call." New: the same sentence, then: "A constant whose call Rule 11.27 binds
   in a function is the exception: it is emitted as a `let` in each function that reads it, and
   the front end holds no value for it."
4. Old (`bbfbf65c`, line 1123): "A float division or remainder by a constant zero is not supported
   yet in a module constant (§22)." New: "A float division or remainder by a constant zero compiles in
   a module constant: each function that reads it computes it when the shader runs (§22). A scalar
   `f64` constant is the exception (below)." This edit rests on questions 1 and 2b.

**Surface §22 (constant checks), one bullet.** The sentence that the first revision quoted
("in a module const's initializer") is gone from §22 (pull request #1964 rewrote it). **Fact
(`bbfbf65c`, lines 3014 to 3018).** Old: "A float form at module scope is not supported yet. A
module constant with `1. / 0.` gets `"1. / 0." is evaluated when the shader runs, and a module
constant has no such time. A module constant with this form is not supported yet. The form
compiles inside a function.` A module variable gets the same sentence with "module variable" in
place of "module constant" (both are `TS8003`). The same sentence covers `1. % 0.` and the
operations past the range of f32 (`exp(100.)`, `10. ** 40.`, `3e38 * 10.`, `3e38 + 3e38`)." **Proposal.**
New: "A float form at module scope compiles. A module constant with `1. / 0.` is computed in each
function that reads it, as `let _k_K1 = (_c1 / 0.0);` after `let _c1 = 1.0;`, and a module
variable with it is set at the start of each entry (Rule 11.27, change 0169). The same holds for
`1. % 0.` and the operations past the range of f32 (`exp(100.)`, `10. ** 40.`, `3e38 * 10.`,
`3e38 + 3e38`). The value on the device may differ from the oracle's (Rule 6.3). A scalar `f64`
constant divided by a proven zero is not supported yet: `"f64(1.) / f64(0.)" is evaluated when the
shader runs, and a module constant has no such time. A module constant with this form is not
supported yet. The form compiles inside a function.` (`TS8003`; `moduleRunTimeSentence`, as
today)." The cost of `1. % 0.` (the bullet before it) stays. The last sentence keeps the `f64` row
true and keeps the sentence printed. The `f64` sentence of §12 ("A division or remainder by a
proven zero gets the "not supported yet" refusal of §22") stays true, and §22 holds the sentence
that it points to (review finding 4). The `f64` refusal is existing behaviour (P5 (j)). No choice
is open: question 2b decided that the module constant `1. % 0.` compiles.

**Surface §24 (module variables).** Old: "a non-constant initializer, an initializer of another
type, and a type the space cannot hold are TS8033 with the fix." Unchanged for a non-constant
initializer. New paragraph under "In the IR and the emit": "A variable whose initializer holds a
constant operation that WGSL refuses at module scope (`let v: f32 = acos(1.5)`) is declared with no
initializer, and each entry sets it first. On the CPU the variable still starts from its
initializer."

**Surface §26 (classes), one word.** Old: "It folds by the rules §12 already states, so it may
name a constant declared earlier and may bound a `for` loop". New: "It follows the rules §12
already states, so it may name a constant declared earlier and may bound a `for` loop". The word
"folds" is false for a lifted static.

**Surface §52, the bullet on a constant call outside its domain.** Old: "A module constant or a
module variable whose initializer is such a call is not supported yet and is refused (`TS8003`):
the sentence names the call and its domain as before, and ends `A module constant with such a call
is not supported yet. The call compiles inside a function, where it is evaluated when the shader
runs.` (`A module variable …` for a `let` at module scope.)" New: "A module constant or a module
variable whose initializer is such a call compiles. Each function that reads the constant computes
it when the shader runs, and each entry sets the variable first." **Fact (`bbfbf65c`, lines 7403 to
7408).** Pull request #1964 edited the neighbouring sentences of this bullet: it removed the
sentence on a call past the range of f32 and the sentence on arithmetic over literals. The old text
above is the text of `bbfbf65c`, and the sentence that follows it reads "A call with a run-time argument is no constant and passes, as Tint takes it."

**`AGENTS.md`, lines 462 to 467 at `bbfbf65c` (the `ConstDecl.valueExpr` bullet).** Old: "A non-scalar constant
(vec, array, struct) sets `ConstDecl.valueExpr` instead: a constant-foldable literal Expr that
every backend uses." New: "A non-scalar constant (vec, array, struct) sets `ConstDecl.valueExpr`
instead: an Expr that every backend evaluates. When it holds an operation that Rule 11.27 binds in
a function, the emit lifts it into each function that reads it (change 0169)." The bullet's
"literal" and "uses" are false for a lifted constant.

**`AGENTS.md`, line 34 (the `gate:compile` paragraph, change 0168's clause).** Old: "... fourteen
hand-written spellings of the in-place forms that Tint must refuse; and six hand-written module
constants of the float forms that stay refused until F6, each of which Tint must refuse." New: "...
fourteen hand-written spellings of the in-place forms that Tint must refuse; six hand-written
module constants of the float forms, each of which Tint must refuse (the text that change 0169's
lift replaces); and a program of the same six forms written in the source at module scope, as
constants and as variables, whose emitted text Tint and WebGL2 must accept (change 0169)." The
hand-written spellings stay: they are the baseline that the lift answers. `CONST_BIND_MODULE_REFUSED`
of `scripts/compile-gate.ts` (line 1599, the data) keeps its six rows. Its doc comment, "The float
forms that a module constant keeps refused until change 0168's F6", is reworded to say that the
rows are the spellings that Tint refuses and that the lift of 0169 replaces. A new job holds the
program of the six forms.

**`src/AGENTS.md`.** The row of `core/passes/const-expr.ts` (line 199 at `bbfbf65c`) ends with the sentence
"`constTable` gives the values of the module constants." New: the row also says that a module
constant or a module variable whose initializer needs the bind is lifted into the functions or the
entries (change 0169). A new row names the lift, in its file (the file depends on question 1).

**Sentences that this proposal does not edit.** (Surface §22 is edited: see above.)

- Surface §15 says the default of an `override` "must be a literal of that type". It stays true,
  since the `override` default stays refused (the table "What stays refused").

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
carries E. **Shapes of E** (the place of the lift in the pipeline) are not new designs: E, F, F with
a hook and H give the same A' and B text. They differ in which readers see the lift and in the
bytes (question 1).

**Assumptions (inference).** The device values are values of SwiftShader. The oracle's f64 values
(`2.69e+43`, `9e+38`) differ from the device's Infinity: OD-5's addition of 2026-12-03 says a number's
value on the device may differ from JavaScript's value, and decision D6 of 0156 accepted the same
difference for a function.

**Decided.** Seven decisions in six numbered questions (1, 2a, 2b, 3, 4, 5 and 6). **Decision:** the
owner decided all of them on 2026-12-03 (see "Owner's decisions"). Where the text of a question
carries no recommendation, the owner decided on the recommendation that the orchestrating session
gave in the conversation.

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
  The last bullet of OD-9 bounds the compiler by "the same values the host sees". Shape F as built
  reads against it (fact F9).
- OD-11. The WebGL2 tier is TypeShade's work to provide. Fact F5 is a gap of shape E on that tier.
  The implementing pull request provides the lift for the pass program, and that is an
  acceptance condition.
- OD-12. A form that TypeScript accepts is not refused for the compiler's convenience. A refusal
  stands only when a rule refuses it for the program's meaning on the GPU, or an owner decision
  does. The table "What stays refused" lists each refusal that stays, with its rule or with "no
  rule found". The refusals with no rule are gaps and stay on the list of open work.
- OD-6. Nothing is released, so no warning release is owed for a refusal that goes.
- The owner's decision of 2026-12-03 on question 10 of 0168: a separate proposal for F6 is drafted
  with design E. The words are "추천대로". The orchestrating session relayed them.
- **Decision of 2026-12-03 on questions 1, 2a, 2b, 3, 4, 5 and 6.** The owner answered all remaining
  questions with one sentence: "남은 결정은 추천안대로" (English: "the remaining decisions as
  recommended"). The recommendations were those that the orchestrating session showed the owner in
  the conversation on 2026-12-03 (11:13 UTC). The orchestrating session relayed the answer. For
  questions 1, 2b and 6 the text of this proposal carried no recommendation, and for question 3 it
  carried another one. For those four, the recommendation was given in the conversation. The answer
  selects these options:
  - Question 1: option 1, shape E and a raise of the seven ceiling cells. Rests on OD-3, OD-9 and
    OD-12, and on the owner's decision on question 10 of 0168. See "The approved cost of question 1"
    in the bundle section.
  - Question 2a: apply the new sentences of section 6.1 and of Rules 6.3, 6.5 and 11.27 as "The text
    of the rules and the surface that changes" shows them. Rests on OD-5, OD-9, OD-12 and the
    precedence of `docs/owner-decisions.md`.
  - Question 2b: option (a). The module constant `const K: f32 = 1. % 0.` compiles, with the same
    recorded difference as in a function (WGSL NaN, GLSL ES 3.00 on SwiftShader 1). Cost: one
    constant differs between WebGPU and WebGL2. Rests on OD-9, OD-12 and 0168 question 6.
  - Question 3: one implementing pull request. This differs from the two pull requests that the
    text recommended before. Reason: pull request #1964 (0168) has merged, so the dependency that
    made two pull requests no longer exists. Rests on OD-9 and OD-12.
  - Question 4: accept the recorded cost that a helper that reads a lifted constant computes it
    again at each call, and that the unit of the lift is the whole declaration. Rests on OD-3.
  - Question 5: accept shape B for a module variable, with its recorded costs. Rests on OD-9 and
    OD-11.
  - Question 6: option 1. Integer constants, array lengths and `case` labels stay refused in this
    proposal, and a follow-up proposal takes them. Cost: the OD-12 gap stays until the follow-up.
    Rests on OD-9 and OD-12.

  Checked against OD-1 to OD-12: none of these decisions reverses an entry.

- **The `f64` refusals (record, no decision).** The refusals of a scalar `f64` constant are existing
  behaviour that this proposal leaves as it is (P5 (j)). No owner question covers them, and none is
  added. Leaving them reverses no entry of `docs/owner-decisions.md`: OD-9's first reason allows a
  form that the compiler does not implement yet when the diagnostic says so, and the sentence says
  "not supported yet". Leaving them does not strain OD-12 either, since OD-12 asks that each such
  refusal stays on the list of open work, and the open items list the `f64` refusals with a next
  action. A question would be owed if the proposal added a new `f64` refusal. It adds none.
- **Conflicts shown to the owner (fact, from the conversation).** Question 1: `CLAUDE.md`, Merging
  (only the owner raises a number of `scripts/bundle-ceiling.json`) against 0168 question 10 (the
  lift is a new file `src/core/passes/const-lift` inside `settleConstExprs`). Question 2b: Rule 1.6
  (the same answer on every target) against 0168 question 6 and OD-12.
- **Supersession (proposal).** When this proposal is accepted, it supersedes decisions D12 and D26 of
  0156 and the module-scope refusal of P5 of 0168, for the forms that it compiles, as question 10 of
  0168 asked. The refusals that stay (the table "What stays refused") keep their decisions.
- Precedence of `docs/owner-decisions.md` (item 2): where another document can be read against an
  entry, the entry holds and the other document is the one to fix. Question 2a applies it.

**Check against the entries.** The proposal was checked against OD-1 to OD-12. No option in the
questions reverses an entry, with one exception that is not offered: shape F as built reads against
the last bullet of OD-9 (the host's values, fact F9). It stays in the text as a measurement and is
no option of question 1. The other shapes keep the host's values, or are not built and say so.
Every offered option compiles the forms. Question 1 offers a ceiling rise (shape E), shape H with
a wrapper, shape H as it is, and, in the earlier text, shapes that are not built and a search for
core bytes. No offered option keeps a refusal or drops a tier, except where a question names it as
an option with its cost (questions 2b and 6; each shown with a recommendation at 11:13 UTC).

## Why the compiler cannot do it

The compiler does all of it (OD-3). The author writes nothing new: the source is the one that a
function accepts today. The proposal exists for a different reason. It edits four rule paragraphs
(Rules 6.3, 6.5, 7.4 and 11.27), the rationale of Rule 8.13 and five surface sections, and
`changes/README.md` makes that a criterion for a proposal. The proposal adds no author-facing name,
no diagnostic code and no surface form. It removes refusals.

## What it touches

- Rule 6.3 (`rules`): a sentence on a constant with no compile-time value, and its rationale.
- Rule 6.5 (`rules`): a sentence on the start of an entry.
- Rule 7.4 (`rules`): the paragraph on module scope and the `Enforced by` clause on `moduleZeroDivision`.
- Rule 8.13 (`rules`): the rationale only, one phrase.
- Rule 11.27 (`rules`): the statement in full, the rationale, `Derives from` and `Enforced by`.
- Surface §12, §22, §24, §26 and §52 (`surface`): the sentences of "The text of the rules and the surface
  that changes". The definition sentence of section 6.1 is no rule paragraph and is no front-matter
  entry. It changes with Rule 6.3. Surface §22 is edited here: its bullet on a float form at module scope. Surface §14 does not change (no sentence of it says a module-scope form is refused). Surface §15 does not
  change.
- No export, code, example or name. `TS8003` and `TS8014` stay codes.
- `reqs/` (derived, never edited by hand): `bun run reqs:sync` after the edit of Rules 6.3, 6.5, 7.4, 8.13
  and 11.27 changes the derived rule items, and marks the surface items of §12, §22, §24, §26 and §52
  suspect. `python scripts/doorstop-check.py -C` then fails until a person reads each flagged
  item (`reqs/README.md`).
- `AGENTS.md`: the `ConstDecl.valueExpr` bullet (lines 462 to 467), and the `bun run gate:compile`
  paragraph (line 34), which names the const-bind leg and gains the module forms. `scripts/compile-gate.ts`:
  `CONST_BIND_MODULE_REFUSED` (line 1599) keeps its rows and gets a new doc comment, and a new job
  holds the six forms at module scope. `src/AGENTS.md`: the row of
  `core/passes/const-expr.ts` and a row of the lift.
- `CHANGELOG.md`: an `Unreleased` entry, with the bundle sizes if any moves.
- The front end, every site of the module-scope refusal on `bbfbf65c`: `moduleZeroDivision`
  (`module-zero-division.ts`), `refuseF32OutOfRange`, the range branch of `refuseConstCall`,
  `foldsToZero` of `isFoldableValueExpr` and `moduleRunTimeSentence` (what the pull request does to
  each is in P5), and the six tests that pin S-M or S-D at module scope (`module-scope-forms`,
  `module-const-invariants`, `zero-divisor`, `const-call-domain`, `module-const-value`, and
  `module-const-f64`, which keeps its `f64` refusal). The
  older list: the module branch of `refuseConstCall`, `constCallOutsideDomain` with its re-export
  in `src/compiler/ts/loop-bound.ts` and its readers in `loop-bound-fold.test.ts`, the module-scope <!-- doc-refs: skip — the file as it was; since series S13 it is the directory src/compiler/ts/loop-bound/ -->
  tests of `src/compiler/ts/const-call-domain.test.ts`, the six hunks of F1 (made as real changes of
  0168's implementation for the six forms), `isValueExprType`, the scalar path of `lowerOne` in
  `module-const.ts`, `module-vars.ts` (a check only, P5 (h)), and the guard of F8.
- The lift (its file depends on question 1). In shape E: a new file of `src/core/passes/`, a call in
  `const-expr.ts`, and a call in the pass chain of the WebGL2 pass program (F5).
- Evidence the implementation owes: the tests below; `bothTake` and `bothRefuse` of
  `src/testing/both-halves.ts` for each form and each refusal that stays (Rule 12.7); the value on
  both CPU engines and on the oracle; the const-bind leg of `scripts/compile-gate.ts` with the
  module forms, and Tint on each emitted text (Rule 13.3); the WebGL2 pass program run for a
  lifted variable, with its values read (the acceptance condition of F5); `bun scripts/bundle-boundary.ts`
  with the numbers of the bundle tables; `bun run bake:goldens` with no drift; `bun run docs:impact`,
  `bun run docs:refs`, `bun scripts/changes.ts` and the `reqs/` check.

**The tests (not written in this proposal).**

- Each form at module scope, in both halves.
- `L = K * 2` after a lifted `K` keeps no folded value (F8, with `(-2.) ** 2.`).
- A vector constant and an array constant.
- A struct-typed constant (not run by anyone: F10).
- A helper that reads a lifted constant.
- An entry that sets a lifted variable.
- The WebGL2 pass program for a lifted variable, with its values read (acceptance condition, F5).
- An untainted declaration prints as today.
- The determinism report (surface §38): the row of a lifted constant.
- An `export const K` that a host reads, and an imported constant in another file.
- A local, a parameter and a module name equal to `_k_K` beside a lifted `K`, and a local named
  like a name of the lift, `_c2` (F11, P7: an acceptance condition).
- A guard inside a helper that is not inlined and reads the variable, and the order of
  `rewriteDerivatives` against the lift (F7).
- A vector with a zero divisor: `vec3(1. / 0., 1., 1.)`, `A / vec3(1., 0., 1.)` and `A % vec3(1.,
0., 1.)`, as a constant and as a variable (programs D7 and D8).
- The integer constants that stay refused: `const N: i32 = i32(sqrt(-1.))`, `i32(1. / 0.)` and
  `i32(K)` over a lifted `K`, each with the sentence of the table "What stays refused"
  (`bothRefuse`; question 6).
- A literal past the range of f32 stays refused (`const K: f32 = 1e40`, P5 (b1)).
- The `f64` refusals stay as they are (P5 (j); `module-const-f64.test.ts`).

### Draft impact estimate

- Known (facts): the lift prototype has 76 lines in `src/core/passes/` and a call of 8 changed lines
  in `const-expr.ts` (shape E), or 83 and 12 lines in `src/compiler/ts/` (shape F). The bundle
  tables have the measured bytes. The front-end checks that go or narrow are in the files of "What
  it touches". Four rules, one rationale and five surface sections change in text. The emit goldens
  do not move (F3).
- Estimate (basis: 4.5 to 5.0 bytes for each added line, measured on the 84 lines of E): a real E
  adds 450 to 650 bytes to each cell that the table marks. 0168's own estimate for F6 was 0.8 to
  1.1 kB, from a count of 90 to 110 lines and 10 lines of wiring. The prototype measured 377 to 423
  bytes, which is lower. The prototype lacks the pass-program call (F5), the guard (F8) and the
  tests' helpers.
- Estimate: E2 saves 90 to 100 bytes (about 20 lines). Not built.
- Not measured: a hardware GPU, Dawn's D3D and Metal backends, GLSL values on any real driver, the
  values of the WebGL2 pass program, a fused entry, the kernel face on shape E, a class static or a
  namespace member, a struct-typed constant, the run-time cost of a helper that recomputes its
  constants, a golden of the six forms at module scope (0168 is on `main`, and the front end refuses the forms there, so no such golden exists), shape F
  with a hook, the real implementation's bytes, and the name collisions of a name other than
  `_k_K` and `_c2` on shape E. Shape H was measured by another session (above).
- Unknown: the duration and the cost of the work.
- Decided on 2026-12-03: questions 1, 2a, 2b, 3, 4, 5 and 6. Approved to merge on 2026-12-04
  ("Approval and plan record"). No question is open.

### Independent review record

- **Reviewer.** A reviewing agent that did not write the proposal, run by the orchestrating session.
- **Date and revision.** 2026-12-03, on the text at `8d10fec`.
- **Verdict.** "Not ready for the owner until findings 1 to 3 are fixed."
- **Disposition.** The orchestrating session decided each disposition. The table gives where each
  finding is fixed. No finding is kept. The revised text has not had a second review.

| No  | Severity   | Finding                                                                                                                                                                          | Disposition                                                                                                               |
| --- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | must-fix   | F7 and question 5 named the wrong pass (`hoistGuardFetch`). `rewriteDerivatives` makes the hoist and refuses on `memory`, so order matters.                                      | Fixed: F7 rewritten; question 5; open items; tests list.                                                                  |
| 2   | must-fix   | Shape F as built reads against OD-9's last bullet (host view `never`, oracle 0 for NaN), so it cannot be offered.                                                                | Fixed: bundle section (shape F, F with a hook, H), question 1, "Check against the entries", F9.                           |
| 3   | should-fix | "No recommendation" of question 1 was not kept in P3, Rules 6.3 and 11.27, surface §24, Applicability and "What it touches".                                                     | Fixed: those texts are shape-neutral; "the lift (its file depends on question 1)".                                        |
| 4   | should-fix | Question 2 mixed the oracle against the device with WGSL against GLSL.                                                                                                           | Fixed: questions 2a and 2b, each with an example; 2b has no recommendation.                                               |
| 5   | should-fix | Questions 4 and 5 used "Two principles" and "Decided"; the basis of the recommendations was not stated; Rule 8.5 does not name `private`.                                        | Fixed: questions 4 and 5 rewritten; the recommendation rests on 0168's candidate table; finding 9 added to question 4.    |
| 6   | should-fix | Sentences made false and not listed (surface §12, Rule 8.13, surface §26, `AGENTS.md`, `src/AGENTS.md`, §22, §15, Rule 11.27 `Enforced by`).                                     | Fixed: "The text of the rules and the surface that changes"; front matter gains `8.13` and `26`.                          |
| 7   | should-fix | The bundle tables lacked `algorithms` and `random`, the budget file and the count of cells; Rule 11.11 was cited for the ceilings.                                               | Fixed: bundle section, question 1 (cites `AGENTS.md` and `CLAUDE.md`, and Rules 11.11 and 11.13 for their `Enforced by`). |
| 8   | should-fix | `_k_<name>` and `_c<n>` can collide with an author's identifier (`SD0112` on shape F).                                                                                           | Fixed: F11, P7, tests list. Not measured on E.                                                                            |
| 9   | should-fix | The taint unit is the whole declaration; one tainted element lifts a whole array or struct.                                                                                      | Fixed: cost in question 4; open item.                                                                                     |
| 10  | should-fix | The WebGL2 pass program for a lifted variable was only an open item.                                                                                                             | Fixed: acceptance condition in F5, "Owner's decisions" (OD-11) and "What it touches".                                     |
| 11  | should-fix | A third shape, H, was missing.                                                                                                                                                   | Fixed: bundle section and question 1, option 3.                                                                           |
| 12  | should-fix | Question 6 offered one option; a second option shows what OD-12 asks.                                                                                                            | Fixed: question 6, option 2, with no recommendation.                                                                      |
| 13  | should-fix | "Why the compiler cannot do it" said "Not applicable".                                                                                                                           | Fixed: the section gives the real answer.                                                                                 |
| 14  | note       | Wrong code claims: `valueExprConst` for `isValueExprType`; F1 hunks; readers of `constCallOutsideDomain`.                                                                        | Fixed: P5, the prototype record (six hunks in five files), "What it touches".                                             |
| 15  | note       | The quoted old sentences of section 6.1, Rules 6.3 and 11.27 and surface §12, §24 and §52 are word for word. The cited rules and the decisions of 0156 say what the text claims. | No change needed.                                                                                                         |
| 16  | note       | The new Rule 11.27 statement was not given in full for the module scope case.                                                                                                    | Fixed: "The text of the rules and the surface that changes", Rule 11.27.                                                  |
| 17  | note       | The supersession of D12 and D26 of 0156 and of P5 of 0168 was not stated.                                                                                                        | Fixed: "Owner's decisions".                                                                                               |
| 18  | note       | The tests list lacked the determinism row, an exported and an imported constant, and a struct-typed constant.                                                                    | Fixed: tests list; F10.                                                                                                   |
| 19  | note       | Questions 3 to 6 had no "Action:" line.                                                                                                                                          | Fixed: each question has one.                                                                                             |

**The reviewer's answers to the five questions of `changes/README.md`.**

1. What an author learns: nothing in syntax. An author learns that a module constant may be
   computed in each reading function, and that its device value may differ from the oracle's.
2. Can the compiler do it: yes, the compiler does it. The section "Why the compiler cannot do it"
   now says so.
3. Conflicts: Rule 6.3's rationale and section 6.1 (question 2a); Rules 1.6 and 1.3 across targets
   (question 2b); OD-9 against shape F (finding 2).
4. Example before and after: yes. Programs A to F and D1 to D6.
5. What the change removes: the module branch of `refuseConstCall`, `constCallOutsideDomain`, their
   tests and the P8 sentence. No bundle bytes are removed.

### Second independent review record

- **Reviewer.** A reviewing agent that did not write the proposal, run by the orchestrating session.
- **Date and revision.** 2026-12-03, on the text at `42524b7a` (base `bbfbf65c`).
- **Verdict.** "Needs changes." No finding reverses an owner decision.
- **Disposition.** The orchestrating session decided each disposition. This revision verified each
  finding before it applied it. The table gives the result.

| No  | Severity   | Finding                                                                                          | Result                                                                                                                                                                                                                                |
| --- | ---------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | must-fix   | P7 names a mechanism that cannot work by position, and the collision is real on shape E.         | Verified (probe on `5172d2f`). Fixed: F11, P7, the tests list, open items.                                                                                                                                                            |
| 2   | must-fix   | The "Before" column of D1 to D6 still names S5 and S9 to S12.                                    | Verified. Fixed: the column names S-M.                                                                                                                                                                                                |
| 3   | should-fix | The section 6.1 sentence contradicts itself.                                                     | Verified. Fixed: new first clause, the accepted wording shown beside it.                                                                                                                                                              |
| 4   | should-fix | The new §22 text refers in a circle for `f64`.                                                   | Verified. Fixed: §22 prints the sentence.                                                                                                                                                                                             |
| 5   | should-fix | The `f64` refusal is a new statement with no decision, and OD-12 asks for it on the list.        | Verified. Fixed: P5 (j), the table, open items, "Owner's decisions" (no entry reversed or strained, no question added).                                                                                                               |
| 6   | should-fix | A sixth test, a vector-divisor case, and no plan for hunks 4 and 5 or `module-vars.ts`.          | Verified. Fixed: P5 (f), (g), (h), (k); programs D7 and D8; the tests list.                                                                                                                                                           |
| 7   | should-fix | The mechanism that keeps an integer constant refused is unstated.                                | Measured on `5172d2f`: refused. Fixed: the mechanism is stated; a test is in the plan.                                                                                                                                                |
| 8   | should-fix | New "after" texts that the owner has not read are not all listed, and §12 edit 2 has no wording. | Verified. Fixed: open items list ten texts; §12 edit 2 is in full.                                                                                                                                                                    |
| 9   | should-fix | The approved extent of the ceilings is not recorded as numbers.                                  | Verified. Fixed: a cap per cell (ceiling + 650), `OWNER_RAISED` and the budget cells.                                                                                                                                                 |
| 10  | note       | Two commits are cited that "do not exist".                                                       | **Not true as stated:** both commits exist on `origin` branches. Fixed otherwise: the numbers cite `5172d2f` and the branches are named. A later revision reconciled shape H with the shown text (see "Shape H, built and measured"). |
| 11  | note       | "Changed no decision and no design"; the baseline is behind `origin/main`.                       | Verified. Fixed: the control rows; the branch merged `f2b1eefb`.                                                                                                                                                                      |
| 12  | note       | P5 (a) and (b) are under-specified; a literal `1e40` stays refused.                              | Verified (probe). Fixed: P5 (a), (b), (b1). P5 also corrects the `foldConstValue` wording (i).                                                                                                                                        |

### Approval and plan record

This record holds what `changes/README.md` requires of an `accepted` proposal. A record that does
not exist yet says so.

- **Approval decision (fact).** On 2026-12-03, about 23:45 UTC, the orchestrating session showed the
  owner, in the conversation, the example before and after (`const K: f32 = sqrt(-1.);`), the list
  of texts that the owner had not read (open items), and three options: (1) merge, recommended;
  (2) change sentences, then merge; (3) a third independent review first. Some long texts were
  shown shortened with an ellipsis. The full text is in this file at head `ac75c985e`. On
  2026-12-04 the owner answered with the word "머지승인", in reply to a list of six pending
  decisions, of which this pull request was one. **Reading (the orchestrating session's, not the
  owner's words).** The orchestrating session reads the word as the owner's approval to merge pull
  requests #2005, #1962 and #2004. The decisions on questions 1 to 6 are those of 2026-12-03
  ("Owner's decisions").
- **Pull request evidence.** The pull request is #1962. As the orchestrating session reports, the
  four required checks were green on `ac75c985e`: `typecheck + unit`, `traceability (Doorstop)`,
  `compile gate (Tint + WebGL2)` and `user journeys (packed tarball, WebGPU)`. The GPU gates were
  skipped, since the change is documentation only. This revision did not read the check results.
- **Approved proposal revision and scope.** The text at `ac75c985e`. The scope is "What it
  touches": Rules 6.3, 6.5, 7.4, 8.13 and 11.27, surface §12, §22, §24, §26 and §52, the
  `AGENTS.md` and `src/AGENTS.md` sentences, the front-end sites of P5, the lift, the six tests, the
  seven ceiling cells. The implementation is shape E, in one implementing pull request (decisions
  of questions 1 and 3).
- **Finalized impact declarations.** The front matter (`rules`, `surface`, the two `downstream`
  entries, no export, code, example or name) and "What it touches" are the declarations. The
  bundle cost is the raise of seven ceiling cells, each to the measured number, at most the
  ceiling plus 650 bytes (the table in the bundle section). A rise past a cap goes back to the
  owner. `OWNER_RAISED` records each cell with `decided: '2026-12-03'` and `change: '0169'`.
- **Assigned responsibilities.** None assigned for the implementing pull request. The owner decides
  a rise past a cap. The orchestrating session merges this pull request.
- **Agreed milestones.** None agreed. No date or schedule exists.
- **Required validation.** The "Configuration and validation record" lists it.
- **Resource estimates.** None established. The cost of the work is unknown.
- **Deviation.** No third independent review of the final revision ran (open items).
- **Does not yet apply.** Implementation commits and results.

### Configuration and validation record

**Delivered configuration (2026-12-07).** The compiler repository's work of this proposal is complete on `main` at `919b1c13`, the merge of pull request #2011 (head `28e35088`, shape E). The merge is dated 2026-12-07T06:49:51Z. The pull request adds no form, no name and no diagnostic code. The approval of the proposal is in the "Approval and plan record" (the owner's word "머지승인", 2026-12-04, read by the orchestrating session). The body of #2011 says that it waits for the owner. GitHub records the merge as made through the owner's account.

- The lift is `liftRunTimeConstants` of `src/core/passes/const-lift.ts`. `settleConstExprs` (`src/core/passes/const-expr.ts`) calls it. `buildGlCompute` calls it for the WebGL2 pass program of a `@compute` entry (F5).
- A module constant whose initializer holds an operation that Rule 11.27 binds in a function, or that reads such a constant, is computed in each function that reads it. A module variable with such an initializer is set at the start of each entry, in declaration order.
- The lift and the bind choose names that equal no name of the function or the module (P7).
- The front end no longer refuses these forms at module scope (P5 (a) to (i)). `src/compiler/ts/lower/const-call.ts` is removed.
- The rules, the surface sections, `AGENTS.md`, `src/AGENTS.md` and `scripts/compile-gate.ts` follow the section "The text of the rules and the surface that changes". `reqs/` is derived from them.
- Example of the body of #2011. `const K: f32 = sqrt(-1.);`, `const L = K * 2;` and `let v: f32 = acos(1.5);` gave `TS8003` ("A module constant with such a call is not supported yet") in both halves on `main` `9eebb0f7`. They give no diagnostic in either half now. The WGSL computes `let _k_K = sqrt(_c5);` in the function, and the oracle gives `NaN, NaN, NaN, 1`. The author writes the same source.
- Still refused with the sentence they had: an integer constant over a lifted operation, a `case` label that reads a lifted constant (`TS8017`), the `f64` forms, a literal past the range of f32, and the other rows of the table "What stays refused".

**Bundle cells (deviation D-cap, made part of the approved text; see "The bundle numbers").** The merged head sets seven cells to the numbers measured on `main` at `a7c5949e` merged with the head, with the rise of this change at most 521 bytes in each cell: runtime `bytes` 183170 and `split.total` 184690, emit `bytes`, `split.initial` and `split.total` 127025, fuse `bytes` 126005 and `split.total` 126457. The owner's word of 2026-12-07 is "진행하세요". This record does not repeat the D-cap table. The proposal holds it once.

**Functional validation reported in the body of #2011.** This session did not run these checks again.

On the earlier head `26ef277` (which holds `origin/main` `c27561e`, Bun 1.4.4, 2026-12-05, a container with no GPU):

- `bun run build`, `bunx tsc --noEmit` for both configurations, `bun run lint` and `bun run format:check`: passed.
- `bunx vitest run src/core src/compiler src/language-service examples src/runtime src/fuse.test.ts`: 1085 files and 20217 tests passed, 3 skipped, 11 todo.
- Policy tests (comment, file size, both halves, vitest isolation, `scripts/code-shape`, bundle ceiling): 22 passed.
- `examples/emit-goldens.test.ts`, `examples/shade-examples.test.ts` and `examples/shade-twins.test.ts`: 380 passed, with the goldens of five examples re-baked (deviation 12).
- `bun scripts/bundle-boundary.ts`: passed.

On head `d5a05796f` (merged with `main` at `a7c5949e`, 2026-12-07, Bun):

- `tsc --noEmit` for both configurations, lint and `format:check`: clean. `bun scripts/changes.ts` and `bun scripts/bundle-boundary.ts`: exit 0. `src/bundle-ceiling-policy.test.ts`: 3 passed.
- The whole `shared` project: 22123 passed and 12 failed. The body reports that the same 12 fail on `main` in the container (`affected-tests`, `doc-test-selection`, `publish-manifest`, `mnist-training`). The emit goldens did not change against the earlier head.

Required checks, read by this session from the check runs of GitHub on 2026-12-07: on the merged head `28e35088`, `typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)` and `user journeys (packed tarball, WebGPU)` are success. On the head `d5a05796` the check `traceability (Doorstop)` shows failure. That head is an ancestor of `28e35088`, and the later head shows success.

**Document validation reported in the body of #2011.**

- On `26ef277`: `bun run docs:refs` (0 dead), `bun run docs:impact` (no must-fix item), `bun run reqs:sync` (no file changed), `python3 scripts/doorstop-check.py -C -e -F` (0 errors) and `bun scripts/changes.ts --base origin/main` (exit 0).
- On `d5a05796f`: `docs:refs` 0 dead. `scripts/changes.ts` exit 0. Doorstop reported `RULE-0704: unreviewed changes` and `SURF-022: suspect link: RULE-0704` at that head (a comment of #2011 records the cause: `main` split `loop-bound.ts` and moved a reference path of `RULE-0704`). Commit `727bab2b7` ("Review RULE-0704 after its reference path moved") is in the range up to `28e35088`, and the check `traceability (Doorstop)` is success on `28e35088`.

**Independent reviews.** A reviewing agent read and ran `ae11256` and found four defects (deviations 1 to 3 and a weakened test). Commit `20b917d` closes them. The orchestrating session reviewed `9be6bc2` and found two defects (deviations 10 and 11). Commit `8a0b603` closes them. No review of `26ef277` or of the merged head ran. This is the deviation "no third independent review" of the "Approval and plan record", and it stays closed in the sense that record gives.

**Deviations of #2011, each with its disposition.**

1. Taint through a vector constant defined by float arithmetic. Each floating environment has its own table. A bind in a function now binds such a dividend, where `main` emitted it unbound. Closed in `20b917d`. The function-scope effect goes past the letter of the proposal.
2. A `case` label over a lifted constant (`case i32(K):`) is refused with `TS8017`. Closed in `20b917d`.
3. The lifted name holds identifier characters only (`$x`). Closed in `20b917d`.
4. `src/compiler/ts/lower/const-call.ts` is removed. P5 (a) says its two callers "keep their function-scope behaviour"; the function had none. Proposals 0168 and 0169 carry a `doc-refs: skip-file` marker. Closed.
5. Surface §12, edit 2. The proposal quotes the old text with `8))`, and the file has `8)`. Closed: a quote error of the proposal.
6. `src/core/passes/const-lift.test.ts` gained a case of a float division by a constant zero, so that Rule 7.4's `Enforced by` can name it. Closed.
7. The const-call leg comment of `scripts/compile-gate.ts` named the removed file and now names the bind and the lift. Closed: the prose follows the code.
8. A non-tainted initializer that is no literal (`let v: f32 = sqrt(4.)`) still fails in `buildGlCompute` with `a private variable whose initializer is not a literal`, as on `main`. Open, outside this proposal. No issue number is recorded. Next action: the orchestrating session opens an issue.
9. The record and the `status` line of the proposal. Closed by this record and by `status: implemented`.
10. An entry parameter named like a lifted module variable (P7). The lift renames such a variable (`_k_v`). Closed in `8a0b603`, with tests of a fragment, a vertex and a compute entry.
11. The oracle under precision `'f32'` did not round the initializer of a module variable (`let X: f32 = exp(100.)`). Closed in `8a0b603`. The fix also changes the oracle's value for an untainted module variable under precision `'f32'`.
12. A parameter named like a builtin that a lifted `let` calls. Closed in `6f133cf`, in the shape that the orchestrating session decided on 2026-12-05 (the owner's delegation of that day, OD-13 and OD-14). `sanitizeVariableNames` respells a local or a parameter whose name is a predeclared callable of the target or a struct of the module. The spelling plan respells an entry parameter named like a GLSL builtin function for GLSL. **The goldens move, against fact F3 of the proposal ("The goldens do not move"):** 72 lines in 11 files of five examples (`capsule-corp-namek-class`, `fp64-rtc-twin`, `generic-class`, `rt-renderer-class`, `separable-blur`). Each changed line respells a local with an added underscore. Disposition: delivered as built, and recorded here as a difference from the approved text. The change also closes `function h(sqrt: f32)` that calls `Math.sqrt(sqrt)` (printed `sqrt(sqrt)` in GLSL).
13. A module variable that is not lifted and an entry parameter of its name (`let v: f32 = 2.;` beside `fs(v: location<0, f32>)` gives `float v = 2.0; in float v;`). Open, older than this change. No issue number is recorded. Next action: the orchestrating session opens an issue.
14. A matrix-valued constant never taints. Its emit is the same as on `main`. Open, older than this change. Not measured whether such a constant can hold an operation that Tint refuses.
15. `settleConstExprs` returns `vars: undefined` for a module that had no `vars` key. Closed, noted.
16. D-cap. The bundle cells are set to the measured numbers. Made part of the approved text, in the "bundle numbers" section of this proposal (owner's word "진행하세요", 2026-12-07).

Found and left by deviation 12, each open: (a) a kernel array parameter named like a builtin is `uniform sampler2D sqrt;` in GLSL, a name that the host binds, so a kernel that reads a lifted constant that calls `sqrt` is wrong in GLSL; (b) an entry parameter named like an author's struct, in an entry that reads a struct-typed lifted constant. A fix of either respells a name that the host sees. Next action: an issue for each.

**Not run, or not conclusive (as the body of #2011 reports).**

- `bun run gate:compile` ran in the container with the wrong browser build. Its example leg passed (232 examples, WGSL on Tint 232, and the job `const-bind/module-run-time` reads `wgsl→Tint ok, glsl→WebGL2 ok, pipeline ok`). Its other legs failed 283 times, and the same gate was not run on `main` there, so that run is no pass. The required check `compile gate (Tint + WebGL2)` is success on `28e35088`.
- No hardware GPU. No Tint or ANGLE verdict outside the run above. D7 and D8 have no device value.
- The real WebGL2 executor of a pass program. The F5 test reads the values from `runGlModel`, the CPU model of the executor, against `dispatchCompute`.
- The fused entry was built and its text read. It was not run on the oracle against the separate calls.
- The CPU face of a kernel function against `eval`.
- The downstream repositories (see "What it owes downstream").

## The questions for the owner

Each question gives its action, its reason, its risk and whether it can be undone. The
recommendation comes first where one is allowed. Where two rules or principles point different ways
and no entry or accepted proposal decides it, the question names both with their sources, shows one
example under each, and gives no recommendation. Each offered option was checked against OD-1 to
OD-12 (see "Check against the entries").

1. **Bundle size and the shape of the lift.** **Decided 2026-12-03:** option 1 (shape E and a raise
   of the seven ceiling cells). The owner answered "남은 결정은 추천안대로". The text had no
   recommendation. The recommendation was given in the conversation. The decision is the owner's
   alone (`CLAUDE.md`, Merging).
   - **Action.** Choose how the design meets the ceilings of `scripts/bundle-ceiling.json`.
   - **The two sides.** The size side: the ceilings of `scripts/bundle-ceiling.json` hold the three
     bundles (`AGENTS.md`, the `gate:boundary` paragraph, lines 135 to 149; `CLAUDE.md`, Merging;
     Rule 11.11's `Enforced by` names the boundary of the three subpaths, and Rule 11.13's names
     "the boundary and the budget" of `gate:boundary`). The forms side: OD-9 and OD-12, and question
     10 of 0168 (design E, a lift inside `settleConstExprs`), which needs bytes in `src/core/`. The
     two do not meet in the cells where the room is 0.
   - **Example under the size side.** Today `emit` is `126357` bytes against a ceiling of `126357`.
     Shape E measures `126734`. The implementing pull request could not merge on the "approved in
     advance" rule for a rise inside an accepted proposal, since the rise is above the ceiling
     (`CLAUDE.md`, Merging, last paragraph of the rises).
   - **Example under OD-12.** `const K: f32 = mix(0., 3e38, 3.)` is accepted by both halves today and
     Tint refuses its text. A shape that does not compile it keeps a gap that OD-12 calls a gap to
     close.
   - **The cells (fact, from the bundle tables).** For each cell: ceiling today, measured today,
     measured with E.

     | Cell                 | Ceiling today | Measured today (`0340ade`; equal at `bbfbf65c`) | Measured with E |
     | -------------------- | ------------- | ----------------------------------------------- | --------------- |
     | runtime `bytes`      | 181937        | 181937                                          | 182335          |
     | runtime `initial`    | 52563         | 52270                                           | 52273           |
     | runtime `total`      | 183500        | 183500                                          | 183919          |
     | emit `bytes`         | 126357        | 126357                                          | 126734          |
     | emit `initial`       | 126357        | 126357                                          | 126734          |
     | emit `total`         | 126357        | 126357                                          | 126734          |
     | fuse `bytes`         | 125499        | 125499                                          | 125922          |
     | fuse `initial`       | 17780         | 17768                                           | 17768           |
     | fuse `total`         | 125958        | 125958                                          | 126335          |
     | algorithms `bytes`   | 71875         | 71834                                           | 71834           |
     | algorithms `initial` | 70844         | 70781                                           | 70781           |
     | algorithms `total`   | 70844         | 70781                                           | 70781           |
     | random `bytes`       | 53268         | 53252                                           | 53252           |
     | random `initial`     | 52353         | 52252                                           | 52252           |
     | random `total`       | 52353         | 52252                                           | 52252           |

     **Budget column note (fact).** The gate checks `scripts/bundle-budget.json`. It holds the
     ceiling's number in every runtime, emit and fuse cell except `runtime` `initial` (52335) and
     `fuse` `initial` (17770), where E leaves 62 and 2 bytes of room. Seven cells are measured over
     their ceilings, and up to nine could be over with a real implementation.

   - **Options as shown to the owner (2026-12-03, 11:13 UTC; the owner's words selected 1).** The
     rule of `CLAUDE.md`, Merging (only the owner raises a number of `scripts/bundle-ceiling.json`)
     and the rule of 0168 question 10 (the lift is a new file `src/core/passes/const-lift` inside
     `settleConstExprs`) point different ways. The example shown: `const K: f32 = sqrt(-1.)` gives
     `let _k_K = sqrt(_c2);` from every emit function on E. On H only `compile().wgsl` does, and
     `emitModule(compile().module)` gives a text that Tint refuses.
     1. **Recommended: E, and a raise of seven ceiling cells.** Reason shown: the owner's chosen
        place; one IR; every emit function that takes the module gives valid text. Risk shown:
        +377 to +423 bytes measured, 450 to 650 bytes estimated for the real implementation, and
        one contract pinned by `const-bind.test.ts` changes. Undo shown: a ceiling can go down
        again.
     2. **H, and a wrapper in the emit functions of `src/index.ts` that lifts first.** Reason shown:
        0 bytes, and it closes difference 1 (not implemented, an inference). Risk shown: two IRs,
        so every consumer must read the same copy, and it departs from the place in 0168 question 10. Undo shown: possible; the lift can move to the core later.
     3. **H as it is.** Risk shown: the risk of 2, and difference 1 stays.
   - **Options of the text before 11:13 UTC (record).** They were written before shape H was
     measured.
     1. **Shape E and a rise of the ceilings.** Action: the owner raises the ceilings, and
        `OWNER_RAISED` of `src/bundle-ceiling-policy.test.ts` records each. The prototype rises are
        398, 419, 377, 377, 377, 423 and 377 bytes, and an estimate of 450 to 650 bytes each for a
        real implementation. Cost elsewhere: none in behaviour. Risk: three bundles grow, and each
        later form that needs core bytes meets the same limit. Undo: the owner can lower a ceiling
        again, and a smaller code can follow (option 2).
     2. **Shape E2** (the front end marks the taint; the core lift reads the mark). Estimate: 90 to
        100 bytes fewer than E. It is still above the ceilings in the same cells. Not built.
        Risk: a field on `ConstDecl` and `ModuleVarDecl`. Undo: possible.
     3. **Build and measure shape H, or shape F with a hook, before the owner decides the ceiling.**
        Both could keep the host's values (H: a second IR for the writers, the pass program and
        the manifest; F with a hook: the writers skip the declarations). Cost: one more prototype
        session. The form stays refused meanwhile, a gap under OD-12. Shape H was then built and
        measured (see "Shape H, built and measured"). Shape F with a hook is not built.
     4. **Delete core bytes elsewhere.** Not searched. Shape G (delete the core bytes that only the
        module-scope refusal uses) frees 0 bytes, by reading. Cost and size: unknown.
   - **Listed after the options, measured and not offered: shape F as built.** It costs 0 bundle
     bytes. It reads against OD-9's last bullet (fact F9: host view `never`, oracle value 0 for a
     NaN), so it is no option. F departs from the placement of 0168's question 10.
   - Risk of the question: none by itself. Undo: the question starts nothing.
   - Rests on: OD-9, OD-12, `AGENTS.md` (`gate:boundary`), `CLAUDE.md` (Merging), Rules 11.11 and
     11.13 (their `Enforced by`).

2. **The words of Rules 6.3, 6.5 and 11.27 and of section 6.1, in two parts.**

   **2a. The oracle against the device.** **Decided 2026-12-03:** the owner answered "남은 결정은
   추천안대로", which selects the recommendation. Recommended: apply the new sentences of "The text of the
   rules and the surface that changes" in the implementing pull request.
   - **Words shown to the owner (11:13 UTC; "추천대로" selected them).** Word for word: the
     section 6.1 sentence with the clause "a value that the program fixes before any invocation
     reads it" (this revision changes that clause, finding 3); the Rule 6.3 addition; the Rule 6.5
     addition. For Rules 11.27 and 8.13 the owner was shown only that their sentences are in the
     section "The text of the rules and the surface that changes". The Rule 6.3 rationale, Rule
     7.4 and the surface sections were not shown.
   - **Action.** Confirm the new words of section 6.1 and of Rules 6.3, 6.5 and 11.27.
   - **The words that read against an entry.** Rule 6.3's rationale says "a module constant must be
     one value on every backend", and section 6.1 says a module constant is "a value fixed at
     compile time". OD-5's addition of 2026-12-03 says a number's value on the device may differ
     from JavaScript's value. Decision D6 of 0156 accepted that difference for a function.
   - **Example.** `const K: f32 = exp(100.)` is `2.6881171418161356e+43` on the oracle and Infinity
     on the device (SwiftShader). `h(100.)` with `h(a) = exp(a)` compiles today and gives the same
     pair of values.
   - **What decides it.** `docs/owner-decisions.md`, Precedence item 2: "Where another document can
     be read against an entry, the entry holds, and the other document is the one to fix." With the
     narrow reading of OD-5 (2026-12-03) and decision D6 of 0156, the entries hold, so the words
     of section 6.1 and of Rules 6.3, 6.5 and 11.27 are the sentences to fix. The proposal's words
     do that.
   - Risk: the oracle and the device give different values for a module constant, as they do for a
     function (recorded cost, OD-5 addition). Undo: a later change to the text is a pull request.
   - Rests on: OD-5, OD-9, OD-12, the precedence of `docs/owner-decisions.md`.

   **2b. WGSL against GLSL for one constant.** **Decided 2026-12-03:** option (a). The owner
   answered "남은 결정은 추천안대로". The text had no recommendation. The recommendation was given in
   the conversation.
   - **Action.** Decide whether `const K: f32 = 1. % 0.` compiles at module scope with a value that
     differs between WGSL and GLSL ES 3.00.
   - **Fact.** `1. % 0.` is NaN on WGSL and on the oracle, and 1 on GLSL ES 3.00 on SwiftShader
     (programs D1 to D6; fact M4 of 0168). No other form of D1 to D6 differs between the two
     targets.
   - **The side of Rule 1.6, Rule 1.3 and Rule 6.3's rationale.** Rule 1.6: TypeShade code "gives
     the same answer on every target". Rule 1.3 names the CPU oracle "the reference evaluation of
     the meaning", so the oracle's NaN is the meaning and GLSL's 1 is the difference. Rule 6.3's
     rationale gives "one value on every backend" as its reason.
   - **The side of 0168 question 6 and OD-12.** 0168 question 6 decided option 1 ("추천대로"; implemented, `bbfbf65c`): the form compiles in a function, with this difference as a recorded cost.
     OD-12 says a form that TypeScript accepts is not refused for the compiler's convenience.
   - **Example under Rule 1.6.** `const K: f32 = 1. % 0.;` read in a fragment gives NaN on WGSL and
     the oracle and 1 on GLSL: one source, two answers, and no function was written.
   - **Example under 0168 question 6 and OD-12.** `h(1., 0.)` with `h(a, b) = a % b` compiles today
     and gives NaN on W and 1 on G. The direct form `return 1. % 0.;` in a function compiles
     (0168 is implemented; `bbfbf65c`, probe: no diagnostic in either half), with the same pair.
   - **Options as shown to the owner (11:13 UTC; the owner's words selected 1).** Rule 1.6 (the
     same answer on every target) and 0168 question 6 with OD-12 point different ways.
     1. **Recommended: the module constant compiles, with the same recorded difference.** Reason
        shown: it gives the value of the same expression in a function, a difference that the owner
        accepted in 0168 question 6. Risk shown: one constant differs between WebGPU and WebGL2.
        Undo shown: possible.
     2. **Fix the GLSL remainder value first, then compile.** Reason shown: the difference goes
        away. Risk shown: it needs a hardware measurement, which could not run there.
     3. **Keep refusing with "not supported yet".** Risk shown: the gap that OD-12 asks to close
        stays.
   - **Option (a) of the text before 11:13 UTC (record; it is option 1 above).** The module constant compiles with the recorded difference, as in a function.
     Risk: a program that reads it differs between WebGPU and WebGL2. Undo: possible (OD-6).
   - **Option (b).** The module constant `1. % 0.` stays refused as "not supported yet" until the
     GLSL value is fixed (0168 question 6, option 3, open work). OD-9's first reason names it.
     Cost: a gap stays under OD-12. `h(1., 0.)` and the direct form in a function compile, and the
     module constant does not. Undo: the fix of the GLSL value closes it.
   - Why no recommendation: 0168 question 6 decided the form in a function. Whether that decision
     also covers a module constant is the owner's to say.
   - Rests on: OD-5, OD-9, OD-12, Rules 1.3, 1.6 and 6.3, 0168 question 6.

3. **The order of the implementation against 0168.** **Decided 2026-12-03:** one implementing pull
   request. The owner answered "남은 결정은 추천안대로". The conversation gave this recommendation in
   place of the one that the text had before (two pull requests, the six forms after 0168). Reason:
   pull request #1964 (0168) has merged, so the dependency that made two pull requests no longer
   exists. The text below is the earlier recommendation and its alternative, kept as the record.
   Its statements about the state of `main` are those of `0340ade`: at `bbfbf65c` 0168 is
   implemented and the six forms compile in a function.
   - **As shown to the owner (11:13 UTC; confirmation only).** "The implementing pull request is
     one. #1964 has merged, so the dependency is gone."
   - **Action.** Decide whether the implementation is one pull request after 0168 or two pull requests.
   - Reason: the class D forms compile in a function today, so the module-scope gap is OD-12's gap
     with no dependency. The six forms are refused in a function today, and a module scope that
     accepted them before a function would be a new difference.
   - Alternative: wait for 0168's implementation and do all forms in one pull request. It costs a
     longer gap for the forms that already compile in a function. It keeps one set of tests.
   - Risk of the recommendation: two implementation pull requests of one proposal. The second adds
     the six forms, a small change since the lift sees any operation `checkedOperand` binds. Undo:
     each pull request reverts alone.
   - Rests on: OD-9, OD-12. It reverses no entry.

4. **A helper function computes a lifted constant again on each call.** **Decided 2026-12-03:** the
   owner answered "남은 결정은 추천안대로", which selects the recommendation. Recommended: accept the
   cost.
   - **As shown to the owner (11:13 UTC; confirmation only).** "A helper function that reads a
     lifted constant computes it again at each call. The owner accepts this cost." The unit of the
     lift (cost 2 below) was not in the shown text.
   - **Action.** Accept the recorded cost that a helper that reads a lifted constant computes it
     again at each call, and that the unit of the lift is the whole declaration.
   - **Basis of the recommendation.** The candidate table of 0168 ("Follow-up F6") records the cost
     of A': "A helper function computes them again on each call". The owner was shown that table
     before "추천대로". The decision line of 0168 says only that the proposal is drafted with
     design E. So the recommendation rests on the table, not on a decision of this cost.
   - **Cost 1 (a helper).** `readK` of program F has a loop and reads `K`, `L` and `M`. It computes
     `sqrt(_c13)`, `mix(...)` and `(_k_K * 2.0)` at each call. A call in a loop of 1000 iterations
     computes them 1000 times unless the driver folds them (**inference**: a driver's compiler folds
     a `let` of constants, as 0156 says; not measured). `docs/compiler-owns-performance.md` (a
     design note, not a rule) says "The same source gives the same values with a later compiler, and
     runs as fast or faster". Decision D19 of 0156 chose the placement of the `let`.
   - **Cost 2 (the unit is the whole declaration).** One tainted element lifts a whole array or
     struct constant into every function that reads it, and the helper rebuilds all of it at each
     call. Lifting only the tainted element is not designed and not measured (open item).
   - Risk: a hot helper is slower than a literal would be. The compiler can improve this without a
     change of source (an optimization that passes the constant in or hoists it, or lifts one
     element). That work is not part of this proposal. Undo: a later optimization changes no source.
   - Rests on: 0168's candidate table, decision D19 of 0156, OD-3.

5. **A module variable is set at the start of each entry (B).** **Decided 2026-12-03:** the owner
   answered "남은 결정은 추천안대로", which selects the recommendation. Recommended: accept B and its
   costs.
   - **As shown to the owner (11:13 UTC; confirmation only).** "A module variable is set at the
     start of each entry. Tint accepted the form `if (K > 0.) textureSample(…)` on E and on H (the
     software backend)."
   - **Action.** Accept the recorded cost of B for a module variable: the assignment at the start
     of each entry, and the effect on uniform control flow.
   - **Basis of the recommendation.** The candidate table of 0168 records B as "the only candidate
     that keeps the variable's state" and, for a constant, "a branch on a `private` read is
     non-uniform for Tint". The owner was shown it before "추천대로". The decision line of 0168
     says only that the proposal is drafted with design E.
   - **Fact about the rule.** Rule 8.5 says only that a collective operation must be in uniform
     control flow. It does not say a `private` read is non-uniform. That is Tint's analysis.
   - **Example.** `if (v > 0.) { return textureSample(t, smp, uv); }` over `let v: f32 = acos(1.5)`.
     Fact F7: `rewriteDerivatives` hoists the derivatives and Tint accepts the text. The result
     depends on the order of the passes. A guard inside a helper that is not inlined, and the order
     of `rewriteDerivatives` against the lift on shape E, are not measured.
   - Risk: a compute entry on the WebGL2 tier needs the lift in its pass program, which shape E
     lacks today (F5). OD-11 makes that work, not a limit, and it is an acceptance condition. A
     fused entry and a kernel function need no assignment (F6). Undo: the lift can move to another
     shape (question 1).
   - Rests on: 0168's candidate table, OD-9, OD-11.

6. **Integer constants with a run-time value, a `case` label and an array length.** **Decided
   2026-12-03:** option 1. The owner answered "남은 결정은 추천안대로". The text had no
   recommendation. The recommendation was given in the conversation.
   - **Options as shown to the owner (11:13 UTC; the owner's words selected 1).** No entry of
     `docs/owner-decisions.md` sets the scope.
     1. **Recommended: a follow-up proposal.** The integer constant, the array length and the
        `case` label stay refused in 0169. Reason shown: it limits 0169 to what was measured. Risk
        shown: the OD-12 gap stays until the follow-up. Undo shown: the follow-up closes it.
     2. **Include an integer constant that is only read as a value (`x + N`).** Risk shown: the
        size is unknown, and there is no prototype.
   - **Action.** Decide whether this proposal also lifts an integer constant that is read only as a
     value, or leaves every integer constant to a follow-up.
   - **Fact.** The table "What stays refused" finds no rule for the integer constant, the array
     length, the `case` label and the `override` default. Rule 8.7 and OD-9 refuse the workgroup size.
     OD-12 says "이런식으로 막혀있는게 또 있으면 안된다", which is the reason to show option 2.
   - **Option 1.** Record the integer constant, the array length, the `case` label and the
     `override` default as open work, and draft one proposal for them after this one. Cost: the gap
     stays for a time, and the refusal sentence for an integer is the generic one of §12.
   - **Option 2.** This proposal lifts an integer constant that is only read as a value, as in
     `x + N` with `const N: i32 = i32(sqrt(-1.))`. The positions that need a compile-time value
     (`@compute([N])`, an array length, a `case` label) stay for the follow-up. Not prototyped. F10's
     reason: the front end refuses the constant before the lift. The cost is unknown.
   - Risk: option 1 leaves an integer constant refused where a function accepts it. Option 2 adds
     work of unknown size to this proposal. Undo: the follow-up proposal closes the rest.
   - Why no recommendation: no entry decides the scope of this proposal.
   - Rests on: OD-9, OD-12. It reverses no entry. No option keeps the refusal for the compiler's
     convenience.

## Open items and out of scope

Open, each with its reason and its next action:

- Proposal 0168 was accepted and not implemented when this text was drafted. It is implemented on
  `main` at `bbfbf65c` (Re-measurement record). Next action: the implementing pull request reads
  the six forms against the implemented 0168 and removes its module-scope refusals (P5, the sites named there),
  where the prototype stubbed them (F1).
- Shape E lacks the lift in the WebGL2 pass program (F5). Reason: the pass program does not run the
  pass. The same error exists today for any non-literal initializer. Next action: the implementation
  calls the lift in the pass chain and reads the pass program's values. This is an acceptance
  condition of the implementing pull request (OD-11).
- No fused entry was built. Next action: the implementation runs one.
- The kernel face on shape E was not measured. Next action: the implementation measures it.
- The guard of `foldConstValue` for an out-of-domain call is not in the prototype (F8). Next action:
  the implementation adds it with a test.
- A guard that reads a lifted variable inside a helper that is not inlined, and the order of
  `rewriteDerivatives` against the lift on shape E, are not measured (F7). Next action: a test in
  the implementation.
- The names of the lift collide with an author's identifier on shape E (F11, measured). Next action:
  P7 and its acceptance test. The `_k_K` collision is wrong in the prototype and the implementation
  fixes it.
- The unit of the lift is the whole declaration (question 4, cost 2). Lifting only the tainted
  element is not designed and not measured. Next action: a later design, if the owner asks.
- Shape F with a hook is not built. Shape H is built and measured (+0 bytes). The owner chose
  option 1 of the options shown (shape E and a raise) on 2026-12-03, so no action is open for
  either shape.
- The numbers of a real implementation are an estimate: seven cells are measured over their ceilings
  and up to nine could be. Next action: the implementation measures each cell, and stops if a cell
  is above its ceiling or past the approved extent (question 1, "The approved cost of question 1").
- A hardware GPU, Dawn's D3D and Metal backends were not measured. A device value is a value of
  SwiftShader.
- `1. % 0.` is 1 on GLSL on SwiftShader and NaN on WGSL and the oracle (0168, M4). It holds for a
  lifted constant too (question 2b, decided: it compiles with this difference). Next action: 0168's
  issue holds the GLSL value.
- The oracle does not round an `f32` result (`3e+39` against Infinity), as in 0156 and 0168. Out of
  scope.
- The integer constant, the array length, the `case` label and the `override` default are gaps
  (question 6). The owner decided on 2026-12-03 that a follow-up proposal takes them. Next action:
  draft that proposal.
- The run-time cost of a helper that recomputes its constants is not measured (question 4).
- **Deviation (fact).** No third independent review of the final revision ran. Disposition: the
  owner was offered the option of a third review before the merge, did not choose it, and approved
  the merge ("머지승인", 2026-12-04). It is closed in that sense only. The final revision has had
  no review after the second one.
- The new "after" texts. **Fact.** The orchestrating session showed the owner the texts below on
  2026-12-03 (about 23:45 UTC), and the owner approved the merge on 2026-12-04 ("머지승인", see
  "Approval and plan record"). Some long texts were shown shortened with an ellipsis. The full
  text is in this file at head `ac75c985e`. The texts of "The text of the rules and the surface
  that changes" are the approved text. Before 23:45 UTC the owner had read word for word only the
  Rule 6.3 addition, the Rule 6.5 addition and the older first clause of section 6.1 (the text
  shown on 2026-12-03 at 11:13 UTC). Shown on 2026-12-03 at about 23:45 UTC, with the old and the
  new text:
  1. The first clause of the section 6.1 sentence, the older accepted clause and the new one.
  2. Rule 7.4, before and after.
  3. The new statement of Rule 11.27.
  4. The Rule 6.3 rationale.
  5. The Rule 8.13 rationale.
  6. Surface §12, four edits.
  7. Surface §22, §24, §26 and §52.
     Shown by name only: the `AGENTS.md` bullet on `ConstDecl.valueExpr` and the `gate:compile`
     paragraph, the rows of `src/AGENTS.md`, and the doc comment of `CONST_BIND_MODULE_REFUSED`.
- The `f64` constant refusals (a division by a proven zero, a value that two finite f32 words cannot
  hold) are a gap under OD-12 (P5 (j); the table "What stays refused"). They are existing behaviour.
  Next action: a follow-up issue on `typeshade/typeshade` that asks the owner for the `f64` scope.
  This proposal adds no `f64` question.
- An integer constant over a conversion of a lifted operation stays refused by the guard order of
  `valueExprConst`. Next action: the implementation adds the test of the tests list. The follow-up
  proposal of question 6 owns the change.
- Program D8 (`A / vec3(1., 0., 1.)`) was not prototyped, and D7 has no Tint, ANGLE or device run.
  Next action: the implementation measures both.
- Downstream repositories were not searched (below).

Out of scope (the `f64` constant is open work, above): a call of a declared function in a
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
  forms as a refusal, or that quotes surface §12, §22, §24, §26 or the module-scope sentence of §52,
  follows the new text (**inference**, not searched). `compiler-changes.md` records 0169.
- `radiance`, `typenn`, `typecv`, `typeaudio`: no work is expected, since no name, code, export or
  example changes (**inference**, not searched). A program of one of them that was refused for
  these forms compiles after the change.
- The pin that carries 0169 records the id in `compiler-changes.md` of each repository that pins
  the compiler (`scripts/downstream-impact.ts`). Actual downstream changes stay pending until the
  compiler work is implemented.
