---
id: '0167'
title: An attribute that a bare entry result cannot carry is refused in both halves
status: implemented
rules:
  - '6.6'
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

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0167, `status: implemented`. The front matter is the identity and lifecycle authority. Pull request #1945 merged this file with `status: accepted` (merge `74b9b7c9`, 2026-12-03). Pull request #1972 (merge `ff569e7b`) delivered the base text. Pull requests #2018 (merge `18e60c4b`, with #2003) and #2056 (merge `fa61e241`) delivered Amendments A1, A2 and A3. The Configuration and validation record and the closing notes below hold the delivered configuration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Date and attribution          | 2026-12-03, Asia/Seoul. An AI agent (Claude, for the owner) drafted it and revised it the same day after the independent review below. The orchestrating session of issue #1919 measured the first columns of Tables 1 to 3 on 2026-12-03. The revising session measured again (Review baseline). The owner decided D1 to D4 in the conversation on 2026-12-03 (Asia/Seoul). A later revision of the same day records those decisions and the merged changes listed under "Exclusions". It changes no measured cell.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Applicability / Effectivity   | `src/compiler/ts/lower/function-signature.ts`, `src/compiler/ts/lower/return-location.ts` and their tests, `docs/language-design.md` Rule 6.6, `docs/use-typeshade-surface.md` §3 and §53, `CHANGELOG.md`. `docs/language-service-api.md` is named in "What it touches". No release version is assigned.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Review baseline               | Text reviewed: commit `884a24cb`. This revision: branch `claude/issue-1919-proposal` at the merge `e3d3ab72` of `origin/main` at `a10f6027`. The both-halves columns of Tables 1 to 3, the rows of Table 5 and row P3 were measured at `a10f6027` on 2026-12-03, with `bothHalves`, Vitest 5.0.5, Bun. No row differs from the first measurement at `7cd87ccc`. Facts (i) to (iii) were measured at `921844d3`. At `a10f6027` only fact (i) and the `vertex_index` case of fact (ii) were measured again. The Tint columns do not depend on the commit. They were measured on 2026-12-03 and measured again the same day: same result (see "Measurement record"). The searches of "Search record" ran at `e3d3ab72`. Decision record: branch `claude/issue-1919-proposal` at the merge `a6a5a8d3` of `origin/main` at `5fafc1a7`. Every measured cell of the tables keeps its measured commit. A "Changed since" note under a table names each row that a merged pull request changed. |
| Review and revision authority | Issue #1919. Pull request #1945 is assigned to this proposal. Git records revisions. PR review and merge records establish decisions. The owner's decisions of 2026-12-03 in the conversation are recorded under "Decisions" and in the "Approval and plan record".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## What changes

Issue #1919 asks what an entry may write as a bare result. Today the compiler reads some written forms and drops what they say. The program then runs with a meaning that the author did not write.

Accepted proposal (owner, 2026-12-03). After the implementation, both halves refuse three forms. Each refusal is an error under an existing code. Decision D1 records that the owner accepted all three forms. Decision D2 gives the codes and the texts.

1. R1. A `@vertex` entry whose bare result is written `location<…>`, with or without options.
2. R2. `{ invariant: true }` on a bare result that is not `builtin<"position">` of a vertex entry.
3. R3. A `@fragment` entry whose bare result is a built-in value that is not a fragment output.

Facts, from Tables 1 and 2 (see "Review baseline" for the commit of each column):

- R1. `@vertex export function vs(): location<3, vec4>` gives no diagnostic in either half. The WGSL is `-> @builtin(position) vec4<f32>`. The written location and every option are dropped, and the value becomes the position. Tint refuses the hand-written form `-> @location(0) vec4f` on a vertex entry (rows V3 to V6).
- R2. `location<0, vec4, { invariant: true }>` and `builtin<"frag_depth", { invariant: true }>` give no diagnostic in `compile()`. The WGSL drops the option. For the `location` form the editor alone reports `typescript 2559`. Tint refuses `@invariant` on anything but a position (rows F3, F7). The same option on a struct field is refused today with `TS8010` (rows F3s, F7s).
- R3. `@fragment export function fs(): builtin<"position">` gives no diagnostic. The WGSL is `-> @location(0) vec4<f32>`. Tint refuses `@builtin(position)` as a fragment output (row F8). The same value as a struct field is refused today with `TS8025` (fact (i)).

Cause (fact, read at `e3d3ab72`): `function-signature.ts`, line 239, gives `@builtin(position)` to any vertex result whose type key starts with `vec4`, whatever attribute the author wrote. For a fragment result of a scalar or a vector it calls `returnLocationAttr`. That function reads only `location` and returns `@location(0)` for anything else.

Changed since (fact, read on the tree at `5fafc1a7`): pull requests #1949, #1958 and #1960 changed this code (see "Exclusions"). A vertex result gets `@builtin(position)` only when its type is `vec4<f32>` (`isVertexPosition`). A fragment result of `builtin<"frag_depth">` or `builtin<"sample_mask">` keeps its built-in. A `location<…>` result of a vertex entry whose type is `vec4<f32>` still becomes the position, and a fragment result written `builtin<"position">` is still a colour. R1 and R3 stay pending.

### Example R1: a location on a vertex result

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

### Example R2: an invariant option on a result that is not a position

```ts
"use typeshade";
@fragment export function fs(): location<0, vec4, { invariant: true }> {
  return vec4(0.);
}
```

- Before, `compile()`: no diagnostic. The WGSL is `@fragment fn fs() -> @location(0) vec4<f32>`. The option is dropped.
- Before, language service: one line, `typescript 2559: Type '{ invariant: true; }' has no properties in common with type '{ readonly interpolate?: … }'.` (shortened). The two halves differ.
- After, both halves: one diagnostic under `TS8010` (D2 item 2, decided), with the sentence the struct path uses today: `The invariant option belongs on builtin<"position">: it is WGSL's promise that this position is computed the same way in two pipelines, and no other output has that meaning.` The editor keeps its `typescript 2559` line until issue #1952 is closed (D5 item 2).

The author writes one of these instead. The same refusal covers `builtin<"frag_depth", { invariant: true }>` (row F7).

```ts
"use typeshade";
@fragment export function fs(): location<0, vec4> {
  return vec4(0.);
}
```

```ts
"use typeshade";
@vertex export function vs(): builtin<"position", { invariant: true }> {
  return vec4(0.);
}
```

The second form is valid. Its WGSL dropped the option when row V2 was measured. Pull request #1949 (merged as `5fefeb3e`) fixed that. The emit is now `-> @invariant @builtin(position) vec4<f32>`.

### Example R3: a built-in that is not a fragment output

```ts
"use typeshade";
@fragment export function fs(): builtin<"position"> {
  return vec4(0.);
}
```

- Before: `compile()` and the language service give no diagnostic. The WGSL is `@fragment fn fs() -> @location(0) vec4<f32>`. The hover reads `function fs(): vec4<f32>` and then `returns a render target at @location(0)`. The author wrote a position and got a colour at a location that the author did not write.
- After: both halves report one diagnostic, under `TS8025` with the sentence of the struct path (D2 item 3, decided): `typeshade TS8025: Builtin "position" is not a valid fragment output; it is a vertex output or fragment input.`

The author writes one of these instead. A fragment entry reads the position as a parameter.

```ts
"use typeshade";
@fragment export function fs(): location<0, vec4> {
  return vec4(0.);
}
```

```ts
"use typeshade";
@fragment export function fs(p: builtin<"position">): location<0, vec4> {
  return p;
}
```

### Exclusions

