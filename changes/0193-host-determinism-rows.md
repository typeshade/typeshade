---
id: '0193'
title: A defined divergence of a host member between tiers is a row of a report that a host can read, and a test holds each row
status: implemented
rules:
  - '11.5'
  - '11.11'
surface:
  - 38
  - 69
exports:
  - hostDeterminism
  - HostDeterminismEntry
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The reference page of the determinism report and the page of `Geometry` gain the host rows. Not searched.
  - repo: vscode-typeshade
    what: The skill's references/host.md gains a sentence on the host rows. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0193`, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                              |
| Date and attribution          | Written 2026-12-15 by a Claude Code child session of the orchestrating session. The owner decided on 2026-12-15 that open item V13 of change 0185 is a separate proposal ("추천대로 I3 병합하고 V13은 별도 제안으로"). This row is attribution, not approval.                                                                         |
| Applicability / Effectivity   | `src/core/passes/determinism.ts` and `src/core/passes/determinism/` (the report of a module), `src/runtime/` (the host members that the rows describe), Rule 11.5, Rule 11.11, surface §38 and §69. Targets: the WebGPU, WebGL2 and CPU tiers of `Device`. No release is assigned (OD-6).                                             |
| Review baseline               | `origin/main` at `2b2430d`. Every "Fact" below was read at that commit on 2026-12-15.                                                                                                                                                                                                                                                 |
| Review and revision authority | Pull request #2321, branch `claude/proposal-0193-host-determinism-rows`. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. One independent review ran on 2026-12-15 (record below). The owner answered Questions 1 to 6 on 2026-12-15. |

Labels. **Fact** is read in the tree at the baseline. **Inference** is the drafter's reading. **Proposal** is not implemented. **Decision** is the owner's answer, with its date. **Question** waits for the owner.

## What changes

### Before (Fact)

OD-15 says that where WebGL2 can give only a defined divergence, "the divergence is a `target` row of the determinism report, and a test holds it". Rule 11.5 says the same for an operation: "where a GLSL spelling answers differently on an input WGSL settles, the determinism report must list the operation as `target`".

The report is `compile().determinism` (surface §38). `determinismReport(m: ModuleDecl)` in `src/core/passes/determinism.ts` builds it. `hitOf` reads one expression of the IR at a time: a `binop` or a call of a builtin. A row has `op`, `elem` (`f32` or `f64`), `kind`, `accuracy`, `count`, `where` (the functions of the module that hold the operation) and an optional `note`. `count` and `where` come from the module, and `kind` and `accuracy` from `accuracyOf`. The `order` rows come from `orderHits`.

A host member has no expression in a module. `RenderPass.draw` with `Geometry.indirect` (change 0185) is a call of the host. So the report has no row form for it. Change 0185 left two divergences of that member without a row. H2 is V13 of its deviation record. H1 is V1 of its I1 record, which says that H1 predates the change for every resident `Buffer` that a draw reads (a WebGL2 vertex `Buffer` is also read when the pass runs).

- **H1.** A host `set()` of a resident `Buffer` between `draw()` and `submit()`. WebGPU and the CPU tier do not see it (the host copy goes to the device or to a pooled buffer when `draw()` records). WebGL2 sees it (it reads the host copy when the pass runs). The owner decided that H1 is no row (Decision 4). A bug fix under OD-15 and OD-11 removes it (alternative E). Pull request #2324 delivers it: WebGL2 takes the host copy when `draw()` records, for every resident `Buffer` that the draw reads (the record, vertices, indices, storage and uniform bindings). A `Buffer` that a call of the frame writes before the draw, and a `set()` that waits behind queued calls, are still read when the pass runs. WebGL2 and WebGPU share one device buffer per `Buffer`, so two draws with a `set()` between their `draw()` calls both show the later copy there. The CPU tier copies the record per draw and takes no other resident `Buffer` yet. V17 to V19 of the deviation record of change 0185 say so.
- **H2.** `RenderPass.draw` and `RenderPipeline.draw` with `{ indirect }`, a record whose first instance is not 0, on a WebGPU device without `indirect-first-instance`: WebGPU draws nothing, and the host cannot see it. The CPU tier and WebGL2 draw the first instance. H2 is the first and only row.

