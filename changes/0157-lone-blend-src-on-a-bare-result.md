---
id: '0157'
title: A blend_src option on a bare fragment result is refused in both halves, as it is on a struct field with no partner
status: implemented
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

| Field                         | Record                                                                                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0157, `status: accepted`. The front matter is the identity and lifecycle authority.                                                                                                                                |
| Date and attribution          | 2026-12-02, Asia/Seoul (the drafting date). An AI agent (Claude, for the owner) drafted it. The orchestrating session reported the owner's word below. The session that drafted this text did not witness that word.        |
| Applicability / Effectivity   | `src/compiler/ts/lower/return-location.ts` and its test, `docs/use-typeshade-surface.md` §3 and §53, and the hover text of `location` in `src/language-service/docs.ts` (decision 4 below). No release version is assigned. |
| Review baseline               | `origin/main` at `681e90a901a11f6947796b527fccd1c8706e6a8b`. Every "today" claim was read from the files of that commit, and measured with `bothHalves` of `src/testing/both-halves.ts`, on 2026-12-02.                     |
| Review and revision authority | Pull request #1864 adds this file. Git records revisions. PR review and merge records establish decisions.                                                                                                                  |

## What changes

Today a fragment entry may write a `blend_src` option on its one, bare result. Both halves take it and drop it. Measured at `681e90a` (fact, from `bothHalves`):

- `@fragment export function fs(): location<0, vec4, { blend_src: 1 }> { return vec4(0.) }`: `compile()` reports nothing and the language service reports nothing. The same holds for `{ blend_src: 0 }`.
- The WGSL is `@fragment` / `fn fs() -> @location(0) vec4<f32>`. It has no `@blend_src` and no `enable dual_source_blending;`. The option is dropped with no word.
- The hover on `fs` reads `function fs(): vec4<f32>` and `returns a render target at @location(0)`.
- `src/compiler/ts/lower/return-location.test.ts` line 28 asserts this drop: both halves take `location<0, vec4, { blend_src: 1 }>` as a bare result and keep `@location(0)`.

A struct that holds the option is read differently (fact, `bothHalves`):

- `class O { a!: location<0, vec4, { blend_src: 1 }> }`, returned by a fragment entry: both halves report `typeshade TS8010: Struct "O" declares { blend_src: 1 } and not { blend_src: 0 }; a dual-source blend mixes two colours, so both sit at the same location<…>.`
- `class O { a!: location<0, vec4, { blend_src: 0 }>; b!: location<0, vec4, { blend_src: 1 }> }`, returned by a fragment entry: both halves take it. The WGSL has `enable dual_source_blending;`, `@location(0) @blend_src(0) a` and `@location(0) @blend_src(1) b`.

Cause (fact, read from the code): `returnLocationAttr` in `src/compiler/ts/lower/return-location.ts` reads the location number of a bare result and nothing else. The struct path is `checkLocationSlots` in `src/compiler/ts/structs.ts`.

Proposal. After this change, both halves refuse a `blend_src` option, `{ blend_src: 0 }` or `{ blend_src: 1 }`, on a bare fragment result. The refusal is an error, under the existing code `TS8028`. Decision 1 below gives the text. The author writes the struct pair instead. The sentences of the documents that show the bare form change to show the struct pair.

One example before and after (OD-4):

```ts
"use typeshade";
@fragment export function fs(): location<0, vec4, { blend_src: 1 }> {
  return vec4(0.);
}
```

- Before: `compile()` and the language service give no diagnostic. The WGSL is `@fragment fn fs() -> @location(0) vec4<f32>`. The program runs with a meaning the author did not write: one colour, and no dual-source blend.
- After: both halves report `typeshade TS8028: The result of "fs" writes { blend_src: 1 }; a dual-source blend mixes two colours, so both sit at the same location<…>. Return a struct that declares { blend_src: 0 } and { blend_src: 1 }.`

The author writes the pair as a struct (the same shape that `src/compiler/ts/entry-io-attributes.test.ts` takes today):

```ts
"use typeshade";
interface DualOut {
  color: location<0, vec4, { blend_src: 0 }>;
  mask: location<0, vec4, { blend_src: 1 }>;
}
@fragment export function fs(): DualOut {
  return { color: vec4(1.), mask: vec4(0.) };
}
```

- Result, unchanged by this proposal: `enable dual_source_blending;` and the members `@location(0) @blend_src(0) color: vec4<f32>` and `@location(0) @blend_src(1) mask: vec4<f32>`. GLSL has no text for it (surface §53, Rule 10.3).

