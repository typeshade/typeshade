---
id: '0167'
title: An attribute that a bare entry result cannot carry is refused in both halves
status: draft
rules: []
surface:
  - 3
  - 53
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream: []
---

<!-- doc-refs: skip-file — a proposal names the files it will change -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0167, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                   |
| Date and attribution          | 2026-12-03, Asia/Seoul (the drafting date). An AI agent (Claude, for the owner) drafted it. The orchestrating session of issue #1919 measured Tables 1 to 3 on 2026-12-03. The session that drafted this text did not witness those measurements. It measured the facts of "Facts measured by the drafting session" itself. |
| Applicability / Effectivity   | `src/compiler/ts/lower/function-signature.ts`, `src/compiler/ts/lower/return-location.ts` and their tests, `docs/use-typeshade-surface.md` §3 and §53. No release version is assigned.                                                                                                                                      |
| Review baseline               | `origin/main` at `921844d36f4a9796b4596a1ea532228df874354f`. The orchestrating session measured at `7cd87ccc`. `origin/main` moved before this draft, and the tables were not measured again at `921844d3`.                                                                                                                 |
| Review and revision authority | Issue #1919. No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                                                                                                                       |

## What changes

Issue #1919 asks what an entry may write as a bare result. Today the compiler reads some written forms and drops what they say. The program then runs with a meaning that the author did not write.

Proposal. After this change, both halves refuse three forms. Each refusal is an error under an existing code. Decision D2 gives the text.

1. R1. A `@vertex` entry whose bare result is written `location<…>`, with or without options.
2. R2. `{ invariant: true }` on a bare result that is not `builtin<"position">` of a vertex entry.
3. R3. A `@fragment` entry whose bare result is a built-in value that is not a fragment output.

Facts, from Tables 1 and 2 (measured at `7cd87ccc`, see below):

- R1. `@vertex export function vs(): location<3, vec4>` gives no diagnostic in either half. The WGSL is `-> @builtin(position) vec4<f32>`. The written location and every option are dropped, and the value becomes the position. Tint refuses the hand-written form `-> @location(0) vec4f` on a vertex entry (rows V3 to V6).
- R2. `location<0, vec4, { invariant: true }>` and `builtin<"frag_depth", { invariant: true }>` give no diagnostic in `compile()`. The WGSL drops the option. For the `location` form the editor alone reports `typescript 2559`. Tint refuses `@invariant` on anything but a position (rows F3, F7). The same option on a struct field is refused today with `TS8010` (rows F3s, F7s).
- R3. `@fragment export function fs(): builtin<"position">` gives no diagnostic. The WGSL is `-> @location(0) vec4<f32>`. Tint refuses `@builtin(position)` as a fragment output (row F8). The same value as a struct field is refused today with `TS8025` (Fact (i) below).

Cause (fact, read at `921844d3`): `function-signature.ts` gives `@builtin(position)` to any vertex result whose type key starts with `vec4`, whatever attribute the author wrote. For a fragment result of a scalar or a vector it calls `returnLocationAttr`, which reads only `location` and returns `@location(0)` for anything else.

One example before and after for R1 (OD-4):

```ts
"use typeshade";
@vertex export function vs(): location<3, vec4> {
  return vec4(0.);
}
```

- Before: `compile()` and the language service give no diagnostic. The WGSL is `@vertex fn vs() -> @builtin(position) vec4<f32>`. The hover reads `function vs(): vec4<f32>`. The author wrote a location and got a position.
- After: both halves report `typeshade TS8020: "vs" is a vertex entry, so it returns the position, and a value is the position or a location, never both. The result is written location<3, …>. Return a vec4 for the position, or a struct with a field typed builtin<"position"> and a field typed location<3, vec4>.`

The author writes one of two forms instead:

```ts
"use typeshade";
@vertex export function vs(): vec4 {
  return vec4(0.);
}
```

