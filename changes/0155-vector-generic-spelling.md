---
id: '0155'
title: The editor accepts vec2, vec3 and vec4 written with an element type argument, as the compiler already does
status: implemented
rules:
  - '2.1'
  - '12.7'
surface:
  - 1
  - 44
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream: []
---

<!-- doc-refs: skip-file — a proposal names the files it will change -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0155, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                                                                 |
| Date and attribution          | 2026-12-01, Asia/Seoul (the drafting date). An AI agent (Claude, for the owner) drafted it. The owner's decision below is attribution of a decision, not approval of this text.                                                                 |
| Applicability / Effectivity   | The vector declarations of the ambient library (`src/language-service/ambient/vector-types.ts` and the declarations it uses), `docs/use-typeshade-surface.md` §1 and §44, `docs/language-design.md` Appendix A. No release version is assigned. |
| Review baseline               | `origin/main` at `d82133f859c02fc4da596d8b447a1f042deac430`. Every "today" claim was read from the files of that commit, and measured with `bothHalves` of `src/testing/both-halves.ts`, on 2026-12-01.                                         |
| Review and revision authority | The pull request that adds this file. No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                  |

## What changes

Today the two halves read one spelling differently (Rule 12.7). Measured at `d82133f`:

- `vec2<f32>`, `vec3<f32>`, `vec3<u32>` and `vec4<i32>`, written as a field, a local, a parameter or a function result: `compile()` takes each of them. The editor reports `typescript 2315: Type 'vecN' is not generic`.
- `mat4x4<f32>` and `array<f32, 4>`: both halves take them.

After this change the editor takes `vec2<T>`, `vec3<T>` and `vec4<T>` for `T` in `f32`, `i32` and `u32`, in every position where it takes the short name. `compile()` does not change.

Before and after, one example an author writes:

```ts
"use typeshade";
class S { pos: vec3<f32>; }
@fragment export function fs(): vec4 { return vec4(1.); }
```

- Before: `compile()` gives no diagnostic. The editor gives `typescript 2315: Type 'vec3' is not generic.`
- After: `compile()` and the editor give no diagnostic. The hover of `pos` reads as for `vec3`.

Exclusions. The element `f64` stays as the compiler takes it today, and the editor follows the compiler. A `T` outside the list keeps the compiler's `TS8002` sentence (`vec3<T> T must be f32, i32, u32, or f64.`), which the editor already says. The constructor form `vec3<u32>(1, 2, 3)` (surface §44) does not change.

## Why

The language has two readings of one program, and Rule 12.7 makes them one vocabulary. The owner decided reading A on 2026-12-01 (below).

- Reading A, chosen: `vecN<T>` is a writable type. Rule 2.1(a) admits "a predeclared type or type-generator" of WGSL, and `vec3` is the generator. The compiler has an explicit branch for it (`src/compiler/ts/type-map.ts`, `mapGeneric`), and `src/compiler/ts/host-names.test.ts` and `src/compiler/ts/unknown-names.test.ts` pin its sentence. `matNxM<f32>` is already accepted by both halves.
- Reading B, not chosen: the author writes `vec3` only, and `vec3<f32>` is the compiler's internal key. Sources: Appendix A of `docs/language-design.md` lists the spelling `vec3` with no row for `vec3<f32>`; surface §1 says the editor answers `vec4<f32>` with `TS2315`; surface §44 says a short name keeps the editor and the compiler saying the same thing. Under B the compiler would refuse the form.

Reading B costs an author a form that compiles today. Reading A costs one ambient declaration change, and the cost is recorded here: the surface §44 argument that an ambient parameter must be a concrete type for the vector-arithmetic rule of §17 stays true only if the generic declaration resolves to the same concrete type as the short name. The implementation must show that with a test.

## Owner's decisions

- OD-3 (the language stays small): the change adds no construct and no name. It removes a disagreement.
- The owner's decision of 2026-12-01 on this proposal, recorded in the conversation of the orchestrating session: "승인", given to a question that recommended reading A.
- The proposal reverses no entry of `docs/owner-decisions.md`.

## Why the compiler cannot do it

Not applicable: the proposal adds no name, rule, diagnostic code or surface form. It changes what the editor accepts so that it matches the compiler.

## What it touches

- Rule 2.1 (`docs/language-design.md`): the §2.1(a) list already admits type-generators. Appendix A gains a row for `vecN<T>` with its element rule. Rule 12.7 is the rule the fix restores.
- Surface §1: the sentence that says the editor answers `vec4<f32>` with `TS2315` is removed or restated.
- Surface §44: the paragraph on the type-argument spelling says the editor takes it as a type.
- Implementation and validation, in a second pull request: the editor fix; a `bothTake` test for `vec2`, `vec3` and `vec4` with `f32`, `i32` and `u32` in a field, a local, a parameter and a result; a `bothRefuse` test for an element outside the list; a hover check that `vec3<f32>` reads as `vec3`.

### Draft impact estimate

Known: one ambient declaration change and its tests; two documentation edits. Unknown: whether the generic declaration changes the inference of vector arithmetic (§17); the implementation test must show that it does not. No downstream repository owes work, because the editor accepts one more form.

### Independent review record

Reviewer: the orchestrating session (did not write this text), 2026-12-01, revision 39dddec8. Read the whole proposal against the reported measurements, Rule 2.1(a), surface §1 and §44, Appendix A and `docs/owner-decisions.md` (OD-3). Findings: none; the owner's word and its question are recorded as given. Not re-measured by the reviewer: the `bothHalves` results were measured by the author.

### Approval and plan record

The owner decided reading A on 2026-12-01 ("승인", given to a question that recommended A), as the orchestrating session reported. Merging this file with `status: accepted` is the acceptance (`changes/README.md`, The lifecycle). The approved scope is the one in What changes. The implementation is a second pull request with `Change: 0155`. No duration or cost estimate is established.

### Configuration and validation record

Accepted revision: #1837, merged as `status: accepted` at `a91a620`.

Delivered configuration: the implementing pull request (`Change: 0155`), based on `a91a620`.

- `src/language-service/projection/vector-type-arguments.ts` (`vectorTypeArgumentsAsShortNames`) rewrites a written `vecN<f32>`, `vecN<i32>`, `vecN<u32>` or `vecN<f64>` to the short name before TypeScript reads the file. The rewrite keeps the length of the text, so no position moves. `src/language-service/host.ts` (`programText`) applies it.
- `docs/use-typeshade-surface.md` §1 and §44 and `docs/language-design.md` Appendix A say that the spelling is taken.
- Tests: `src/language-service/projection/vector-type-arguments.test.ts` reads both halves with `bothTake` for `vec2`, `vec3` and `vec4` with `f32`, `i32` and `u32` in a field, a local, a parameter and a result, checks the arithmetic of the short name, and checks that an element outside the list is the compiler's `TS8002` sentence, once.

Deviation 1 (closed, made part of the delivered text here). "What it touches" named the ambient vector declarations. A generic `interface vecN<E = f32>` was built and measured first. TypeScript prints it as `vec3<f32>` in every hover and diagnostic, which changed 15 existing tests and the names an author reads. The change would then not be the one this proposal declares. The delivered fix reads the written type as the short name, so no name an author reads changes and `SHADE_DTS` is unchanged.

Deviation 2 (open). The editor reads `vec3<f64>` as `vec3f64`, as the compiler does. The compiler's `vec3<f64>` path was not re-measured beyond that.

Functional validation and document audit are listed on the pull request with their commands, commit and results.

## What it owes downstream

Nothing. `downstream` is empty: the change makes the editor accept a form that the compiler already takes.