Exclusions. The option stays valid on a struct field (Rule 6.6). A struct with both `{ blend_src: 0 }` and `{ blend_src: 1 }` at one location does not change. A bare result with no `blend_src` does not change. The `interpolate` and `invariant` options are outside this proposal (the independent review measured a neighbour defect there: Open items found by the review). The decorated form `@blend_src(1)` does not change (surface §3, change 0111, D5).

## Why

Problem. A dual-source blend mixes two colours. A bare result is one output. The lone form `location<0, vec4, { blend_src: 1 }>` therefore names one half of a pair whose other half cannot exist in the program. The compiler drops the option, so the program runs with a meaning the author did not write. The struct form already refuses the same mistake, and the two halves agree there (Rule 12.7).

Evidence. The `bothHalves` measurements above. The tests read both halves, and the test of `return-location.test.ts` asserts the drop. The check passed because it asserted the wrong behaviour.

Reason for a refusal (OD-9). OD-9 allows a refusal for two reasons only: the compiler does not implement the form yet, or no compilation can give the form its meaning. The second reason holds here (inference, labelled). The compiler cannot give the lone form a meaning by rewriting it. The second colour does not exist in the program, and the compiler must not invent one.

Alternatives.

- A (recommended): refuse the option on a bare result in both halves.
  - Cost: an author who wrote the lone form now gets an error. The form never did what it said.
  - Cost: three sentences of the documents change (What it touches).
- B: emit `@blend_src(n)` on the bare result.
  - By inference from the WGSL specification (not measured), WGSL allows `@blend_src` on a member of a structure only, and a structure that has one needs both 0 and 1. Under that reading B emits WGSL that Tint refuses, and one output cannot be a pair.
  - Cost: the refusal moves to pipeline creation, in a message that names no source line.
- C: keep the silent drop.
  - Cost: a program runs with a meaning the author did not write. The test of `return-location.test.ts` keeps asserting it.

Tint was not measured. The gate's adapter has no `dual-source-blending` feature, so Tint refuses the `enable` directive before it reaches any `@blend_src` rule (surface §53 says the same). The claim about the specification is an inference. This draft cites no clause of it, because the draft was written without network access.

Where the approved text shows the bare form as writable (fact, read at `681e90a`):

- `changes/0136-every-for-loop-and-entry-returns.md` line 131: "or a location option (`location<0, vec4, { blend_src: 1 }>`)", as a result that keeps its written type. Line 374 and line 384 name `blend_src` as an option the body cannot say.
- `docs/use-typeshade-surface.md` §3, line 548: "or a location with an option (`location<0, vec4, { blend_src: 1 }>`)".
- `docs/use-typeshade-surface.md` §53: the table row `{ blend_src: 0 }` / `{ blend_src: 1 }` at one location, and the refusal row `{ blend_src: 0 }` with no `{ blend_src: 1 }`.
- `docs/language-design.md` line 514 (the text after the Rule 6.6 paragraph, inside its block for `scripts/changes.ts`): `location<0, vec4, { blend_src: 1 }>` as an example of an option spelling. It does not say "bare result".
- `docs/language-design.md` Rule 8.19 (line 1015) does not name `blend_src`.

### Decisions

The draft listed four decisions as unresolved, each with its options. On 2026-12-02 the orchestrating session showed the owner the example above and the four decisions with their recommendations. It reported the owner's answer: "승인". Each decision is as recommended. The session that edits this file did not witness the answer; the owner's "merge" of this pull request is the record (Approval and plan record).

1. The diagnostic code and text of the refusal on the bare path. Decided: `TS8028` (`TS_CODES.ATTRIBUTE_NAME`), no new code.
   - The text: `The result of "fs" writes { blend_src: 1 }; a dual-source blend mixes two colours, so both sit at the same location<…>. Return a struct that declares { blend_src: 0 } and { blend_src: 1 }.` The name is the entry's, and the number is the one written.
   - Reason: `return-location.ts` already uses `TS8028` for a bare result, and `docs/language-service-api.md` documents `TS8028` as an attribute where the place does not apply it. The independent review recommended it.
   - Not chosen: `TS8010` (`TS_CODES.STRUCT_FIELD`), with the sentence `Entry "fs" declares { blend_src: 1 } on its one result; …`. Its existing text begins `Struct "O" declares …`, and a bare result has no struct.
   - Cost recorded: the lone option is `TS8010` on a struct and `TS8028` on a bare result. The two texts share the clause "a dual-source blend mixes two colours, so both sit at the same location<…>".