```ts
"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  color: location<3, vec4>;
}
@vertex export function vs(): VsOut {
  return { pos: vec4(0.), color: vec4(1.) };
}
```

Exclusions.

- Rows F5, F6 and V2 are bugs, not part of this proposal. `builtin<"frag_depth">` and `builtin<"sample_mask">` on a fragment result become a colour. `builtin<"position", { invariant: true }>` on a vertex result drops the option. The approved text (surface §3 and §53) already says each form works. A separate pull request on branch `claude/issue-1919-fix` fixes them with `Change: none`.
- Row F4 (a lone `blend_src` on a bare fragment result) is closed by proposal 0157.
- Rows F1, F9, V1, S1 and the struct-field forms of Table 3 stay valid and do not change.
- `{ interpolate: … }` on a bare fragment result (row F2), `blend_src` on the fields of a vertex result (row S3), the parameter row P3 and the editor line `typescript 2559` beside `TS8010` are open items. See decisions D3 to D5.

## Why

Problem. A bare result names one value and one attribute. The compiler reads part of the attribute and keeps the rest out of the program. The author cannot see which part was dropped. Rule 12.7 asks one vocabulary for both halves, and the two halves differ for R2 today.

Reason for a refusal (OD-9, OD-12). OD-9 allows a refusal for two reasons: the compiler does not implement the form yet, or no compilation can give the form its meaning. OD-12 allows a refusal only where a rule refuses the form for the program's meaning on the GPU, or an owner decision does. The refusal must cite that rule. Each of R1 to R3 rests on the second reason of OD-9 (inference, labelled):

- R1. Rule 8.2 says a vertex entry returns the position. A value placed at a location is not the position. WGSL gives a value one entry-point attribute (row V8, Tint: "multiple entry point IO attributes"). No compilation gives one value both meanings.
- R2. Rule 6.6 and surface §53 give `invariant` to `builtin<"position">`. The struct path states the reason: the option is WGSL's promise that a position is computed the same way in two pipelines. No other output has that meaning.
- R3. Rule 6.6 says the built-in name must be one that WGSL defines for that stage and direction. A built-in that is not a fragment output has no meaning as a fragment result.

No entry of `docs/owner-decisions.md` is reversed. OD-12 is the reason the proposal refuses forms that have no meaning and nothing else. The proposal adds no refusal of a form that has a meaning on the GPU, and it lists the one such question (D3) for the owner.

Alternatives for R1 to R3.

- A (recommended): refuse, in both halves.
  - Cost: a program that wrote one of the forms gets an error. The form never did what it said.
- B: keep the silent drop.
  - Cost: a program runs with a meaning the author did not write. The tests read one half and pass.

### Facts measured by the drafting session

Date 2026-12-03. Configuration: `origin/main` at `921844d3`, `bothHalves` of `src/testing/both-halves.ts`, Vitest 5.0.5, Bun. Tint was not run for these forms.

- (i) A struct field `p: builtin<"position">` in a fragment result, with or without a `location` field beside it: `compile()` and the language service both report `typeshade TS8025: Builtin "position" is not a valid fragment output; it is a vertex output or fragment input.` The same sentence names `vertex_index` ("it is a vertex input"), `front_facing` ("it is a fragment input") and `global_invocation_id` ("it is a compute input") for a fragment struct field. `Builtin "frag_depth" is not a valid vertex output; it is a fragment output.` is the sentence for a vertex struct field.
- (ii) A fragment entry whose bare result is a built-in value: `compile()` and the language service report nothing for each of `vertex_index`, `instance_index`, `front_facing`, `sample_index`, `global_invocation_id`, `local_invocation_id`, `local_invocation_index`, `workgroup_id` and `num_workgroups`. The WGSL result is `@location(0)` and the built-in's value type, for example `-> @location(0) u32` and `-> @location(0) vec3<u32>`. For `builtin<"clip_distances", array<f32, 4>>` both halves report nothing, and the WGSL is `-> array<f32, 4>` with no attribute. `builtin<"frag_depth">` and `builtin<"sample_mask">` give `@location(0) f32` and `@location(0) u32` (rows F5 and F6).
- (iii) The hover on the entry name. Row V3 (`location<3, vec4>` on a vertex entry): `function vs(): vec4<f32>`, the same text as for a plain `vec4` result. Row F8 (`builtin<"position">` on a fragment entry): `function fs(): vec4<f32>` followed by `returns a render target at @location(0)`. The editor shows a render target at a location that the author did not write.