The texts are in surface §69 and Rule 11.11. Tests hold the behaviour: `src/runtime/draw-record.order.test.ts` holds the agreement of the three tiers on a host `set()` between `draw()` and `submit()` (WebGPU through a recording device), and holds H2 only as the same call and the same record given to a recording device (V16 of change 0185: it cannot show what a real device draws). §69 says "No `target` row exists for it yet". Nothing lists the divergence where a host looks for it, and nothing fails when a new divergence of a host member goes in without a row.

### After (Proposal)

The proposal adds a second list, `hostDeterminism`, beside `determinismReport`. It is a table of host members, written by hand and exported from `typeshade`. A host member has no IR, so no pass can derive its rows.

```ts
import { hostDeterminism } from 'typeshade';

hostDeterminism.find((row) => row.id === 'draw-indirect-first-instance');
// { id: 'draw-indirect-first-instance', kind: 'target',
//   member: 'RenderPass.draw, RenderPipeline.draw', input: 'geometry.indirect, a record whose first instance is not 0',
//   tiers: { webgpu: 'draws nothing without the device feature indirect-first-instance; the host cannot see it',
//            cpu: 'draws the first instance', webgl2: 'draws the first instance' },
//   note: 'WebGPU gives the host no way to see the record, so the runtime cannot refuse it.',
//   status: 'open' }
```

A row has these fields (names are working names, Question 2):

1. `id`: a stable identifier, kebab-case.
2. `kind`: `'target'`. Surface §38 defines `target` as "one answer on WGSL, but the GLSL ES 3.00 spelling may answer differently on some input". A host row is the same idea for a host member: a rule settles the answer, and one tier answers differently on some input. H1 is such a case. H2 differs between devices of WebGPU, not between spellings. Question 3 asks whether H2 is `target` or a second kind. It is the only kind in this proposal (Question 3).
3. `member`: the host member as the API names it (`RenderPass.draw`).
4. `input`: the input that makes the tiers part, in words.
5. `tiers`: what each of `webgpu`, `cpu` and `webgl2` does on that input, in words.
6. `note`: why, when that matters.
7. `status`: `'held'` where the test shows the behaviour, `'open'` where the row records a behaviour that only a device can show (H2: V10 and V16 of change 0185).

The map from a row to its test is not a field of the row. The tarball does not contain `src/` tests. The policy test holds the map (below).

A policy test, `src/host-determinism-policy.test.ts`, holds a map from each `id` to a test file and a test title. It fails a row with no map entry, a map entry with no row, a file that does not exist, and a title that is not in the file or whose test has no `expect`. The test is the check that OD-15 asks for ("a test holds it"). A divergence that goes in the text with no row is not found by this test (Question 5).

The first and only row is H2. It has `status: 'open'`. Its test is the recording-device test. The row says in `tiers.webgpu` that the behaviour of a real device is not measured, as V16 says (Rule 13.3).

OD-15 and V13 say "the determinism report". §38 defines that report as `compile().determinism`. The §38 edit says that the report is the two lists, `compile().determinism` for the operations of a module and `hostDeterminism` for the host members. If the owner prefers that the report stays one list, OD-15's letter is not met, and the gap is a cost of OD-15 (OD-16).

`compile().determinism` does not change. A module with no host member has the report that it has today. The two lists stay apart because their rows answer different questions. An `op` row answers which operation in my module may differ. A host row answers which call of the host may differ by tier.

Rule 11.5 gains one sentence: where a host member of `typeshade/runtime` has a defined divergence between tiers, the table of host rows lists it as `target`, and a test holds the row. Rule 11.11 gains a reference to the table where it lists what a tier does differently.