2. The Rule 6.6 example at `docs/language-design.md` line 514. Decided: it stays, and `rules` stays empty.
   - Reason: `location<0, vec4, { blend_src: 1 }>` is valid as a field type, and the line does not say "bare result".
   - Not chosen: a changed example, which adds `'6.6'` to `rules`, because `scripts/changes.ts` charges that line to Rule 6.6.
3. Change 0136, whose sentences (lines 131, 374 and 384) name the bare form. Decided: this proposal supersedes those sentences, and 0136 is not rewritten.
   - Reason: 0136 is `status: implemented` and historical, and `changes/README.md` asks for no retrospective rewrite. The surface text, which is current, changes (What it touches).
   - Not chosen: an amendment of 0136 in its own pull request.
   - Cost recorded: a reader of 0136 alone sees the old claim.
4. The hover text of `location` at `src/language-service/docs.ts` line 38 (`{ blend_src: 0 | 1 }` on a dual-source fragment output). Decided: it changes to name a field of a dual-source output struct.
   - Reason: the editor does not suggest the bare form. Line 31 already shows a pair and needs no change.
   - Not chosen: the text as it is.

## Owner's decisions

- OD-9 (a program need not translate one-to-one; a form is refused for two reasons only): the proposal refuses the lone form for the second reason, that no compilation can give it its meaning.
- OD-3 (the language stays small): the proposal adds no name, rule or code. It removes a form that has no meaning.
- OD-4 (show the owner what changes before the owner decides): the example above is the before and after.
- Alternative A (refuse) and decisions 1 to 4: the orchestrating session reported the owner's word "승인" on 2026-12-02, twice: for alternative A before the draft, and for the example and the four decisions after it. The session that wrote this file witnessed neither statement. The owner's decision on this pull request is the record. This text does not claim an approval of itself.
- The proposal reverses no entry of `docs/owner-decisions.md`.
- Change 0136 (implemented): this proposal supersedes its sentences that show the bare form (decision 3).

## Why the compiler cannot do it

Not applicable: the proposal adds no name, rule, diagnostic code or surface form. It adds a refusal under an existing code, and it removes a form the language never gave a meaning.

The question "can the compiler give the lone form a meaning?" has an answer, and the answer is no. A dual-source blend needs two colours at one location. A bare result carries one value. A rewrite would need a second colour that the program does not write. The compiler would have to invent it (inference from the structure of the form; the surface §53 row for a struct with no partner says the same).

The strongest case against the refusal is a lone `{ blend_src: 0 }`: the compiler could read it as the ordinary single colour, because source 0 is the colour a blend uses when there is one. The case does not hold. The struct path refuses a lone `{ blend_src: 0 }` in both halves today (`checkLocationSlots`), so the bare form and the struct form would give one option two meanings (Rule 12.7). The option also derives the `dualSourceBlending` capability (surface §53), which a single colour does not need.

## What it touches

- `rules`: none (decision 2). Rule 6.6's paragraph is unchanged. Rule 8.19 does not name `blend_src`.
- `surface` 3: the sentence at line 548 changes from a location option on a result to the struct pair. The inferred-result exclusion for `blend_src` stays true for the struct fields it names.
- `surface` 53: a new row in "What is refused" for a `blend_src` option on a bare result, and one sentence beside the existing `{ blend_src: 0 }` row. The table row for the pair at one location stays.
- `codes`: none. The code is an existing one (decision 1), and `changes/README.md` counts a code added, removed or renumbered.
- `exports`, `exports-removed`, `examples`, `names`: none. `src/__api__/author-names.md` does not change.
- Documents that need no change (read at `681e90a`): `AUTHORING.md` lines 2383 and 2440 say a `blend_src` option derives the capability, which stays true for a struct; `src/language-service/docs.ts` line 31 already shows a pair; `docs/use-typeshade-surface.md` §2 names the option generically. §50 (line 6949) writes "`location<0, vec4, { blend_src: 0 | 1 }>` on a fragment output": the spelling stays valid for a field of the output struct, and the implementation reads that sentence again with `bun run docs:impact`.
- Implementation, in a second pull request with `Change: 0157`:
  - `returnLocationAttr` in `src/compiler/ts/lower/return-location.ts` reads the option and refuses it. It stays below 400 lines, and it adds no comment.
  - `src/compiler/ts/lower/return-location.test.ts` line 28 no longer lists `location<0, vec4, { blend_src: 1 }>` as a form that both halves take.
  - A test with `bothRefuse` for `{ blend_src: 0 }` and for `{ blend_src: 1 }` on a bare result.
  - A test with `bothTake` for the struct pair.