### Measurement record (the orchestrating session)

Configuration (fact): `origin/main` at `7cd87ccc`, 2026-12-03. Both halves read with `bothHalves`, Vitest 5.0.5, Bun. Tint read with `GPUDevice.createShaderModule` and `getCompilationInfo` in HeadlessChrome 158.0.8127.36, adapter google/swiftshader, with the launch flags of `scripts/gate-browser.ts`.

Not measured: every form with `enable dual_source_blending;`. The adapter has no `dual-source-blending` feature, and Tint refuses the directive. The `@blend_src` rule is not measured. The WGSL specification was not read for this draft.

Table 1. Bare result of a `@fragment` entry (trimmed to the rows this proposal uses).

| #   | Result type                                                  | compile()                     | Language service               | WGSL emitted today                             | Tint on the hand-written form                                             | Sort               |
| --- | ------------------------------------------------------------ | ----------------------------- | ------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------- | ------------------ |
| F1  | `location<0, vec4>`                                          | nothing                       | nothing                        | `-> @location(0) vec4<f32>`                    | accepted                                                                  | valid neighbour    |
| F2  | `location<0, vec4, { interpolate: "flat" }>`                 | nothing                       | nothing                        | `-> @location(0) vec4<f32>` (option dropped)   | accepted: `-> @location(0) @interpolate(flat) vec4f`                      | open question (D3) |
| F2s | struct field `a: location<0, vec4, { interpolate: "flat" }>` | nothing                       | nothing                        | `@location(0) @interpolate(flat) a: vec4<f32>` | accepted                                                                  | neighbour of F2    |
| F3  | `location<0, vec4, { invariant: true }>`                     | nothing                       | `typescript 2559`              | `-> @location(0) vec4<f32>` (dropped)          | refused: "'@invariant' must be applied to a '@builtin(position)'"         | R2                 |
| F3s | struct field `a: location<0, vec4, { invariant: true }>`     | `TS8010` (invariant sentence) | `TS8010` and `typescript 2559` | none                                           | refused                                                                   | valid refusal      |
| F5  | `builtin<"frag_depth">`                                      | nothing                       | nothing                        | `-> @location(0) f32`                          | accepted: `-> @builtin(frag_depth) f32`                                   | bug, excluded      |
| F7  | `builtin<"frag_depth", { invariant: true }>`                 | nothing                       | nothing                        | `-> @location(0) f32`                          | refused: "'@invariant' must be applied to a '@builtin(position)'"         | R2                 |
| F8  | `builtin<"position">`                                        | nothing                       | nothing                        | `-> @location(0) vec4<f32>`                    | refused: "'@builtin(position)' cannot be used for fragment shader output" | R3                 |
| F9  | `f32`                                                        | nothing                       | nothing                        | `-> @location(0) f32`                          | accepted                                                                  | valid neighbour    |

Table 2. Bare result of a `@vertex` entry.