### Excluded

- A divergence that is a refusal. A tier that refuses a form with "not supported yet" has no divergence of result. Rule 11.11 and OD-11 govern it.
- Any change to what a tier does. This proposal records a divergence. It does not remove one.
- H1. It is no row. A bug fix removes it (alternative E, Decision 4).
- A row for each host member that differs in any way. The first row is the one that change 0185 left. A survey of other members is a separate task (Decision 4).

## Why

OD-15 asks for a `target` row, and "the letter" of it cannot be met for a host member without a row form (V13 of change 0185). The orchestrating session recommended a follow-up proposal and the owner agreed on 2026-12-15.

The alternatives that the drafter considered:

- **A. A second, hand-written list (as drafted).** Cost: a table to keep, and a check that holds only the rows that exist. Benefit: no change to `DeterminismEntry`, no field that is wrong for a host row.
- **B. A new kind in `DeterminismEntry`.** The row would need `op`, `elem`, `count` and `where`, and a host row has none of them: `elem` is `f32` or `f64`, a host member computes no float, and `count` and `where` count occurrences in a module. The type would grow an optional field for each, or a union. A host that reads `compile().determinism` for operations would also read rows that are no operation. That changes the meaning of an export that exists.
- **C. A report per device.** `device.divergences()` gives only the rows that apply to this device (its tier and its features). It is more useful to a host that has one device. It needs the table of A as its source and adds a member to `Device`. A can grow into it later.
- **E. Remove H1 instead of recording it.** OD-15 asks for a row only where WebGL2 can give only a defined divergence, and OD-11 makes a gap of the tier TypeShade's work. The CPU tier already snapshots the host copy when `draw()` records (surface §69). Delivered by pull request #2324 (Decision 4): WebGL2 takes the host copy at `draw()`, which removes H1 for a `Buffer` that the host alone writes. It changes WebGL2 behaviour for every resident `Buffer`, and it was its own bug fix. No row is added for H1. Question 4 is closed. What stays is in V18 and V19 of the deviation record of change 0185: two draws that read one `Buffer` share its device buffer on WebGL2 and WebGPU.
- **D. Do nothing.** The text stays in §69 and Rule 11.11 with a test. The text of OD-15 stays unmet in its letter.

Inference: A is the smallest change that makes the rows exist and makes a test hold them.

## Owner's decisions

- OD-15. A defined divergence is a `target` row of the determinism report, and a test holds it. The proposal gives that sentence a form for a host member. It reverses no part of OD-15.
- OD-11. Where a tier lacks a capability, the text says "not supported yet". A refusal stays outside the table (Excluded).
- OD-13. A tier does not draw nothing in silence where it can see the problem. H2 is the case where WebGPU gives the host no way to see it (S2 of change 0185). The row says so, and does not claim more.
- OD-14. The proposal adds an export, `hostDeterminism` and its type. The owner decides the names (Question 2), because they are new names. They are names of the host API. They are no author-facing name of a `"use typeshade"` file, so `names` is empty.
- OD-12. The proposal removes no form that TypeScript accepts.
- OD-18 and the bundle-budget rule of `CLAUDE.md`. As drafted the table is exported from `typeshade` and not from `typeshade/runtime`, so no budget changes (Question 6).

The proposal reverses no entry.

## Why the compiler cannot do it

The compiler reads a module. The runtime knows `device.tier` and `device.info`, so it can tell which row applies to one device. That is alternative C, and the table of A is its source. A divergence of a host member depends on the host's call and on a tier and a device feature that the compiler does not see. No pass can derive the row. The table is written by a person and held by a test. The author of a `"use typeshade"` file writes nothing new.

## What it touches