### Draft impact estimate

Known: one function of the front end changes; one test changes; two tests are added; two sections of the surface document change; the editor takes the refusal from the compiler diagnostic as it does for the struct form (Rule 12.7).

Estimates (not measured): the code change is small, a few lines in `return-location.ts` plus the text. The compatibility effect is one error for a program that wrote the lone form. The search for such programs in `examples/` and `src/` was not run by this draft. Unknown: whether an example or a test other than `return-location.test.ts` writes the lone form. The implementation must search for it. Tint cannot check the refusal on the gate's adapter. The text rests on the inference above.

Decisions to resolve before acceptance: none is open. The four decisions above are reported as decided.

### Independent review record

Reviewer: an AI agent (Claude, a sub-agent that did not write this proposal). Date: 2026-12-02. Revision reviewed: commit `6f2ad55`. The reviewer measured with `bothHalves` and ran no Tint check. The reviewer did not run `scripts/changes.ts`, and did not read the WGSL specification.

Findings, and the answer to each:

1. The `{ blend_src: 0 | 1 }` facts, the `TS8010` text of the struct form and the assertion of `return-location.test.ts` line 28 hold at `6f2ad55`. Answer: no change.
2. Should fix: decision 1 gave no recommendation. The reviewer recommends Option 1b. Answer: fixed. Decision 1 is `TS8028`, as the owner's reported answer of 2026-12-02 says.
3. Note: the OD-9 ground holds, and the section "Why the compiler cannot do it" did not state the case of a lone `{ blend_src: 0 }`. Answer: fixed, the section states the case and why it fails.
4. Should fix: `rules: []` is right only while no Rule paragraph changes. Answer: kept. Decision 2 says that a changed line 514 adds `'6.6'`. The proposal puts the new refusal in surface §53 and adds no sentence to a rule.
5. Should fix: surface §50, line 6949, writes the spelling "on a fragment output". Answer: fixed, "What it touches" names the line.
6. Should fix: a neighbour defect exists and the exclusions hid it. Answer: fixed, the exclusions name it and it is an open item below. It is not made part of this proposal: one record carries one change.