| #   | Result type                                                             | compile()                 | Language service  | WGSL emitted today                                   | Tint on the hand-written form                                                     | Sort              |
| --- | ----------------------------------------------------------------------- | ------------------------- | ----------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------- |
| V1  | `vec4` or `builtin<"position">`                                         | nothing                   | nothing           | `-> @builtin(position) vec4<f32>`                    | accepted                                                                          | valid neighbour   |
| V2  | `builtin<"position", { invariant: true }>`                              | nothing                   | nothing           | `-> @builtin(position) vec4<f32>` (option dropped)   | accepted: `-> @builtin(position) @invariant vec4f`                                | bug, excluded     |
| V3  | `location<0, vec4>` or `location<3, vec4>`                              | nothing                   | nothing           | `-> @builtin(position) vec4<f32>` (location dropped) | refused: "a vertex shader must include the 'position' builtin in its return type" | R1                |
| V4  | `location<0, vec4, { interpolate: "flat" }>`                            | nothing                   | nothing           | `-> @builtin(position) vec4<f32>`                    | refused (same sentence)                                                           | R1                |
| V5  | `location<0, vec4, { blend_src: 1 }>`                                   | nothing                   | nothing           | `-> @builtin(position) vec4<f32>`                    | not measured (no feature)                                                         | R1                |
| V6  | `location<0, vec4, { invariant: true }>`                                | nothing                   | `typescript 2559` | `-> @builtin(position) vec4<f32>`                    | not measured                                                                      | R1 (takes R2)     |
| V7  | `location<0, vec2>`, `builtin<"frag_depth">`, `builtin<"vertex_index">` | `TS8020` (sentence below) | the same          | none                                                 | refused: "'@builtin(frag_depth)' cannot be used for vertex shader output"         | valid refusal     |
| V8  | hand-written only: `-> @builtin(position) @location(0) vec4f`           | none                      | none              | none                                                 | refused: "multiple entry point IO attributes"                                     | shows R1's ground |

Today's `TS8020` sentences (fact, from `src/compiler/ts/lower/function-signature/entry-refusals.ts` and row V7, S5):

- A bare result that is not a `vec4`: `"vs" is a vertex entry, so it returns the position: a vec4, which is the position on its own, or a struct with a field typed builtin<"position">. It returns vec2.`
- A struct with no position: `"vs" is a vertex entry, so what it returns has to carry the position: give "O" a field typed builtin<"position">.`

Table 3. Struct field of a `@vertex` result (neighbours).

| #   | Field                                                                      | compile()                                  | Language service               | Sort                                 |
| --- | -------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------ | ------------------------------------ |
| S1  | `a: location<0, vec4, { interpolate: "flat" }>` beside the position        | nothing                                    | nothing                        | valid                                |
| S3  | `blend_src` 0 and 1 at location 0, beside the position, in a vertex result | nothing (a `TS8015` warning for GLSL only) | nothing                        | open item, not measured on Tint (D4) |
| S4  | `a: location<0, vec4, { invariant: true }>`                                | `TS8010` (invariant sentence)              | `TS8010` and `typescript 2559` | valid refusal                        |