- `rules: 11.5, 11.11`. Rule 11.5 gains the sentence above. Rule 11.11 refers to the table. After the edit, `bun run reqs:sync` and `python scripts/doorstop-check.py -C` run, and an agent that read the item runs `doorstop review RULE-1105` and `doorstop review RULE-1111` (`reqs/README.md`).
- `surface: 38, 69`. §38 gains a section that describes `hostDeterminism` and the row of H2, with the example above. §69 replaces "No `target` row exists for it yet: a separate proposal adds a row kind for a host member (change 0185, V13)" by a reference to the row of H2.
- `exports: hostDeterminism, HostDeterminismEntry`. Exported from `typeshade`. `src/__api__/surface.md` bakes them (`bun run bake:api-surface`).
- `exports-removed`, `codes`, `examples`, `names`: none.
- `Enforced by` of Rule 11.5 gains the policy test.
- Implementation: a data file in `src/core/passes/determinism/` for the rows and their type, and `src/host-determinism-policy.test.ts`. No backend, no IR change and no baked golden is expected to change.
- Change 0185: its V13 is closed by this proposal once implemented. Its open-item lines that name V13 are updated by an amendment of 0185, in the pull request that implements this proposal.

### Draft impact estimate

Known: one type, one table of two rows, one policy test, two rule sentences, two surface sections, two downstream texts. The CPU oracle, the three backends and `compile()` do not change.

Fact: `scripts/bundle-budget.json` has no entry for the root `typeshade`. A table that only the root exports changes no budget. Cost: a host that imports only `typeshade/runtime` must import the root to read it. Question 6 asks where a host reads it. If the answer is `typeshade/runtime`, Rule 11.11's budget and OD-18 apply and the implementer measures the rise. Unknown: the number of other host members that have a defined divergence (Question 4). Unknown: whether a real device draws nothing on H2 without the feature (V10 and V16 of change 0185, a measurement on a device).

