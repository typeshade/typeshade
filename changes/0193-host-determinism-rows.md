---
id: '0193'
title: A defined divergence of a host member between tiers is a row of a report that a host can read, and a test holds each row
status: draft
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

| Field                         | Record                                                                                                                                                                                                                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0193`, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                        |
| Date and attribution          | Written 2026-12-15 by a Claude Code child session of the orchestrating session. The owner decided on 2026-12-15 that open item V13 of change 0185 is a separate proposal ("추천대로 I3 병합하고 V13은 별도 제안으로"). This row is attribution, not approval.                             |
| Applicability / Effectivity   | `src/core/passes/determinism.ts` and `src/core/passes/determinism/` (the report of a module), `src/runtime/` (the host members that the rows describe), Rule 11.5, Rule 11.11, surface §38 and §69. Targets: the WebGPU, WebGL2 and CPU tiers of `Device`. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `2b2430d`. Every "Fact" below was read at that commit on 2026-12-15.                                                                                                                                                                                                     |
| Review and revision authority | No pull request is assigned at the time of writing. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. One independent review is recorded below.                                            |

Labels. **Fact** is read in the tree at the baseline. **Inference** is the drafter's reading. **Proposal** is not implemented. **Decision** is the owner's answer, with its date. **Question** waits for the owner.

## What changes

### Before (Fact)

OD-15 says that where WebGL2 can give only a defined divergence, "the divergence is a `target` row of the determinism report, and a test holds it". Rule 11.5 says the same for an operation: "where a GLSL spelling answers differently on an input WGSL settles, the determinism report must list the operation as `target`".

The report is `compile().determinism` (surface §38). `determinismReport(m: ModuleDecl)` in `src/core/passes/determinism.ts` builds it. `hitOf` reads one expression of the IR at a time: a `binop` or a call of a builtin. A row has `op`, `elem` (`f32` or `f64`), `kind`, `accuracy`, `count` and `where` (the functions of the module that hold the operation). Each field comes from a module.

A host member has no expression in a module. `RenderPass.draw` with `Geometry.indirect` (change 0185) is a call of the host. So the report has no row form for it. Change 0185 delivered two defined divergences of that member without a row (V13 of its deviation record):

| Id (working) | Member and input                                                                                                             | WebGPU                                               | CPU tier                                                     | WebGL2                                          |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------- |
| H1           | `RenderPass.draw` with `{ indirect }`: a host `set()` of the record `Buffer` between `draw()` and `submit()`                 | not seen (the record goes to the device at `draw()`) | not seen (the host copy goes to a pooled buffer at `draw()`) | seen (the host copy is read when the pass runs) |
| H2           | `RenderPass.draw` with `{ indirect }`: a record whose first instance is not 0, on a device without `indirect-first-instance` | draws nothing; the host cannot see it                | draws the first instance                                     | draws the first instance                        |

The texts are in surface §69 and Rule 11.11. Tests hold the behaviour: `src/runtime/draw-record.order.test.ts` holds H1 on three tiers, and holds H2 only as the same call and the same record given to a recording device (V16 of change 0185: it cannot show what a real device draws). §69 says "No `target` row exists for it yet". Nothing lists the divergence where a host looks for it, and nothing fails when a new divergence of a host member goes in without a row.

### After (Proposal)

The proposal adds a second list, `hostDeterminism`, beside `determinismReport`. It is a table of host members, written by hand and exported from `typeshade`. A host member has no IR, so no pass can derive its rows.

```ts
import { hostDeterminism } from 'typeshade';