Today's invariant sentence of `TS8010` (fact, row F3s): `The invariant option belongs on builtin<"position">: it is WGSL's promise that this position is computed the same way in two pipelines, and no other output has that meaning.`

### Decisions

None is decided. The owner has decided nothing here. Each item gives its action, reason, risk and whether it can be undone. The recommendation is first.

**D1. Refuse R1, R2 and R3, or keep the silent drop.**

1. Recommended: refuse R1, R2 and R3 in both halves.
   - Action: the front end reports an error for each of the three forms. The documents show the forms that stay valid.
   - Reason: no compilation gives these forms a meaning (OD-9, second reason), and the refusal cites Rule 8.2, Rule 6.6 and surface §53 (OD-12). Each form is refused by Tint when hand-written (rows V3, F3, F7, F8).
   - Risk: a program that wrote one of the forms gets an error. The search of `examples/`, `src/` and the downstream repositories for such a program was not run.
   - Undone: yes. A later proposal can remove a refusal.
   - Example for R1: see "What changes".
2. Keep the silent drop.
   - Reason: no pull request is needed.
   - Risk: a program runs with a meaning the author did not write. The test that reads one half passes.
   - Undone: yes.

**D2. The code and the text of each refusal.**

1. Recommended: existing codes, no new code. Each refusal is an error. Each sentence names the entry and what was written, and says what to write instead.
   - R1 under `TS8020` (`TS_CODES.FUNCTION_SHAPE`), the code of "a vertex entry returns the position". The text, with the number that was written:
     `"vs" is a vertex entry, so it returns the position, and a value is the position or a location, never both. The result is written location<3, …>. Return a vec4 for the position, or a struct with a field typed builtin<"position"> and a field typed location<3, vec4>.`
   - R2 under `TS8028` (`TS_CODES.ATTRIBUTE_NAME`). The sentence of the struct path, unchanged: `The invariant option belongs on builtin<"position">: it is WGSL's promise that this position is computed the same way in two pipelines, and no other output has that meaning.` For a bare result the diagnostic sits on the `invariant` member.
   - R3 under `TS8028`. The text, with the built-in's name and the stages WGSL gives it:
     `The result of "fs" is builtin<"position">, which is not a valid fragment output; it is a vertex output or fragment input. Return a colour at a location, builtin<"frag_depth"> or builtin<"sample_mask">.`
   - Reason: proposal 0157, decision 1, chose `TS8028` for a bare result, and `docs/language-service-api.md` documents `TS8028` as an attribute where the place does not apply it. `TS8020` is the code that Rule 8.2 already uses.
   - Cost (R2): the invariant mistake is `TS8010` on a struct field and `TS8028` on a bare result. The two share one sentence.
   - Cost (R3): the same mistake is `TS8025` on a struct field (Fact (i)) and `TS8028` on a bare result. The sentence of the bare form differs from the struct sentence by its first clause and its last sentence.
   - Risk: the text is part of the contract (Rule 12.5). A later change to a sentence is a change to the surface.
   - Undone: yes, before implementation. After it, a text change is a change to the surface.
2. Not chosen: a new code. Reason: `changes/README.md` counts a code added as a change to what downstream repositories show, and the existing codes name each mistake.
3. Not chosen for R3: `TS8025` with the struct sentence unchanged. It gives one mistake one code and one sentence on both paths (Rule 12.7). This choice conflicts with the policy of 0157, decision 1, that a bare result uses `TS8028`. Neither text decides which one holds. The owner is asked to choose.

**D3. A question of the owner: `{ interpolate: … }` on a bare fragment result (row F2).**

Facts. Tint accepts `@interpolate` on a fragment output, bare and on a struct field (rows F2, F2s). The attribute changes nothing on the GPU: interpolation happens between a vertex output and a fragment input. The struct-field path emits it today, and the bare path drops it. The text of the rules does not decide. The sentences read are surface §53 ("All three parse and reach the emitted struct"; "`interpolate` belongs on a `location<n, T>` field") and Rule 6.6 (the option is the third argument of `location<n, T, O>`). Neither says what an option with no effect does on an output.

1. Recommended: emit the option on the bare result, as the struct path does. This adds no refusal.
   - Reason: a form that TypeScript accepts and WGSL accepts is not refused for the compiler's convenience (OD-12). The two paths give one option one treatment (Rule 12.7).
   - Example: `fs(): location<0, vec4, { interpolate: "flat" }>` gives `-> @location(0) @interpolate(flat) vec4<f32>`.
   - Cost: the author may believe that the option does something.
   - Risk: GLSL output for the option on a fragment output is not read in this draft.
   - Undone: yes.
2. Refuse the option on a fragment result, bare and struct field.
   - Reason: OD-9, second reason: the option has no meaning on an output.
   - Example: `fs(): location<0, vec4, { interpolate: "flat" }>` is an error, and the struct field form `a: location<0, vec4, { interpolate: "flat" }>` becomes an error too.
   - Cost: a new refusal of a form that WGSL accepts. The struct path changes, and a program that compiles today stops compiling.
   - Undone: yes, by a later proposal.
