---
id: '0196'
title: A page that imports only createDevice carries no fuse planner
status: accepted
rules:
  - '11.11'
  - '11.13'
surface:
  - 71
exports: []
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The bundle notes and the page on `fuse`. Not checked.
  - repo: radiance
    what: Calls `fuse` and `chunk` on a device. Not searched. A host that relies on a planned fusion owes the import named in Design 1.
  - repo: vscode-typeshade
    what: The skill's text on `fuse`. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change proposal `0196`, `status: accepted`. The front matter is the lifecycle authority.                                                                                             |
| Date and attribution          | Drafted 2026-12-15 UTC by a Claude agent (Sonnet) for the orchestrating session. The date records authorship. It records no approval.                                                |
| Applicability / Effectivity   | The fuse call path (`src/core/fuse-record.ts`, `src/core/fuse-executors.ts`, `src/core/fuse-plan.ts`, `src/runtime/device/chunk-plan.ts`, `src/fuse.ts`). No release version (OD-6). |
| Review baseline               | `origin/main` at `5c0d6b5f`.                                                                                                                                                         |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. No PR number is assigned when this text is written. The need is issue #2341.                                 |

## What changes

This proposal changes where the fuse planner enters a bundle. It adds no construct to a `"use typeshade"` file and no name. It does not implement anything.

### The problem, measured

The measurement is the comment of 2026-12-15 on issue #2341. Compiler `5c0d6b5f`, bun 1.4.4, `bun build --minify --target browser`, entry `import { createDevice } from 'typeshade/runtime'`.

- **[fact]** The bundle is 658,624 bytes. Static imports reach 191,966 bytes and no file of `src/core/passes`.
- **[fact]** One dynamic import, `src/core/fuse-executors.ts:5` (`import('./fuse-plan.js')`), reaches 179 files and 347,732 bytes, 103 of them in `src/core/passes`. The WebGL2 runtime (96,198 bytes) and the CPU tier (24,387 bytes) reach no pass.
- **[fact]** Three callers reach the import: `DeviceImpl.fuse`, `chunkedPlan` (`src/runtime/device/chunk-plan.ts:20`, used by `Device.chunk`) and `fuse` (`src/fuse.ts`). All call `runScope`, and `Scope.run` awaits `loadExecutor()`. No in-order path exists outside `runPlan`.
- **[fact]** `Device.fuse` is a method of every device (change 0085), so no bundler can prove that a page never reaches the import. A bundler that does not split inlines it.
- **[inference]** Proposal 0183 (accepted, design 2A) drops the planner through the plugin, which sees the whole build. A bundler with no plugin gets nothing from it. Proposal 0195 (Question 4) leaves this case out.

### Designs

**Design 1. The planner is installed, not imported (recommended).** This design depends on proposal 0183, design 2A. That design builds the module that `runPlan` shares and the in-order runner. This proposal adds no second copy of them.

- A new slot holds the planner. It lives in `src/core/fuse-scope.ts`, beside `fuseSlot`. It is global to the page: one install changes every device of the page. The implementation fixes its type.
- `src/core/fuse-record.ts` reads the slot. With no planner installed, it runs the scope in order. It no longer imports `fuse-executors`.
- `src/fuse.ts` installs the planner when the host imports `typeshade/fuse`. Today that module installs nothing useful: its `fuseSlot.open` is a legacy hook. The install is new work, and the import of `fuse-plan` moves into this module.
- The plugin installs nothing. OD-19 and proposal 0183 (Question 4) make an unbaked scope run in order with a build note. A baked plan replays through the shared module, so it needs no planner.
- `createDevice` does not import the planner.

- Gain: a page that imports only `createDevice` has no static or dynamic edge to `fuse-plan`. The 347,732 bytes leave a non-splitting bundle with no plugin. A splitting bundler is unchanged for such a page, since the chunk was lazy.
- Cost 1: a host that calls `device.fuse` or `device.chunk` and never imports `typeshade/fuse` runs in order. It loses the grouping of calls into one dispatch, the fused entry of `src/core/fuse-group.ts` and `src/core/fuse-entry.ts`, and the single WebGPU submission. Rule 11.13 requires the same bits. A new test holds that equality for a scope that runs in order.
- Cost 2: this loss is a drop with no word, which OD-13 reads against. The `FuseReport` therefore carries a required field that says the scope ran in order. The implementation names it and gives its type. The name is an item of OD-14 for the owner.
- Cost 3: the in-order runner and the shared module add bytes to the static part. The implementation measures them (OD-18).