Decisions to resolve before acceptance: none. The owner answered Questions 1 to 6 (Owner's decision).

### Independent review record

Reviewer: a Claude Code agent (Opus) that did not write this proposal, 2026-12-15, on commit `7e6591d` of `claude/proposal-0193-host-determinism-rows`, with the tree at `origin/main` `2b2430d`. It read the files and ran nothing.

The five questions (`changes/README.md`, Independent review):

- What an author learns. A host author learns a second list with its own row shape. An author of a `"use typeshade"` file learns nothing.
- Can the compiler or the runtime do it. The compiler cannot: no host call is in the IR. The runtime can tell from the tier and the features which row applies to one device (alternative C), and it may remove H1 (alternative E). The section now says so.
- Conflicts. OD-11 and OD-15 (H1 may be a gap to close, not a row), OD-15's "the determinism report" (met only if §38 defines the report as two lists), OD-14 (the names and the kind of H2, Questions 2 and 3) and OD-18 (no budget is touched as drafted). No conflict with Rule 12.7.
- Example. `hostDeterminism.find(...)`. The member names and the tier keys match `src/__api__/surface.md`.
- What it removes. The "No `target` row exists" sentence of §69, and V13 on paper. No divergence and no code.

Findings and answers:

- **R1 (blocking).** The text said that V13 delivered both divergences. V13 names H2 only. H1 is V1 of the I1 record, and it holds for every resident `Buffer`. Answer: fixed. The text cites both, and the H1 row names every resident `Buffer` that the draw reads.
- **R2 (blocking).** The proposal did not test whether the runtime can remove H1 (OD-15 asks for a row only where WebGL2 can give only a divergence, and OD-11 makes the gap work). Answer: fixed. Alternative E is added. It is not tested, and it is its own change. Question 4 now carries the choice between a row and E.
- **R3 (should-fix).** "Why the compiler cannot do it" did not answer for the runtime. Answer: fixed. The section says why a table and not a derivation at run time, and names alternative C.
- **R4 (should-fix).** OD-15's "the determinism report" is `compile().determinism` in §38. Answer: fixed. The §38 edit makes the report two lists, and the text records the cost if the owner keeps one list.
- **R5 (should-fix).** The test of H2 cannot hold its claim, and a title check is weak. Answer: fixed. The policy test needs an `expect` in the named test, and H2 has `status: 'open'` (V10 and V16).
- **R6 (should-fix).** `heldBy` exported a repository path. Answer: fixed. The map moves into the policy test.
- **R7 (should-fix).** The paraphrase of `target` did not match §38, and H2 is no GLSL spelling. Answer: fixed. §38 is quoted, and Question 3 asks about H2.
- **R8 (should-fix).** The budget "Unknown" was wrong: the root has no budget entry. Answer: fixed. The text states the Fact and the cost, and Question 6 asks where a host reads the table.
- **R9 (nit).** `RenderPipeline.draw` takes the same `Geometry`. Answer: fixed. Both members are in the rows.
- **R10 (nit).** Fact errors in the description of the report (the `note` field, the source of each field, `orderHits`, the recording device). Answer: fixed.
- **R11 (nit).** "Enforced by" of Rule 11.5 gains the policy test. Answer: fixed, in "What it touches".

No finding is open.

### Approval and plan record

- Decision. The owner answered Questions 1 to 6 on 2026-12-15 ("Owner's decision").
- PR evidence. Pull request #2321. Merging it with `status: accepted` is the agreement (`changes/README.md`, Accepted). Git records the approved revision.
- Scope. This document as merged. One row (H2), the list `hostDeterminism`, the type `HostDeterminismEntry`, the policy test, Rules 11.5 and 11.11, surface §38 and §69. H1 is out.
- Independent review. One review ran (above). No finding is open.
- Responsibilities and milestones. Not assigned. Resources. Not estimated.
- Validation required. The list in the record below.

### Configuration and validation record

Delivered by pull request #2327, head `7260cbe50`, merged as `2ffceb04a` on 2026-12-22. Its commits are `d3314b00f`, `22a16412d` and `78ee4da81`, and `e229fc978` merges `main` at `b54d73fa9`. The status line and this record were not written then. They were written on 2026-12-28, from the pull request and from `main` at `87313c7dc`.

**What it touches.** Each item is delivered.

| Item                                                                     | Delivered as                                                                                            |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Exports `hostDeterminism` and `HostDeterminismEntry`, from the root only | `src/core/passes/determinism/host.ts`, exported by `src/index.ts` and baked in `src/__api__/surface.md` |
| The one row, H2                                                          | `draw-indirect-first-instance`, `kind: 'target'`, `status: 'open'`                                      |
| Policy test                                                              | `src/host-determinism-policy.test.ts` holds the map from a row to its test                              |
| Rules 11.5 and 11.11                                                     | Edited in `docs/language-design.md`. `RULE-1105` and `RULE-1111` were read and reviewed                 |
| Surface §38 and §69                                                      | Edited. `SURF-038` and `SURF-069` were read and reviewed                                                |
| Change 0185, V13                                                         | Closed in its open-item lines by the same pull request                                                  |

**Functional validation.**

- CI on the head `7260cbe50`, 2026-12-22: the four required checks passed. The macOS package smoke was cancelled. Every other check passed.
- On `e229fc978`, 2026-12-22, Bun 1.5.0 and TypeScript 7.1.2, as the pull request records: both type checks, `lint`, `format:check` and the bundle boundary passed. The policy tests passed (73), and so did the tests of the determinism report, the API surface, the bundle, the boundary and the draw record (288).
- On `87313c7dc`, 2026-12-28: `src/host-determinism-policy.test.ts` passed (4 tests).

**Document audit.** On `e229fc978`, `docs:refs`, `docs:impact`, `reqs:sync`, Doorstop and `scripts/changes.ts` passed. On `87313c7dc` the type, the row and the example of §38 were read against this proposal, and they agree.

**Deviations.**

| #   | Difference                                                                                                                                  | Disposition                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1   | The text of `tiers.webgpu` also says that the behaviour of a real device is not measured. The example under After does not show that clause | Closed. The text of the proposal asks for it (V16 of change 0185)           |
| 2   | The draft impact estimate counts two rows. One row is delivered                                                                             | Closed. The owner's Decision 4 removed H1, and #2324 (`49404d93b`) fixed it |
| 3   | The pull request names no independent review of the implementation                                                                          | Open. It is recorded, and no finding rests on it                            |

**Not done.** What a real device draws for H2 is not measured (V10 and V16 of change 0185), so the row stays `open`. The downstream obligations are pending (below).

## Open questions

1. Where do the rows live? Recommendation: a second list, `hostDeterminism` (alternative A). Reason: a host row has none of the fields that `DeterminismEntry` has. Risk: two lists to read. Undoable: yes, before a release (OD-6).
2. What are the names? Working names: `hostDeterminism` and `HostDeterminismEntry`. Recommendation: keep them. Reason: they say what the list is next to `determinismReport`. Risk: a new name in the API (OD-14). Undoable: yes, before a release.
3. Which kinds does a host row take? Recommendation: `target` only. Reason: OD-15 names `target`, and the divergence is a defined one. Risk: H2 is a difference between devices of one tier, which stretches the word `target`. A second kind, `device`, is the alternative. Undoable: yes.
4. Which rows go in first? Draft recommendation (the owner decided otherwise, see Owner's decision): H1 and H2 only, and a survey of other host members as a separate task. Reason: change 0185 left exactly these two, and a survey is an unknown amount of work. Also decide H1: a row now, or wait for alternative E, which removes it. Recommendation: a row now, removed when E lands. Risk: a row for a gap that OD-11 asks the work to close. Risk: a divergence that the survey finds stays without a row until then. Undoable: yes.
5. Does a check find a divergence that has no row? Recommendation: not in this proposal. The policy test holds the rows that exist. Reason: a check of that kind needs a form that makes a divergence visible in code, which does not exist. Risk: a new divergence goes in without a row, as V13 did. Undoable: yes. A later proposal may add a check.
6. Where does a host read the table? Recommendation: `typeshade` only. Reason: no budget changes, and a host that wants the rows is a tool or a test. Risk: a runtime-only host imports the root to read it. The alternative is `typeshade/runtime`, which spends bytes of its budget (OD-18). Undoable: yes.

### Owner's decision

The owner answered Questions 1 to 6 on 2026-12-15 in the orchestrating session's conversation, in the words "추천대로" (English: "as recommended"). The orchestrating session relayed the answer to the drafting session and named what it accepts. This text records that relay, not a second statement of the owner.

1. **Decision (2026-12-15):** a second list, `hostDeterminism`.
2. **Decision (2026-12-15):** the names `hostDeterminism` and `HostDeterminismEntry`.
3. **Decision (2026-12-15):** kind `target` only.
4. **Decision (2026-12-15):** this answer differs from the draft's recommendation. H1 does not become a row. H1 is removed by alternative E, as a bug fix under OD-15 and OD-11 (WebGL2 uses the host copy as of `draw()`, as the CPU tier does), in its own pull request (`Change: none, OD-15`). The first and only row is H2, with `status: 'open'`. A survey of other host members is a separate task.
5. **Decision (2026-12-15):** no check for a divergence that has no row, in this proposal.
6. **Decision (2026-12-15):** exported from the root `typeshade` only.

## What it owes downstream

- typeshade.github.io: the reference page of `compile().determinism` and the page of `Geometry` gain `hostDeterminism` and the rows. Not searched.
- vscode-typeshade: `plugins/typeshade/skills/typeshade/references/host.md` gains a sentence on `hostDeterminism`. Not searched.
- Other downstream repositories: none expected. A host that reads `compile().determinism` is not changed.
- The two obligations are pending. The repository typeshade.github.io is archived, and `typeshade/web` holds the site now.