3. Keep the drop.
   - Cost: the two paths differ. The bare path says nothing, and the struct path emits.
   - Undone: yes.

**D4. Row S3: `blend_src` on the fields of a vertex result.**

Fact. A pair of fields with `{ blend_src: 0 }` and `{ blend_src: 1 }` at one location in a vertex result is taken today. The WGSL has `enable dual_source_blending;` and the `@blend_src` attributes on a vertex output. Tint was not measured, because the adapter has no `dual-source-blending` feature. The WGSL specification was not read. The inference that `@blend_src` applies to a fragment output only is unverified.

1. Recommended: a record of its own, after a measurement on an adapter that has the feature.
   - Reason: one record carries one change, and this proposal is about a bare result. Rule 13.3 asks for a measurement on Tint before a design is kept.
   - Risk: the form stays accepted until that record.
   - Undone: yes.
2. Add it to this proposal as R4.
   - Reason: one proposal then covers every attribute that is dropped or misplaced.
   - Risk: the refusal rests on an unmeasured inference.
   - Undone: yes.

Open item either way. Next action: find an adapter with `dual-source-blending`, then measure row S3 on Tint.

**D5. Rows outside this proposal.** These are open items, not decisions of this proposal.

1. Row P3. A fragment parameter `p: builtin<"position", { invariant: true }>` drops the option. Tint accepts the hand-written `@builtin(position) @invariant p: vec4f`. Next action: open an issue. Undone: not applicable.
2. The editor reports an extra `typescript 2559` line beside `TS8010` on the struct path (rows F3s, S4) and beside the bare result `location<n, T, { invariant: true }>` (rows F3, V6). The two halves differ by that line. After R2 the difference stays for the `location` form. Next action: an issue, or an amendment of this proposal before acceptance.
3. The bare fragment result `builtin<"clip_distances", array<f32, 4>>` (Fact (ii)) emits `-> array<f32, 4>` with no attribute. Tint was not measured on it. R3 covers it, because `clip_distances` is not a fragment output. The owner is shown it with D1.
4. Dependency. R2 and R3 touch the lines of `function-signature.ts` that the fix on branch `claude/issue-1919-fix` also changes. The implementing pull request of this proposal waits for that fix.

## Owner's decisions