Open items found by the review (the reviewer's measurements at `6f2ad55`; the drafting session did not repeat them):

- A bare fragment result `location<0, vec4, { interpolate: "flat" }>`: both halves report nothing, and the WGSL is `fn fs() -> @location(0) vec4<f32>` with no `@interpolate`. The same option on a field of the output struct emits `@location(0) @interpolate(flat)`.
- A bare vertex result `location<0, vec4, { blend_src: 1 }>` or `location<0, vec4, { interpolate: "flat" }>`: both halves report nothing, and the WGSL is `fn vs() -> @builtin(position) vec4<f32>`. The written location and the option are dropped.
- Next action: the owner is shown both. Each needs its own record. This proposal covers the `blend_src` option on a bare fragment result only.

The review left open: Tint (not run), the WGSL specification (not read), and the search of the downstream repositories (not run).

### Approval and plan record

The owner's decision: on 2026-12-02 the orchestrating session showed the owner the example before and after, the four recorded decisions and the request to merge pull request #1864. It reported the owner's answer: "머지 승인". The session that writes this record did not witness the answer. The owner's go-ahead in the conversation is the review (`CLAUDE.md`, Merging), and the merge of pull request #1864 with `status: accepted` is the acceptance (`changes/README.md`, The lifecycle).

- Approved revision: the text of this file at the merge of pull request #1864. Git records its commit.
- Approved scope: What changes, with decisions 1 to 4. The two open items of the independent review are outside it.
- Responsibilities: the implementation is a second pull request with `Change: 0157`, by an agent session that the orchestrating session starts. The orchestrating session merges pull request #1864.
- Milestones: none is agreed. No duration or cost estimate is established.
- Required validation: the list of the Configuration and validation record below.

### Configuration and validation record

This record does not yet apply. Delivery will require the evidence below. It is future evidence, not a result.

Functional validation:

1. `bothRefuse` of `src/testing/both-halves.ts` for `{ blend_src: 0 }` and for `{ blend_src: 1 }` on a bare fragment result: code and text in both halves (Rule 12.5).
2. `bothTake` for the struct pair, with its WGSL (`enable dual_source_blending;`, both `@blend_src` members).
3. The type check, the lint, the format check and the tests that `AGENTS.md#tests` lists for the change.
4. Tint: cannot run on the gate's adapter, which has no `dual-source-blending` feature. This is reported as not run.

Document validation:

1. `bun run docs:impact`, with every _must fix_ item fixed and every _review_ item read.
2. `bun run docs:refs`.
3. `bun run reqs:sync` and `python scripts/doorstop-check.py -C`, if a `Verifies: Rule N.M` tag or a design-rule document changes.
4. `bunx vitest run scripts/changes.test.ts`.

Each record will give the command, the date, the commit, the tool versions and the result.

### Delivery record

Delivered configuration: branch `claude/implement-0157-bare-blend-src-refusal`, on `main` at `20422cddf93485be301722816cfc763698fa705f`. Git records the commits. An AI agent (Claude, for the owner) implemented it. The checks below ran on 2026-12-02 on the working tree of that branch, with Bun 1.4.4, TypeScript 5.6.3, Vitest 5.0.5 and Doorstop 3.2. The record below does not replace the CI result on the head of the pull request.

Delivered: `returnLocationAttr` refuses each `blend_src` member of the options of a bare fragment result with `TS8028` and the text of decision 1. The diagnostic sits on the `blend_src` member. Surface §3 and §53, the hover text of `location` and `CHANGELOG.md` changed. The hover text is part of `SHADE_DTS`, so the hashes of `src/language-service/ambient-text.test.ts` and `src/language-service/docs-text.test.ts` changed with it.

Functional validation (observed results):

1. `bunx vitest run src/compiler/ts/lower/return-location.test.ts`: passed. `bothRefuse` holds `{ blend_src: 0 }` and `{ blend_src: 1 }` on a bare fragment result, code and text, in both halves.
2. The struct pair: both halves report no error, and the WGSL has `enable dual_source_blending;` and both `@blend_src` members.
3. `bun run build` (the type check), `bun run lint` and the format check: passed. `bun scripts/bundle-boundary.ts`: passed, and no budget changed.
4. `bunx vitest run scripts src/language-service src/compiler/ts/lower`: 2876 tests passed and 10 failed. The same 10 tests, of `scripts/affected-tests.test.ts`, `scripts/doc-test-selection.test.ts` and `scripts/scope-backtest.test.ts`, fail on `main` at `20422cdd` in the same container. An AI sub-agent reported one run of the whole suite, before the last document edit: 21350 passed, and the same 10 failed.
5. Tint: not run. The gate's adapter has no `dual-source-blending` feature.

Document validation (observed results):

1. `bun run docs:impact`: no _must fix_ item. The six _review_ items name `function-signature.ts` or `docs.ts` only, and each stays true.
2. `bun run docs:refs`: 0 dead references.
3. `bun run reqs:sync` changed no file. `python scripts/doorstop-check.py -C` flagged nothing.
4. `bun run changes:check`: "This change touches surface §3, surface §53." `bunx vitest run scripts/changes.test.ts`: passed.

Deviations:

- The test of the struct pair reads `bothHalves` and asserts that neither half reports an error. It does not use `bothTake`. `bothTake` fails on a diagnostic of any category, and the struct pair carries the `TS8015` note that the GLSL half lacks `dualSourceBlending` (surface §53). Disposition: open, for the owner to accept or to change.
- A bare fragment result that writes `{ blend_src: 2 }` gets the same `TS8028` sentence with the number 2. The approved text names 0 and 1 only. The editor also reports TypeScript's 2344 there, so the two halves differ by that line. Disposition: open.
- Surface §50 (the sentence "on a fragment output") did not change: the proposal does not declare §50.

Open items, measured again after the change with `bothHalves` and not fixed here:

- A bare fragment result `location<0, vec4, { interpolate: "flat" }>`: both halves report nothing, and the WGSL is `fn fs() -> @location(0) vec4<f32>`.
- A bare vertex result `location<0, vec4, { blend_src: 1 }>` or `location<0, vec4, { interpolate: "flat" }>`: both halves report nothing, and the WGSL is `fn vs() -> @builtin(position) vec4<f32>`.
- The search of the downstream repositories was not run.

## What it owes downstream

Nothing is declared: `downstream` is empty. The search of the downstream repositories (`DOWNSTREAM_REPOS` in `scripts/changes.ts`) for a page, doc or example that shows the lone form was not run, because this draft cannot read them. The expected work is an estimate: none, or one example sentence in a page that repeats surface §3 line 548. If the search finds such a page, an amendment adds the repository to `downstream` before acceptance. The compiler pin pull request of each repository records `0157` in `compiler-changes.md` as `changes/README.md` says.