**Design 2. Do nothing for the no-plugin case.** A page with no plugin keeps the 347,732 bytes when its bundler does not split. Gain: no change to 0085. Cost: the issue stays open, and OD-19 ("a page does not plan its fusion in the browser") is met by the plugin only.

**Design 3. A second device entry** (`typeshade/runtime/lite`) with no fuse. It adds a name that a host writes, and two `createDevice` entries. Not recommended: the name and the second path are the cost of Design 1's slot without its gain for the plugin case.

### Before and after, for a host

The `"use typeshade"` file does not change.

Before (no plugin, no import of `typeshade/fuse`): `await device.fuse(body)` plans the scope in the page through the inlined planner.

After (Design 1): the same call runs the scope in order. A host that wants the planner writes one line:

```ts
import 'typeshade/fuse';
```

## Why

OD-19 says a page does not plan its fusion in the browser. The plugin meets it. A page with no plugin does not, and issue #2341 measures the cost at 347,732 of 658,624 bytes.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-19: a build with no scope to plan ships no runtime planner. Design 1 extends it to a build with no plugin.
- OD-11 and OD-15: the tiers stay whole. Design 1 touches no tier.
- OD-12 and OD-13: a scope that is not planned runs in order and is not refused. Cost 2 asks that the page is told.
- OD-18: each bundle budget follows the measured number.
- OD-6: nothing is released, so no warning release is owed. This proposal reverses a sentence of change 0085, which is an accepted proposal and not an entry. The amendment record below states it.
- OD-3: the compiler does the work. Design 1 adds no name.

## Why the compiler cannot do it

Not applicable: this proposal adds no name, rule, code or surface form. The compiler cannot decide it alone, because it changes what a host that imports only `createDevice` gets from `device.fuse`. OD-14 leaves a choice of meaning with the owner.

## Questions for the owner

Each item gives the action, the reason, the risk and whether it can be undone. The recommendation is first. The owner answered "승인" to both on 2026-12-15 (see "Approval and plan record").

1. **Take Design 1, and let `Device.chunk` follow `Device.fuse`.**
   - Action: a page with no installed planner runs a scope in order, for `device.fuse` and for `device.chunk`. Importing `typeshade/fuse` installs the planner.
   - Reason: it is the only design with a gain for a bundler with no plugin that adds no name. `chunkedPlan` calls `runScope`, so `Device.chunk` is not a separate choice.
   - Risk: a host that relied on `device.fuse` planning with no import loses its fusion until it adds the import. Change 0085 is amended (see the amendment record).
   - Undo: restore the static executor in a later change (OD-6). Alternatives: Design 2 (nothing), Design 3 (not recommended; it adds a name and has no undo but removal before release).
2. **Add a required field to `FuseReport` that says the scope ran in order.**
   - Action: the field is required, not optional. A console note is not added.
   - Reason: OD-13 reads against a silent drop of fusion.
   - Risk: the field is a name an author reads (OD-14). The implementation proposes its name and type, and the owner decides.
   - Undo: remove the field before release (OD-6).

## What it touches

- Rule 11.13: the text gains the in-order default and the installed planner.
- Rule 11.11: the sentence on the executor chunk is read again.
- Surface §71 (a chain of kernel calls in one dispatch): the line on `Device.fuse` without an import.
- Code: `src/core/fuse-record.ts`, `src/core/fuse-executors.ts`, `src/core/fuse-plan.ts`, `src/core/fuse-scope.ts` (the new slot), `src/runtime/device/chunk-plan.ts`, `src/runtime/device.ts:302`, `src/fuse.ts` (its comment says "without requiring this import"), and the shared module of 0183 (2A).
- Change 0085, lines 102, 124 and 127: the text on the executor loading and on `Device.fuse` without an import.
- `reqs/` and the Doorstop items of Rules 11.11 and 11.13, after `bun run reqs:sync`.
- `scripts/bundle-boundary.ts` and `scripts/bundle-budget.json`.
- Bundle budgets (OD-18): `typeshade/runtime` rises by the shared module and the in-order runner and falls by the planner for a non-splitting build. `scripts/bundle-boundary.ts` measures `split.*`; the implementation says how.
- Tests of both halves (`CLAUDE.md`): the language service half does not change. A test asserts a no-split bundle of `createDevice` holds no file of `src/core/passes`. Another asserts that `typeshade/fuse` installs the planner and that an in-order scope gives the bits of the planned scope.
- The user journeys: a page that imports `typeshade/fuse` still runs a planned scope on WebGPU and on WebGL2.