- OD-3 (the language stays small): the proposal adds no name, rule or code. It removes three forms that have no meaning.
- OD-4 (show the owner what changes): the example of R1 above is the before and after. D3 gives one example for each option. R2 and R3 need the same comparison before the owner decides, and the draft has no separate example for them. The independent review checks this.
- OD-9 (a program need not translate one-to-one): the refusals rest on its second reason, that no compilation can give the form its meaning.
- OD-12 (a form TypeScript accepts is not refused for the compiler's convenience): the refusals cite Rule 8.2, Rule 6.6 and surface §53 for the program's meaning on the GPU. D3 asks the owner about the one form that has a meaning in WGSL.
- The proposal reverses no entry of `docs/owner-decisions.md`.

## Why the compiler cannot do it

Not applicable: the proposal adds no name, rule, diagnostic code or surface form. It adds refusals under existing codes.

The question for each refusal is whether the compiler can give the written form a meaning by rewriting it. The answer is no in each case. Below is the strongest case for a rewrite, and why it fails.

- R1. The compiler could keep reading the `vec4` as the position, which is what it does today. The case fails, because the written `location<3, …>` then says something the program does not do. The compiler cannot invent a position for a value that the author placed at a location (Rule 8.2: nothing can invent a position). Row V8 shows WGSL gives a value one entry-point attribute.
- R2. The compiler could drop the option on a non-position result, because it changes nothing on the GPU. The case fails, because the author wrote a promise of WGSL's that this output cannot make. The struct path already refuses the same text. Two paths with two answers break Rule 12.7. Dropping it is the bug, not a rewrite.
- R3. The compiler could read a built-in input value as a colour, which is what it does today. The case fails. `position` is the output of the vertex stage. A fragment colour is a different value, so the program would return a colour where the author wrote a position. The compiler cannot decide which value the author meant.

## What it touches

- `rules`: none. The text of Rule 6.6 and Rule 8.2 stays true. The paragraph after Rule 8.19 (`docs/language-design.md`, line 1042 at `921844d3`) lists "a location with an option" as a written result. That stays true for a fragment entry. If the owner wants it to say "a fragment result", the rule paragraph needs one sentence, and `rules` then lists the rule. Neither rule needs a new sentence for the refusals themselves.
- `surface` 3: the sentences of "What an entry may return" (lines 560 to 565) say which results the author writes. A sentence states that a vertex result is the position or a struct, and that a location on a bare vertex result is refused.
- `surface` 53: three rows in "What is refused", one for each of R1, R2 and R3, each with its text.
- `codes`: none. D2 uses `TS8020` and `TS8028`, or `TS8025` if the owner chooses it for R3.
- `exports`, `exports-removed`, `examples`, `names`: none.
- Implementation, in a later pull request with `Change: 0167` after acceptance:
  - `function-signature.ts` refuses a `location<…>` result of a vertex entry. It checks the built-in name of a fragment bare result with the stage table that struct fields use (`checkBuiltinStage` in `src/compiler/ts/builtin-check.ts`, inference: not read in full).
  - `return-location.ts` and the vertex result path refuse `invariant` on a result that is not a position.
  - A test with `bothRefuse` for each of R1 to R3, and `bothTake` for the valid neighbours of Tables 1 and 2.
  - Tint measurement for R1 to R3 is recorded in Tables 1 and 2 (Rule 13.3). Row V5, V6 and the `blend_src` forms remain not measured.

### Draft impact estimate

Known: the refusals are front-end changes in two files, with tests and two sections of the surface document. The editor takes the refusals from the compiler diagnostics (Rule 12.7). The editor's extra `typescript 2559` line stays unless D5 item 2 is closed.

Unknown: the number of programs in `examples/`, `src/` and the downstream repositories that write R1, R2 or R3. The search was not run. Cost and duration are not estimated.

Decisions to resolve before acceptance: D1, D2 and D3 (the owner), and D4 and D5 as open items with their next actions.

### Independent review record

No independent review has been done. This record does not yet apply. A review against `changes/README.md` (Independent review) is required before the owner decides.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's decision on D1 to D4, the review and merge reference of the pull request, the approved revision and scope, assigned responsibilities and agreed milestones. No approver, schedule or estimate is recorded.

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence below. It is future evidence, not a result.

Functional validation:

1. `bothRefuse` of `src/testing/both-halves.ts` for R1, R2 and R3, with the code and the text in both halves (Rule 12.5).
2. `bothTake` for the valid neighbours: F1, F9, V1, S1.
3. A measurement of each refused form on Tint (Rule 13.3), with the browser, adapter and commit.
4. The type check, the lint, the format check and the tests that `AGENTS.md#tests` lists for the change.

Document validation:

1. `bun run docs:impact`, with every _must fix_ item fixed and every _review_ item read.
2. `bun run docs:refs`.
3. `bun run reqs:sync` and `python scripts/doorstop-check.py -C`, if a `Verifies: Rule N.M` tag or a design-rule document changes.
4. `bunx vitest run scripts/changes.test.ts`.

Each record will give the command, the date, the commit, the tool versions and the result.

## What it owes downstream

Nothing is declared: `downstream` is empty. The search of the downstream repositories (`DOWNSTREAM_REPOS` in `scripts/changes.ts`) for a page, doc or example that writes a `location<…>` vertex result, an `invariant` option on a bare result, or a built-in input as a fragment result was not run. The expected work is an estimate: none, or one example in a page that repeats surface §3. If the search finds such a page, an amendment adds the repository to `downstream` before acceptance.