hostDeterminism.find((row) => row.id === 'draw-indirect-host-write-order');
// { id: 'draw-indirect-host-write-order', kind: 'target',
//   member: 'RenderPass.draw', input: 'geometry.indirect, a host set() between draw() and submit()',
//   tiers: { webgpu: 'not seen', cpu: 'not seen', webgl2: 'seen' },
//   note: 'WebGL2 reads the host copy when the pass runs; WebGPU and the CPU tier read the copy that draw() recorded.',
//   heldBy: 'src/runtime/draw-record.order.test.ts' }
```

A row has these fields (names are working names, Question 2):

1. `id`: a stable identifier, kebab-case.
2. `kind`: `'target'`. It has the meaning of `target` in surface §38 (one answer where a rule settles it, and a tier may answer differently on an input the rule settles), read for a host member and a tier. It is the only kind in this proposal (Question 3).
3. `member`: the host member as the API names it (`RenderPass.draw`).
4. `input`: the input that makes the tiers part, in words.
5. `tiers`: what each of `webgpu`, `cpu` and `webgl2` does on that input, in words.
6. `note`: why, when that matters.
7. `heldBy`: the path of the test that holds the row.

A policy test, `src/host-determinism-policy.test.ts`, walks the table. It fails a row whose `heldBy` file does not exist, or does not contain the `id` of the row in the title of a test. The test is the check that OD-15 asks for ("a test holds it"). A divergence that goes in the text with no row is not found by this test (Question 5).

The two rows of the table above (H1 and H2) are the first rows. H2's `heldBy` is the recording-device test. The row says in `tiers.webgpu` that the behaviour of a real device is not measured, as V16 says (Rule 13.3).

`compile().determinism` does not change. A module with no host member has the report that it has today. The two lists stay apart because their rows answer different questions. An `op` row answers which operation in my module may differ. A host row answers which call of the host may differ by tier.

Rule 11.5 gains one sentence: where a host member of `typeshade/runtime` has a defined divergence between tiers, the table of host rows lists it as `target`, and a test holds the row. Rule 11.11 gains a reference to the table where it lists what a tier does differently.

### Excluded

- A divergence that is a refusal. A tier that refuses a form with "not supported yet" has no divergence of result. Rule 11.11 and OD-11 govern it.
- Any change to what a tier does. This proposal records a divergence. It does not remove one.
- A row for each host member that differs in any way. The first rows are the two that change 0185 left. A survey of other members is Question 4.

## Why

OD-15 asks for a `target` row, and "the letter" of it cannot be met for a host member without a row form (V13 of change 0185). The orchestrating session recommended a follow-up proposal and the owner agreed on 2026-12-15.

The alternatives that the drafter considered:

- **A. A second, hand-written list (as drafted).** Cost: a table to keep, and a check that holds only the rows that exist. Benefit: no change to `DeterminismEntry`, no field that is wrong for a host row.
- **B. A new kind in `DeterminismEntry`.** The row would need `op`, `elem`, `count` and `where`, and a host row has none of them: `elem` is `f32` or `f64`, a host member computes no float, and `count` and `where` count occurrences in a module. The type would grow an optional field for each, or a union. A host that reads `compile().determinism` for operations would also read rows that are no operation. That changes the meaning of an export that exists.
- **C. A report per device.** `device.divergences()` gives only the rows that apply to this device (its tier and its features). It is more useful to a host that has one device. It needs the table of A as its source and adds a member to `Device`. A can grow into it later.
- **D. Do nothing.** The text stays in §69 and Rule 11.11 with a test. The text of OD-15 stays unmet in its letter.

Inference: A is the smallest change that makes the rows exist and makes a test hold them.

## Owner's decisions

- OD-15. A defined divergence is a `target` row of the determinism report, and a test holds it. The proposal gives that sentence a form for a host member. It reverses no part of OD-15.
- OD-11. Where a tier lacks a capability, the text says "not supported yet". A refusal stays outside the table (Excluded).
- OD-13. A tier does not draw nothing in silence where it can see the problem. H2 is the case where WebGPU gives the host no way to see it (S2 of change 0185). The row says so, and does not claim more.
- OD-14. The proposal adds an export, `hostDeterminism` and its type. The owner decides the names (Question 2), because they are new names. They are names of the host API. They are no author-facing name of a `"use typeshade"` file, so `names` is empty.
- OD-12. The proposal removes no form that TypeScript accepts.
- OD-18 and the bundle-budget rule of `CLAUDE.md`. The table sits in `src/core/` and is exported from `typeshade`. It is no part of `typeshade/runtime`. The size effect on a budget of `scripts/bundle-budget.json` is not measured (Draft impact estimate).

The proposal reverses no entry.

## Why the compiler cannot do it

The compiler reads a module. A divergence of a host member depends on the host's call and on a tier and a device feature that the compiler does not see. No pass can derive the row. The table is written by a person and held by a test. The author of a `"use typeshade"` file writes nothing new.

## What it touches

- `rules: 11.5, 11.11`. Rule 11.5 gains the sentence above. Rule 11.11 refers to the table. After the edit, `bun run reqs:sync` and `python scripts/doorstop-check.py -C` run, and an agent that read the item runs `doorstop review RULE-1105` and `doorstop review RULE-1111` (`reqs/README.md`).
- `surface: 38, 69`. §38 gains a section that describes `hostDeterminism` and the two rows, with the example above. §69 replaces "No `target` row exists for it yet: a separate proposal adds a row kind for a host member (change 0185, V13)" by a reference to the rows `H1` and `H2`.
- `exports: hostDeterminism, HostDeterminismEntry`. Exported from `typeshade`. `src/__api__/surface.md` bakes them (`bun run bake:api-surface`).
- `exports-removed`, `codes`, `examples`, `names`: none.
- Implementation: a data file in `src/core/passes/determinism/` for the rows and their type, and `src/host-determinism-policy.test.ts`. No backend, no IR change and no baked golden is expected to change.
- Change 0185: its V13 is closed by this proposal once implemented. Its open-item lines that name V13 are updated by an amendment of 0185, in the pull request that implements this proposal.

### Draft impact estimate

Known: one type, one table of two rows, one policy test, two rule sentences, two surface sections, two downstream texts. The CPU oracle, the three backends and `compile()` do not change.

Unknown: the size effect on `scripts/bundle-budget.json` (the root bundle may hold the table). The implementer measures it, and OD-18 governs a rise. Unknown: the number of other host members that have a defined divergence (Question 4). Unknown: whether a real device draws nothing on H2 without the feature (V10 and V16 of change 0185, a measurement on a device).

Decisions to resolve before acceptance: Questions 1 to 5.

### Independent review record

Not yet done. The review of `changes/README.md` (Independent review) runs before the owner decides. The record goes here.

### Approval and plan record

This record does not yet apply. Acceptance will need the owner's answers to Questions 1 to 5, the merge of this proposal as `accepted`, the finalized impact declarations and the validation below.

### Configuration and validation record

This record does not yet apply. Delivery will need: the policy test, the tests of change 0185 that the rows name, `bun run bake:api-surface`, `bun scripts/changes.ts --base origin/main`, `bun run docs:impact`, `bun run docs:refs`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C` and the functional gates of `AGENTS.md#tests` that the change reaches. Nothing in this list has run.