### Draft impact estimate

- Known: the planner is 347,732 bytes of 658,624 in a no-split bun build.
- Unknown: the bytes of the shared module and of the in-order runner, the Vite no-split and split numbers after the change, the time of the work.
- Dependency: this proposal depends on proposal 0183, design 2A, which builds the shared module and the in-order runner. The implementation of this proposal starts after it. The only overlap is the default executor, which 0183 builds and this proposal makes the default.
- Decisions before acceptance: Questions 1 and 2, answered on 2026-12-15.

### Independent review record

Reviewer: a Claude agent (Sonnet) that did not write the text, 2026-12-15, on the first revision of this file. It checked the facts against the code, but it did not repeat the byte measurements. Findings and answers:

| #   | Finding                                                                                            | Answer                                                                          |
| --- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1   | `src/fuse.ts` installs no planner today; the install is new work and the slot is unnamed.          | Fixed. Design 1 names the slot, its file and its scope (global).                |
| 2   | The plugin as an installer contradicts OD-19 and 0183 (Question 4).                                | Fixed. The plugin installs nothing.                                             |
| 3   | The order against 0183, design 2A, was open.                                                       | Fixed. This proposal depends on 0183, design 2A.                                |
| 4   | A silent loss of fusion reads against OD-13.                                                       | Fixed. The report field is required (Question 2).                               |
| 5   | The cost left out the loss of grouping and of the fused entry, and named no test.                  | Fixed in Cost 1.                                                                |
| 6   | "What it touches" left out files, `reqs/`, the budget scripts; Question 3 was not a choice.        | Fixed. Question 3 is folded into Question 1.                                    |
| 7   | The reversal of change 0085 needs an amendment record.                                             | Fixed in the approval record.                                                   |
| 8   | Long sentences, "Not searched.", no undo for Design 3, long title, `[fact]` labels with no source. | Fixed except the source pointers: the facts rest on the comment on issue #2341. |
| 9   | No entry reversed.                                                                                 | Noted.                                                                          |

### Approval and plan record

- Decision: accepted. The owner answered Questions 1 and 2 on 2026-12-15 in the orchestrating session with "승인", to the recommendations: Question 1 take Design 1 (a page with no installed planner runs a scope in order, and `Device.chunk` follows `Device.fuse`); Question 2 `FuseReport` says the scope ran in order, with a field name that the owner sees at implementation (OD-14). The orchestrating session relayed the answer to the author of this proposal.
- OD-3 cost, as the orchestrating session put it to the owner: a host that wants the planner writes one import, `import 'typeshade/fuse'`.
- Deviation: the owner answered on the first text of this draft. That text let the plugin install the planner and held `Device.chunk` as Question 3. The independent review found that the plugin install contradicts OD-19 and proposal 0183 (Question 4), so the plugin installs nothing in this text, and Question 3 is part of Question 1. The second independent review, by the orchestrating session, and the owner's report after the merge cover this difference. Its disposition is open until that report.
- Amendment: this proposal reverses a sentence of change 0085 (see above). Change 0085 is an accepted proposal and not an entry.
- Approved revision: the revision of pull request #2342 that carries this record. The merge reference is the merge commit of #2342.
- Approved scope: Design 1. Designs 2 and 3 are not approved.
- Responsibility: the orchestrating session splits the work and merges it (OD-17). The implementation is its own pull request and starts after proposal 0183, design 2A.
- Milestones: 0183 design 2A first, then this proposal. No duration or cost is estimated.
- Required validation: the tests and journeys named in "What it touches", `bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts`, `bun run reqs:sync`.

### Configuration and validation record

This record does not yet apply. Delivery requires the tests and the bundle measurements named in "What it touches".

## What it owes downstream

- `typeshade.github.io`: the page on `fuse` says that a host imports `typeshade/fuse` to plan in the browser.
- `radiance`: a host that calls `device.fuse` or `device.chunk` and wants the plan adds the import.
- `vscode-typeshade`: the skill's text on `fuse`.