- Rows F5, F6 and V2 were bugs, not part of this proposal. When measured, `builtin<"frag_depth">` and `builtin<"sample_mask">` on a fragment result became a colour. `builtin<"position", { invariant: true }>` on a vertex result dropped the option. Surface §3 and §53 already say each form works. Pull request #1949 fixed them with `Change: none`. It is merged as `5fefeb3e` (done).
- Row P3 was a bug, not part of this proposal. Pull request #1959 fixed it and is merged as `fb8c0030` (done). Issue #1951 is closed.
- Rows C1 to C5 (the value type of a vertex position) were an open item. Pull request #1960 is merged as `5fafc1a7` (done). Issue #1954 is closed. A vertex position is exactly `vec4<f32>`. Rows C1, C2 and C5 now get existing `TS8020` and `TS8003` sentences. Rows C3 and C4 get today's `TS8020` sentence until R1 gives the location-written forms its sentence.
- Row F2 (D3) is done. Pull request #1958 is merged as `d1289e52`. The bare fragment result emits the `interpolate` option.
- Row F4 (a lone `blend_src` on a bare fragment result) is closed by proposal 0157.
- Rows F1, F9, V1, S1 and the struct-field forms of Table 3 stay valid and do not change.
- Rows S3 (D4, a record of its own after a measurement) and the editor line `typescript 2559` (D5 item 2, issue #1952, open) are open items. Two issues were opened after the draft, and both are open. Issue #1955: a fragment entry whose bare result is `builtin<"frag_depth", u32>` emits `@builtin(frag_depth) u32`, which Tint refuses. Issue #1956: a fragment parameter `builtin<"front_facing", { invariant: true }>` is taken with no diagnostic, and the struct field is refused. Issue #1919 stays open until the implementation of this proposal is done.

## Why

Problem. A bare result names one value and one attribute. The compiler reads part of the attribute and keeps the rest out of the program. The author cannot see which part was dropped. Rule 12.7 asks one vocabulary for both halves, and the two halves differ for R2 today.

### The text that each refusal rests on

OD-9 allows a refusal for two reasons: the compiler does not implement the form yet, or no compilation can give the form its meaning. OD-12 adds that a refusal stands only when a rule of `docs/language-design.md` or an owner decision refuses the form, and that the refusal cites it. The sentences below are quoted exactly. Each inference is labelled.

- R1. Rule 8.2: "A vertex entry must return the position, as a bare `vec4` or as a struct with a `builtin<"position">` field". Its rationale line: "nothing can invent a position, and WGSL says so." Rule 6.6 and surface §3: "A written `n` is always the location." Surface §3: "a vertex entry has to produce a position, and nothing can invent one." Surface §3 has no row for a bare vertex result in its table of where a value stands.
  - (inference) A result written `location<3, …>` says the value is a location. Rule 8.2 lists the position as a bare `vec4` and gives no form that is both.
  - (inference) No compilation gives one value both meanings. Tint refuses `@builtin(position) @location(0)` with "multiple entry point IO attributes" (row V8).
- R2. Rule 6.6: "On a built-in value the options are the second argument, `builtin<"position", { invariant: true }>`" is its only example. No sentence of Rule 6.6, Rule 8.2 or surface §53 says that `invariant` belongs to a position only. The only text is the sentence of `TS8010` in the compiler (row F3s). Tint refuses the option on any other output (rows F3, F7).
  - (inference) OD-12 asks the refusal to cite a rule. R2 has none to cite today. D1 item 2 adds one sentence to Rule 6.6. Surface §53 gives a parallel sentence for another option: "`interpolate` belongs on a `location<n, T>` field. On a `builtin<"...">` it is refused: a built-in value carries its own rule, and WGSL has no interpolation to give it."
  - Fact: TypeScript refuses `{ invariant: true }` on `location<…>` (the editor's `typescript 2559`). TypeScript accepts it on `builtin<"frag_depth", …>`.
- R3. Rule 6.6: "The builtin name must be one WGSL defines for that stage and direction". The struct path already enforces this with `TS8025`.
  - (inference) `position` is not a fragment output in WGSL, so a fragment result written `builtin<"position">` breaks the sentence.

No entry of `docs/owner-decisions.md` is reversed. A form that has a meaning on the GPU and that Tint and TypeScript accept is not refused here. D3 shows the one such form and gives it no refusal.

Alternatives for R1 to R3, each on its own:

- A (recommended): refuse, in both halves.
  - Cost: a program that wrote the form gets an error. The form never did what it said.
- B: keep the silent drop.
  - Cost: a program runs with a meaning the author did not write. The tests read one half and pass.

### Measurement record

Configuration (fact): the Tint columns were measured by the orchestrating session on 2026-12-03 with `GPUDevice.createShaderModule` and `getCompilationInfo` in HeadlessChrome 158.0.8127.36, adapter google/swiftshader, with the launch flags of `scripts/gate-browser.ts`. The revising session ran the same script for Table 1 again, and rebuilt the seven rows of the second script (the script file had been overwritten). Result: the same messages in every row, and the new rows of Table 5.

Not measured: every form with `enable dual_source_blending;`. The adapter has no `dual-source-blending` feature, and Tint refuses the directive. The WGSL specification was not read for this draft.

Table 1. Bare result of a `@fragment` entry (the rows this proposal uses). Both-halves columns at `a10f6027`.

| #   | Result type                                                    | compile()                     | Language service               | WGSL emitted today                             | Tint on the hand-written form                                             | Sort                  |
| --- | -------------------------------------------------------------- | ----------------------------- | ------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------- | --------------------- |
| F1  | `location<0, vec4>`                                            | nothing                       | nothing                        | `-> @location(0) vec4<f32>`                    | accepted                                                                  | valid neighbour       |
| F2  | `location<0, vec4, { interpolate: "flat" }>`                   | nothing                       | nothing                        | `-> @location(0) vec4<f32>` (option dropped)   | accepted: `-> @location(0) @interpolate(flat) vec4f`                      | open question (D3)    |
| F2s | struct field `a: location<0, vec4, { interpolate: "flat" }>`   | nothing                       | nothing                        | `@location(0) @interpolate(flat) a: vec4<f32>` | accepted                                                                  | neighbour of F2       |
| F3  | `location<0, vec4, { invariant: true }>`                       | nothing                       | `typescript 2559`              | `-> @location(0) vec4<f32>` (dropped)          | refused: "'@invariant' must be applied to a '@builtin(position)'"         | R2                    |
| F3s | struct field `a: location<0, vec4, { invariant: true }>`       | `TS8010` (invariant sentence) | `TS8010` and `typescript 2559` | none                                           | refused                                                                   | valid refusal         |
| F5  | `builtin<"frag_depth">`                                        | nothing                       | nothing                        | `-> @location(0) f32`                          | accepted: `-> @builtin(frag_depth) f32`                                   | bug, excluded (#1949) |
| F6  | `builtin<"sample_mask">`                                       | nothing                       | nothing                        | `-> @location(0) u32`                          | accepted: `-> @builtin(sample_mask) u32`                                  | bug, excluded (#1949) |
| F7  | `builtin<"frag_depth", { invariant: true }>`                   | nothing                       | nothing                        | `-> @location(0) f32`                          | refused: "'@invariant' must be applied to a '@builtin(position)'"         | R2                    |
| F7s | struct field `d: builtin<"frag_depth", { invariant: true }>`   | `TS8010` (invariant sentence) | `TS8010`                       | none                                           | refused: "'@invariant' must be applied to a position builtin"             | valid refusal         |
| F8  | `builtin<"position">`                                          | nothing                       | nothing                        | `-> @location(0) vec4<f32>`                    | refused: "'@builtin(position)' cannot be used for fragment shader output" | R3                    |
| F8b | `builtin<"position", { invariant: true }>`                     | nothing                       | nothing                        | `-> @location(0) vec4<f32>`                    | not measured                                                              | R2 and R3 (D2 item 4) |
| F9  | `f32`                                                          | nothing                       | nothing                        | `-> @location(0) f32`                          | accepted                                                                  | valid neighbour       |
| FS8 | struct fields `p: builtin<"position">`, `c: location<0, vec4>` | `TS8025`                      | `TS8025`                       | none                                           | refused (same sentence as F8)                                             | valid refusal         |

Changed since Table 1 (the cells above keep their values as measured at `a10f6027`; facts read from the merged code and tests, not measured again):

- F5, F6: pull request #1949, merge `5fefeb3e`. The WGSL result is now `-> @builtin(frag_depth) f32` and `-> @builtin(sample_mask) u32`.
- F7: pull request #1949. The WGSL result is now `-> @builtin(frag_depth) f32`. The option is still dropped and no diagnostic is reported. R2 is pending.
- F2: pull request #1958, merge `d1289e52`. The WGSL result is now `-> @location(0) @interpolate(flat) vec4<f32>`, as for row F2s. The Sort cell of F2 says "open question (D3)". D3 is decided and done.

Table 2. Bare result of a `@vertex` entry. Both-halves columns at `a10f6027`.

| #   | Result type                                                             | compile()                 | Language service  | WGSL emitted today                                   | Tint on the hand-written form                                                     | Sort                  |
| --- | ----------------------------------------------------------------------- | ------------------------- | ----------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------- |
| V1  | `vec4` or `builtin<"position">`                                         | nothing                   | nothing           | `-> @builtin(position) vec4<f32>`                    | accepted                                                                          | valid neighbour       |
| V2  | `builtin<"position", { invariant: true }>`                              | nothing                   | nothing           | `-> @builtin(position) vec4<f32>` (option dropped)   | accepted: `-> @builtin(position) @invariant vec4f`                                | bug, excluded (#1949) |
| V3  | `location<0, vec4>` or `location<3, vec4>`                              | nothing                   | nothing           | `-> @builtin(position) vec4<f32>` (location dropped) | refused: "a vertex shader must include the 'position' builtin in its return type" | R1                    |
| V4  | `location<0, vec4, { interpolate: "flat" }>`                            | nothing                   | nothing           | `-> @builtin(position) vec4<f32>`                    | refused (same sentence)                                                           | R1                    |
| V5  | `location<0, vec4, { blend_src: 1 }>`                                   | nothing                   | nothing           | `-> @builtin(position) vec4<f32>`                    | not measured (no feature)                                                         | R1                    |
| V6  | `location<0, vec4, { invariant: true }>`                                | nothing                   | `typescript 2559` | `-> @builtin(position) vec4<f32>`                    | not measured                                                                      | R1 and R2 (D2 item 4) |
| V7  | `location<0, vec2>`, `builtin<"frag_depth">`, `builtin<"vertex_index">` | `TS8020` (sentence below) | the same          | none                                                 | refused: "'@builtin(frag_depth)' cannot be used for vertex shader output"         | valid refusal         |
| V8  | hand-written only: `-> @builtin(position) @location(0) vec4f`           | none                      | none              | none                                                 | refused: "multiple entry point IO attributes"                                     | shows R1's ground     |

Changed since Table 2 (the cells above keep their values as measured at `a10f6027`; facts read from the merged code and tests, not measured again):

- V2: pull request #1949, merge `5fefeb3e`. The WGSL result is now `-> @invariant @builtin(position) vec4<f32>`.
- V3 to V6 are unchanged for `vec4<f32>` results. R1 is pending.

Today's `TS8020` sentences (fact, from `src/compiler/ts/lower/function-signature/entry-refusals.ts` and rows V7 and S5, measured at `a10f6027`; the first sentence is also the sentence that rows C1 to C4 get since pull request #1960):

- A bare result that is not a `vec4`: `"vs" is a vertex entry, so it returns the position: a vec4, which is the position on its own, or a struct with a field typed builtin<"position">. It returns vec2.`
- A struct with no position: `"vs" is a vertex entry, so what it returns has to carry the position: give "O" a field typed builtin<"position">.`

Table 3. Struct field of a `@vertex` result (neighbours). Both-halves columns at `a10f6027`.

| #   | Field                                                                      | compile()                                  | Language service               | Sort                                 |
| --- | -------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------ | ------------------------------------ |
| S1  | `a: location<0, vec4, { interpolate: "flat" }>` beside the position        | nothing                                    | nothing                        | valid                                |
| S3  | `blend_src` 0 and 1 at location 0, beside the position, in a vertex result | nothing (a `TS8015` warning for GLSL only) | nothing                        | open item, not measured on Tint (D4) |
| S4  | `a: location<0, vec4, { invariant: true }>`                                | `TS8010` (invariant sentence)              | `TS8010` and `typescript 2559` | valid refusal                        |
| S5  | struct with no position                                                    | `TS8020`                                   | `TS8020`                       | valid refusal                        |

Table 4. Fragment parameter (neighbour). Both-halves columns at `a10f6027`.

| #   | Form                                                  | Both halves | WGSL today                                         | Tint on the hand-written form                      |
| --- | ----------------------------------------------------- | ----------- | -------------------------------------------------- | -------------------------------------------------- |
| P3  | `p: builtin<"position", { invariant: true }>` (param) | nothing     | `@builtin(position) p: vec4<f32>` (option dropped) | accepted: `@builtin(position) @invariant p: vec4f` |

Changed since Table 4: row P3, pull request #1959, merge `fb8c0030`. The WGSL parameter is now `@invariant @builtin(position) p: vec4<f32>`. The cell above keeps its measured value.

Table 5. Vertex result of another `vec4` type. Measured at `a10f6027`; Tint measured on 2026-12-03. Both halves agree in each row.

| #   | Result type                                               | Both halves | WGSL emitted today                | Tint on the hand-written form                                                                                      | Sort                         |
| --- | --------------------------------------------------------- | ----------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| C1  | `vec4u` (`vec4<u32>` gives the same)                      | nothing     | `-> @builtin(position) vec4<u32>` | refused: "store type of '@builtin(position)' must be 'vec4<f32>'"                                                  | open item (D5 item 5)        |
| C2  | `vec4i`                                                   | nothing     | `-> @builtin(position) vec4<i32>` | refused: same sentence                                                                                             | open item (D5 item 5)        |
| C3  | `location<0, vec4u>`                                      | nothing     | `-> @builtin(position) vec4<u32>` | `-> @location(0) vec4u` refused: "integral user-defined vertex outputs must have a '@interpolate(flat)' attribute" | R1 (the location is written) |
| C4  | `location<0, vec4i>`                                      | nothing     | `-> @builtin(position) vec4<i32>` | not measured                                                                                                       | R1 (the location is written) |
| C5  | `builtin<"position", vec4u>` (a written type, not WGSL's) | nothing     | `-> @builtin(position) vec4<u32>` | refused: "store type of '@builtin(position)' must be 'vec4<f32>'" (hand-written `vec4u` position)                  | open item (D5 item 5)        |

Changed since Table 5 (the cells above keep their values as measured at `a10f6027`; facts read from the merged code and tests of pull request #1960, merge `5fafc1a7`, not measured again). Rows C1 to C5 give no WGSL now.

- C1, C2: both halves report `TS8020`: `"vs" is a vertex entry, so it returns the position: a vec4, which is the position on its own, or a struct with a field typed builtin<"position">. It returns vec4u.` (`vec4i` for C2).
- C3, C4: the same `TS8020` sentence, with `vec4u` or `vec4i`. R1 will give a location-written result its own sentence (D2 item 1).
- C5: both halves report `TS8003`: `Builtin "position" is "vec4"; this declares it "vec4u".`
- The Sort cells of C1, C2 and C5 say "open item (D5 item 5)". Pull request #1960 closed that item for these rows.

Facts about Table 5, as of the measured commit `a10f6027` (the "Changed since Table 5" note above gives the change). The line `typeKey(ret).startsWith('vec4')` matches the type keys of `vec4u` and `vec4i`. The compiler gives them `@builtin(position)`. Tint refuses a position that is not `vec4<f32>`. The written type `builtin<"position", vec4>`, which is WGSL's type, gets a `TS8028` warning. The written type `builtin<"position", vec4u>` gets no diagnostic, although surface §53 says a written type that is not WGSL's keeps `TS8003`.

Today's invariant sentence of `TS8010` (fact, row F3s): `The invariant option belongs on builtin<"position">: it is WGSL's promise that this position is computed the same way in two pipelines, and no other output has that meaning.`

### Facts measured by the drafting session

Date 2026-12-03. Configuration: `origin/main` at `921844d3`, `bothHalves` of `src/testing/both-halves.ts`, Vitest 5.0.5, Bun. Tint was not run for these forms.

- (i) A struct field `p: builtin<"position">` in a fragment result, with or without a `location` field beside it: `compile()` and the language service both report `typeshade TS8025: Builtin "position" is not a valid fragment output; it is a vertex output or fragment input.` The same sentence names `vertex_index` ("it is a vertex input"), `front_facing` ("it is a fragment input") and `global_invocation_id` ("it is a compute input") for a fragment struct field. `Builtin "frag_depth" is not a valid vertex output; it is a fragment output.` is the sentence for a vertex struct field. Measured again at `a10f6027` for `position`: same.
- (ii) A fragment entry whose bare result is a built-in value: `compile()` and the language service report nothing for each of `vertex_index`, `instance_index`, `front_facing`, `sample_index`, `global_invocation_id`, `local_invocation_id`, `local_invocation_index`, `workgroup_id` and `num_workgroups`. The WGSL result is `@location(0)` and the built-in's value type, for example `-> @location(0) u32` and `-> @location(0) vec3<u32>`. For `builtin<"clip_distances", array<f32, 4>>` both halves report nothing, and the WGSL is `-> array<f32, 4>` with no attribute. `builtin<"frag_depth">` and `builtin<"sample_mask">` give `@location(0) f32` and `@location(0) u32` (rows F5 and F6). Measured again at `a10f6027` for `vertex_index` only: same. Changed since: for `frag_depth` and `sample_mask` only, pull request #1949 (merge `5fefeb3e`) gives the built-in attribute. Every other name above is unchanged in the code read at `5fafc1a7`, and R3 is pending.
- (iii) The hover on the entry name. Row V3 (`location<3, vec4>` on a vertex entry): `function vs(): vec4<f32>`, the same text as for a plain `vec4` result. Row F8 (`builtin<"position">` on a fragment entry): `function fs(): vec4<f32>` followed by `returns a render target at @location(0)`. Both measured again at `a10f6027`: same.

### Breaking-change analysis (Rules 13.9, 13.10, OD-6)

Texts read. Rule 13.9: "before `1.0.0` the minor is the breaking position: a breaking change must ship only in a new `0.N.0`". Rule 13.10: "A change that keeps a program compiling and makes it compute something other than what an official release (Rule 13.9) computed for it must ship in two steps". OD-6 (2026-11-09): nothing is released. "A change of meaning or a refusal owes no warning release because of them (Rules 13.9 and 13.10)", where "them" is the bundled builds.

Facts. R1 and R3 stop programs that compile and run today. A `vec4` vertex result written `location<…>` runs as the position. A `builtin<"position">` fragment result runs as a colour. R2 stops programs that compile today and drops only the option.

- Rule 13.10 (inference): it governs a change that keeps a program compiling. R1 to R3 make the program stop compiling, so the text does not apply to them.
- Rule 13.9 (inference): the three refusals are breaking. If an official release exists later, they ship in a `0.N.0`.
- OD-6: no official release exists, so no warning release is owed.
- `CHANGELOG.md`: the implementing pull request records the three refusals, as proposal 0157's implementation did (inference: 0157's record says `CHANGELOG.md` changed).

### Search record: what uses these forms

Date 2026-12-03, commit `e3d3ab72` (contains `origin/main` at `a10f6027`). The searches covered `examples/`, `src/` (tests included), `journeys/`, `docs/`, `AUTHORING.md`, `README.md`, `experiments/` and `perf/`. They skipped `changes/`.

Commands (facts):

1. `grep -rnE '\)\s*:\s*location<' examples src journeys docs AUTHORING.md README.md experiments perf -I`, then a filter that drops lines naming `fs(`, `frag`, `Fs(`, `main(` or `fragment`. Result: none.
2. `grep -rnE 'invariant:\s*true' examples src journeys docs AUTHORING.md README.md experiments perf -I`, then a filter that drops lines naming `position`. Result: five lines, read one by one (below).
3. A Python script (not committed) with regular expressions for a `@vertex` entry with a bare `location<` result, a `@fragment` entry with a bare `builtin<"name">` result, `{ invariant: true }` inside `location<…>`, and `{ invariant … }` inside `builtin<"name", …>` for a name other than `position`. Sanity check: the same script finds 53 `@fragment` entries with a bare `location<` result.

Hits:

- A (vertex entry, bare `location<…>` result): none.
- C (fragment entry, bare `builtin<…>` result other than `frag_depth` or `sample_mask`): none.
- `{ invariant: true }` on `location<…>`: `src/compiler/ts/struct-entry-io-options.test.ts`, line 13. It is a struct field, and the test pins its `TS8010`.
- `{ invariant: true }` on a built-in other than position: `src/language-service/program-refusal-location-struct-cli.test.ts`, lines 116 and 121 (a struct field `front_facing`, pinned `TS8010`), and `src/compiler/ts/io-name-cascades.test.ts`, line 163 (a struct field with the misspelt name `positon`).
- Two more lines name `invariant: true` and are not forms: `examples/gallery/id-pick/id-pick.shade.ts`, line 16, a comment about the position, and `src/compiler/ts/decorated-form.ts`, line 60, the compiler text that builds an option.

Limits. The expressions cover a stage attribute on the same function, with a written result type. They do not cover a type alias used as a result, a result with no written type, or code that a Markdown file splits across fences.

Result (fact): no program in these directories writes R1, R2 or R3 as a bare result. Every hit is a struct field that is refused today. The downstream repositories (`DOWNSTREAM_REPOS` in `scripts/changes.ts`) were not searched.

## Decisions

The owner decided D1 to D4 on 2026-12-03 (Asia/Seoul), in the conversation. D5 holds open items and has no decision. Each item below keeps the text that the owner was shown: its action, reason, risk and whether it can be undone, with the recommendation first. Under each item, a line starts with "Decision" and records the owner's word and the date. The wording of the options is not changed.

**D1. Refuse R1, R2 and R3, each on its own.** The owner can accept any of the three without the others. For each item the other answer is to keep the silent drop of that form.

1. R1: refuse a `location<…>` result of a `@vertex` entry, in both halves. Recommended.
   - Action: the front end reports an error. The documents show the forms that stay valid.
   - Reason: Rule 8.2 and "A written `n` is always the location" (OD-9, second reason; OD-12). Tint refuses the hand-written form (rows V3 to V6).
   - Risk: a program that wrote the form gets an error. the search found none in this repository.
   - Undone: yes. A later proposal can remove the refusal.
   - If not accepted: a vertex result written `location<3, vec4>` stays a position. The tests read one half and pass.
   - Decision (2026-12-03): accepted. The owner's word: "추천대로". Status: pending implementation.
2. R2: refuse `{ invariant: true }` on a bare result that is not a vertex position, in both halves, and add one sentence to Rule 6.6. Recommended.
   - Action: the front end reports an error. Rule 6.6 gains a sentence that says `invariant` is an option of `builtin<"position">` only, with the reason of the `TS8010` sentence. Surface §53 gains a row in "What is refused".
   - Reason: no rule states this today, and OD-12 asks the refusal to cite a rule. Tint refuses the form (rows F3, F7). The struct path refuses it already.
   - Risk: it changes a design rule, so the pull request needs the owner's "merge". `reqs/` items of Rule 6.6 need review after the edit. the search found no program that uses the form on a bare result.
   - Undone: yes, by a later proposal.
   - If not accepted: the option stays dropped on a bare result, and the front matter returns to `rules: []`.
   - Decision (2026-12-03): accepted. The owner's word: "추천대로". Rule 6.6 gains one sentence. Status: pending implementation.
   - The sentence for Rule 6.6 (proposed text). It stands after the sentence of Rule 6.6 that ends "`builtin<"position", { invariant: true }>` (D1.3).":
     > `invariant` is an option of `builtin<"position">` only: it is WGSL's promise that the position is computed the same way in two pipelines, and no other output has that meaning.
   - Source of the sentence. The Action line above gives what it says. Its reason is the reason of today's `TS8010` invariant sentence (row F3s). The revision that records the decisions wrote the words. The owner accepted what the sentence says. The owner was not shown these words one by one.
3. R3: refuse a fragment bare result that is a built-in value that is not a fragment output, in both halves. Recommended.
   - Action: the front end reports an error for each name that WGSL does not give a fragment output. This includes `clip_distances` (fact (ii)).
   - Reason: Rule 6.6: "The builtin name must be one WGSL defines for that stage and direction". Tint refuses `position` (row F8).
   - Risk: a program that wrote the form gets an error. the search found none in this repository.
   - Undone: yes.
   - If not accepted: a fragment result written `builtin<"position">` stays a colour.
   - Decision (2026-12-03): accepted. The owner's word: "추천대로". Status: pending implementation.

**D2. The code and the text of each refusal.**

1. R1 under `TS8020` (`TS_CODES.FUNCTION_SHAPE`). Recommended.
   - Text: `"vs" is a vertex entry, so it returns the position, and a value is the position or a location, never both. The result is written location<3, …>. Return a vec4 for the position, or a struct with a field typed builtin<"position"> and a field typed location<3, vec4>.`
   - The number is the one that was written.
   - Reason: `TS8020` is the code that Rule 8.2 already uses for a vertex result (row V7, row S5). The text follows its sentences.
   - Cost: `docs/language-service-api.md` describes `TS8020` as "a function declaration or parameter shape TypeShade does not support". The row would gain a clause.
   - Risk: the text is part of the contract (Rule 12.5). A later change to a sentence is a change to the surface.
   - Undone: yes before implementation. After it, a text change is a change to the surface.
   - Decision (2026-12-03): R1 under `TS8020` with the text above. The owner's word: "추천대로".
2. R2: `TS8010` (as on the struct path) or `TS8028`. The conflict is stated here. The owner decides. This session gives no recommendation.
   - Texts that conflict. Rule 12.7: "The language service and the compiler must name one vocabulary". Proposal 0157, decision 1: a bare result uses `TS8028`. Rule 12.7 speaks of the compiler and the editor, not of the struct path and the bare path (inference). Reading A: one mistake has one code on both paths (inference). Reading B: the bare path has its own code (the policy of 0157).
   - What the author reads under A: on a struct field and on a bare result, `typeshade TS8010: The invariant option belongs on builtin<"position">: it is WGSL's promise …`.
   - What the author reads under B: on a struct field, the `TS8010` line. On a bare result, `typeshade TS8028` with the same sentence. This was the first draft.
   - Reason of 0157 for `TS8028`: the `TS8010` sentence begins `Struct "O" declares …`, and a bare result has no struct. That reason does not apply here. The invariant sentence does not begin with "Struct". The other reason of 0157 still holds: `return-location.ts` already uses `TS8028` for a bare result, and `docs/language-service-api.md` documents `TS8028` as an attribute where the place does not apply it.
   - Risk: either way the text is part of the contract (Rule 12.5). Under B, one mistake has two codes.
   - Undone: yes before implementation.
   - Decision (2026-12-03): R2 under `TS8010`, with the code and the sentence of the struct path (reading A). The owner's word: "예".
   - How it was decided (record). The orchestrating session first gave no recommendation. The owner asked why there was no right answer ("왜 정답이 없는지"). The orchestrating session then recommended the codes of the struct path, for three reasons. Rule 12.7 is about the compiler and the editor, not about the two paths. Decision 1 of proposal 0157 rests on the `TS8010` sentence that begins `Struct "O" declares`, and that does not hold for the invariant sentence. So 0157 does not bind this case. One mistake gets one code and one sentence, with no new text (OD-3). The owner answered "예".
3. R3: `TS8025` or `TS8028`. The conflict is stated here. The owner decides. This session gives no recommendation.
   - The three codes of one family today. A bare `builtin<"frag_depth">` on a vertex entry is `TS8020` (row V7: `It returns f32.`). A struct field with a built-in of the wrong stage is `TS8025`. R3 as first drafted was `TS8028`.
   - Texts that conflict. Rule 12.7 (quoted in item 2) against the policy of 0157, decision 1.
   - What the author reads under A: on a struct field and on a bare result, `typeshade TS8025: Builtin "position" is not a valid fragment output; it is a vertex output or fragment input.`
   - What the author reads under B: on a struct field, the `TS8025` line. On a bare result, `typeshade TS8028: The result of "fs" is builtin<"position">, which is not a valid fragment output; it is a vertex output or fragment input. Return a colour at a location, builtin<"frag_depth"> or builtin<"sample_mask">.` That advice is true only after pull request #1949 merges. (Reading B was not chosen. Pull request #1949 has merged since.)
   - Reason of 0157 for `TS8028`: the `TS8010` sentence begins `Struct "O" declares …`. That reason does not apply to the `TS8025` text quoted above. It names no struct. The other reason of 0157 (see item 2) still holds for `return-location.ts`. The R3 check would sit in `function-signature.ts` (inference).
   - Fact: `docs/language-service-api.md` documents `TS8025` as "A built-in value … used as the wrong stage's input or output". R3 fits that sentence. Under B, `TS8028`'s row would need a new clause (inference).
   - Undone: yes before implementation.
   - Decision (2026-12-03): R3 under `TS8025`, with the code and the sentence of the struct path (reading A). The owner's word: "예".
   - How it was decided (record). The process is the one of item 2. The reasoning differs in one point: decision 1 of 0157 rests on the `TS8010` sentence that begins `Struct "O" declares`, and that does not hold for the `TS8025` sentence, which names no struct. So 0157 does not bind this case. One mistake gets one code and one sentence, with no new text (OD-3).
4. A result with two mistakes: rows V6 (`location<0, vec4, { invariant: true }>` on a vertex entry) and F8b (`builtin<"position", { invariant: true }>` on a fragment entry). Recommended: one diagnostic each, R1's for V6 and R3's for F8b.
   - Action: the front end reports the first mistake only.
   - Reason: Rule 12.4: "One mistake reads as one diagnostic". The author fixes the location or the built-in first. After the fix, the same option on a struct field gets the `TS8010` of D2 item 2.
   - Cost: the author may need two edits to learn both mistakes.
   - Alternative: two diagnostics on the same result. Risk: two sentences for one written type, and a longer text for the author to read.
   - Undone: yes.
   - Decision (2026-12-03): one diagnostic for a result with two mistakes, as recommended. The owner's word: "추천대로".
5. Not chosen: a new code. Reason: `changes/README.md` counts a code added as a change to what downstream repositories show, and the existing codes name each mistake.

**D3. A question of the owner: `{ interpolate: … }` on a bare fragment result (row F2).**

Facts. Tint accepts `@interpolate` on a fragment output, bare and on a struct field (rows F2, F2s). The attribute changes nothing on the GPU: interpolation happens between a vertex output and a fragment input. The struct-field path emits it today, and the bare path drops it. The text of the rules does not decide. The sentences read are surface §53 ("All three parse and reach the emitted struct"; "`interpolate` belongs on a `location<n, T>` field") and Rule 6.6 (the option is the third argument of `location<n, T, O>`). Neither says what an option with no effect does on an output.

Not an option: refusing `interpolate` on a fragment result, bare or struct field. TypeScript and Tint accept the form, so the refusal would be against OD-12. It would also reverse OD-9, because a compiler can emit the option or leave it out. This session does not offer it.

1. Emit the option on the bare result, as the struct path does. Recommended.
   - Action: `fs(): location<0, vec4, { interpolate: "flat" }>` gives `-> @location(0) @interpolate(flat) vec4<f32>`. This adds no refusal.
   - Reason: a form that TypeScript and WGSL accept is not refused for the compiler's convenience (OD-12). The two paths give one option one treatment (Rule 12.7).
   - Cost: the author may believe that the option does something.
   - Risk: the GLSL output for the option on a fragment output was not read or measured in this draft.
   - Undone: yes.
   - Status of the work: it changes an emit and adds no refusal. `changes/README.md` lists four criteria (rules, exports, visible, names). A diff that edits no rule paragraph, no surface section, no code and no example meets none of them. The change can then go in a small pull request of its own with `Change: none`, as pull request #1949 does. It must not edit surface §53. It was not implemented when the draft was written.
   - Decision (2026-12-03): option 1, emit. The owner's word: "추천대로".
   - Status: done. Pull request #1958 is merged into `main` as `d1289e52`. It emits the `interpolate` option of a bare fragment result. The merged tests of `src/compiler/ts/lower/return-location.test.ts` read both halves with `bothTake` and `bothRefuse`. They show that a bare result now reaches the refusals of the struct path: `TS8028` for a bad `interpolate` type or sampling, and `TS8003` for `"linear"` on an integer location type. The tests also check that the GLSL declares the fragment output with no interpolation qualifier. The GLSL was not measured on a device.
2. Keep the drop.
   - Reason: no emit changes and no pull request is needed. GLSL is not touched.
   - Risk: the bare path and the struct path differ, and an option that the author wrote vanishes with no word. This is the defect that issue #1919 names. OD-12 asks agents to keep such a gap as open work.
   - Undone: yes.

**D4. Row S3: `blend_src` on the fields of a vertex result.**

Fact. A pair of fields with `{ blend_src: 0 }` and `{ blend_src: 1 }` at one location in a vertex result is taken today. The WGSL has `enable dual_source_blending;` and the `@blend_src` attributes on a vertex output. Tint was not measured, because the adapter has no `dual-source-blending` feature. The WGSL specification was not read. The inference that `@blend_src` applies to a fragment output only is unverified.

1. A record of its own, after a measurement on an adapter that has the feature. Recommended.
   - Action: record row S3 as an open item. Find an adapter with `dual-source-blending`. Measure row S3 on Tint. Propose the refusal in a separate record, if Tint refuses.
   - Reason: one record carries one change, and this proposal is about a bare result. Rule 13.3 asks for a measurement on Tint before a design is kept.
   - Risk: the form stays accepted until that record.
   - Undone: yes.
   - Decision (2026-12-03): option 1, a record of its own after a measurement. The owner's word: "추천대로". Status: pending. Row S3 is not measured on Tint.
2. Add it to this proposal as R4.
   - Action: refuse `blend_src` on a field of a vertex result, in both halves.
   - Reason: one proposal then covers every attribute that is dropped or misplaced.
   - Risk: the refusal rests on an unmeasured inference.
   - Undone: yes.

**D5. Rows outside this proposal.** These are open items, not decisions of this proposal.

1. Row P3. A fragment parameter `p: builtin<"position", { invariant: true }>` drops the option. Tint accepts the hand-written form (Table 4). Next action when drafted: issue #1951. Status: done. Pull request #1959 is merged as `fb8c0030`, and issue #1951 is closed.
2. The editor reports an extra `typescript 2559` line beside `TS8010` on the struct path (rows F3s, S4) and beside the bare result `location<n, T, { invariant: true }>` (rows F3, V6). The two halves differ by that line. After R2 the difference stays for the `location` form. Next action: issue #1952, which also covers `{ invariant: false }`. Dated correction, 2026-12-04: the line is gone for `{ invariant: true }`; see Amendment A1.9. Amendment A1 records the owner's reading of `{ invariant: false }`, and pull request #2003 implements it.
3. The bare fragment result `builtin<"clip_distances", array<f32, 4>>` (fact (ii)) emits `-> array<f32, 4>` with no attribute. Tint was not measured on it. R3 covers it, because `clip_distances` is not a fragment output. The owner is shown it with D1 item 3.
4. Dependency. R2 and R3 touch the lines of `function-signature.ts` that pull request #1949 also changes. Status: closed. Pull request #1949 is merged as `5fefeb3e`, so the implementing pull request of this proposal no longer waits for it.
5. The value type of a vertex position (Table 5). `@vertex vs(): vec4u`, `vec4i` and `builtin<"position", vec4u>` give no diagnostic and emit `-> @builtin(position) vec4<u32>` or `vec4<i32>`. Tint refuses that module. The cause is the `startsWith('vec4')` test of `function-signature.ts`. The refusal is about the type of the position, not an attribute that was dropped. R1 covers C3 and C4, because a location is written there. C1, C2 and C5 are not covered. Rule 12.6 asks the front end to check what Tint refuses. Status: done for C1, C2 and C5. Issue #1954 is closed by pull request #1960 (merge `5fafc1a7`). The "Changed since Table 5" note gives the sentences. C3 and C4 get today's `TS8020` sentence until R1 is implemented.

## Owner's decisions

- OD-3 (the language stays small): the proposal adds no name, rule or code. It removes three forms that have no meaning. D1 item 2 adds one sentence to Rule 6.6.
- OD-4 (show the owner what changes): "What changes" gives one example before and after for each of R1, R2 and R3. D3 gives its example.
- OD-6 (nothing is released): the breaking-change analysis rests on it. The refusals owe no warning release.
- OD-9 (a program need not translate one-to-one): the refusals rest on its second reason, that no compilation can give the form its meaning.
- OD-12 (a form TypeScript accepts is not refused for the compiler's convenience): each refusal cites a rule, or D1 item 2 adds the sentence. D3 offers no refusal of the one form that has a meaning in WGSL.
- The proposal reverses no entry of `docs/owner-decisions.md`.

The owner's decisions about this proposal, given in the conversation on 2026-12-03 (Asia/Seoul). Each word is the owner's.

- D1 items 1, 2 and 3: refuse R1, R2 and R3. R2 adds one sentence to Rule 6.6. The owner's word: "추천대로".
- D2 item 1: R1 under `TS8020` with the text given in D2. The owner's word: "추천대로".
- D2 item 2: R2 under `TS8010`, with the code and the sentence of the struct path. The owner's word: "예", after the recommendation recorded in D2 item 2.
- D2 item 3: R3 under `TS8025`, with the code and the sentence of the struct path. The owner's word: "예", after the recommendation recorded in D2 item 3.
- D2 item 4: one diagnostic for a result with two mistakes. The owner's word: "추천대로".
- D3: option 1, emit the `interpolate` option of a bare fragment result. The owner's word: "추천대로". Done by pull request #1958.
- D4: option 1, a record of its own after a measurement. The owner's word: "추천대로".

## Why the compiler cannot do it

Not applicable: the proposal adds no name, rule, diagnostic code or surface form for the author. It adds refusals under existing codes, and D1 item 2 adds one sentence to Rule 6.6.

The question for each refusal is whether the compiler can give the written form a meaning by rewriting it. Below is the strongest case for a rewrite, and why it fails.

- R1. The compiler could keep reading the `vec4` as the position, which is what it does today. The case fails, because the written `location<3, …>` then says something the program does not do. Rule 8.2's rationale: "nothing can invent a position". The compiler cannot make a position from a value that the author placed at a location. Row V8 shows WGSL gives a value one entry-point attribute.
- R2. The compiler could drop the option on a non-position result, because it changes nothing on the GPU. The case fails (inference): the author wrote a promise of WGSL's that this output cannot make. The struct path already refuses the same text. Two paths with two answers differ, which is what Rule 12.7 is about. Dropping the option is the defect, not a rewrite.
- R3. The compiler could read a built-in value as a colour, which is what it does today. The case fails (inference). `position` is the output of the vertex stage. A fragment colour is a different value, so the program would return a colour where the author wrote a position. The compiler cannot decide which value the author meant.

## What it touches

- `rules`: `6.6`. Facts about the criterion. `scripts/changes.ts` counts a rule as touched when a line inside its paragraph changes (`changedRules` of `scripts/doc-impact.ts`). The "Enforced by" bullets are inside the paragraph. So:
  - Today's texts of Rule 6.6 and Rule 8.2 stay true under R1 and R3. The refusals need no new sentence there. The implementing pull request touches Rule 6.6 or Rule 8.2 only if it edits one of their lines, an "Enforced by" bullet included.
  - `reqs/README.md` accepts a test file as the verification of a rule when it is named in "Enforced by" or carries a `Verifies: Rule N.M` tag. New tests with the tag therefore need no edit to the rule.
  - R2 (D1 item 2, accepted) adds one sentence to Rule 6.6. That touches the rule, so the front matter declares `6.6`. D1 item 2 gives the sentence.
  - The paragraph after Rule 8.19 (`docs/language-design.md`, line 1042) lists "a location with an option" as a written result. That stays true for a fragment entry. Whether it needs one sentence "a fragment result" is open. It is the owner's choice, and it would add `8.19` to `rules`.
- `surface` 3: the sentences of "What an entry may return" (lines 560 to 565 and 585 to 592 at `a10f6027`) say which results the author writes. A sentence states that a vertex result is the position or a struct, and that a location on a bare vertex result is refused. The table of where a value stands gets a row for a bare vertex result.
- `surface` 53: three rows in "What is refused" (line 7470), one for each accepted form of R1, R2 and R3, each with its text.
- `codes`: none. D2 (decided) uses `TS8020` for R1, `TS8010` for R2 and `TS8025` for R3.
- `docs/language-service-api.md` (not a proposal criterion): the code table gives the meaning of `TS8020`, `TS8025` and `TS8028` (lines 1023, 1028, 1033). The meaning of the code that the owner chose for each refusal (`TS8020`, `TS8010`, `TS8025`) may need one clause. The hover of the entry name does not change, because a refused entry shows no result of that kind.
- `exports`, `exports-removed`, `examples`, `names`: none.
- `CHANGELOG.md`: one entry for the refusals.
- What `bun run docs:impact` lists for a change to `function-signature.ts` and `return-location.ts` (fact, a scratch edit of both files at `e3d3ab72`, reverted): one review item, for `function-signature.ts`. It names `docs/debugging.md` line 586, `docs/language-service-api.md` line 584, `docs/project-structure.md` line 65 and `src/AGENTS.md` line 65. It lists nothing for `return-location.ts`. A scratch edit does not touch the surface or the rules, so it does not show what the real diff adds.
- Implementation, in a later pull request with `Change: 0167` after acceptance:
  - `function-signature.ts` refuses a `location<…>` result of a vertex entry. It checks the built-in name of a fragment bare result with the stage table that struct fields use (`checkBuiltinStage` in `src/compiler/ts/builtin-check.ts`, inference: not read in full).
  - `return-location.ts` and the vertex result path refuse `invariant` on a result that is not a position.
  - A test with `bothRefuse` for each accepted form of R1 to R3, and `bothTake` for the valid neighbours of Tables 1 and 2.
  - Tint measurement for R1 to R3 is recorded in Tables 1 and 2 (Rule 13.3). Rows V5, V6, F8b and C4 and the `blend_src` forms remain not measured.

### Draft impact estimate

Known: the refusals are front-end changes in two files, with tests, two sections of the surface document and, with D1 item 2, one sentence of Rule 6.6. The editor takes the refusals from the compiler diagnostics (Rule 12.7). The editor's extra `typescript 2559` line stays until issue #1952 is closed.

Unknown: the programs in the downstream repositories that write R1, R2 or R3. Cost and duration are not estimated.

Decisions: the owner decided D1 to D4 on 2026-12-03 (see "Decisions"). D5 holds open items with their next actions. Pending: the implementation, and the Tint measurement of row S3.

### Independent review record

Reviewer: an AI agent (Claude, a reviewer that did not write this proposal). Date: 2026-12-03. Revision reviewed: commit `884a24cb`. The reviewer verified the cause in `function-signature.ts`, the TypeScript codes and, by `compile()`, rows V3, F3, F7, F8 and F2. It did not check Tint or the language service. Verdict: not ready for the owner.

Findings, and the answer to each:

1. Blocking. D3 option 2 (refuse `interpolate` on a fragment result) reverses OD-12 and OD-9, because Tint and TypeScript accept the form. Answer: fixed. The option is removed from D3. One sentence names it as not an option and gives the reason.
2. Blocking (OD-4). R2 and R3 had no example before and after. Answer: fixed. "What changes" gives one example for each, in the shape of R1's.
3. Blocking. The conflict about R3's code (Rule 12.7 against the policy of 0157, decision 1) was not stated, and the draft took a side. Answer: fixed. D2 items 2 and 3 state the conflict, show what the author reads under each side and give no recommendation. They show the three codes of one family and say that the reason of 0157 for `TS8028` does not apply to the `TS8025` text. D2 item 2 does the same for R2. R1 keeps `TS8020` with its reason.
4. Should fix. No breaking-change analysis, and no search for programs that use the forms. Answer: fixed. See "Breaking-change analysis" and "Search record". The search found none in this repository. The downstream repositories were not searched.
5. Should fix. Quote the sentences that the proposal rests on, and label inferences. Answer: fixed. "The text that each refusal rests on" quotes Rules 6.6 and 8.2 and surface §3 and §53 and labels each inference. The review also showed that the draft's sentence "nothing can invent a position" is the rationale line of Rule 8.2, so it is quoted as that. A second fact came out: no rule sentence says that `invariant` belongs to a position only. D1 item 2 now adds one.
6. Should fix. `rules: []` and what counts as touching a rule. Answer: fixed in part. "What it touches" states the criterion precisely. The front matter changes to `rules: ['6.6']` because of D1 item 2. Whether the implementation edits an "Enforced by" line is not decided by the texts, and it is an open point there. `docs/language-service-api.md` is named.
7. Should fix. D1 offered one choice for three forms. Answer: fixed. D1 has three items, each with action, reason, risk and undo.
8. Notes. (a) V6 and (b) F8b fall under two refusals. Answer: fixed. D2 item 4 states the choice and its reason. (c) `startsWith('vec4')` matches other `vec4` types. Answer: measured, and recorded in Table 5. R1 covers C3 and C4. C1, C2 and C5 are an open item (D5 item 5).
9. Notes. (a) Whether D3 option 1 can go in a pull request of its own. (b) The reason and risk of "keep the drop". (c) D4 needs an action line. (d) Tables 1 and 2 need a new measurement, with the commit of each column. Answer: fixed. D3 gives the status of the work and the reason and risk of option 2. D4 has an action line in each item. The document control gives the commit of each column.

Document audit of the decision record (2026-12-03). A reviewer that did not write the record read the text at `dc5cc058`. Its verdict was ready to merge, with no blocking finding and six items to fix: the `downstream` amendment, the count of surface rows, the Sort cells of F2, C1, C2 and C5, the code in the "After" of R2 and the note on reading B, the Rule 6.6 words, and the length of the merge hash. Disposition: fixed in the revision after `dc5cc058`.

Open items found by the review: the Tint rows F8b, V5, V6 and C4 are not measured, and the downstream repositories were not searched. The review left open: Tint (not run by the reviewer), the language service, and the WGSL specification (not read).

### Approval and plan record

- **Decision.** The owner decided D1 to D4 on 2026-12-03 (Asia/Seoul), in the conversation, in the words recorded under "Decisions" and "Owner's decisions". The orchestrating session of issue #1919 relayed the words to this author. This author did not read the owner's own messages.
- **Independent review.** The "Independent review record" gives the findings and the answers. The review ran on commit `884a24cb`.
- **Pull request.** Pull request #1945. The owner approved the merge of the proposal on 2026-12-03 with the words "머지까지 승인". The approval covers the proposal text, not its implementation. The merge is not done at this revision. This record names no merge commit.
- **Approved scope.** The front matter of this record, with the decisions above. The approved revision is the one that is merged with `status: accepted`. This record does not name its commit.
- **Responsibilities and milestones.** Unassigned. No schedule is agreed. No estimate of time or cost is established.
- **Pending.** The implementation of R1, R2 and R3, with the sentence of Rule 6.6 (D1 item 2). The owner was not shown the words of that sentence one by one before the decision. The orchestrating session showed the sentence to the owner on 2026-12-03, after the revision that wrote it. The owner has not yet answered on the words. The Tint measurement of row S3 (D4).
- **Validation required.** The list in the Configuration and validation record below.

### Configuration and validation record

**Delivered configuration (2026-12-03).** The compiler repository's work of this proposal is complete on `main` at `ff569e7b`, the merge of pull request #1972 (head `56c16be5`). The owner approved the merge on 2026-12-03 with the word "승인". The four required checks were green on that head. Before the merge, `origin/main` `84170545` merged with the head passed the policy tests, `bunx tsc --noEmit -p tsconfig.json`, the changed test files (10 files, 342 tests), `bun scripts/bundle-boundary.ts` and `python3 scripts/doorstop-check.py -C -e -F`. The body of pull request #1972 holds the functional and the document validation that ran, the Tint measurement and the downstream search (no program writes R1, R2 or R3, and `downstream` stays empty). Not measured on Tint: `clip_distances` as a fragment result, and row S3 (D4). Deviations, each shown to the owner before the merge and delivered as built: (1) row V7, `location<0, vec2>` on a vertex result, gets R1's sentence; (2) R2's `TS8010` is reported for a fragment entry only, and a vertex result with two mistakes keeps its one `TS8020` line; (3) Rule 8.2 is not edited, and the test carries `Verifies: Rule 8.2`; (4) `src/compiler/ts/stage3.test.ts` changed the result type of the source of one test, and the second diagnostic after a refused stage attribute is open, outside this proposal. Issue #1919 is closed. Issues #1952, #1955 and #1956 stay open. Amendment A1 (below) records the open `{ invariant: false }` rows of issue #1952: the owner decided on 2026-12-03 that `false` reads as no option, and pull request #2003 (a draft) implements it.

The list below is the evidence that the delivery required.

Functional validation:

1. `bothRefuse` of `src/testing/both-halves.ts` for each accepted form of R1, R2 and R3, with the code and the text in both halves (Rule 12.5).
2. `bothTake` for the valid neighbours: F1, F9, V1, S1.
3. A measurement of each refused form on Tint (Rule 13.3), with the browser, adapter and commit.
4. The type check, the lint, the format check and the tests that `AGENTS.md#tests` lists for the change.

Document validation:

1. `bun run docs:impact`, with every _must fix_ item fixed and every _review_ item read.
2. `bun run docs:refs`.
3. `bun run reqs:sync` and `python scripts/doorstop-check.py -C`, if a `Verifies: Rule N.M` tag or a design-rule document changes. D1 item 2 changes Rule 6.6.
4. `bunx vitest run scripts/changes.test.ts`.

Each record will give the command, the date, the commit, the tool versions and the result.

#### Closing note of Amendment A1 (2026-12-07)

**Delivered configuration.** Pull request #2003 (head `06aeb153`) implemented A1.3 and A1.6. Pull request #2018 carried its commits and merged as `18e60c4b` on 2026-12-07. GitHub marks #2003 as merged at 2026-12-07T07:14:41Z, two seconds after #2018. #2003 has no merge commit of its own on `main`. Its head `06aeb153` is an ancestor of `main`. The `merge_commit_sha` that GitHub reports for #2003 (`50cc1474`) is the merge of `origin/main` into the branch of #2018.

- `src/compiler/ts/attribute-types.ts` makes the `invariant` decorator for `{ invariant: true }` only. Before, any `invariant` member made one.
- `src/language-service/ambient/attributes.ts`: `builtin<N, T, O>` and `location<I, T, O>` accept `{ invariant?: boolean }`.
- Rule 6.6 has the sentence of A1.3. The new test `src/compiler/ts/lower/function-signature/invariant-false.test.ts` (13 tests, `bothTake` and `bothRefuse`) carries `Verifies: Rule 6.6`.

**Deviations.** None, as the body of #2003 records. Open item 1 of A1.7 (a non-literal `{ invariant: boolean }`) is closed by A2: both halves refuse it with `TS8028` (see the closing note of A2).

**Checks reported in the body of #2003** (head `06aeb153` merged with `origin/main` `3f3e3afe` or later, 2026-12-04; this session did not run them again):

- `bun run build`, `bunx tsc --noEmit -p tsconfig.json`, `bun run lint` and `bun run format:check`: exit 0.
- `bunx vitest run src/compiler/ src/language-service/ src/testing/` and five policy tests: 594 files, 11373 tests, exit 0.
- `bunx vitest run src/commit-policy.test.ts src/escape-hatch-policy.test.ts scripts/`: exit 1. Nine tests of `scripts/affected-tests.test.ts` and `scripts/doc-test-selection.test.ts` failed. The body reports that the same nine fail on a clean `origin/main` worktree.
- `bun scripts/bundle-boundary.ts`, `bun run docs:impact`, `bun run docs:refs` and `bun scripts/changes.ts --base origin/main`: exit 0.
- `bun run reqs:sync` regenerated `reqs/rules/RULE-0606.md`. `python3 scripts/doorstop-check.py -C -e -F` failed on `RULE-0606` (unreviewed) and on the suspect links `SURF-003`, `SURF-007` and `SURF-053`. On 2026-12-07 the orchestrating session ran `doorstop review RULE-0606` and `doorstop clear` for the three links, with the owner's approval of the same day (commit `eb3bddc45` of #2018). Its report: `python scripts/doorstop-check.py -C` gives 0 errors and 0 warnings.
- Not run: Tint, ANGLE, devices, the user-journey job, the downstream search.
- Required checks: the check runs of GitHub for #2018's head `eb3bddc4` (which carries #2003) show `typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)` and `user journeys (packed tarball, WebGPU)` as success. This session read them on 2026-12-07. Earlier runs of the same head show skipped.

#### Closing note of Amendment A2 (2026-12-07)

**Delivered configuration.** Pull request #2018 (head `eb3bddc45`) merged as `18e60c4b` on 2026-12-07. The branch held the commits of #2003 and `origin/main` `572d0807`, and it merged `origin/main` `919b1c13` before the merge.

- `src/compiler/ts/option-value.ts`: `optionValueOf` reads a type node through the aliases of `aliasTargetsOf` as `true`, `false`, `boolean`, `unreadable` or `unsupported`.
- `src/compiler/ts/invariant-value.ts`: `isInvariantTrue` and `refuseInvariantValue`, the one `TS8028` of A2.4. `refuseInvariantValue` runs in the six places.
- `aliasTargetsOf` moved to `src/compiler/ts/type-map/alias-targets.ts`, to avoid an import cycle.
- Rule 6.6 has the three sentences of A2.5. Surface §53 has one sentence and three rows. `docs/language-service-api.md`, `docs/gap-register.md` (G-48, A-11), `src/AGENTS.md` and `CHANGELOG.md` follow.
- `invariant-boolean.test.ts` lives in `src/compiler/ts/lower/function-signature/`.

**Deviations of #2018, each with its disposition.**

1. Base on #2003, not on `origin/main`. Closed by the merge.
2. `invariant-boolean.test.ts` is in `function-signature/`, the path that A2.5 names. Closed: it drives six places across several files.
3. `hasInvariantDecorator` and `literalOf` are unchanged. Closed.
4. `aliasTargetsOf` moved to its own file, and `scripts/file-size-baseline.json` is lowered for `type-map.ts`. Closed.
5. `src/testing/both-halves.ts` passes `readDocument` to the language service too. Closed.
6. The gap register gets A-11 (`boolean` refused by Rule 6.6) as well as G-48. Closed: the orchestrating session keeps both rows (OD-13, OD-14).
7. The `string` and cycle tests use `bothHalves`, since TypeScript adds its own line in the editor. Closed.
8. The closing note of A2 waits for #2003 and #2018. Closed by this note.
9. `doorstop review RULE-0606` and `doorstop clear` for `SURF-003`, `SURF-007`, `SURF-053`. Closed: see the closing note of A1.
10. A generic alias as the value, `{ invariant: G<true> }`. Reading 1 stands: one `TS8028` (text T2: `invariant is written "G<true>", which the compiler does not read as true or false. …`) in both halves. A2.3 item 4 and finding F4 say "already refused, unchanged (`TS8010`)". The delivered behaviour differs from that sentence. OD-13 says a form that is not read is refused with a sentence and not dropped, and the orchestrating session decided reading 1 (OD-14). Disposition: closed, made part of the approved text by this note. Measured on `origin/main` `c0f2e472` on 2026-12-07 with `bothHalves` (a scratch probe, not committed): one `TS8028` in each half.
11. Qualified names. An enum member gives no diagnostic from `compile()` and the editor keeps its `typescript 2741`. A namespace member gives the one `TS8014` of `main`. Closed in `165b862b`.
12. A quoted key, `{ "invariant": true }`, is the same member as the identifier, in the six places and in both halves. Closed for `invariant` in `165b862b`. For `interpolate` and `blend_src` it is closed by #2056 (issue #2024, closed).

**Found and left by #2018, with the state measured on `origin/main` `c0f2e472` on 2026-12-07** (a scratch probe with `bothHalves`, not committed):

- (a) A place outside the six: a helper function result, a local, an accessor and an alias of an attribute type, with `{ invariant: boolean }`. Open. A helper result `function h(): builtin<"position", { invariant: boolean }>` still gives no diagnostic in either half. No issue is open for it. Next action: the orchestrating session opens an issue.
- (b) A duplicate member, `{ invariant: true, invariant: boolean }` and `{ invariant: boolean, invariant: true }`. Closed for the options places by pull requests #2062 and #2064: one `TS8028` ("gives invariant twice, and one option has one member") in both halves. The editor also keeps `typescript 2300` and `2717`. Measured with a vertex position result as the place.
- (c) Two diagnostics for one mistake. Open. `{ invariant: { a: true } }` gives `TS8028` and `TS8002` in both halves. No issue is open for it. Next action: the orchestrating session opens an issue. The default import form (`TS8072` then T2) and the indexed access were not measured again.

**Checks reported in the body of #2018.**

- At `165b862b` (2026-12-04, Bun, Vitest 5.0.5): `tsc --noEmit` for both configurations, `eslint` and `format:check` passed. `bunx vitest run src/compiler src/language-service src/testing src/gap-register-ratchet.test.ts`: 594 files, 11518 tests passed. Seven policy files passed. `bunx vitest run scripts`: three files failed (`affected-tests`, `doc-test-selection`, `publish-manifest`), none reads this change.
- At `3c26a1a2c` (2026-12-07): both `tsc` configurations, lint and `format:check` clean. `docs:refs`: 0 dead. `bun scripts/changes.ts` and `bun scripts/bundle-boundary.ts`: exit 0, no cell changed. `src/compiler`, `src/language-service` and `examples`: 12945 passed, 1 failed (`examples/mnist-training.test.ts`, which the body reports as failing on `main` in the container). The three container-only policy files failed as on `main`.
- A review of `1ad5a753` found no blocking defect. 235 `*.shade.ts` files compile to identical output before and after.
- Not run locally: `gate:compile`, the journeys, Tint, ANGLE, devices, hover and completion.
- Required checks on head `eb3bddc4`: see the closing note of A1. All four are success.

#### Closing note of Amendment A3 (2026-12-07)

**Delivered configuration.** Pull request #2056 (head `f3e87314`) merged as `fa61e241` on 2026-12-07. It merged `origin/main` `bd1d940e` before the merge.

- `src/compiler/ts/option-value.ts`: the reader of A2 rests on a shared `leavesOf`. `optionLiteralOf` returns a literal, a pair, a union, another type, not supported yet, or foreign. There is no second reader.
- `attribute-types.ts` builds the decorators from that reading and accepts a quoted member name for all three options (issue #2024).
- `option-values.ts` (`refuseOptionValues`) and `option-value-texts.ts` hold the `TS8028` texts TI3, TB1, TB2 and TB3, word for word.
- `structs/entry-io.ts`: a refused `blend_src` value hides the slot sentences of its struct.
- Rule 6.6, surface §53 (one sentence, two rows), `docs/language-service-api.md`, `CHANGELOG.md`, `src/AGENTS.md`, `docs/gap-register.md` (G-49 to G-56, A-12, A-13) and `reqs/rules/RULE-0606.md` follow.
- The tests are `option-value-alias.test.ts` and `option-value-refusals.test.ts`, with the sources in `src/testing/option-value-fixtures.ts`.

**Deviations of #2056, each with its disposition.**

1. Row B3 (an indexed access as the value of `blend_src`). The After cell of A3 said "unchanged until the proposal of issue #2015, then text TB3". A3.3 item 6 says refuse it as not supported yet. Delivered at `fa61e241`: text TB3 beside the `TS8002` of #2015, with the slot sentence hidden. Disposition: made part of the approved text by this note. The After cell of row B3 reads: one `TS8028` with text TB3, and the slot sentence is hidden. Measured on `origin/main` `c0f2e472` on 2026-12-07 with `bothHalves` (a scratch probe, not committed): `type K = { v: 0 }`, `type Z = K["v"]`, `{ blend_src: Z }` gives the one `TS8028` of text TB3 in both halves, and no `TS8002`. Issue #2015 closed with pull request #2062 (proposal 0171).
2. Test 4 asks `bothRefuse` for an alias of `"bogus"`, but the editor adds `typescript 2344`. The `bothSay` helper pins the typeshade lines in both halves and the TypeScript code, for `number`, `-1`, a cycle and `string` too. Closed (A3 open item 2).
3. Tests 1 and 2 ask for GLSL ES 3.00 bytes. GLSL has no `linear` (`TS8015`) and no dual-source blending. The emit tests use `perspective`, and the `linear` and `blend_src` pairs compare WGSL only. Closed: a limit of the target.
4. `blend_src: -1` (a prefix-unary literal) was dropped with no word on `main`. It now gets text TB2. A union of equal literals (`"flat" | "flat"`) is that literal. Disposition: made part of the approved text by this note (OD-13). Measured on `origin/main` `c0f2e472` on 2026-12-07: `{ blend_src: -1 }` gives one `TS8028` (`blend_src is written "-1", which the compiler does not read as 0 or 1. It reads the literal 0 or 1, or an alias of one: write { blend_src: 0 } or { blend_src: 1 }.`) in `compile()`. The editor gives that line and `typescript 2344`.
5. The tests live in two files, because of the 400-line limit. The "Enforced by" bullet of Rule 6.6 names both. Closed.
6. A namespace member of `blend_src` (`N.Z`) is unchanged: `TS8014` and the `TS8010` slot sentence. Disposition: open. Issue #2061 (open) holds the second diagnostic (Rule 12.4).
7. A3 test 10, a Tint run with a measured table, is not delivered. The container has no browser. The `compile gate (Tint + WebGL2)` check compiles the examples and does not measure the refusals. Disposition: open. Next action: a Tint measurement of the refusals of A3 on a host that has a browser.

**Changes found by the independent review of `fe79b990b`, outside the tables of A3** (about 450 probe programs, both halves, head against `main`; nothing blocked the merge). Each rests on OD-13:

- `blend_src: [0, 1]` compiled and emitted `@blend_src(0)`. It is now refused with TB2.
- `interpolate: ["linear", "centroid"?]` and `["linear", ...string[]]` dropped the sampling. They are now refused with S28.
- `{ "interpolate": "flat" }` on `builtin<"position">` is now refused with `TS8010` (A3.3 item 7).

**Open items after delivery, with issue numbers.**

- Issue #2061 (closed by #2097, see its deviations above): `blend_src: N.Z` gave two diagnostics. An intersection (`A & 0`, `"flat" & string`) and a generic alias (`Id<0>`) as an option value get TB2 or S28, where TB3 or TI3 says "not supported yet". `interpolate: ["linear", "centroid"?]`, `["linear", ...string[]]` and a pair whose sampling is a union get S28, which does not say why. The `typeof` refusal is tested in one place of three.
- Issue #2060 (closed by pull requests #2062 and #2064): a method, a computed key and a duplicate member of an option were dropped with no word.
- Issue #2066 (open): an option on a bare `builtin<…>` result other than `position` is dropped with no diagnostic, and the three-argument form reads as several diagnostics in the editor.
- Row I20 (`interpolate` on `builtin<"position">`, A3 open item 4): issues #2022 and #2059 are open. Pull request #2065 (open, not merged) refuses `interpolate` and `blend_src` on `builtin<"position">`. `blend_src` on `builtin<"position">` emits `@blend_src(0) @builtin(position)`, as the literal `0` did on `main`.
- A3 open items 1, 5 and 8 (an imported alias, hover and completion, Tint, ANGLE and devices) were not reported as run in #2056. Disposition: open, as deviation 7.
- The downstream search for a `location<…>` vertex result, an `invariant` option on a bare result or a built-in input as a fragment result (see "What it owes downstream") was not reported as run. Disposition: open.

**Deviations of pull request #2097 (issue #2061), each with its disposition** (2026-12-07). The orchestrating session chose the words of the diagnostics under OD-14, change 3. No approved table cell above is edited. Each item below replaces the cell that it names, for the delivered configuration.

1. Row I18, `N.F` (a namespace member of `interpolate`): the cell says "unchanged, `TS8014` and S28". #2097 removes S28 and leaves the `TS8014` alone, when the file declares that type in a namespace, in the type place and in the sampling place of a pair. Disposition: made part of the approved text by this note. It rests on Rule 12.4 and on the A3 note that calls S28 there a second diagnostic for one mistake. A qualified name that no namespace of the file declares (`Q.Z`, `globalThis.X`, `N.Z` where `N` has no `Z`, a namespace of an imported file) keeps S28, as on `main`.
2. Row I18, `Id<"flat">` (a generic alias): the cell says "unchanged" (S28). #2097 gives TI3. Disposition: made part of the approved text by this note. It rests on OD-13 (one meaning, not read yet) and on OD-14, change 3. The same holds for `blend_src: Id<0>` (TB3 instead of TB2), for an intersection (`A & 0`, `"flat" & string`), and for an optional or a rest element of an `interpolate` pair (`["linear", "centroid"?]`, `["linear", ...string[]]`), which the note above lists as refused with S28 and which now get TI3. A generic alias that a linked library declares is read as one of the same file.
3. Deviation 6 of #2056 (`blend_src: N.Z`, `TS8014` and the `TS8010` slot sentence): closed by #2097. The slot sentence is hidden when the file declares the type.
4. A pair with named elements, `[type: "linear", sampling?: "centroid"]`, compiled on `main` and emitted `@interpolate(linear, centroid)`, while the editor gave `typescript 2344`. #2097 refuses it with TI3 in both halves. Disposition: made part of the approved text by this note (OD-13, Rule 12.7).
5. The sentence of A3.3, "Already refused, unchanged: a generic alias (`TS8010`)", is not what was measured for an option value. `TS8010` is the sentence for a generic alias of a whole struct or options type. On `main`, `blend_src: Id<0>` gave TB2 and `interpolate: Id<"flat">` gave S28. After #2097 they give TB3 and TI3.
6. A union in the sampling place of a pair (`["linear", S]` with `S = "centroid" | "sample"`) keeps S28 (Q-A). A test pins it.
7. Found and left: `interpolate: N.Z | "flat"` (a namespace member inside a union) still gives `TS8014` and S28. A single field `blend_src: Q.Z`, where `Q` is no namespace of the file, compiles on `main` and on #2097 with `blend_src` dropped with no word (OD-13). Refusing it with TB2 would also change the pair of the same form from the slot sentence to TB2, which #2097 does not do.

**Deviations of pull request #2102 (issue #2098), each with its disposition** (2026-12-07). The orchestrating session chose the reading under OD-13 and OD-14, changes 2 and 3. No approved table cell above is edited. Each item below replaces the cell that it names, for the delivered configuration.

1. Deviation 7 of #2097, a single field `blend_src: Q.Z` that dropped the option with no word: closed. A qualified name that the compiler does not read as a value (`Q.Z`, `N.Z` where `N` declares no `Z`, `globalThis.X`, and a class of a namespace, `N.B`, which resolves but is no readable value and compiled on `main` with the option dropped) is now refused with text TB2 in both halves, in one field, in a bare fragment result and in a pair. In a pair TB2 replaces the `TS8010` slot sentence, which is hidden as it is for every refused `blend_src` value (Rule 12.4). No new sentence is written: TB2 says the compiler does not read the value as 0 or 1, and that is true of the form. Disposition: made part of the approved text by this note (OD-13).
2. The same hole for `invariant`: `builtin<"position", { invariant: Q.Z }>` compiled with the promise dropped. It now gets the sentence of an unreadable `invariant` value (`invariant is written "Q.Z", which the compiler does not read as true or false. …`) in both halves, at the vertex result, the struct field, the fragment parameter and a `location<…>`. Disposition: made part of the approved text by this note (OD-13).
3. Deviation 7 of #2097, `interpolate: N.Z | "flat"`: closed. A namespace member anywhere in a union of `interpolate`, of `blend_src` or of `invariant` now gives the `TS8014` of the namespace alone, as the member alone does. The same holds for an element of a pair (`["linear", N.Z | "centroid"]`). Disposition: made part of the approved text by this note (Rule 12.4).
4. `interpolate: [N.Z, string]`: the sentence for `string` is back (S28 beside the `TS8014`), as on `main` before #2097. The decorator of the pair is kept when an element that is no namespace member has no literal. Disposition: made part of the approved text by this note (one sentence for each mistake).
5. Measured and unchanged: `interpolate: Q.Z`, `Q.Z | "flat"`, `[Q.Z, string]` and `["linear", Q.Z]` give one S28 at every place. A test pins them.
6. Found and left: `invariant: E.A` (an enum member) still compiles with the option dropped with no word, in a position place. A2.3 of this proposal says the form is no gap because TypeScript refuses it. Measured on 2026-12-07: the editor gives no `typescript` line for it at a `builtin<"position", …>`, and `typescript 2344` at a `location<…>`. Disposition: open. Next action: the owner decides whether an enum member of `invariant` is refused (OD-13).
7. Found and left: for a namespace of an imported file, `compile()` adds the `TS8014` of that namespace beside the sentence of the option, and the editor does not. The test of #2097 pins it for `interpolate`, and now for `blend_src` (TB2) and `invariant`. On `main` a single field `blend_src: M.B` or `invariant: M.T` gave the `TS8014` of the library alone in `compile()` and nothing in the editor. Now the editor marks the author's line (TB2 or the `invariant` sentence) and `compile()` gives two diagnostics. The words of TB2 are not exact for a name that resolves. A pair `blend_src: M.B` with `blend_src: 1` changed from the slot sentence to TB2 (a changed cell, the row of the pair). Disposition: open.
8. A type in a nested or a dotted namespace (`N.I.B`) and a type in a `declare global` block (`G.B`) is read as a namespace member: the `TS8014` of the namespace alone, for `blend_src`, `invariant` and `interpolate`, as for `N.Z`. A first version of this pull request gave a second sentence there (a regression of Rule 12.4 against `main` for `blend_src` and `invariant`). The path is followed through every namespace declaration of the written file, and a `declare global` block counts because its own `TS8014` comes. On `main` `interpolate: N.I.Z` gave `TS8014` and S28; it now gives the `TS8014` alone. Disposition: made part of the approved text by this note (Rule 12.4).
9. The rule "a namespace member anywhere in a union gives the `TS8014` alone" hides a second mistake of the same union: `interpolate: N.Z | Q.Z`, `N.Z | string`, `N.Z | 7`; `blend_src: N.B | Q.Z`, `N.B | 2`; `invariant: N.T | Q.Z`, `N.T | 5`. `main` gave the `TS8014` and the second sentence. The pair `[N.Z, Q.Z]` keeps both. The program stays refused. Disposition: open. Next action: the second sentence comes after the first fix.
10. A bare fragment result with `blend_src: N.B | 0`, `N.B | 2` or `N.B | Q.Z` gives the `TS8014` and the bare-result sentence. `main` gave the `TS8014` and TB2. Disposition: open (a separate mistake: the bare result writes one source).
11. Found and left: `class P { a: location<0,vec4,{blend_src:0}>; b: location<0,vec4,{blend_src:1}>; c: location<1,vec4,{blend_src:0}>; }` compiles with no diagnostic on `main` and on this head. Whether WGSL and Tint accept a lone `blend_src` at location 1 was not run. Disposition: open.
12. Found by the second review at head `2e79ed526`, and left: a second sentence stands beside a `TS8014` that `main` gave alone, in two forms that the path walk does not follow. An import alias (`import X = N.I;` with `blend_src: X.B` or `invariant: X.T`) gets TB2 or the `invariant` sentence beside the two `TS8014` lines of `main`. `globalThis.N.B`, where the file declares `N`, gets TB2 beside the `TS8014` of the namespace, and `declare module "x" { namespace N { … } }` with `N.B` does the same. TypeScript refuses the last two itself (`2694`, `2503`). Each program was refused on `main` and stays refused. Disposition: open (Rule 12.4, one more line for a program that is already refused).

**Deviations of pull request #2106, each with its disposition** (2026-12-08). The orchestrating session chose the reading under OD-13 and OD-14, change 2. No approved table cell above is edited. Each item below replaces the cell that it names, for the delivered configuration.

1. A2.3 says that TypeScript does not take an enum member as a boolean, so `invariant: E.A` is no gap. The premise was measured false on `origin/main` `4f65df4a8` on 2026-12-08 with `bothHalves`. At a `builtin<"position", …>` place (a vertex result, a struct field, a fragment parameter) the editor gave no `typescript` line for `enum E { A, B }` with `{ invariant: E.A }`, for a `const enum`, for `E.A = 1` and for `type T = E.A`. `compile()` gave nothing either, and the WGSL had no `@invariant`. Disposition: closed, made part of the approved text by this note (OD-13).
2. Delivered behaviour: an enum member as the value of `invariant`, written or through an alias, gets the sentence of an unreadable `invariant` value (`invariant is written "E.A", which the compiler does not read as true or false. …`, `TS8028`) in both halves, at the three position places. `E.A | true` was refused on `main` and stays refused with the same sentence. A string enum keeps the `TS8003` of its members beside the sentence, as `interpolate: E.F` does (a declaration mistake and a use mistake are two mistakes). `true`, `false`, their aliases and `boolean` behave as on `main`. Disposition: made part of the approved text by this note.
3. Item 6 of the deviations of #2102 (`invariant: E.A` compiled with the option dropped): closed by item 2 above.
4. Newly refused forms beyond item 2, measured silent on `origin/main` and refused on this head, in both halves unless the item says otherwise: an enum member at a `location<…>` result, parameter and field (item 5); an enum declared `export enum`, an enum with a computed member (`A = 1 + 1`), and an alias or import of such a member; a mixed enum (`TS8003` for its string member, then `TS8028` for `E.A`). Disposition: made part of the approved text by this note (OD-13).
5. At a `location<…>` the editor already gave `typescript 2344` for `invariant: E.A`. Base `4f65df4a8` (read by the reviewer): `compile()` nothing, editor `typescript 2344`. This head: `compile()` `TS8028`, editor `typescript 2344` and `TS8028`. The same split holds on base for `invariant: 1`, `"true"`, `null` and `Q.Z`: the sentence is in `compile()` and the editor adds its `2344`. Disposition: open (Rule 12.7: the two halves do not give the same lines for any of these values).
6. Declaration plus use. `declare enum E { A }` and a quoted member (`enum E { "A" = 1 }`) give their `TS8014` for the declaration, and now `TS8028` for the use of `E.A`. `enum E { A, B }` merged with a `namespace E` gives its `TS8014` lines and `TS8028` for `E.A`. `vertex(function …)` with `invariant: E.A` gains a second `TS8028` beside the migration `TS8028`, as the value `1` already does on base. Disposition: made part of the approved text by this note (two mistakes, two diagnostics).
7. An enum that a namespace of the same name extends: `invariant: E.T`, where the namespace declares `type T = true`, gives the `TS8014` lines alone, as on base. A first version added `TS8028`, which is wrong because `E.T` is `true`. A type of the namespace now wins over the enum in `src/compiler/ts/option-value.ts` for `invariant`. `interpolate: E.S` and `blend_src: E.Z` with the same merged declaration give what base gave (measured with `bothHalves` on `07d71aea6` and on this head: byte-identical). Disposition: closed.
8. The gap register has the row `A-14` for `{ invariant: E.A }` at a position place, with its probe and its baseline entry (OD-12). Disposition: closed.
9. Tool versions of the measurements of this block: Bun 1.4.4, Vitest 5.0.5, Linux container, 2026-12-08. An entry function inside a namespace was not re-measured. Disposition: open.
10. Found by the second review at head `675a45e90` (base `07d71aea6`), and left: a type of a namespace that an imported shade file exports, `invariant: E.Y` where the file declares `export namespace E { export type Y = true; }`. Base compiled it with no diagnostic in either half and with no `@invariant`. This head gives `TS8028` in both halves. The program is no longer silent, and the sentence refuses a value that is `true`. A namespace of functions only (`invariant: E.f`) changed the same way in `compile()`. Disposition: open (the compiler does not read a type of a namespace, Rule 6.6; the text for an imported namespace is deviation 7 of #2102).
11. Found by the second review, and left: in a union, a type of a namespace that extends an enum hides the sentence of an enum member of the same union. `enum E { A }` with `namespace E { export type T = 1; }` and `invariant: E.T | E.A` gives the `TS8014` lines alone in both halves. The program stays refused. Disposition: open (the same rule as deviation 9 of #2102).

**Checks reported in the body of #2056** (2026-12-07, Bun, Vitest 5.0.5; this session did not run them again):

- At head `fe79b990b`, base `13d5b4e00`: both `tsc` configurations, `bun run lint` and `bun run format:check` passed. `bunx vitest run --project shared src/compiler`: 507 files, 9681 tests passed. `src/language-service`: 93 files, 1737 passed. `examples`: 1601 passed and 1 known failure (`mnist-training`). The policy tests passed except the three container-only files. `bun scripts/changes.ts` and `bun scripts/bundle-boundary.ts`: exit 0. `docs:impact` (no must-fix item) and `docs:refs` (0 dead) passed. A sweep of 235 `*.shade.ts` files gave the same output on `origin/main` and on the head, except a worktree path in three `TS8072` texts.
- At head `f3e87314f` (merged with `bd1d940e8`): both `tsc` configurations clean. `src/compiler/ts/lower/function-signature` and the policy tests: 19 files, 404 passed. `bun scripts/bundle-boundary.ts` and `bun scripts/changes.ts`: exit 0. `python scripts/doorstop-check.py -C`: 0 errors and 0 warnings, after the orchestrating session ran `doorstop review RULE-0606` and `doorstop clear` for `SURF-003`, `SURF-007` and `SURF-053` (the owner's approval of 2026-12-07).
- Not run locally: Tint (no browser in the container), ANGLE, devices, hover and completion, `bun run gate:compile`.
- Required checks on head `f3e87314`: `typecheck + unit`, `traceability (Doorstop)`, `compile gate (Tint + WebGL2)` and `user journeys (packed tarball, WebGPU)` show success in the check runs of GitHub, read by this session on 2026-12-07. The `compile gate (Tint + WebGL2)` check compiles the examples. It does not measure the refusals (deviation 7).

**Status.** The status of the proposal stays `implemented`, by the rule of A1.8. Amendments A1, A2 and A3 are delivered. The deviations and the open items above keep their dispositions.

### Amendment A1. `{ invariant: false }` reads as no option (2026-12-03)

**Status of this amendment.** The drafting session wrote it on 2026-12-03 (UTC). That session is a Claude Code agent session. This line is attribution, not approval. The owner decided the reading (A1.1). The owner saw the words of the Rule 6.6 sentence of A1.3 on 2026-12-03, and approved the merge of this pull request on 2026-12-04 (A1.9). The first version of this line said that the owner had not yet seen them; A1.9 records the change. Decisions D1 to D4 and the delivered configuration above are not changed. The front matter stays as it is: `rules` already lists `6.6`, and `surface` already lists 3 and 53. The status of the proposal stays `implemented` (A1.8). The work of A1.6 is not done: pull request #2003 is a draft.

**Measurement configuration.** Date 2026-12-03. Tool: Bun, `bothHalves` of `src/testing/both-halves.ts`. A scratch probe (not committed) read three spellings (no option, `{ invariant: false }`, `{ invariant: true }`) in six places, with a seventh set of non-literal spellings. "Before" is `origin/main` at `155b1726`. "After" is the head `ddbbe843` of pull request #2003, whose base is `bbfbf65c`. The pull request body gives the same table for its base. In each cell below, C is `compile()` and E is the language service. A dash means no diagnostic. **Not run:** Tint, ANGLE and any device. The GLSL column says only whether the GLSL text holds the word `invariant`.

#### A1.1 The owner's decision (fact)

- Date: 2026-12-03.
- Words: "남은 결정은 추천안대로" (English: "the remaining decisions as recommended").
- What the owner was shown (relayed by the orchestrating session of issue #1952; the session that records this did not read the owner's own message). Row 3 of issue #1952 asked what `{ invariant: false }` means. Two readings were open. Reading 1: `false` is the same as no option. Reading 2: `false` is refused. The orchestrating session recommended reading 1, and that the struct field which emitted `@invariant` for `false` is fixed first.
- Decision: reading 1. Reading 2 was not taken.

#### A1.2 What the two halves do, before and after (fact)

Option `{ invariant: false }`. Every row of the "after" column was also measured for the bare form of the same place: the emit is equal.

| Place                                       | Before C | Before E                   | Before emit                                         | After C | After E | After emit                           |
| ------------------------------------------- | -------- | -------------------------- | --------------------------------------------------- | ------- | ------- | ------------------------------------ |
| vertex result `builtin<"position", …>`      | -        | `typescript 2741`          | `-> @builtin(position) vec4<f32>`, no GLSL word     | -       | -       | the same                             |
| struct field `builtin<"position", …>`       | -        | `typescript 2741`, twice   | `@invariant @builtin(position) a`, GLSL `invariant` | -       | -       | `@builtin(position) a`, no GLSL word |
| fragment parameter `builtin<"position", …>` | -        | `typescript 2339` on `p.x` | `@builtin(position) p`, no GLSL word                | -       | -       | the same                             |
| `location<…>` result                        | -        | `typescript 2559`          | `-> @location(0) vec4<f32>`                         | -       | -       | the same                             |
| `location<…>` parameter                     | -        | `typescript 2559`          | `@location(0) a`                                    | -       | -       | the same                             |
| struct field `location<…>`                  | `TS8010` | `TS8010`                   | none (refused)                                      | -       | -       | `@location(0) a: vec4<f32>,`         |

Option `{ invariant: true }`, the same six places. Each row is the same before and after. The vertex result, the struct field and the fragment parameter of a position emit `@invariant @builtin(position)`. The vertex result and the struct field also give the GLSL word `invariant`. A `location<…>` result, parameter or struct field gives `TS8010` in both halves, with the sentence of Rule 6.6 and the emit of R2 of this proposal. In the editor, that is one line in each of the three places, and no `typescript 2559` line, before and after.

Facts about the pull request. Its diff changes `isTrueLiteral` in `src/compiler/ts/attribute-types.ts`: an `invariant` member now makes a decorator only when its type is the literal `true`. It changes two ambient types in `src/language-service/ambient/attributes.ts`: `builtin<N, T, O>` and `location<I, T, O>` take `{ invariant?: boolean }`. Its test `invariant-false.test.ts` has 13 tests. It reads the six places with `bothTake` and `bothRefuse`. The six `false` tests fail on `origin/main` and pass on the head, as the pull request body states.

#### A1.3 The text of Rule 6.6 (proposed text)

The paragraph of Rule 6.6 that carries the sentence, as it stands on `origin/main` at `155b1726`, word for word:

> The other attributes of an input or an output are an object type of options. On a built-in value the options are the second argument, `builtin<"position", { invariant: true }>` (D1.3). `invariant` is an option of `builtin<"position">` only: it is WGSL's promise that the position is computed the same way in two pipelines, and no other output has that meaning. On a user-defined value they are the third argument of `location<n, T, O>`, so a value that states an option writes its location: `location<1, u32, { interpolate: "flat" }>`, `location<0, vec4, { blend_src: 1 }>` (change 0111, D7; change 0135, D2.3).

After this amendment. One sentence follows the sentence that begins "`invariant` is an option". The other words stay:

> The other attributes of an input or an output are an object type of options. On a built-in value the options are the second argument, `builtin<"position", { invariant: true }>` (D1.3). `invariant` is an option of `builtin<"position">` only: it is WGSL's promise that the position is computed the same way in two pipelines, and no other output has that meaning. `{ invariant: false }` is the same as no option: every place that takes options takes it, a position, a location, a parameter, a result and a struct field, and it changes nothing in the emit. On a user-defined value they are the third argument of `location<n, T, O>`, so a value that states an option writes its location: `location<1, u32, { interpolate: "flat" }>`, `location<0, vec4, { blend_src: 1 }>` (change 0111, D7; change 0135, D2.3).

The "Enforced by" list of Rule 6.6 gains one bullet, after the bullet of `refuseBareResultAttribute`:

> - `src/compiler/ts/lower/function-signature/invariant-false.test.ts`, which holds `{ invariant: false }` to the emit of the same place with no option, in WGSL and GLSL ES 3.00 and in both halves, in a vertex position result, a struct field position, a fragment position parameter, a location result, a location parameter and a struct field location, and keeps `{ invariant: true }` as it was (change 0167, Amendment A1).

The edit changes lines inside the paragraph of Rule 6.6, so `scripts/changes.ts` counts the rule as touched (`rules: ['6.6']`, A1.6). The test file needs a `Verifies: Rule 6.6` tag for `bun run reqs:sync`, as D-k of proposal 0168 says; the implementing pull request adds it.

#### A1.4 The surface (fact)

Read: every line of `docs/use-typeshade-surface.md` that names `invariant` (lines 233, 241, 260, 440, 564, 696, 697, 699, 710, 7463 to 7475, 7501).

- No sentence says how `{ invariant: false }` reads. None becomes false. Each one says where `{ invariant: true }` or the option is written, and `true` is unchanged.
- Line 233 says "`invariant` is the second argument of `builtin<"...">`". It stays true for `true`, the only value with a meaning. Line 7463 says each option is "an option of `location<n, T, O>` … or of `builtin<"...", O>`", and that stays true as well.
- Result: no surface sentence changes in this amendment. A sentence in section 53 that names `false` would be new text, and no accepted proposal asks for it. The owner can ask for it. This amendment does not propose one.

Ambient types. After pull request #2003, `builtin<N, T, O>` and `location<I, T, O>` take `{ invariant?: boolean }`, so the editor takes a non-literal `boolean`. Measured on 2026-12-03 at `ddbbe843` (fact):

| Source                                                           | After C | After E | After emit      |
| ---------------------------------------------------------------- | ------- | ------- | --------------- |
| vertex result `builtin<"position", { invariant: boolean }>`      | -       | -       | no `@invariant` |
| struct field `builtin<"position", { invariant: boolean }>`       | -       | -       | no `@invariant` |
| fragment parameter `builtin<"position", { invariant: boolean }>` | -       | -       | no `@invariant` |
| fragment result `location<0, vec4, { invariant: boolean }>`      | -       | -       | none            |
| vertex result `builtin<"position", { invariant?: boolean }>`     | -       | -       | no `@invariant` |

Before, at `155b1726`, the editor gave `typescript 2741`, `typescript 2559` or `typescript 2339` for these, and a struct field position emitted `@invariant`.

Both halves agree that the form is taken. The compiler reads only the literal `true` as an option, so a `boolean` that could be `true` at the type level emits no `@invariant` and gets no word. That is an open item (A1.7, item 1). This amendment does not design a fix.

#### A1.5 One example before and after (OD-4)

```ts
"use typeshade";
class O {
  a: builtin<"position", { invariant: false }> = vec4(0);
}
@vertex export function vs(): O {
  const o = new O();
  o.a = vec4(0, 0, 0, 1);
  return o;
}
```

- Before, `compile()`: no diagnostic. The WGSL line is `@invariant @builtin(position) a: vec4<f32>,`. The GLSL text holds `invariant`.
- Before, language service: `typescript 2741: Property 'invariant' is missing in type 'vec4' but required in type '{ invariant: false; }'.`, twice.
- After, both halves: no diagnostic. The WGSL line is `@builtin(position) a: vec4<f32>,`, the line of the same field with no option. The GLSL text does not hold `invariant`.

The author who wants the promise writes `{ invariant: true }`. That form is unchanged.

#### A1.6 What it touches and which pull request implements it

- Rule 6.6 of `docs/language-design.md`: one sentence and one "Enforced by" bullet (A1.3). `rules: ['6.6']` is already declared.
- `surface`: none (A1.4). Sections 3 and 53 stay declared, as before.
- `codes`, `exports`, `exports-removed`, `examples`, `names`, `downstream`: none. The ambient types `builtin` and `location` change their option type. No export and no name changes, and `src/__api__/author-names.md` is not touched. The ambient text changes (`SHADE_DTS`), and `src/language-service/ambient-text.test.ts` pins its length and hash.
- `reqs/`: the items of Rule 6.6 need `bun run reqs:sync` and a person's review after the edit (`reqs/README.md`).
- Implementing pull request: #2003 (a draft, branch `claude/issue-1952-invariant-false`, head `ddbbe843`). Its last line says `Change: none, a bug fix`. It must change that line to `Change: 0167` and carry the Rule 6.6 edit of A1.3 in the same pull request. It must also add the `Verifies: Rule 6.6` tag to its test (A1.3). Pull request #2003 does not edit the rule today. Its body says that a rule change needs a proposal, and this amendment is that record.
- This pull request changes the proposal only.

#### A1.7 Open items, and the owner's decisions it rests on

Open items, each with its reason and next action:

1. A non-literal `boolean` (A1.4). Reason: the editor takes `{ invariant: boolean }` and the compiler emits no `@invariant` for it. Next action: the implementing pull request records the disposition. This amendment designs no fix.
2. Issue #1952, rows 1 and 2 of its table (the extra `typescript 2559` line). Measured at `155b1726`: a `{ invariant: true }` on a `location<…>` result, parameter or struct field gives one `TS8010` in each half and no `typescript 2559` line, so those rows read as closed on `main`. D5 item 2 above says the line stays. Next action: the owner or the orchestrating session closes issue #1952 after pull request #2003 merges. Not run: a search of which pull request removed the line.
3. Tint was not run on the `false` forms. The emit of each `false` form equals the emit of the bare form, which Tint accepts (rows F1, V1 and P3 of Tables 1, 2 and 4).

Rests on (checked one by one against `docs/owner-decisions.md`, OD-1 to OD-12):

- OD-3: the language stays small. The amendment adds no name, no code and no construct. It adds one sentence to Rule 6.6, and the sentence removes a place where `false` gave a different result in each half.
- OD-4: A1.5 shows one example before and after.
- OD-6: nothing is released. The change turns two refusals of `false` (a `location` struct field in `compile()`, the editor's type errors) into acceptance, and takes `@invariant` off a `false` struct field. No warning release is owed (inference, from OD-6 and Rules 13.9 and 13.10 as the breaking-change analysis above quotes them).
- OD-9: `false` means "not invariant", which is the same program as no option. The compiler gives the form that meaning, so no refusal is owed (the second reason of OD-9 does not apply).
- OD-12: a refusal needs a rule that states it. Rule 6.6 states no refusal of `false`, and this amendment adds none.
- OD-1, OD-2, OD-5, OD-7, OD-8, OD-10, OD-11: not touched. The amendment changes no stage, no way of passing an object, no number type, no decorator, no array and no tier.
- The amendment reverses no entry.
- Rule 12.7 is the reason for the change: the two halves read one vocabulary, and the before column of A1.2 shows them apart.

#### A1.8 Status

- Rule followed. `changes/README.md` has no sentence on an amended proposal that is `implemented`. Its lifecycle step 4 sets `status: implemented` when the compiler repository's work is finished, and its "Evidence by lifecycle stage" table says "pending work remains pending" for that status. `scripts/changes.ts` (lines 514 to 518) accepts `Change: 0167` for a proposal that is `accepted` or `implemented`. Proposal 0168 handled its amendments the same way. So the status stays `implemented`.
- Status of A1: drafted on 2026-12-03, approved for merge by the owner on 2026-12-04 (A1.9); the merge is the orchestrating session's. The implementation (pull request #2003) is in progress, as a draft. The Rule 6.6 edit is not done. A closing note ("Amendment A2") records the delivered configuration after pull request #2003 merges.

#### A1.9 The owner's approval and two dated corrections (2026-12-04)

This section keeps the history: the text above stays as it was written, and each correction is dated here.

**The owner's approval (fact).**

- On 2026-12-03 the orchestrating session showed the owner, in the conversation, the example of A1.5 and the Rule 6.6 sentence of A1.3: "`{ invariant: false }` is the same as no option: every place that takes options takes it, a position, a location, a parameter, a result and a struct field, and it changes nothing in the emit." It asked one more question: what a non-literal `boolean` does. Recommended: refuse it in both halves. Alternative: leave it as no option.
- The required checks were green on `817df266`: `typecheck + unit` and `traceability (Doorstop)` succeeded. The GPU gates were skipped, since the change is documentation only.
- On 2026-12-04 the owner answered with the word "머지승인", in reply to a list of six pending decisions. This pull request was one of them.
- Reading of the orchestrating session (inference, not the owner's words): the word approves the merge of pull requests #2005, #1962 and #2004.
- The word does not answer the question about a non-literal `boolean`. No decision on it is recorded. It stays open (A1.7, item 1). Next action: the orchestrating session asks the owner again before pull request #2003 is marked ready.

**Correction 1: the editor's `typescript 2559` line (fact, measured).** Date 2026-12-04. Configuration: this branch merged with `origin/main` at `25abbbe18`, `bothHalves` of `src/testing/both-halves.ts`, a scratch probe (not committed), Bun. Pull request #2003 is not merged: the `false` forms keep their old behaviour.

- `{ invariant: true }` on a `location<0, vec4, …>` fragment result, a fragment parameter, a struct field of a fragment result and a struct field of a vertex result: `compile()` and the editor each give one `TS8010` with the sentence of Rule 6.6, and no `typescript 2559` line. `builtin<"frag_depth", { invariant: true }>` as a fragment result gives the same.
- `{ invariant: true }` on a `location<0, vec4>` vertex result: one `TS8020` in each half (R1).
- So the sentences of this proposal that say the editor's `typescript 2559` line stays are no longer true for `true`: line 43 and the "After" of Example R2 (lines 93 and 94), line 149, line 164, rows F3, F3s, V6 and S4, D5 item 2 and the draft impact estimate. Those cells keep their values as measured on their dates. The two halves no longer differ for `{ invariant: true }`.
- `{ invariant: false }` on a `location<0, vec4, …>` fragment result still gives `typescript 2559` in the editor and nothing in `compile()`. A struct field position with `false` still emits `@invariant` and gets `typescript 2741` twice. A non-literal `{ invariant: boolean }` on a position gets `typescript 2741` and no `@invariant`. Pull request #2003 closes the `false` forms. The `boolean` form is the open item of A1.7.
- Not run: a search of which pull request removed the line for `true`.

**Correction 2: the status line of A1.** The paragraph "Status of this amendment" said that the owner had not yet seen the words of the Rule 6.6 sentence. That is no longer true. The paragraph now says so and points here.

### Amendment A2. The value of `invariant` is read through aliases, and a non-literal `boolean` is refused in both halves (2026-12-04)

**Status of this amendment.** The drafting session wrote it on 2026-12-04 (UTC) and revised it the same day, after the owner answered Q1. That session is a Claude Code agent session. This line is attribution, not approval. The owner decided the direction, the reason, the words and the scope (A2.1). The independent review ran and its findings are applied (A2.11). The owner saw the words that the review changed, and approved them as shown on 2026-12-04, except the "Enforced by" bullet, which was not shown word for word (A2.1). The owner approved the merge on 2026-12-04. The merge is the orchestrating session's. Decisions D1 to D4, the delivered configuration and Amendment A1 are not changed. The status of the proposal stays `implemented`, by the rule that A1.8 gives. The work of A2.7 is not started.

**What the first draft said.** The first draft of this amendment (pull request #2014, head `79530557`) read the value as written text and refused an alias to `true` or `false` as Question Q1. The owner's answer to Q1 replaced that reading. The rule, the sentences and the tables below are the revised ones.

**Measurement configuration.** Date 2026-12-04. Tool: Bun, `bothHalves` of `src/testing/both-halves.ts`, a scratch probe (not committed). Two trees. "Main" is `origin/main` at `7cb33c579`. "PR" is the head `06aeb153` of pull request #2003 (a draft, branch `claude/issue-1952-invariant-false`), which implements Amendment A1. C is `compile()`. E is the language service. A dash means no diagnostic. The six places are those of A1.2: a vertex position result (`vres`), a struct field position (`spos`), a fragment position parameter (`fpar`), a `location<…>` result (`lres`), a `location<…>` parameter (`lpar`) and a struct field `location<…>` (`sloc`). Every "After A2" cell is a proposal. It was not run, because no code is written. **Not run:** Tint, ANGLE, any device, and the gzip size of any bundle.

#### A2.1 The owner's decisions (fact)

Decision on the non-literal `boolean`:

- Date: 2026-12-04. Question, as the orchestrating session asked it in the conversation (relayed; the session that records this did not read the owner's own message): what does a non-literal `boolean` in the `invariant` option do?
- Option 1, recommended: refuse it in both halves. Reason: today the editor takes it and the compiler emits no `@invariant`, so what the author wrote disappears with no word. Risk: one new refusal sentence, which must be shown to the owner again. Can be undone: yes.
- Option 2: leave it as no option. Risk: a value of `true` gives no `@invariant`.
- The owner's word: "추천대로". Option 1 holds.

Decision on an alias that resolves to `true` or `false` (Q1):

- Date: 2026-12-04. The orchestrating session showed the owner two options (relayed, as above).
- Option 1, recommended by the orchestrating session: refuse the alias as "not supported yet", and list it as open work in `docs/gap-register.md`. Reason: it is the reading that `interpolate: S` has today (OD-9, first reason). Risk: the OD-12 gap stays.
- Option 2: resolve the alias in both halves. Reason: no OD-12 gap. Risk: new type resolution in the compiler, and `interpolate: S` stays refused until another record changes it.
- A permanent refusal of the alias was not offered, because OD-12 forbids it.
- The owner's word: "지원 추가하자" (English: let us add the support).
- Reading of the orchestrating session (inference, not the owner's words): option 2. An alias that resolves to the literal `true` or `false` is read as that literal, in both halves.

Decisions on Q2 to Q5:

- Date: 2026-12-04. The orchestrating session showed the owner the items below, in the conversation. The record is relayed. The session that records this did not read the owner's own message.
  - The example of A2.8 with `type Yes = true`.
  - The scope facts. Aliases declared in the file are in. Imported aliases were not confirmed. An indexed access, a conditional type, `typeof`, an enum member and a namespace member stay "not supported yet", each with a row of `docs/gap-register.md`. (The review found that two of these are not gaps: A2.11, F3.)
  - Text T1 (the plain `boolean` form in full, and the alias variant described), text T2 in full, the sentence of Rule 6.6 in full and the sentence of §53 in full.
  - Four questions, each with its recommendation first.
- Q2. Option 1, recommended: the reason for refusing `boolean` stands (OD-9, second reason). Option 2: it does not, and `boolean` stays no option.
- Q3. Option 1, recommended: approve the words and the scope (aliases of the file) as they are. Risk shown: imported aliases are not measured, and go to the gap register if the implementation cannot read them. Option 2: name words or a scope to change.
- Q4. Option 1, recommended: the same reading applies to the values of `interpolate` and `blend_src`, recorded apart as Amendment A3. Option 2: `invariant` only this time.
- Q5. Option 1, recommended: a whole-option alias is read too, as a new proposal of its own (it reaches Rule 6.9), and the stray WGSL struct line `interpolate: u32,` is opened as a bug issue before that. Option 2: not done, gap register only.
- The owner's word: "승인", once, for the four questions.
- Reading of the orchestrating session (inference, not the owner's words): option 1 of each of Q2, Q3, Q4 and Q5.

Consequences:

- The words of A2 (T1, T2, the sentence of Rule 6.6, the sentence and the row of §53) were approved as shown on 2026-12-04. The independent review (A2.11) changed some of them.

Decision on the revised words and on the merge:

- Date: 2026-12-04. The orchestrating session showed the owner, in the conversation, the approved wording against the new wording (relayed; the session that records this did not read the owner's own message):
  - the sentence of Rule 6.6, with the new wording in full;
  - T1, unchanged;
  - T2, with the phrase "declared in this file" deleted;
  - T3, in full;
  - the sentence of §53 ("an alias that the program declares or imports") and the split of the refusal row into three rows (T1, T2, T3);
  - the order for a `@vertex` result written `location<0, vec4, { invariant: boolean }>`: T1 first, and the `TS8020` of R1 after the author writes `{ invariant: true }`.
- It also showed the changed facts. Imported aliases are in scope. A namespace member gives `TS8014` today. TypeScript refuses an enum member. An indexed access gives `TS8002` today, and may give two diagnostics until the proposal of issue #2015.
- It did not show the "Enforced by" bullet word for word.
- Option 1, recommended: merge, then start the implementing pull request. Risk shown: no re-review after the findings were applied.
- Option 2: change sentences, then merge.
- Option 3: a re-review first.
- The owner's word: "대기항목 승인" (English: approval of the pending items), in reply to a list of pending items of which this pull request was one.
- Reading of the orchestrating session (inference, not the owner's words): option 1 for this pull request.
- Deviation, as fact: no re-review ran after the findings of A2.11 were applied. Option 3 was offered and not chosen.
- Q4: A2 stays about `invariant`. Next action: Amendment A3 of proposal 0167, in its own pull request. The text of A2.9, item 3, is input for A3 and is not part of A2.
- Q5: next actions: a new proposal that declares Rules 6.6 and 6.9, and a bug issue for the stray struct line. The issue is #2015 (opened 2026-12-04, re-measured on `origin/main` at `7cb33c579`). The text of A2.9, item 4, is input for that proposal and is not part of A2.

#### A2.2 What the compiler and the editor read today (fact)

Mechanism, read at `7cb33c579`:

- The front end reads an attribute option from the written syntax. `typeDecoratorsOfType` in `src/compiler/ts/attribute-types.ts` takes the members of a type literal, and for `invariant` makes a decorator only when the member's type is the keyword `true` (`isTrueLiteral` in the PR tree). `literalOf` reads an `interpolate` or `blend_src` value only when it is a literal type node. It resolves no alias.
- The front end already has a table of the type aliases of one source file: `aliasTargetsOf` in `src/compiler/ts/type-map.ts` (name to type node). It skips an alias of a type literal and a generic alias, keeps the first declaration of a name, and its users (`mapType`, `writesRefusedType`) guard against a cycle with a set of followed names. The numeric-record query of the same file runs a one-file TypeScript checker (`noLib`, `noResolve`) on a copy of the source, so a checker can be made inside `compile()`.
- The linker (`src/compiler/ts/link.ts`) joins the files of a program into one source text before the front end reads it. Fact (re-measured on 2026-12-04 at `7cb33c579` with `linkProgram`; the independent review measured the same): `import type { Yes as LY } from "./lib.shade.ts"` with a local `type Yes = false` gives the joined text `type lib_Yes = true` and `invariant: lib_Yes`. An alias through an unexported alias of the library (`Y2 = Hidden`) is joined too. The linker renames an imported name on a clash, so a quoted `<written>` must come from the author's source (`written(start, end)` of `withLinkedOrigin`). Inference: `aliasTargetsOf` on the joined file sees an imported alias, in `compile()` and in the editor. A reader was not run.
- The editor takes the diagnostics of the same front end through the language service. That is how the `TS8028` of `interpolate: S` reaches it. The ambient types are `{ readonly invariant?: boolean }` in the PR tree, and TypeScript resolves aliases when it checks them.

Today's result of each spelling (the same in each place unless a place is named). "Main" holds the compiler's reading before pull request #2003.

| Spelling of the value                                              | Main: C, E, emit                                                                                                                                                            | PR: C, E, emit                                                                                          |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `{ invariant: boolean }`                                           | C -. E `typescript 2741` (`vres`, `spos` twice), `2339` (`fpar`), `2559` (`lres`, `lpar`). `sloc`: `TS8010` in both halves. `spos` emits `@invariant`, the others emit none | C -. E -. No `@invariant` in any place, `sloc` included                                                 |
| `{ invariant?: boolean }`                                          | as `boolean`, with `typescript 2559` on `vres`, `spos`, `lres`, `lpar`                                                                                                      | as `boolean`                                                                                            |
| `type B = boolean`, then `{ invariant: B }`                        | as `boolean`                                                                                                                                                                | as `boolean`                                                                                            |
| `{ invariant: true \| false }`                                     | as `boolean` (TypeScript gives the two spellings one type)                                                                                                                  | as `boolean`                                                                                            |
| `type No = false`, then `{ invariant: No }`                        | as `boolean`                                                                                                                                                                | as `boolean`                                                                                            |
| `type Yes = true`, then `{ invariant: Yes }`                       | C -. E - (`typescript 2559` on `lres`, `lpar`). `spos` emits `@invariant`. `vres` and `fpar` emit none. `sloc`: `TS8010`                                                    | C -. E -. No `@invariant` in any place. `lres` and `lpar` give no `TS8010`                              |
| `type Y2 = Yes`, `type Yes = (true)` (a chain, parentheses)        | C -. E -. No `@invariant` (vertex result)                                                                                                                                   | not measured                                                                                            |
| `type A = B`, `type B = A` (a cycle)                               | `vres`, `fpar`: C -, E `typescript 2456` twice, no `@invariant`. `spos` emits `@invariant`. `lres`, `lpar`: E `typescript 2456` twice. `sloc`: `TS8010` in both halves      | `spos`, `lres`, `lpar`, `sloc`: C -, E `typescript 2456` twice, no `@invariant`. `vres`, `fpar` as Main |
| `{ invariant?: true }`                                             | read as `true`                                                                                                                                                              | read as `true`                                                                                          |
| `Opt<boolean>`, `Opt<true>` (a generic alias for the whole option) | `TS8010` in both halves: `"Opt" is a generic type alias; a generic struct is written as a class` (surface §32)                                                              | the same, without the extra `typescript` line                                                           |
| a generic class `O<T extends boolean>` with `{ invariant: T }`     | `TS8035` in both halves: `"O" is generic, and nothing in this file says what to build it at.` The editor adds a `typescript 2322` line (vertex result `O<true>`)            | the same, with the `typescript 2322` line                                                               |
| `type ObjT = { invariant: true }`, `builtin<"position", ObjT>`     | `TS8003`, `TS8002` and `TS8020` in both halves                                                                                                                              | the same                                                                                                |
| `type ObjB = { invariant: boolean }`, `location<0, vec4, ObjB>`    | C -. E `typescript 2559`. The option is dropped                                                                                                                             | C -. E -. The option is dropped                                                                         |

Findings:

- F1. `{ invariant: Yes }`, where `Yes` is `true`, is dropped by the compiler on the PR tree in every place, and no half says so. On Main the struct field position emitted `@invariant` by accident, because any member made a decorator.
- F2. `{ invariant: Yes }` on a `location<…>` hides the `TS8010` that `{ invariant: true }` gets (R2).
- F3. A whole-option alias is not read as options (A2.9, Q5).
- F4. A generic parameter as a value is already refused: a generic class by `TS8035`, a generic alias by `TS8010`. A2 adds nothing for it. The `typescript 2322` line of the editor beside `TS8035` is already there (Rule 12.4, existing).

#### A2.3 The rule, and the result of each spelling after it (proposal)

Rule. The value of `invariant` is read through the aliases that the program declares or imports, to its resolved type.

1. A resolved literal `true` is the promise. It is read as `{ invariant: true }` is read today, so a position emits `@invariant`, and a place that is not a position gets the `TS8010` of R2. Finding F2 of A2.2 goes away.
2. A resolved literal `false` is no option (A1).
3. A resolved `boolean`, which is also `true | false`, is refused with `TS8028` (A2.4, text T1).
4. Another type, such as `string`, or a cycle, is refused with `TS8028` (A2.4, text T2). A form the reader does not read yet is refused with `TS8028` (A2.4, text T3).

The reader is one function that both halves use (A2.6). It follows an alias that the program declares or imports, an alias of an alias and a parenthesised type. It takes a cycle as a form it cannot read.

Scope of the alias reader, so that the owner's "add the support" is not narrowed in silence:

- In scope: a non-generic alias that the program declares, or imports from another shader file (the linker joins it into the source, A2.2), a chain of such aliases, parentheses, and `true | false` as `boolean`.
- Not supported yet, refused with text T3: an indexed access (`Opts["invariant"]`), a conditional type and a `typeof` query. Today a conditional type and a `typeof` query give no diagnostic in either half. An indexed access gives `TS8002` today, because the alias of a type literal is read as a struct (issue #2015), and T3 for it waits for the proposal of Q5. OD-9, first reason: the compiler does not implement it yet, and the diagnostic says so. The register rows are in A2.7.
- Not a gap, no new text: an enum member (`E.On`), which TypeScript does not take as a boolean, and a namespace member (`N.Yes`), which gives `TS8014` today.
- Already refused, unchanged: a generic alias (`TS8010`) and a generic class (`TS8035`).

After A2, in each of the six places, both halves (proposal, not run):

| Spelling of the value                   | After A2                                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `{ invariant: true }`                   | unchanged: the position places emit `@invariant`; `lres`, `lpar`, `sloc` give `TS8010`              |
| `{ invariant: false }`                  | no option (A1)                                                                                      |
| `{ invariant: boolean }`                | one `TS8028`, text T1, in each half. No WGSL                                                        |
| `{ invariant?: boolean }`               | the same as `boolean`                                                                               |
| `{ invariant: B }`, `type B = boolean`  | one `TS8028`, text T1, naming `B`                                                                   |
| `{ invariant: true \| false }`          | one `TS8028`, text T1                                                                               |
| `{ invariant: No }`, `type No = false`  | no option, as `false`: the same emit as the bare place                                              |
| `{ invariant: Yes }`, `type Yes = true` | the promise, as `true`: the position places emit `@invariant`; `lres`, `lpar`, `sloc` give `TS8010` |
| a chain `Y2 = Yes`, `Yes = (true)`      | as `true`                                                                                           |
| a cycle `A = B`, `B = A`                | one `TS8028`, text T2. The editor also keeps `typescript 2456` (open item 2)                        |
| `{ invariant?: true }`                  | as `true`. `{ invariant?: false }` was not measured                                                 |
| `Opt<boolean>`, a generic class         | unchanged: `TS8010`, `TS8035`                                                                       |
| `ObjT`, `ObjB`                          | unchanged unless Q5 is answered yes (A2.9)                                                          |

#### A2.4 The diagnostic (proposal)

- Code: `TS8028` (`ATTRIBUTE_NAME`) for the three texts below. No new code. Reason: `interpolate` uses `TS8028` for a value that is not written as WGSL's text, in `compile()` and in the editor (measured). `TS8010` and `TS8025` belong to the place of an attribute, and `TS8003` to a type that does not fit. `docs/language-service-api.md` describes `TS8028` as an attribute "where the place does not apply it" and "a malformed location argument". The row does not list the option-value refusals that exist today (`interpolate takes a type…`, and the `blend_src` refusal of a bare result). The clause of A2.7 covers them and the new ones.
- `changes/README.md` counts a code added or removed as a change to what downstream repositories show. A2 adds none, so `codes: []` stays.
- Rule 12.5: the text is part of the contract. A later change to it is a change to the surface.
- What the sentences quote. The text that the author wrote, and the resolved type when the written text is an alias. Reason: the author fixes what the author typed, and the resolved type tells why a name that looks like a literal is refused. The linker renames an imported alias on a clash (A2.2), so the quoted text comes from the author's source through `written(start, end)` of `withLinkedOrigin` (`src/compiler/ts/source-file.ts`), not from the joined text (review finding F6).
- Three texts, one for each reason. The owner approved T1 and the first form of T2 on 2026-12-04. Text T3 and the second form of T2 came from the independent review (A2.11) and the owner approved them as shown on 2026-12-04 (A2.1).
- T1, for a type that resolves to `boolean` (`boolean`, `true | false`, an alias of either). Approved text, unchanged. `<written>` is the text of the value, and `, which is boolean` is left out when the written text is `boolean`:

  `invariant is written "<written>", which is boolean: it takes the literal true or false, as { invariant: true }. A type that is both does not say which one the program means. Write { invariant: true } for the promise, or write no option.`

  For plain `boolean`: `invariant is written "boolean": it takes the literal true or false, as { invariant: true }. A type that is both does not say which one the program means. Write { invariant: true } for the promise, or write no option.`

- T2, for a wrong type, such as `string` or `undefined`. Approved text, as shown on 2026-12-04:

  `invariant is written "<written>", which the compiler does not read as true or false. It reads the literal true or false, or an alias of one declared in this file: write { invariant: true }, or write no option.`

  New text (finding F6: an imported alias is read too, so "declared in this file" is untrue). One phrase is deleted:

  `invariant is written "<written>", which the compiler does not read as true or false. It reads the literal true or false, or an alias of one: write { invariant: true }, or write no option.`

- T3, for a form that the compiler does not read yet (an indexed access, a conditional type, a `typeof` query). New text (finding F2: OD-9 asks the diagnostic to say "not supported yet"):

  `invariant is written "<written>", which is not supported yet. Write the literal true or false, or an alias of one: { invariant: true }, or write no option.`

- Rule 12.4, one diagnostic for one mistake. A `location<…>` result written `{ invariant: boolean }` has two mistakes: the value, and the place. Proposal: report the value first, as D2 item 4 does for R1 and R2. After the author writes `{ invariant: true }`, R2 gives its `TS8010`.
- The same order for a vertex result. A `@vertex` result written `location<0, vec4, { invariant: boolean }>` gets T1 and not the `TS8020` of R1. This is new (finding F7). The owner approved it as shown on 2026-12-04 (A2.1). After the author writes `{ invariant: true }`, R1 gives its `TS8020`.
- Two diagnostics stay where TypeScript itself refuses the value: `string` and a cycle (open item 2). T2 or T3 stands beside the editor's `typescript` line.

#### A2.5 The text of Rule 6.6 and of surface §53 (proposed text)

The owner approved the Rule 6.6 sentence, the §53 sentence and the §53 row below on 2026-12-04, "as shown". The independent review found that they turn gaps into designed refusals (F1) and say "of the file" where the linker also joins imported aliases (F6). The "Approved text" lines keep what the owner saw. The "New text" lines are the words that the owner approved as shown on 2026-12-04 (A2.1), except the "Enforced by" bullet, which was not shown word for word.

Rule 6.6. After the sentence of A1.3 ("`{ invariant: false }` is the same as no option: …"):

> Approved text: The value of `invariant` is read through the type aliases of the file: a type that resolves to the literal `true` is the promise, one that resolves to the literal `false` is no option, and any other type, `boolean` included, is refused (`TS8028`), because a type that is both does not say which one the program means.

> New text, three sentences: The value of `invariant` is read through the type aliases that the program declares or imports: a type that resolves to the literal `true` is the promise, and one that resolves to the literal `false` is no option. A type that resolves to `boolean` is refused (`TS8028`): a type that is both does not say which one the program means. A form that the compiler does not read yet, such as an indexed access or a conditional type, is refused (`TS8028`) as not supported yet.

A wrong type (`string`) is refused by the first sentence: it is neither literal. Its text is T2.

Before, the paragraph as it stands on `origin/main` at `7cb33c579` has neither the sentence of A1.3 nor these. After A1 and A2, the sentences stand in this order: "`invariant` is an option of `builtin<"position">` only: …", the sentence of A1.3, and the three sentences above.

"Enforced by" gains one bullet, after the bullet of A1.3:

> Approved text: `src/compiler/ts/lower/function-signature/invariant-boolean.test.ts`, which reads the value of `invariant` through an alias to `true` and to `false`, and refuses a value that resolves to `boolean`, or that the compiler does not read, with one `TS8028`, in both halves, in a vertex position result, a struct field position, a fragment position parameter, a location result, a location parameter and a struct field location (change 0167, Amendment A2).

> New text: `src/compiler/ts/lower/function-signature/invariant-boolean.test.ts`, which reads the value of `invariant` through an alias to `true` and to `false`, refuses a value that resolves to `boolean` with the `TS8028` of T1 and a form that the compiler does not read yet with the `TS8028` of T3, in both halves, in a vertex position result, a struct field position, a fragment position parameter, a location result, a location parameter and a struct field location (change 0167, Amendment A2).

The test file needs a `Verifies: Rule 6.6` tag for `bun run reqs:sync` (D-k of proposal 0168).

Surface §53, the paragraph that begins "**`interpolate`, `invariant` and `blend_src` are attributes an author writes.**". One sentence is added after "A user-defined value that states an option writes its location.":

> Approved text: The value of `invariant` is `true` or `false`, written or through an alias of the file: `type Yes = true`, `{ invariant: Yes }` is `{ invariant: true }`.

> New text: The value of `invariant` is `true` or `false`, written or through an alias that the program declares or imports: `type Yes = true`, `{ invariant: Yes }` is `{ invariant: true }`.

Surface §53, "What is refused". Before: §53 has no such row. The rows go after the `TS8010` row for `{ invariant: true }`.

> Approved text, one row: | a value of `invariant` that resolves to `boolean`: `builtin<"position", { invariant: boolean }>`, `type B = boolean`, `true \| false`; or a value that the compiler does not read: an indexed access, a conditional type | `TS8028`: `invariant is written "B", which is boolean: it takes the literal true or false, as { invariant: true }. A type that is both does not say which one the program means. Write { invariant: true } for the promise, or write no option.` A form that the compiler does not read yet gets `invariant is written "…", which the compiler does not read as true or false. It reads the literal true or false, or an alias of one declared in this file: write { invariant: true }, or write no option.` |

> New text, three rows (F1, F2, F6):
>
> | a value of `invariant` that resolves to `boolean`: `builtin<"position", { invariant: boolean }>`, `type B = boolean`, `true \| false` | `TS8028`: `invariant is written "B", which is boolean: it takes the literal true or false, as { invariant: true }. A type that is both does not say which one the program means. Write { invariant: true } for the promise, or write no option.` |
> | a value of `invariant` that is another type: `{ invariant: string }` | `TS8028`: `invariant is written "string", which the compiler does not read as true or false. It reads the literal true or false, or an alias of one: write { invariant: true }, or write no option.` |
> | a value of `invariant` in a form that the compiler does not read yet: a conditional type, a `typeof` query | `TS8028`: `invariant is written "typeof K", which is not supported yet. Write the literal true or false, or an alias of one: { invariant: true }, or write no option.` |

No other sentence of §53 changes. The `front matter` of this proposal needs no edit: `rules` already lists `6.6`, `surface` lists 3 and 53, and `codes` stays empty.

#### A2.6 How both halves read it (proposal)

- One reader. A function `optionValueOf` (a name for the proposal; the implementing pull request may choose another) in a file of its own in `src/compiler/ts/` takes the type node of the value and the source file. It returns `true`, `false`, `boolean`, `unreadable` or `unsupported`, with the resolved text. It uses `aliasTargetsOf` and the cycle guard that `writesRefusedType` uses. It makes no TypeScript checker. Reason: the table exists, and it is the table `mapType` reads for every other alias.
- Every reader of `invariant: true` calls it. Fact, read at `7cb33c579` (finding F7):
  - `typeDecoratorsOfType` (`attribute-types.ts`) builds the decorator that the struct-field path reads through `hasInvariantDecorator` (`builtin-check.ts`, used by `structs/entry-io.ts`).
  - `isInvariantTrue` (`lower/return-location.ts`) serves a vertex result (`return-location.ts`), a fragment parameter (`function-signature/invariant-position.ts`) and the `TS8010` of a fragment `location<…>` result (`function-signature/bare-result-refusals.ts`).
  - So `Yes` as `true` in `vres`, `fpar` and `lres` needs `isInvariantTrue` to use the reader, and not only the decorator.
- The refusal of a `boolean` cannot come from the decorators, because `typeDecoratorsOfType` builds a decorator for `true` only. This is a difference from the `interpolate` refusal, which a decorator carries. Proposal: the refusal scans the member type node of `invariant` once in each of the six places, and reports one diagnostic in each place.
- Imported aliases. Fact (measured, A2.2): the linker joins an imported alias into the one source text that the front end reads, so `aliasTargetsOf` on that file holds it. This follows from the joined text. A reader was not run.
- The editor takes the refusal from the compiler diagnostics through the language service, as the lines of `TS8010` and of `interpolate` reach it. The ambient types of pull request #2003 stay `{ readonly invariant?: boolean }`. The editor then reports the `TS8028` sentence and nothing else for `boolean`, and nothing for `Yes` and `No`, since TypeScript accepts them. Both halves therefore read an alias through the reader of the compiler, and Rule 12.7 holds by construction.
- Narrowing the ambient type to `true | false` is not a choice. TypeScript gives `true | false` and `boolean` one type, so it cannot refuse `boolean`. A narrowing to `true` alone refuses `false`, against A1.

#### A2.7 What it touches, the tests and the bundles

- Rule 6.6: three sentences and one "Enforced by" bullet (A2.5). `rules: ['6.6']` is declared.
- Surface §53: one sentence and three rows (A2.5). `surface` already lists 53.
- `docs/language-service-api.md`, row `TS8028`: one clause that covers the option-value refusals, the existing ones (`interpolate takes a type…`, the bare `blend_src`) and the three of A2.4. It is not a proposal criterion.
- `codes`, `exports`, `exports-removed`, `examples`, `names`: none. `downstream`: stays empty (A2.8).
- `CHANGELOG.md`: one entry.
- `reqs/`: the items of Rule 6.6 need `bun run reqs:sync`, `python scripts/doorstop-check.py -C` and a person's review.
- Code (proposal): the new reader file; `attribute-types.ts`; `isInvariantTrue` and its three callers; the refusal of A2.4 in the six places.

Gap register (finding F5). A2 adds no row. The rows land with the implementation, in the same pull request, because `src/gap-register-ratchet.test.ts` fails a refusal that has no row.

- The files: a probe in `src/testing/gap-register-probes.ts`, an entry in `scripts/gap-register-baseline.json`, and an OD-12 citation in `docs/gap-register.md`.
- The columns of a row: Id, Form, TypeScript, TypeShade answer, Citation, Work, Recommendation.
- Rows G-04 (a conditional type) and G-07 (`typeof` as a type) cover those forms in general, with the answer `TS8002`. For `invariant` the answer today is no diagnostic. Proposal: the implementing session adds probes for the `invariant` forms, and decides whether the two rows need a sentence for the option value or an `invariant` row of their own.
- The indexed access (`Opts["invariant"]`, `type Opts = { invariant: true }`) gives `TS8002: Unsupported type syntax "true"` today, because the type-literal alias is read as a struct. That is the cause of issue #2015. The register row, and the T3 text for it, wait for the proposal of Q5. Until then, two diagnostics are possible for that form.
- An enum member (`E.On`) is not a gap. TypeScript does not take it as a boolean: the editor gives `typescript 2741` and `compile()` gives nothing. A namespace member (`N.Yes`) gives `TS8014` in both halves today. Neither gets a register row or a new text.

Tests, both halves, in `invariant-boolean.test.ts` beside `invariant-false.test.ts`:

1. `bothTake` for `Yes`, a chain, `(true)` and `No` in the six places, with the emit equal to `true` and to the bare place respectively.
2. `bothTake` for an alias imported from another shader file, with `readDocument`, in a vertex position result. The quoted text must be the author's alias name.
3. `bothRefuse` with `TS8028` and the full text T1 for `boolean`, `{ invariant?: boolean }`, `B` and `true | false`, each in the six places.
4. `bothRefuse` with `TS8028` and the full text T3 for a conditional type and a `typeof` query, each in the six places. The source avoids the struct path. An indexed access is not tested until the proposal of Q5 (it gives `TS8002` today).
5. `bothRefuse` with `TS8010` for `Yes` on the three `location<…>` places (F2).
6. A test that a result with two mistakes (a fragment `location<…>` result and a vertex `location<…>` result, each written `boolean`) gives one diagnostic, T1.
7. `bothTake` for `{ invariant: true }`, `{ invariant: false }` and `{ invariant?: true }` as they are today.
8. A cycle is not a `bothRefuse` case: TypeScript gives `typescript 2456` beside the front end's line, and `bothRefuse` needs the exact list. A separate test pins the two lines of the cycle (open item 2).

Implementation notes (finding item 8 of the review):

- `src/compiler/ts/builtin-check.ts` has 538 lines and stands in `scripts/file-size-baseline.json`. It must not grow. The new reader and the refusal go in a file of their own. To add a line to a baselined file, first move a responsibility out, then run `bun run bake:file-size-baseline`.
- No comment line in `src/`, except a `Why:` comment. `scripts/comment-baseline.json` must not rise.
- `src/both-halves-policy.test.ts` applies to the new test file.
- The new test carries `Verifies: Rule 6.6`.
- A2 changes no ambient type, so `src/language-service/ambient-text.test.ts` does not change.
- `CHANGELOG.md` gets one entry.

Bundles. Fact: `scripts/bundle-boundary.ts` refuses the front end in the bundles that it measures (`typeshade/runtime`, `typeshade/emit`, `typeshade/fuse`, `typeshade/algorithms`, `typeshade/random`). Resolution lives in `src/compiler/ts/`, so no budget of `scripts/bundle-budget.json` can grow from it (inference). Fact, from the two JSON files at `7cb33c579`: for `typeshade/runtime`, `typeshade/emit` and `typeshade/fuse`, `bytes` in the budget equals `bytes` in `scripts/bundle-ceiling.json`, so these three have no room to raise. Not run: `bun scripts/bundle-boundary.ts`, and the gzip size of any bundle. If the implementation places the reader outside `src/compiler/ts/`, the check must run before the pull request is ready.

#### A2.8 One example before and after (OD-4), and the downstream search

```ts
"use typeshade";
type Yes = true;
@vertex export function vs(): builtin<"position", { invariant: Yes }> {
  return vec4(0, 0, 0, 1);
}
```

- Before, Main and PR: no diagnostic in either half. The WGSL result is `-> @builtin(position) vec4<f32>`, with no `@invariant`. The author wrote the promise and the compiler dropped it.
- After A2: no diagnostic in either half. The WGSL result is `-> @invariant @builtin(position) vec4<f32>`, the emit of `{ invariant: true }`.

The second example is the refused value:

```ts
"use typeshade";
type B = boolean;
@vertex export function vs(): builtin<"position", { invariant: B }> {
  return vec4(0, 0, 0, 1);
}
```

- Before, Main: `compile()` gives no diagnostic and no `@invariant`. The editor gives `typescript 2741`. Before, PR: nothing in either half.
- After A2, both halves, one `TS8028`: `invariant is written "B", which is boolean: it takes the literal true or false, as { invariant: true }. A type that is both does not say which one the program means. Write { invariant: true } for the promise, or write no option.` No WGSL.

Downstream search. Date 2026-12-04. Directories `/home/user/typenn`, `/home/user/typecv`, `/home/user/typeaudio` and `/home/user/typeplot`, files `.ts`, `.tsx`, `.js` and `.md`, without `node_modules`, `dist` and `.git`. Command: `grep -rnE "invariant\s*[:?]"`. Result: no line in any of the four. The sites (`typeshade.github.io`, `vscode-typeshade`) are not searched. `downstream` stays empty.

#### A2.9 The questions as shown, input for later records, open items, and the entries it rests on

Questions Q2 to Q5 are decided (A2.1). Each item below keeps the text that the owner was shown, with the recommendation first. Items 1 and 2 are decided. Items 3 and 4 are input for Amendment A3 and for a proposal of its own, and they are not part of the text that A2 approves. None offers a design that reverses an entry of `docs/owner-decisions.md`.

1. Q2 (decided: option 1, A2.1). Does the reason for refusing `boolean` stand under OD-12? Recommended: yes.
   - Action: keep the refusal of A2.3 rule item 3.
   - Reason (inference): `invariant` is a promise that the compiler writes into the module as an attribute, so it needs the answer when it compiles. A type that is both `true` and `false` gives no answer, and no compilation gives it one meaning (OD-9, second reason). OD-12 reads: "A refusal stands only when a rule of `docs/language-design.md` refuses the form for the program's meaning on the GPU, or an owner decision does, and the refusal cites it." The sentence of A2.5 is the rule that the refusal cites, and the owner's "추천대로" of A2.1 is the owner decision.
   - Risk: OD-12 also holds the owner's words "타입스크립트는 되는데 이게 안될 이유가 뭔데". If the owner finds the reason too weak, option 2 of A2.1 is the other answer, with the risk of A2.1.
   - Can be undone: yes, by a later amendment.
2. Q3 (decided: option 1, A2.1). Does the owner accept the words of the sentences T1 and T2 (A2.4), of the sentence of Rule 6.6 and of the sentence and the row of §53 (A2.5)? Recommended: read them and answer. Reason: the text is part of the contract (Rule 12.5), and the owner has not read them. Risk: a later change of a sentence is a change to the surface. Can be undone: before the implementation, yes.
3. Q4 (decided: option 1, A2.1; input for Amendment A3). Does the same reading apply to the values of `interpolate` and `blend_src`? Recommended: yes, one rule for the three options, because the reader of A2.6 is the same.
   - Facts, measured on Main, in a fragment result or a struct: `{ interpolate: "flat" }` emits `@interpolate(flat)`. `type S = "flat"`, `{ interpolate: S }` gives `TS8028` in both halves. `type S = "flat" | "linear"` gives the same `TS8028`. `{ interpolate: ["linear", C] }` with `type C = "centroid"` gives no diagnostic and emits `@interpolate(linear)`: the alias in the sampling place is dropped with no word. `type Zero = 0`, `{ blend_src: Zero }` gives `TS8010: Struct "P" declares { blend_src: 1 } and not { blend_src: 0 }`, which does not say what is wrong.
   - Action: one reader for the three options. A value that resolves to one literal is read as that literal. A union of literals, or a form the reader does not read, keeps the `TS8028` sentence that the option has today. The silent drop of an aliased sampling goes away.
   - Cost: the reader is shared, so the code cost is small. The `interpolate` refusal of `S` (today a refusal) becomes an accepted form. `src/compiler/ts/builtin-check.ts` and the tests of `interpolate` change. OD-12 asks for this direction (the form is a gap), and no entry is reversed.
   - Text if yes. Rule 6.6, after the sentence of A2.5: "The values of `interpolate` and `blend_src` are read the same way: a literal, or a type alias of the file that resolves to the literal, for each string of a pair too." Surface §53, the same sentence as for `invariant`, with `type S = "flat"`, `{ interpolate: S }` is `{ interpolate: "flat" }`. The refusal text of `interpolate` is unchanged.
   - README. The change reaches Rule 6.6 and §53, which the front matter already declares. `scripts/changes.ts` would pass it. One record carries one change (`CLAUDE.md`, Writing and configuration management), and the subject of proposal 0167 is an attribute that a bare result cannot carry. Proposal: record it as a second amendment (A3) of 0167 only if the owner says that the subject is "what an option value may be". Otherwise it is its own proposal.
4. Q5 (decided: option 1, A2.1; input for a new proposal and for issue #2015). Does the same reading apply to a whole-option alias (`type O = { invariant: true }`)? Recommended: yes, as its own proposal, after the owner answers.
   - Facts, measured on Main: `type ObjI = { interpolate: "flat" }`, `location<0, vec4, ObjI>` gives no diagnostic, drops the option, and the WGSL holds a stray struct line `interpolate: u32,`. `type ObjT = { invariant: true }`, the same place, gives `TS8002: Unsupported type syntax "true"` in both halves. `builtin<"position", ObjT>` gives `TS8003`, `TS8002`, `TS8020` and `TS8003`, because the second argument of `builtin` is read as the value type unless it is a type literal.
   - Action: an alias of a type literal whose members are all option names is read as options, in the third argument of `location` and in the second of `builtin`. It is not collected as a struct.
   - Cost: the alias table skips an alias of a type literal because the struct table takes it (Rule 6.9: an entry I/O struct may be a `type`). The change touches that rule and the struct collection, which are outside the front matter of 0167. `CLAUDE.md` says that a commit that reaches past its proposal needs the proposal widened first, in its own pull request, so this is a new proposal that declares Rules 6.6 and 6.9. A struct of one field named `invariant` could be read as options, and the rule must say which wins.
   - Text if yes (for that proposal). Rule 6.6: "The options of a value may be written as a type alias of the file whose members are all option names: `type Pos = { invariant: true }`, `builtin<"position", Pos>`." Surface §53: the same sentence with one example. Not written further here.

Open items, each with its reason and next action:

1. Imported aliases (A2.2, A2.6). The joined text holds the alias (measured). Open: that a reader sees it, and the editor half. Edge case not measured: an imported alias that no retained unit reaches. Next action: the implementing session runs the test of A2.7, item 2.
2. A form that TypeScript itself refuses (a cycle, `string` as the value) gives T2 or T3 beside the editor's `typescript` line. That is two diagnostics for one mistake (Rule 12.4). Next action: the implementing session records the disposition.
3. Hover and completion of the editor were not run. Next action: the implementing session runs them.
4. Which pull request implements A2. Pull request #2003 implements A1 and is a draft. A2 can ride in it, or in a pull request of its own with `Change: 0167`. Next action: the orchestrating session chooses.
5. The "Enforced by" bullet of A2.5 was not shown to the owner word for word. Next action: the implementing session shows it before its pull request is ready, or the owner accepts it with the implementation. The merge of this pull request is the orchestrating session's.
6. Amendment A3 (Q4) and the proposal for a whole-option alias (Q5). Next action: each in its own pull request. Issue #2015 holds the bug part of Q5.
7. The Document control row "Identity and status" of this proposal is stale (A2.11, F9). Next action: a pull request of its own.
8. Not run: Tint, ANGLE, any device, `bun scripts/bundle-boundary.ts`, and every "After A2" cell.

Rests on, checked one by one against `docs/owner-decisions.md` (OD-1 to OD-12):

- OD-1: "Whether a TypeScript tool accepts a form is not a criterion for the language." The editor's acceptance of `boolean` is not a reason to take it. An alias is read because its meaning is clear, not because TypeScript takes it.
- OD-3: the amendment adds no name and no code. It removes a silent drop. (A3, if written, removes the refusal of the `interpolate` alias.) It adds one sentence to Rule 6.6 and one row and one sentence to §53.
- OD-4: A2.8 shows one example before and after for each reading, and the questions give the owner the options with their costs.
- OD-6: nothing is released. No warning release is owed for a refusal of a form that was dropped (inference, from OD-6).
- OD-9: the first reason (the compiler does not implement it yet) covers the forms of A2.3 that stay unread. The second reason (no compilation gives the form its meaning) is the reason of Q2.
- OD-12: the alias is no longer refused (the owner's "지원 추가하자"). The refusal of `boolean` rests on Q2. The forms that stay unread are gaps and go on the register.
- OD-2, OD-5, OD-7, OD-8, OD-10, OD-11: not touched.
- The amendment reverses no entry. It reverses none of A1: `{ invariant: false }` stays the same as no option.

#### A2.10 Status

- The status of the proposal stays `implemented`. The rule followed is the one of A1.8: `changes/README.md` has no sentence on an amended proposal that is `implemented`, its lifecycle step 4 and the "implemented" row of its evidence table keep pending work pending, and `scripts/changes.ts` accepts `Change: 0167` for an `implemented` proposal.
- Status of A2: drafted and revised on 2026-12-04. The direction is decided (A2.1). The owner decided Q2 to Q5 on 2026-12-04 (A2.1). The independent review ran and its findings are applied (A2.11). The owner approved the changed words as shown on 2026-12-04, except the "Enforced by" bullet, which was not shown word for word. The owner approved the merge, and the merge is the orchestrating session's. No re-review ran after the findings were applied (A2.1). The implementation is not started.

#### A2.11 Independent review record

Reviewer: an AI agent (Claude, a reviewer that did not write this amendment). Date: 2026-12-04. Revision reviewed: head `d08cffb3` (base `7cb33c579`, pull request #2003 tree `06aeb153`). Verdict: needs changes before the owner's merge. No blocking error in the "today" tables. The revising session verified findings F1, F3 and F6 itself (below) and applied all nine.

Findings, and the answer to each:

1. F1. The Rule 6.6 sentence made gaps into designed refusals. Verified: a conditional type and a `typeof` query give no diagnostic today in either half. Answer: fixed. The sentence splits in three (A2.5). `boolean` is refused with the "both" reason. A form not read yet is refused as not supported yet (OD-9, first reason). The §53 row splits in the same way.
2. F2. T2 did not say "not supported yet". Answer: fixed. T3 is a new text for the forms not read yet. T2 stays for a wrong type, with one phrase deleted (A2.4).
3. F3. The gap list had two wrong entries. Verified on `7cb33c579`: a namespace member gives `TS8014` in both halves; an enum member gives `typescript 2741` in the editor and nothing in `compile()`; an indexed access gives `TS8002: Unsupported type syntax "true"` in both halves. Answer: fixed. Neither the enum nor the namespace member is a gap (A2.3, A2.7). The indexed access waits for the proposal of Q5, and A2.7 says two diagnostics are possible until then. The T3 test source is a conditional type.
4. F4. Two cross-references named the wrong open item. Answer: fixed. They name open item 2.
5. F5. The register obligation was incomplete. Answer: fixed. A2.7 names the ratchet files (`src/testing/gap-register-probes.ts`, `scripts/gap-register-baseline.json`, `docs/gap-register.md`), the row columns, and says that the rows land with the implementation. It proposes probes for `invariant` beside rows G-04 and G-07, labelled as a proposal.
6. F6. "Of the file" was untrue. Verified on `7cb33c579` with `linkProgram`: `import type { Yes as LY }` with a local `type Yes = false` gives the joined text `type lib_Yes = true`, and `invariant: lib_Yes`. An alias through an unexported alias of the library (`Y2 = Hidden`) is joined too. Answer: fixed. Imported aliases are in scope (A2.3). The texts say "that the program declares or imports", or drop the phrase. The sentences quote the author's text through `written(start, end)` of `withLinkedOrigin` (A2.4). The reader was not run, so that part is an inference.
7. F7. The readers of `invariant: true` were incomplete. Answer: fixed. A2.6 and A2.7 name `isInvariantTrue` with its three callers, `hasInvariantDecorator`, the fact that the refusal cannot come from the decorators, and the once-in-six-places scan. The vertex `location<…>` result gets T1 and not `TS8020` (A2.4, a new proposal).
8. F8. Three cells of the A2.2 table were inexact. Answer: fixed in A2.2 (cycle on Main and on the PR tree; the generic class's extra `typescript 2322` line, present on both trees). Issue #2015 says three codes for `builtin<"position", ObjT>`, and four were measured (`TS8003`, `TS8002`, `TS8020`, `TS8003`). The sentence that should change is given below.
9. F9. Housekeeping. Answer: this section is the record the README asks for. The Document control row "Identity and status" still says `status: accepted` and "the merge is not done" while the front matter says `implemented`. It is old, outside A2, and not changed here. Next action: a pull request of its own corrects it. A2.1 is rewritten in shorter sentences. Issue #2015 and A2 now describe Q5 differently (see below).
10. Item 8 of the report (implementation notes) is the list "Implementation notes" of A2.7. The test plan no longer has a cycle under `bothRefuse` (A2.7, test 8).

Texts that the review changed, shown and approved. Each is new after the owner's "승인" of 2026-12-04. The owner saw each one on 2026-12-04 and approved it as shown, except the "Enforced by" bullet, which was not shown word for word (A2.1). The approved wording is the wording that the owner saw first.

| Text                                 | Approved wording                                                                                                                                                                                                                                                                                                                | New wording                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Caused by  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Rule 6.6 sentence                    | "The value of `invariant` is read through the type aliases of the file: a type that resolves to the literal `true` is the promise, one that resolves to the literal `false` is no option, and any other type, `boolean` included, is refused (`TS8028`), because a type that is both does not say which one the program means." | "The value of `invariant` is read through the type aliases that the program declares or imports: a type that resolves to the literal `true` is the promise, and one that resolves to the literal `false` is no option. A type that resolves to `boolean` is refused (`TS8028`): a type that is both does not say which one the program means. A form that the compiler does not read yet, such as an indexed access or a conditional type, is refused (`TS8028`) as not supported yet." | F1, F6     |
| T1                                   | as in A2.4                                                                                                                                                                                                                                                                                                                      | unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | none       |
| T2                                   | "invariant is written "<written>", which the compiler does not read as true or false. It reads the literal true or false, or an alias of one declared in this file: write { invariant: true }, or write no option."                                                                                                             | "invariant is written "<written>", which the compiler does not read as true or false. It reads the literal true or false, or an alias of one: write { invariant: true }, or write no option."                                                                                                                                                                                                                                                                                           | F6         |
| T3                                   | none                                                                                                                                                                                                                                                                                                                            | "invariant is written "<written>", which is not supported yet. Write the literal true or false, or an alias of one: { invariant: true }, or write no option."                                                                                                                                                                                                                                                                                                                           | F2         |
| §53 sentence                         | "The value of `invariant` is `true` or `false`, written or through an alias of the file: `type Yes = true`, `{ invariant: Yes }` is `{ invariant: true }`."                                                                                                                                                                     | "The value of `invariant` is `true` or `false`, written or through an alias that the program declares or imports: `type Yes = true`, `{ invariant: Yes }` is `{ invariant: true }`."                                                                                                                                                                                                                                                                                                    | F6         |
| §53 rows                             | one row for `boolean` and for a form not read, with T1 and the approved T2                                                                                                                                                                                                                                                      | three rows: `boolean` with T1, another type with the new T2, a form not read yet with T3 (A2.5)                                                                                                                                                                                                                                                                                                                                                                                         | F1, F2, F6 |
| "Enforced by" bullet                 | "… refuses a value that resolves to `boolean`, or that the compiler does not read, with one `TS8028` …"                                                                                                                                                                                                                         | "… refuses a value that resolves to `boolean` with the `TS8028` of T1 and a form that the compiler does not read yet with the `TS8028` of T3 …"                                                                                                                                                                                                                                                                                                                                         | F1, F2     |
| Order of two mistakes, vertex result | none                                                                                                                                                                                                                                                                                                                            | A `@vertex` result written `location<0, vec4, { invariant: boolean }>` gets T1 and not the `TS8020` of R1. After the author writes `{ invariant: true }`, R1 gives its `TS8020` (A2.4).                                                                                                                                                                                                                                                                                                 | F7         |

Issue #2015. The sentence "The proposal is tracked in Amendment A2 of `changes/0167-bare-result-attribute-refused.md` (pull request #2014)." should read "The decision to write that proposal is recorded in Amendment A2 of `changes/0167-bare-result-attribute-refused.md` (pull request #2014); the proposal is a separate record." The sentence "`builtin<"position", O>` (it gives `TS8003`, `TS8002` and `TS8020` on `origin/main`)" should read "it gives `TS8003`, `TS8002`, `TS8020` and a second `TS8003`". The issue is not edited here.

### Amendment A3. The values of `interpolate` and `blend_src` are read through aliases (2026-12-04)

**Status of this amendment.** The drafting session wrote it on 2026-12-04 (UTC). That session is a Claude Code agent session. This line is attribution, not approval. On 2026-12-04 the owner said "승인" to Q2 to Q5 of Amendment A2, and the orchestrating session read that word as option 1 of Q4 (A3.1). On 2026-12-05 the owner said "승인" to a list that showed Q-A to Q-D with their recommendations. The orchestrating session read it as the recommended option of each (A3.1). Two independent reviews are done. The orchestrating session reads the owner's answers as covering the merge (A3.1, A3.11). The merge is the orchestrating session's. Decisions D1 to D4, Amendments A1 and A2 and the delivered configuration are not changed. The status of the proposal stays `implemented`, by the rule that A1.8 gives. The work of A3.7 is not started.

**Measurement configuration.** Date 2026-12-04. Tree: `origin/main` at `572d0807a` (the merge of pull request #2014, which holds Amendment A2). Pull request #2003 (Amendment A1) is not merged, so `{ invariant: false }` is not read yet on this tree. A3 does not depend on that.

Tools: Bun, `bothHalves` of `src/testing/both-halves.ts`, `compile()` with `readDocument` and the language service for the imported rows, scratch probes (not committed). Tint: Chrome for Testing 158.0.8127.36, WebGPU on SwiftShader, `createShaderModule` and `getCompilationInfo()`, launched with the flags of `scripts/gate-browser.ts` (software backend). C is `compile()`. E is the language service. A dash means no diagnostic. Every "After A3" cell is a proposal. It was not run, because no code is written.

**Not run:** ANGLE and any WebGL2 driver, any device, the gzip size of any bundle, and hover and completion of the editor. Tint was also not run on a module that holds an alias, because no compiler reads one yet.

#### A3.1 The owner's decisions (fact)

Decision on Q4 of Amendment A2 (see A2.1 and A2.9, item 3):

- Date: 2026-12-04. The orchestrating session showed the owner the question in the conversation. The record is relayed: the session that records this did not read the owner's own message. The question: does the same reading apply to the values of `interpolate` and `blend_src`?
- Option 1, recommended: yes, one rule for the three options. The reader of A2.6 is the same. Record it as Amendment A3.
- Option 2: `invariant` only this time.
- The owner's word: "승인", once, for the four questions Q2 to Q5.
- Reading of the orchestrating session (inference, not the owner's words): option 1 of Q4. A3 is written under that reading.

Decision of 2026-12-05 on Q-A to Q-D:

- Date: 2026-12-05. The orchestrating session showed the owner a list in the conversation. The list held the questions of A3 (Q-A to Q-D) and of proposal 0171 (Q1 to Q7), each with its recommendation. Question Q2 of 0171 had none. The record is relayed: the session that records this did not read the owner's own message.
- The questions and the options are those of A3.10, as shown. Each recommended option is the first one.
- The owner's word: "승인".
- Reading of the orchestrating session (inference, not the owner's words): the recommended option of each question that had one. For A3 that is Q-A yes, Q-B yes, Q-C yes and Q-D yes. The word is not read as an answer to Q2 of proposal 0171, which stays open.
- Consequences:
  - Q-A yes: a union of literals is refused. The sentence S28 stays for `interpolate`, and text TB1 is added for `blend_src`.
  - Q-B yes: a refused value is reported first.
  - Q-C yes: texts TI3, TB1, TB2 and TB3.
  - Q-D yes: an alias of the whole pair is read.
- The word "승인" is not read as a separate approval of the merge. The next record gives the basis for the merge.

Decision of 2026-12-05 on the rules of decision (fact, relayed):

- Date: 2026-12-05, after the answers to Q-A to Q-D. The owner asked why the answers needed the owner's opinion, and said that the rules should be thought over again. The orchestrating session proposed five changes to the rules. Two of them bear on A3.
- Change 4, as shown: "when the owner answers the questions of a proposal, the answer covers the merge once the reviews and the checks pass; no separate merge".
- Change 1, as shown, with the sentence: "뜻이 하나로 정해지는 형태는 읽는다. 뜻이 없거나 둘 이상인 형태는 이유를 말하는 문장으로 거절한다. 어떤 형태도 말없이 버리지 않는다."
- The owner's word: "네".
- These changes are being recorded as entries OD-13 and OD-14 of `docs/owner-decisions.md`, in a pull request of their own. That pull request is not merged. This record does not rely on the entries as merged text.
- Reading of the orchestrating session (inference, not the owner's words): the owner's answers to Q-A to Q-D cover the merge of A3. Two independent reviews ran (A3.11).
- Open item 9 (a quoted member name) was not shown to the owner as a question. It rests on change 1: a quoted key has one meaning, so the compiler reads it. The owner sees it in the merge report.

#### A3.2 What the compiler and the editor read today (fact)

Mechanism, read at `572d0807a`:

- `literalOf` of `src/compiler/ts/attribute-types.ts` takes a type node and returns its literal only when the node is a literal type node. It resolves no alias. `typeDecoratorsOfType` calls it for the value of `interpolate` (one node, or each element of a tuple) and of `blend_src`. It builds a synthetic decorator from the literals that it got. A value that gives no literal makes a decorator with no argument.
- `interpolateDecoratorArg` of `src/compiler/ts/builtin-check.ts` reads such a decorator. A decorator with no usable argument gets the one `TS8028` sentence `interpolate takes a type, and optionally a sampling, as strings: …`. That is why every unreadable value gives the same sentence, an alias included. A tuple whose first element is an alias loses it: the second string is then read as the type (row I13).
- `numberDecorator` of `src/compiler/ts/structs/entry-io.ts` reads `blend_src` as a numeric literal only. A value that is not one gives no argument, and the field has no `@blend_src`. The struct check then says something about slots, not about the value (rows B2 to B6).
- `refuseBlendSource` of `src/compiler/ts/lower/return-location.ts` refuses every `blend_src` member of a bare fragment result, by the written text. It reads no value.
- `checkLocationType` of `src/compiler/ts/builtin-check.ts` refuses an integer with a non-flat interpolation, by the string that `interpolateDecoratorArg` returns. An alias that the reader drops never reaches it (row I19).
- The ambient type of the options is `{ readonly interpolate?: "perspective" | "linear" | "flat" | readonly [type: …, sampling: …]; readonly blend_src?: 0 | 1 }`. TypeScript resolves aliases when it checks it. That is why E takes an alias of a literal and a union of literals with no `typescript` line, and refuses `string`, `number` and `2`.
- The linker joins an imported alias into the one source text that the front end reads (A2.2). Rows I17 measure this for `interpolate`.

The places measured for `interpolate` are three. The first is a bare fragment result (`fres`). The second is a field of the struct that a vertex entry returns (`vstruct`). The third is a fragment parameter (`fpar`), written the same way as the vertex field, so that the interstage check of Rule 6.6 agrees. The result is the same in the three places unless a row says so. When both the vertex field and the fragment parameter write the value, each site gets its own `TS8028`. `blend_src` is measured on a struct of two fields `a` and `b` at `location<0, vec4>` (`pair`). It is also measured on a bare result (`bare`). A struct field of a fragment input and a vertex parameter were not measured.

Table 1. `interpolate` (`I` rows). The sentence "S28" is `interpolate takes a type, and optionally a sampling, as strings: { interpolate: "flat" } or { interpolate: ["linear", "centroid"] }.` under `TS8028`, in both halves.

| Row | Spelling of the value                                                                                                                                                                                                                                 | Main: C, E, emit                                                                                                                                                                                                                                                                           |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| I1  | `"flat"`                                                                                                                                                                                                                                              | C -. E -. `@interpolate(flat)`                                                                                                                                                                                                                                                             |
| I2  | `["linear", "centroid"]`                                                                                                                                                                                                                              | C -. E -. `@interpolate(linear, centroid)`                                                                                                                                                                                                                                                 |
| I3  | `type S = "flat"`, `S`                                                                                                                                                                                                                                | S28 in both halves. No module                                                                                                                                                                                                                                                              |
| I4  | a chain `type S0 = "flat"`, `type S = S0`; parentheses `type S = ("flat")`                                                                                                                                                                            | S28 in both halves                                                                                                                                                                                                                                                                         |
| I5  | `"flat" \| "linear"` as `S`                                                                                                                                                                                                                           | S28 in both halves                                                                                                                                                                                                                                                                         |
| I6  | `type S = string`                                                                                                                                                                                                                                     | C S28. E `typescript 2344` and S28                                                                                                                                                                                                                                                         |
| I7  | `type S = number`                                                                                                                                                                                                                                     | as I6                                                                                                                                                                                                                                                                                      |
| I8  | `type S = "bogus"`                                                                                                                                                                                                                                    | C S28 (the sentence of row I3, not the sentence that names `"bogus"`). E `typescript 2344` and S28. The literal `"bogus"` gives C `interpolate type "bogus" is not one WGSL has: perspective, linear, flat.`                                                                               |
| I9  | an indexed access: `type K = { v: "flat" }`, `type S = K["v"]`, and `K["v"]` written in place                                                                                                                                                         | S28 in both halves                                                                                                                                                                                                                                                                         |
| I10 | a conditional type: `type S = true extends true ? "flat" : "linear"`                                                                                                                                                                                  | S28 in both halves                                                                                                                                                                                                                                                                         |
| I11 | `typeof k`, with `declare const k: "flat"` and `type S = typeof k`                                                                                                                                                                                    | S28 in both halves, beside a `TS8099` that the probe's `declare const` draws (an artefact: `declare "k" must be uniform<T>, storage<T>, a texture, a sampler or override<T>.`)                                                                                                             |
| I12 | a cycle `type S = T`, `type T = S`                                                                                                                                                                                                                    | C S28. E `typescript 2456` twice, then S28                                                                                                                                                                                                                                                 |
| I13 | `[S, "centroid"]`, with `type S = "linear"`                                                                                                                                                                                                           | C and E `TS8028`: `interpolate type "centroid" is not one WGSL has: perspective, linear, flat.` The alias is dropped, so the sampling is read as the type                                                                                                                                  |
| I14 | `["linear", C]`, with `type C = "centroid"`                                                                                                                                                                                                           | C -. E -. `@interpolate(linear)`. The sampling is dropped with no word. The literal pair emits `@interpolate(linear, centroid)`                                                                                                                                                            |
| I15 | `[S, C]`, both aliases                                                                                                                                                                                                                                | S28 in both halves                                                                                                                                                                                                                                                                         |
| I16 | an alias of the whole pair: `type P = ["linear", "centroid"]`, and the same with `readonly`                                                                                                                                                           | S28 in both halves                                                                                                                                                                                                                                                                         |
| I17 | an imported alias: `import type { Flat as LF } from "./lib.shade.ts"` with `export type Flat = "flat"`; the same through an unexported `type Hidden = "flat"`; `export type Flat = "flat" \| "linear"`; the same name `Flat` declared locally as well | S28 in both halves, in each of the four                                                                                                                                                                                                                                                    |
| I18 | a string enum member `E.F`; a namespace member `N.F`; a generic alias `Id<"flat">`                                                                                                                                                                    | `E.F`: `TS8003` (`Enum member "E.F" has a string value, which no GPU type holds. …`) and S28 in both halves. `N.F`: `TS8014` (`A namespace holds functions, constants, classes and namespaces; a type inside "N" has no flattened form. …`) and S28. `Id<"flat">`: S28                     |
| I19 | on a `u32` field: `"perspective"`; `type S = "perspective"`, `S`; `"flat"`; `type S = "flat"`, `S`                                                                                                                                                    | `"perspective"`: `TS8003` in both halves: `"VOut.id" is "u32" at a location, so its interpolation is "flat"; "perspective" is not one an integer has. Drop the interpolate option — it is derived from the type — or send an f32.` The alias of it: S28. `"flat"`: -. The alias of it: S28 |
| I20 | `{ interpolate: "flat" }` on `builtin<"position", …>`                                                                                                                                                                                                 | C -. E `typescript 2741`. Surface §53 says that it is refused. It is not refused in C. This row is outside A3 (A3.10, open item 4)                                                                                                                                                         |

Findings:

- F1. An alias that resolves to a valid value is refused with a sentence that says the author wrote the wrong thing (rows I3, I4, I17). OD-12 names this refusal a gap.
- F2. An alias in the sampling place is dropped with no word (row I14). An alias in the type place makes the next string a type (row I13). The program runs with a meaning that the author did not write.
- F3. An alias of a non-literal gets the same sentence as a valid one. The sentence cannot say which part is wrong (rows I5 to I12).
- F4. An alias of a valid pair is refused (row I16).
- F5. The integer check (row I19) never sees an alias. After the reader, an integer with an alias of `"perspective"` must reach it.

Table 2. `blend_src` (`B` rows). "P" is the struct `P` of two fields. "SLOT" is `TS8010`: `Struct "P" puts "a" and "b" both at location<0, …>; each slot carries one value.` "ONLY1" is `TS8010`: `Struct "P" declares { blend_src: 1 } and not { blend_src: 0 }; a dual-source blend mixes two colours, so both sit at the same location<…>.` The last sentence continues in the source with the text that the program prints today; the table shortens it after "…>.".

| Row | Spelling                                                                                                                                                                                                                                                                                                        | Main: C, E, emit                                                                                                                                                                                                                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B1  | the pair `{ blend_src: 0 }`, `{ blend_src: 1 }`                                                                                                                                                                                                                                                                 | C -. E -. `enable dual_source_blending;`, `@blend_src(0)`, `@blend_src(1)`                                                                                                                                                                                                                       |
| B2  | the pair as aliases `type Z = 0`, `type O = 1`, and as a chain `Z0`, `Z`; as `type Z = 0 \| 1` and `type O = 1`; as `type Z = true extends true ? 0 : 1`; as a cycle `Z = Y`, `Y = Z`                                                                                                                           | SLOT in both halves, and for the cycle `typescript 2456` twice before it in E. The text says nothing of `blend_src`                                                                                                                                                                              |
| B3  | an indexed access: `type K = { v: 0 }`, `type Z = K["v"]`                                                                                                                                                                                                                                                       | `TS8002` (`Unsupported type syntax "0".`) and SLOT, in both halves. The cause is issue #2015: the alias of a type literal is read as a struct                                                                                                                                                    |
| B4  | one alias and one literal: `{ blend_src: Z }` with `type Z = 0`, and `{ blend_src: 1 }`; and the mirror                                                                                                                                                                                                         | ONLY1 in both halves, naming the one that the author wrote as a literal. The author wrote both                                                                                                                                                                                                   |
| B5  | one field only, `{ blend_src: 0 \| 1 }`; one field only, `{ blend_src: Z }`, `type Z = 0`                                                                                                                                                                                                                       | C -. E -. No `@blend_src`. Nothing is said. The value is dropped                                                                                                                                                                                                                                 |
| B6  | `number`, written or as an alias; the literal `2` beside the literal `1`; an alias `type Z = 2` beside the literal `1`; a numeric enum member `E.Z` with `enum E { Z = 0 }`                                                                                                                                     | The literal `2`: `TS8010` in both halves: `blend_src takes 0 or 1 — the two sources a dual-source blend mixes — not 2.` and in E `typescript 2344` too. `number` and the alias `Z = 2`: ONLY1 or SLOT, because the value is dropped, and in E `typescript 2344` too. `E.Z`: ONLY1 in both halves |
| B7  | `{ blend_src: 1 }` and `{ blend_src: O }` with `type O = 1`: unchanged, the bare-result sentence quotes what the author wrote. `{ blend_src: O }` with `type O = 0 \| 1`, the third spelling: one `TS8028`, text TB1 (A3.4, test 7), and no bare-result sentence (Q-B). Today it gives the bare-result `TS8028` |

Findings:

- F6. An alias that resolves to `0` or `1` is not read. The refusal that follows says something about slots, or about the other field (rows B2, B4). The author wrote a valid pair.
- F7. A union of literals, and an alias, on one field are dropped with no word (row B5). It is the same silent drop that A2 closes for a non-literal `boolean`.
- F8. The sentences of rows B2 and B4 do not name the option. A value that is not read has no sentence of its own.

Table 3. Tint, measured on 2026-12-04 (Rule 12.6, Rule 13.3). The module text is what `compile()` emits for the literal form (rows I1, I2, B1). Where the compiler refuses the form before it emits, the module is hand-written WGSL. The WebGPU adapter of this run lists no `dual-source-blending` feature, so the `blend_src` rule itself was not reached.

| Row | WGSL                                                                                                            | Tint                                                                                                         |
| --- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| T1  | `@location(0) @interpolate(flat) vec4<f32>` as a fragment result (emit of I1)                                   | accepted                                                                                                     |
| T2  | the vertex struct with `@interpolate(flat) uv: f32` and the fragment parameter with it (emit of I1, two stages) | accepted                                                                                                     |
| T3  | `@interpolate(linear)` on a fragment result (the emit of I14, with the sampling dropped)                        | accepted                                                                                                     |
| T4  | no `@interpolate`, the form that a dropped value gives (rows I14, B5 for the same kind of loss)                 | accepted                                                                                                     |
| T5  | `@interpolate(perspective, centroid)`                                                                           | accepted                                                                                                     |
| T6  | `@interpolate(flat, either)`                                                                                    | accepted                                                                                                     |
| T7  | `@interpolate(flat, centroid)`                                                                                  | `flat interpolation can only use 'first' and 'either' sampling parameters`                                   |
| T8  | `@interpolate(bogus)`                                                                                           | `expected interpolation type name` and `Possible values: 'flat', 'linear', 'perspective'`                    |
| T9  | a `u32` vertex output with no `@interpolate`                                                                    | `integral user-defined vertex outputs must have a '@interpolate(flat)' attribute`                            |
| T10 | a `u32` vertex output with `@interpolate(perspective)`                                                          | `interpolation type must be 'flat' for integral user-defined IO types`                                       |
| T11 | a `u32` vertex output with `@interpolate(flat)`                                                                 | accepted                                                                                                     |
| T12 | the pair of B1 as emitted, with `enable dual_source_blending;`                                                  | `extension 'dual_source_blending' is not allowed in the current environment` (the adapter lacks the feature) |
| T13 | the same pair without the `enable` line                                                                         | `use of '@blend_src' requires enabling extension 'dual_source_blending'`                                     |
| T14 | `@blend_src(2)` with the `enable` line                                                                          | the same sentence as T12                                                                                     |
| T15 | two slots at `@location(0)` with no `@blend_src`                                                                | `'@location(0)' appears multiple times`                                                                      |

Reading of Table 3 (inference):

- The refusals of A3 that stand for a Tint error are the ones that exist today. They are the sampling of a type (T7), the type name (T8) and the integer with a non-flat type (T10). The reader feeds them the resolved value, so an alias of a bad value gets the same sentence as the literal (A3.3).
- The refusals of a union, a non-literal and a form that is not supported yet stand for no Tint error. T4 shows that Tint accepts the module that drops the value. The reason to refuse is the program's meaning. No single attribute is the meaning of a union (OD-9, second reason). Or the compiler does not implement the form yet (OD-9, first reason).
- A valid neighbour is T1, T2, T3, T5, T6 and T11. An alias that resolves to the same literal emits the same module (A3.6, test 1).
- Not measured on Tint: the `blend_src` pair rule, because the adapter lacks the feature. Surface §53 says the same. That stays as it is.

Facts added on 2026-12-05, measured on `origin/main` at `25529b761` with `bothHalves` (A3.2 rows keep their commit):

- K-1. A quoted key `{ "interpolate": "flat" }` on a bare fragment result gives no diagnostic in either half and no `@interpolate`. The identifier form gives `@interpolate(flat)`.
- K-2. `{ "blend_src": 1 }` on a bare fragment result gives no diagnostic in either half and no module attribute. The identifier form gives the bare-result `TS8028`: `The result of "fs" writes { blend_src: 1 }; a dual-source blend mixes two colours, so both sit at the same location<…>. …`
- K-3. A pair `{ "blend_src": 0 }` and `{ "blend_src": 1 }` on two fields gives `TS8010` in both halves: `Struct "P" puts "a" and "b" both at location<0, …>; each slot carries one value.` The quoted keys are dropped.
- K-4. `{ "invariant": true }` on a vertex result gives no diagnostic and no `@invariant` on that commit.
- K-5. Pull request #2018 (the implementation of Amendment A2, head `165b862b`) reads a quoted `"invariant"` as the same member. This fact was reported by the orchestrating session. This session did not read that head.

#### A3.3 The rule, and the result of each spelling after it (proposal)

Rule. The program declares or imports aliases. The values of `interpolate` and `blend_src` are read through them, to the resolved type, as the value of `invariant` is read (A2.3).

1. `interpolate`: a type that resolves to one string literal is read as that string. A type that resolves to a tuple of two such types is read as that pair, each element read through aliases too. An alias of the whole pair is such a type. The checks that exist today then apply to the resolved text and to nothing else. They are the type name, the sampling of the type, the integer with a non-flat type, and the WebGL2 tier.
2. `blend_src`: a type that resolves to the literal `0` or `1` is read as that number.
3. A type that resolves to more than one literal (`"flat" | "linear"`, `0 | 1`) is refused with `TS8028` (A3.4). Today this is the sentence S28 for `interpolate` and no word for `blend_src`.
4. A literal that WGSL does not take (`"bogus"`, `2`), written or through an alias, is refused with the sentence that the literal gets today: `interpolate type "bogus" is not one WGSL has: …`, or `blend_src takes 0 or 1 — … — not 2.` An alias that resolves to a literal is read as that literal, so it gets the literal's sentence.
5. Another type (`string`, `number`, `undefined`) and a cycle are refused with `TS8028`: the existing sentence S28 for `interpolate`, and text TB2 for `blend_src` (A3.4).
6. A form that is not supported yet is refused with `TS8028` as not supported yet (A3.4, texts TI3 and TB3).

7. A member name written as a string literal is the same member as the identifier, for `interpolate` and `blend_src`: `{ "interpolate": "flat" }` is `{ interpolate: "flat" }`. This item was added after the owner's answer. It was not shown to the owner as a question. It rests on change 1 of the decision of 2026-12-05 in A3.1: a quoted key has one meaning, so it is read (open item 9). A2 gives `invariant` the same reading in pull request #2018.

Scope, the same as A2.3, so that the owner's "add the support" is not narrowed in silence:

- In scope: a non-generic alias that the program declares, or imports from another shader file. Also in scope: a chain of such aliases, parentheses, a tuple of two aliases, an alias of the whole tuple, and `readonly` on a tuple.
- Not supported yet, refused with text TI3 or TB3: an indexed access, a conditional type, a `typeof` query and an enum member (next item). An indexed access of a type literal gives `TS8002` today for `blend_src` (row B3), and may give two diagnostics until the proposal of issue #2015.
- A gap, refused with text TI3 or TB3: an enum member (`E.F` for `interpolate`, `E.Z` for `blend_src`). TypeScript accepts it (measured: no `typescript` line in rows I18 and B6). Today it gives `TS8003` and S28, or `TS8010`. The `TS8003` of row I18 comes from another reader, so a second diagnostic can stay (A3.10, open item 2).
- Not a gap, no new text: a namespace member. It gives `TS8014` today, and S28 beside it is a second diagnostic for one mistake (A3.10, open item 2). Amendment A2 gave it the same reading (A2.3).
- Already refused, unchanged: a generic alias (`TS8010`) and a generic class (`TS8035`).
- Not changed: the decorated form `@interpolate("flat")`, which stays as it is until the release that refuses it (surface §53).

After A3, both halves (proposal, not run):

| Spelling                                               | After A3                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| I1, I2                                                 | unchanged                                                                                                                                                                                                                                                                                                    |
| I3, I4, I17 (first, second and fourth spelling)        | the same emit as the literal: `@interpolate(flat)`. No diagnostic. The same module bytes as I1                                                                                                                                                                                                               |
| I17, the third spelling, `"flat" \| "linear"` imported | S28 (A3.4), naming nothing new                                                                                                                                                                                                                                                                               |
| I5                                                     | S28, unchanged (Q-A)                                                                                                                                                                                                                                                                                         |
| I6, I7                                                 | S28 in C and in E, unchanged. E keeps `typescript 2344` (open item 2)                                                                                                                                                                                                                                        |
| I8                                                     | the sentence of the literal `"bogus"`: `interpolate type "bogus" is not one WGSL has: perspective, linear, flat.` E keeps `typescript 2344` (open item 2)                                                                                                                                                    |
| I9, I10, I11                                           | one `TS8028`, text TI3, naming the written text. I11 keeps the `TS8099` of the probe's `declare`                                                                                                                                                                                                             |
| I12                                                    | S28, unchanged. E keeps `typescript 2456` twice                                                                                                                                                                                                                                                              |
| I13                                                    | no diagnostic: `S` is `"linear"` and `"centroid"` is the sampling. The emit is `@interpolate(linear, centroid)`                                                                                                                                                                                              |
| I14                                                    | the emit is `@interpolate(linear, centroid)`                                                                                                                                                                                                                                                                 |
| I15, I16                                               | the emit of the pair                                                                                                                                                                                                                                                                                         |
| I18                                                    | `E.F`: one `TS8028`, text TI3, beside the `TS8003`. `N.F`: unchanged, `TS8014` and S28. `Id<"flat">`: unchanged                                                                                                                                                                                              |
| I19                                                    | `"perspective"` through an alias: the `TS8003` of the literal, with the same text. `"flat"` through an alias: no diagnostic, `@interpolate(flat)`                                                                                                                                                            |
| B1                                                     | unchanged                                                                                                                                                                                                                                                                                                    |
| B2, first three                                        | the first spelling (aliases, chain): the pair is read, the emit of row B1, no diagnostic. The second (`Z = 0 \| 1`): one `TS8028`, text TB1. The third (the conditional type): one `TS8028`, text TB3 (A3.3). The fourth (the cycle): one `TS8028`, text TB2, in each half, and in E `typescript 2456` twice |
| B3                                                     | unchanged until the proposal of issue #2015, then text TB3                                                                                                                                                                                                                                                   |
| B4                                                     | the pair is read: the emit of row B1                                                                                                                                                                                                                                                                         |
| B5                                                     | one `TS8028`, text TB1 (union) for `0 \| 1`; for the alias `Z = 0` on one field, the same as the literal `0` on one field                                                                                                                                                                                    |
| B6                                                     | `number`: one `TS8028`, text TB2, and E keeps `typescript 2344`. The literal `2` stays as it is: the `TS8010` sentence above, and E keeps `typescript 2344`. The alias `Z = 2` resolves to the literal `2` and gets that same `TS8010` sentence. `E.Z`: one `TS8028`, text TB3                               |
| B7                                                     | unchanged: the text quotes what the author wrote                                                                                                                                                                                                                                                             |

For the literal `0` on one field, the table says "the same as the literal". The literal `0` on one field gives ONLY1 today only when the other literal is missing, as row B4 shows for `1`. A3 does not change that.

#### A3.4 The diagnostics (proposal)

- Code: `TS8028` (`ATTRIBUTE_NAME`) for the four new texts. No new code. Reason: A2.4 gives it, and the existing sentence of `interpolate` already uses it for a value that is not written as WGSL's text. `codes: []` stays.
- Rule 12.5: the text is part of the contract. A later change to it is a change to the surface.
- What the sentences quote: the text that the author wrote, the same way as A2.4. The quoted text comes from the author's source through `written(start, end)` inside `withLinkedOrigin` (`src/compiler/ts/written-context.ts`), because the linker renames an imported alias on a clash (A2.2).
- Four new texts. No sentence of `interpolate` that exists today changes. These sentences stay word for word: S28, `interpolate type "<x>" is not one WGSL has: …`, `interpolate type "<x>" takes the sampling …`, the `TS8003` of an integer, and the bare-result `TS8028` of `blend_src`.

- TI3, for an `interpolate` value in a form that is not supported yet (an indexed access, a conditional type, a `typeof` query, an enum member). `<written>` is the text of the value:

  `interpolate is written "<written>", which is not supported yet. Write the type as a string, "flat", "linear" or "perspective", or an alias of one: { interpolate: "flat" }.`

- TB1, for a `blend_src` value that resolves to more than one literal (`0 | 1`, an alias of it):

  `blend_src is written "<written>", which is more than one value: it takes the literal 0 or 1. A type that allows either does not say which one the program means. Write { blend_src: 0 } or { blend_src: 1 }.`

- TB2, for a `blend_src` value that is another type, such as `number`, or a cycle:

  `blend_src is written "<written>", which the compiler does not read as 0 or 1. It reads the literal 0 or 1, or an alias of one: write { blend_src: 0 } or { blend_src: 1 }.`

- TB3, for a `blend_src` value in a form that is not supported yet:

  `blend_src is written "<written>", which is not supported yet. Write the literal 0 or 1, or an alias of one: { blend_src: 0 } or { blend_src: 1 }.`

- The sampling place of a pair. TI3 and S28 apply to an element of a pair as they apply to the whole value, and `<written>` is the element's text.
- Rule 12.4, one diagnostic for one mistake. A value that is refused is reported first, as A2.4 says for `invariant`. A bare result written `{ blend_src: <value> }` where the value is refused gets the text of the value. The bare-result sentence comes after the author writes a valid value. This is new (A3.10, Q-B).
- A union of `interpolate` literals keeps S28. Q-A is decided: no text of its own for an `interpolate` union (A3.1, the orchestrating session's reading of the owner's answer of 2026-12-05).

#### A3.5 The text of Rule 6.6 and of surface §53 (proposed text)

Rule 6.6. After the sentences of A2.5, one sentence is added. A1 and A2 are not merged into the paragraph on `origin/main` yet, so the position is given by the sentence before it:

> The values of `interpolate` and `blend_src` are read the same way: a type that resolves to one string, or to a pair of two, for `interpolate`, and to the literal `0` or `1` for `blend_src`, is that value. A type that resolves to more than one literal, or to another type, is refused (`TS8028`). A form that is not supported yet, such as an indexed access or a conditional type, is refused (`TS8028`) as not supported yet.

"Enforced by" gains one bullet, after the bullet of A2.5:

> - `src/compiler/ts/lower/function-signature/option-value-alias.test.ts`, which reads the values of `interpolate` and `blend_src` through an alias, a chain, an imported alias and a pair. It refuses a union, another type, a cycle and a form that is not supported yet with the `TS8028` of A3.4. It holds the alias form to the module of the literal form, in both halves (change 0167, Amendment A3).

The test file needs a `Verifies: Rule 6.6` tag for `bun run reqs:sync` (D-k of proposal 0168).

Surface §53, the paragraph that begins "**`interpolate`, `invariant` and `blend_src` are attributes an author writes.**". One sentence is added after the sentence of A2.5 about `invariant`:

> The values of `interpolate` and `blend_src` are read the same way: `type S = "flat"`, `{ interpolate: S }` is `{ interpolate: "flat" }`, and `type Z = 0`, `{ blend_src: Z }` is `{ blend_src: 0 }`.

Surface §53, "What is refused". Before: the table has no row for a value of `interpolate` that is not read, and no row for the value of `blend_src`. After A3, two rows, after the `TS8010` row for `{ invariant: true }`:

> | a value of `interpolate` in a form that is not supported yet: an indexed access, a conditional type, a `typeof` query, an enum member | `TS8028`: `interpolate is written "typeof k", which is not supported yet. Write the type as a string, "flat", "linear" or "perspective", or an alias of one: { interpolate: "flat" }.` |
> | a value of `blend_src` that is not the literal 0 or 1, or an alias of one: `{ blend_src: 0 \| 1 }`, `{ blend_src: number }`, an indexed access, an enum member | `TS8028`: `blend_src is written "Z", which is more than one value: it takes the literal 0 or 1. A type that allows either does not say which one the program means. Write { blend_src: 0 } or { blend_src: 1 }.` The other types get TB2, and a form that is not supported yet gets TB3 (A3.4) |

The `interpolate` row that says `{ interpolate: "perspective" }` on a `u32` varying is refused stays. No other sentence of §53 changes. The front matter of this proposal needs no edit: `rules` lists `6.6`, `surface` lists 3 and 53, and `codes` stays empty.

#### A3.6 How both halves read it (proposal)

- One reader. It is the reader of A2.6 (`optionValueOf` in A2, a name for the proposal). A2.6 gives it the result `true`, `false`, `boolean`, `unreadable` or `unsupported`. A3 widens the result to the resolved literal node, so that one reader serves the three options. For a type node the widened reader returns one of five results: the literal node that it resolves to, a tuple of resolved nodes, "more than one literal", "another type" (with the resolved text), or "not supported yet". It uses `aliasTargetsOf` of `src/compiler/ts/type-map.ts` and the cycle guard of A2.6. It makes no TypeScript checker.
- Callers (read at `572d0807a`):
  - `literalOf` of `attribute-types.ts` calls the reader. The synthetic decorator then holds the resolved literal. `numberDecorator` of `structs/entry-io.ts`, `interpolateDecoratorArg` of `builtin-check.ts` and the integer check read that decorator and need no second change.
  - The refusals of A3.4 are made where the reader reports "more than one literal", "another type" or "not supported yet". They cannot come from the decorators, because a decorator holds a literal or nothing. They come from one scan of the member type nodes of `interpolate` and `blend_src` in each place, as A2.6 does for `invariant`.
  - `refuseBlendSource` of `lower/return-location.ts` reads no value today. After A3 it reports the value refusal first (A3.4).
- The editor takes the refusals from the compiler diagnostics through the language service, as A2.6 says. The ambient type is unchanged. TypeScript accepts an alias of a literal and a union, so the editor reports the `TS8028` sentence and nothing else for them. For `string`, `number` and a cycle, TypeScript refuses the value itself, and its line stands beside the sentence (open item 2). Both halves read an alias through one reader of the compiler, and Rule 12.7 holds by construction.
- Imported aliases. The linker joins them (A2.2, measured for `invariant`; rows I17 show the same refusal today). Open: a reader that sees them (A2.9, open item 1).
- Narrowing the ambient type is not a choice. A narrowing that refuses a union would also refuse an alias that TypeScript resolves, and it cannot name the sentence.

#### A3.7 What it touches, the tests and the bundles

- Rule 6.6: one sentence and one "Enforced by" bullet (A3.5). `rules: ['6.6']` is declared.
- Surface §53: one sentence and two rows (A3.5). `surface` already lists 53.
- `docs/language-service-api.md`, row `TS8028`: the clause of A2.7 covers the option-value refusals. It names `invariant`, `interpolate` and `blend_src` after A3. It is not a proposal criterion.
- `codes`, `exports`, `exports-removed`, `examples`, `names`: none. `downstream`: stays empty (A3.8).
- `CHANGELOG.md`: one entry.
- `reqs/`: the items of Rule 6.6 need `bun run reqs:sync`, `python scripts/doorstop-check.py -C` and a person's review.
- Code (proposal), five parts:
  - the reader (A2.6, widened);
  - `attribute-types.ts` (`literalOf`);
  - the scan of the three places for the refusals of A3.4;
  - `lower/return-location.ts` (`refuseBlendSource`, the order of two mistakes);
  - the four new texts, in a file of their own.
- Implementation notes. `src/compiler/ts/builtin-check.ts` has 538 lines and stands in `scripts/file-size-baseline.json`. It must not grow. `src/compiler/ts/attribute-types.ts` has 175 lines. No comment line in `src/` except a `Why:` comment. `scripts/comment-baseline.json` must not rise. The new test carries `Verifies: Rule 6.6`.

Gap register. A3 adds no row. The rows land with the implementation, in the same pull request, because `src/gap-register-ratchet.test.ts` fails a refusal that has no row (A2.7).

- The forms that are not supported yet are an indexed access, a conditional type, a `typeof` query and an enum member, each for `interpolate` and for `blend_src`. That is eight probes in `src/testing/gap-register-probes.ts`. Two more files need entries: in `scripts/gap-register-baseline.json` and an OD-12 citation in `docs/gap-register.md`.
- Rows G-04 and G-07 cover a conditional type and `typeof` in general, with the answer `TS8002`. For these options the answer today is S28 (rows I10, I11). The implementing session decides whether the two rows need a sentence for the option values or rows of their own.
- The indexed access of a type literal waits for the proposal of issue #2015 (rows B3, I9).
- A union of literals is not a gap. It stands on OD-9, second reason, and on the rule sentence of A3.5. Its citation is the orchestrating session's reading of the owner's answer of 2026-12-05 to Q-A (A3.1).

Tests, both halves, in `option-value-alias.test.ts`:

1. `bothTake` for an alias, a chain, parentheses, a tuple of two aliases and an alias of the whole pair, for `interpolate` in the three places. The emit equals, byte for byte, the emit of the literal form (WGSL and GLSL ES 3.00).
2. `bothTake` for `Z`, `O` and a chain of `blend_src` in a struct pair, with the emit equal to row B1. The same test covers the mixed pairs of row B4.
3. `bothTake` for an alias imported from another shader file, with `readDocument`, for `interpolate` and for `blend_src`. The quoted text, when a refusal names it, must be the author's alias name.
4. `bothRefuse` with the existing sentences, in three cases:
   - an alias of `"perspective"` on a `u32` field (row I19): the `TS8003` sentence;
   - an alias of `"bogus"`: the sentence of the literal `"bogus"`;
   - the pair `["flat", C]` with `type C = "centroid"`: the sentence of the sampling.
5. `bothRefuse` with `TS8028` and the full text TI3 for a conditional type and a `typeof` query, for `interpolate`, in the three places. The source avoids the struct path.
6. `bothRefuse` with `TS8028` and the full texts TB1, TB2 and TB3 for `0 | 1`, `number` and a conditional type, for `blend_src`. The places are a struct pair and one field.
7. A test that a bare result written `{ blend_src: 0 | 1 }` gives one diagnostic, text TB1 (A3.4).
8. `bothTake` for the literals as they are today (rows I1, I2, B1).
9. A cycle and `string` are not `bothRefuse` cases: TypeScript gives its own line beside the front end's line, and `bothRefuse` needs the exact list. A separate test pins the lines (open item 2).
10. Tint, once, with its valid neighbours (Rule 13.3). The alias forms of tests 1 and 2 are compared to the literal forms, so one Tint run of the literal modules covers both. The measured text of Table 3 goes into the pull request.
11. `bothTake` for a quoted member name, `{ "interpolate": "flat" }` and a pair `{ "blend_src": 0 }`, `{ "blend_src": 1 }`, with the emit equal to the identifier form. `bothRefuse` for `{ "blend_src": 1 }` on a bare result with the bare-result `TS8028` (open item 9).
12. `bothRefuse` with `TS8028` and the full text TI3 for an indexed access of `interpolate` (row I9), in the three places.
13. `bothRefuse` for an enum member. `E.F` for `interpolate` gives `TS8028` with the full text TI3 beside the `TS8003` of row I18. `E.Z` for `blend_src` (row B6) gives `TS8028` with the full text TB3.

Bundles. Fact: `scripts/bundle-boundary.ts` refuses the front end in the bundles that it measures (A2.7). The reader lives in `src/compiler/ts/`, so no budget of `scripts/bundle-budget.json` can grow from it (inference). Not run: `bun scripts/bundle-boundary.ts`. If the implementation places the reader outside `src/compiler/ts/`, the check must run before the pull request is ready.

#### A3.8 What the site and the editor owe, and the downstream search

- Site (`typeshade/web`, `apps/typeshade`). The page of the attribute types repeats surface §53. The entry is in `src/i18n/en.ts` and `ko.ts`. It begins "A field of an entry input or output says how it binds to the pipeline in its type." No sentence of the page states the old refusal as a rule. No change is owed.
  - The page may add one sentence in English and in Korean after the implementation.
  - The page of the pipeline sample writes `{ interpolate: "flat" }` as a literal. It does not change.
  - Expected work: none owed, two optional sentences. Not agreed with anyone.
- Editor (`vscode-typeshade`, the editor's skill). It repeats the table of attribute types. It may add the same sentence; none is owed. The language service needs no change in its ambient types (A3.6). The checks that read hover and completion were not run.
- Downstream search for `interpolate` and `blend_src`.
  - Date: 2026-12-04. Directories: `/home/user/typenn`, `/home/user/typecv`, `/home/user/typeaudio`, `/home/user/typeplot` and `/home/user/web`.
  - Files: `.ts`, `.tsx`, `.js`, `.md` and `.mdx`, without `node_modules`, `dist` and `.git`. Command: `grep -rnE "interpolate\s*[:?]|blend_src\s*[:?]"`.
  - Result: no line in the first four. In `/home/user/web`, three lines of `apps/typeshade` (a pipeline sample and two i18n entries) write `interpolate` with a literal. No line writes an alias.
  - The `compiler` repository's `examples/` writes `interpolate` with a literal only (`examples/gallery/id-pick/id-pick.shade.ts`). `downstream` stays empty.
  - `vscode-typeshade` was not searched. These directories are not the list `DOWNSTREAM_REPOS` of `scripts/changes.ts` (`typeshade.github.io`, `vscode-typeshade`, `radiance`, `typenn`, `typecv`, `typeaudio`). `radiance` was not searched, and whether `/home/user/web` is `typeshade.github.io` was not checked.

#### A3.9 One example before and after (OD-4)

```ts
"use typeshade";
type Flat = "flat";
class VOut {
  pos: builtin<"position">;
  id: location<0, u32, { interpolate: Flat }>;
}
@vertex export function vs(): VOut {
  return new VOut();
}
```

- Before, Main: one `TS8028` in each half: `interpolate takes a type, and optionally a sampling, as strings: { interpolate: "flat" } or { interpolate: ["linear", "centroid"] }.` No WGSL. The author wrote `"flat"` through a name and got a sentence that says it is not a string.
- After A3, both halves: no diagnostic. The WGSL field is `@location(0) @interpolate(flat) id: u32`, the emit of `{ interpolate: "flat" }`.

The second example is the refused value:

```ts
"use typeshade";
type Source = 0 | 1;
class P {
  a: location<0, vec4, { blend_src: Source }>;
  b: location<0, vec4, { blend_src: 1 }>;
}
@fragment export function fs(): P {
  return new P();
}
```

- Before, Main: one `TS8010` in each half: `Struct "P" declares { blend_src: 1 } and not { blend_src: 0 }; a dual-source blend mixes two colours, so both sit at the same location<…>.` The sentence blames the struct, and `Source` is never named.
- After A3, both halves, one `TS8028`: `blend_src is written "Source", which is more than one value: it takes the literal 0 or 1. A type that allows either does not say which one the program means. Write { blend_src: 0 } or { blend_src: 1 }.` No WGSL.

#### A3.10 Open questions, open items, and the entries it rests on

Q-A to Q-D are decided (A3.1). Each keeps the text that the owner was shown. Each has its action, reason, risk and whether it can be undone. The recommendation is first.

1. Q-A. Is a union of literals refused for `interpolate` and `blend_src`? Recommended: yes. Decided: yes (A3.1).
   - Action: keep the refusal of S28 for an `interpolate` union (no text change), and add text TB1 for a `blend_src` union.
   - Reason (inference): `interpolate` and `blend_src` are attributes that the compiler writes into the module, so each needs one value when it compiles. A union gives no single value, and no compilation gives it one meaning (OD-9, second reason). This is the reason of Q2 in A2.1, for `boolean`. The cited text is the sentence of A3.5. OD-12 asks for a rule or an owner decision to be cited. The citation is the orchestrating session's reading of the owner's answer of 2026-12-05 (A3.1).
   - Risk: OD-12 also holds the owner's words "타입스크립트는 되는데 이게 안될 이유가 뭔데". A union is a form TypeScript accepts. Today a `blend_src` union is dropped with no word (row B5), so the refusal is new for `blend_src`.
   - Can be undone: yes, by a later amendment.
   - Alternative: read a union as "the compiler picks". It is not recommended: WGSL takes one value, and the pair of `blend_src` is fixed by the program (surface §53).
2. Q-B. Does the order of two mistakes of A2.4 apply here? Recommended: yes. Decided: yes (A3.1).
   - Action: report a refused value first, and the bare-result sentence of `blend_src` after the author fixes it (A3.4).
   - Reason: Rule 12.4, one diagnostic for one mistake, as A2.4 decides for `invariant`.
   - Risk: a bare result written `{ blend_src: 0 | 1 }` loses the bare-result sentence until the value is valid. The author then reads a second sentence.
   - Can be undone: yes.
3. Q-C. Does each form that is not supported yet get a sentence that says so? Recommended: yes, texts TI3, TB1, TB2 and TB3. Decided: yes (A3.1).
   - Action: accept the words of A3.4 and the sentences of A3.5.
   - Reason: OD-9 says that a form the compiler does not implement yet is refused "and the diagnostic says so". Rule 12.5 makes each text part of the contract. The last bullet of OD-12 bars keeping a refusal for the smallness of the language. OD-3 is about constructs that an author must learn. It does not set the number of diagnostic texts.
   - Example, `{ interpolate: typeof k }`: text TI3, `interpolate is written "typeof k", which is not supported yet. Write the type as a string, "flat", "linear" or "perspective", or an alias of one: { interpolate: "flat" }.`
   - Risk: more sentences to keep, and Rule 12.5 fixes each one. Can be undone: before the implementation, yes.
   - Option 2: keep S28 for every `interpolate` refusal and reuse one text for `blend_src`. Cost: S28 says that the author wrote a value that is not a string. An author who wrote a string through `typeof k` reads a wrong reason. This option is listed for completeness, and it is not recommended.
   - A3.4 follows A2, which gave `invariant` a text for each reason (T1, T2, T3). The record claims this only. On 2026-12-04 the owner said "승인" to Q2 to Q5 of A2. The orchestrating session read it as option 1 of each.
4. Q-D. Is an alias of the whole pair (`type P = ["linear", "centroid"]`) read? Recommended: yes. Decided: yes (A3.1).
   - Action: read it as the pair (A3.3, item 1).
   - Reason: TypeScript accepts it, and OD-12 names the refusal a gap (row I16). No rule refuses it for the program's meaning.
   - Risk: none found beyond the cost of one more case in the reader.
   - Can be undone: yes.

Open items, each with its reason and next action:

1. Imported aliases (A3.6; A2.9, open item 1). Measured today: a refusal, the same as for a local alias (rows I17). Open: that the reader sees them, in C and in E. Next action: the implementing session runs test 3 of A3.7.
2. A form that TypeScript itself refuses (a cycle, `string`, `number`) gives S28 or TB2 beside the editor's `typescript` line. That is two diagnostics for one mistake (Rule 12.4). The same item is A2.9, open item 2. Next action: the implementing session records the disposition once for the three options.
3. Which pull request implements A3. A3 reads through the reader of A2. A2 is accepted on `main` (`572d0807`), and its implementation is draft pull request #2018 (head `165b862b`). A3 can ride in the same pull request as A2, or follow it with `Change: 0167`. Next action: the orchestrating session chooses.
4. Row I20: `{ interpolate: "flat" }` on `builtin<"position", …>` is not refused by `compile()`, and surface §53 says that it is. This is outside A3. It looks like a silent drop of the kind that OD-9 forbids. Next action: the orchestrating session decides whether to open an issue.
5. Hover and completion of the editor were not run. Next action: the implementing session runs them.
6. Issue #2015 and the proposal for a named options type. A3 does not read `type O = { interpolate: "flat" }`. Rows B3 and I9 depend on it. Next action: proposal 0171 (a separate record).
7. The Document control row "Identity and status" of this proposal is stale (A2.11, F9). Next action: a pull request of its own.
8. Not run: ANGLE and any WebGL2 driver, any device, `bun scripts/bundle-boundary.ts`, hover and completion, Tint on a module that holds an alias, and every "After A3" cell. Next action: the implementing session runs each one that its change reaches.
9. A quoted member name (added after the owner's answer, not shown to the owner as a question). A3.3 item 7 and test 11 of A3.7 rest on change 1 of the decision of 2026-12-05 (A3.1). Next action: the orchestrating session shows the owner the sentence and the test in the merge report.

Rests on, checked one by one against `docs/owner-decisions.md` (OD-1 to OD-12):

- OD-1: an alias is read because its meaning is clear, not because TypeScript takes it. A union is refused although TypeScript takes it, for the reason of OD-9 (second), not for a TypeScript tool.
- OD-3: A3 adds no name and no code. It removes a refusal of a valid form and two silent drops. It adds one sentence to Rule 6.6, one to §53, two rows to §53 and four texts (Q-C asks about the texts). The language an author must learn does not grow.
- OD-4: A3.9 shows one example before and after for each reading, and A3.10 gives the owner the options with their costs.
- OD-6: nothing is released. No warning release is owed for a refusal of a form that was dropped (inference, from OD-6).
- OD-9: the first reason covers the forms that are not supported yet (A3.3, item 5). The second reason covers the union (Q-A).
- OD-12: the alias is no longer refused. The forms that are not supported yet are gaps and go on the register. The union refusal rests on Q-A, as the orchestrating session read the owner's answer of 2026-12-05.
- OD-2, OD-5, OD-7, OD-8, OD-10, OD-11: not touched. OD-11 is not used: no sentence says that a tier cannot run a form.
- The amendment reverses no entry. It reverses nothing of A1 or A2.

#### A3.11 Status

- The status of the proposal stays `implemented`, by the rule of A1.8.
- Status of A3: drafted on 2026-12-04. Answers recorded: on 2026-12-05 the owner said "승인" to Q-A to Q-D, read by the orchestrating session as yes to each (A3.1). Two independent reviews done (record below). Approved for merge on 2026-12-05: the orchestrating session reads the owner's answers to Q-A to Q-D as covering the merge, on the decision of 2026-12-05 in A3.1 (change 4). The merge is the orchestrating session's. The implementation is not started and is owed: it follows in a pull request with `Change: 0167`. The status of the proposal stays `implemented`, as for A1 (A1.8) and A2.

Review record of A3 (relayed by the orchestrating session; this session did not run the reviews):

- First review, of the draft of 2026-12-04, by a reviewer that did not write A3. Its findings were fixed in this text. They were the literal `2` row of B6, the Q-C claim and the I6 to I8 contradiction. They also covered the recommendation of Q-C, the terms and the sentence length.
- Second review, of head `72757c9dc`, by a reviewer that did not write A3. It re-measured 8 rows and both quoted-key facts (K-1, K-2) on `origin/main` at `c99b151cf`. The measured results are unchanged.
- The second review gave eleven findings. Each is answered in this text. The answers cover:
  - the After cells of rows B7, B2 and I17;
  - the count of texts;
  - the reading of the Q-A answer;
  - tests 12 and 13 and the enum member in §53;
  - the names of the texts (TI3, TB1, TB2, TB3) and of the facts (K-1 to K-5);
  - the downstream search, sentence length and this record.

## What it owes downstream

Nothing is declared: `downstream` is empty. The downstream search for `interpolate` and `blend_src` (A3.8) ran on 2026-12-04 over five directories and the compiler's `examples/`. It found no alias. Those directories are not all of `DOWNSTREAM_REPOS` in `scripts/changes.ts` (A3.8 names the difference). The search for a `location<…>` vertex result, an `invariant` option on a bare result, or a built-in input as a fragment result was not run. The expected work is an estimate: none, or one example in a page that repeats surface §3. If a search finds such a page, an amendment adds the repository to `downstream` before the implementation merges. The searches are an open item. Next action: the implementing session runs them before its pull request is ready for review.