## Open questions

1. Where do the rows live? Recommendation: a second list, `hostDeterminism` (alternative A). Reason: a host row has none of the fields that `DeterminismEntry` has. Risk: two lists to read. Undoable: yes, before a release (OD-6).
2. What are the names? Working names: `hostDeterminism` and `HostDeterminismEntry`. Recommendation: keep them. Reason: they say what the list is next to `determinismReport`. Risk: a new name in the API (OD-14). Undoable: yes, before a release.
3. Which kinds does a host row take? Recommendation: `target` only. Reason: OD-15 names `target`, and the divergence is a defined one. Risk: a divergence that is not defined (a device's own choice, as H2 on WebGPU) is stated as `target` with a note, which stretches the word. A second kind, `device`, is the alternative. Undoable: yes.
4. Which rows go in first? Recommendation: H1 and H2 only, and a survey of other host members as a separate task. Reason: change 0185 left exactly these two, and a survey is an unknown amount of work. Risk: a divergence that the survey finds stays without a row until then. Undoable: yes.
5. Does a check find a divergence that has no row? Recommendation: not in this proposal. The policy test holds the rows that exist. Reason: a check of that kind needs a form that makes a divergence visible in code, which does not exist. Risk: a new divergence goes in without a row, as V13 did. Undoable: yes. A later proposal may add a check.

## What it owes downstream

- typeshade.github.io: the reference page of `compile().determinism` and the page of `Geometry` gain `hostDeterminism` and the rows. Not searched.
- vscode-typeshade: `plugins/typeshade/skills/typeshade/references/host.md` gains a sentence on `hostDeterminism`. Not searched.
- Other downstream repositories: none expected. A host that reads `compile().determinism` is not changed.
- All of these obligations are pending. None is delivered by this draft.
