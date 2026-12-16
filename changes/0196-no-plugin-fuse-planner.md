---
id: '0196'
title: A page that imports only createDevice carries no fuse planner
status: accepted
rules:
  - '11.11'
  - '11.13'
surface:
  - 71
exports:
  - FuseReport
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
| Review baseline               | `origin/main` at `0d4f7f2c`, which holds proposal 0183, design 2A (stage 1). The first text was drafted at `5c0d6b5f`.                                                               |
| Review and revision authority | Git records revisions. PR review and merge records establish decisions. No PR number is assigned when this text is written. The need is issue #2341.                                 |

## What changes

This proposal changes where the fuse planner enters a bundle. It adds no construct to a `"use typeshade"` file and no name. It does not implement anything.

### The problem, measured

The measurement is the comment of 2026-12-15 on issue #2341. Compiler `5c0d6b5f`, bun 1.4.4, `bun build --minify --target browser`, entry `import { createDevice } from 'typeshade/runtime'`.

- **[fact]** The bundle is 658,624 bytes. Static imports reach 191,966 bytes and no file of `src/core/passes`.
- **[fact]** One dynamic import, `src/core/fuse-executors.ts:5` (`import('./fuse-plan.js')`), reaches 179 files and 347,732 bytes, 103 of them in `src/core/passes`. The WebGL2 runtime (96,198 bytes) and the CPU tier (24,387 bytes) reach no pass.
- **[fact]** Three callers reach the import: `DeviceImpl.fuse`, `chunkedPlan` (`src/runtime/device/chunk-plan.ts:20`, used by `Device.chunk`) and `fuse` (`src/fuse.ts`). All call `runScope`, and `Scope.run` awaits `loadExecutor()`. No in-order path exists outside `runPlan`.
- **[fact]** `Device.fuse` is a method of every device (change 0085), so no bundler can prove that a page never reaches the import. A bundler that does not split inlines it.
- **[fact]** Proposal 0183, design 2A, is on `main`. It added the in-order executor (`src/core/fuse-inorder.ts`, `src/core/fuse-run.ts`) and the plugin step that drops the planner from a production build in which no module outside the package mentions `fuse` (`src/vite-planner.ts`, `src/vite.ts`). A bundler with no plugin gets nothing from it. Proposal 0195 (Question 4) leaves this case out.
- **[fact]** A measured experiment of the orchestrating session, repeated by the author on 2026-12-15: `loadExecutor` imports `fuse-inorder.js` and not `fuse-plan.js`; bun 1.4.4, `--minify`, browser, no split, entry `createDevice`. The bundle falls from 658,624 to 348,668 bytes, and holds 0 files of `src/core/passes`. The net gain is 309,956 bytes.

### Designs

**Design 1. A page with no plugin runs in order, and the planner is installed by an import (recommended).** Proposal 0183, design 2A, is delivered. This proposal adds no second in-order runner. It changes which executor a page gets by default.

- With no plugin, `loadExecutor` (`src/core/fuse-executors.ts`) names the in-order executor (`src/core/fuse-inorder.ts`). It names the planner only when the planner is installed.
- `src/fuse.ts` installs the planner when the host imports `typeshade/fuse`. Today that module installs nothing useful: its `fuseSlot.open` is a legacy hook. The install is new work. The slot lives in `src/core/fuse-scope.ts` and is global to the page.
- One slot serves `fuse()` and `device.fuse()`. On one page they therefore mean the same: both plan, or both run in order. A host that imports `typeshade/fuse` for `fuse()` also gets planning for `device.fuse()`.
- A plugin build keeps today's behaviour. The plugin step of 0183 still decides whether the planner ships (`src/vite-planner.ts`, `src/vite.ts`: `withInOrderExecutor` and `dropFusePlanner`). A plugin page with a scope that mentions `fuse`, such as the ocean demo, keeps the planner. The rewrite of the plugin changes with the default (see "What it touches"). Only a page with no plugin gets the new default.
- When 0183, design 2B, bakes the scopes, the final form of OD-19 follows from 0183 and not from this proposal.
- `createDevice` does not import the planner.
- Gain: a page with no plugin and no `typeshade/fuse` import has no edge to `fuse-plan`. The measured gain is 309,956 bytes in a bundler that does not split. A splitting bundler is unchanged for such a page, since the chunk was lazy.
- Cost 1: a host with no plugin that calls `device.fuse` or `device.chunk` and never imports `typeshade/fuse` runs in order. It loses the grouping of calls into one dispatch, the fused entry of `src/core/fuse-group.ts` and `src/core/fuse-entry.ts`, and the single WebGPU submission. Rule 11.13 requires the same bits. A new test holds that equality on WebGPU and on WebGL2.
- Cost 2: this loss is a drop with no word, which OD-13 reads against. The in-order runner already writes `why: NO_PLANNER` on the groups 2 to n (`src/core/fuse-inorder.ts`). The first group, and a scope of one call, carry no reason today. The `FuseReport` field that the owner approved covers them. The implementation decides whether it is required or optional and shows its name to the owner (OD-14).
- Cost 3: the default executor is the one that 0183 delivered. The only added bytes are the slot and the install in `src/fuse.ts`. The implementation measures them (OD-18).

**Design 2. Do nothing for the no-plugin case.** A page with no plugin keeps the planner (309,956 bytes more than Design 1) when its bundler does not split. Gain: no change to 0085. Cost: the issue stays open, and OD-19 ("a page does not plan its fusion in the browser") is met by the plugin only.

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
- OD-3 cost: a host with no plugin that wants the planner writes one import.
- OD-3: the compiler does the work. Design 1 adds no name.

## Why the compiler cannot do it

Not applicable: this proposal adds no name, rule, code or surface form. The compiler cannot decide it alone, because it changes what a host that imports only `createDevice` gets from `device.fuse`. OD-14 leaves a choice of meaning with the owner.

## Questions for the owner

Each item gives the action, the reason, the risk and whether it can be undone. The recommendation is first. The owner answered "승인" to both on 2026-12-15 (see "Approval and plan record").

1. **Take Design 1, and let `Device.chunk` follow `Device.fuse`.**
   - Action: a page with no plugin and no installed planner runs a scope in order, for `device.fuse` and for `device.chunk`. Importing `typeshade/fuse` installs the planner. A plugin page keeps today's behaviour.
   - Reason: it is the only design with a gain for a bundler with no plugin that adds no name and changes no plugin page. `chunkedPlan` calls `runScope`, so `Device.chunk` is not a separate choice.
   - Risk: a host with no plugin that relied on `device.fuse` planning with no import loses its fusion until it adds the import. Change 0085 is amended (see the amendment record).
   - Undo: restore the static executor in a later change (OD-6). Alternatives: Design 2 (nothing), Design 3 (not recommended; it adds a name).
2. **Tell the page when a scope ran in order, with a field of `FuseReport`.**
   - Action: a field says that the scope ran in order. A console note is not added. The implementation decides whether the field is required or optional.
   - Reason: OD-13 reads against a silent drop of fusion. The groups 2 to n already say it in `why`.
   - Risk: the field is a name an author reads (OD-14). The implementation shows the name and the type to the owner.
   - Undo: remove the field before release (OD-6).

## What it touches

- Rule 11.13: the text gains the in-order default and the installed planner.
- Rule 11.11: the sentence on the executor chunk is read again.
- Surface §71 (a chain of kernel calls in one dispatch): the line on `Device.fuse` without an import.
- Plugin: `src/vite-planner.ts` and `src/vite.ts`. The rewrite of `fuse-executors.ts` (`withInOrderExecutor`, 0183 D4) and the test of mention (0183 D5) change with the default. In a plugin build that mentions `fuse`, the plugin keeps the planner reachable.
- Exports: `FuseReport` gains the field of Question 2. The API surface is baked again (`bun run bake:api-surface`).
- Code: `src/core/fuse-record.ts`, `src/core/fuse-executors.ts`, `src/core/fuse-plan.ts`, `src/core/fuse-scope.ts` (the new slot), `src/runtime/device/chunk-plan.ts`, `src/runtime/device.ts:302`, `src/fuse.ts` (its comment says "without requiring this import"), and the shared module of 0183 (2A).
- Change 0085, lines 102, 124 and 127: the text on the executor loading and on `Device.fuse` without an import.
- `reqs/` and the Doorstop items of Rules 11.11 and 11.13, after `bun run reqs:sync`.
- `scripts/bundle-boundary.ts` and `scripts/bundle-budget.json`.
- Tests owed: the bits of an in-order scope on WebGPU and on WebGL2 (Rule 11.13), a no-split bundle of `createDevice` with no file of `src/core/passes`, and a plugin page that keeps the planner.
- Bundle budgets (OD-18): `typeshade/runtime` rises by the shared module and the in-order runner and falls by the planner for a non-splitting build. `scripts/bundle-boundary.ts` measures `split.*`; the implementation says how.
- Tests of both halves (`CLAUDE.md`): the language service half does not change. A test asserts a no-split bundle of `createDevice` holds no file of `src/core/passes`. Another asserts that `typeshade/fuse` installs the planner and that an in-order scope gives the bits of the planned scope.
- The user journeys: a page that imports `typeshade/fuse` still runs a planned scope on WebGPU and on WebGL2.

### Draft impact estimate

- Known: the planner is 347,732 bytes of 658,624 in a no-split bun build.
- Unknown: the bytes of the slot and the install, the Vite no-split and split numbers after the change, the time of the work.
- Dependency: proposal 0183, design 2A, is delivered on `main`. This proposal builds on `src/core/fuse-inorder.ts` and on the plugin step. 0183, design 2B, is separate.
- Decisions before acceptance: Questions 1 and 2, answered on 2026-12-15.

### Independent review record

Reviewer: a Claude agent (Sonnet) that did not write the text, 2026-12-15, on the first revision of this file. It checked the facts against the code, but it did not repeat the byte measurements. Findings and answers:

| #   | Finding                                                                                                                                                                                                                                                                                                                                                                                                          | Answer                                                                                                                                                                                                          |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `src/fuse.ts` installs no planner today; the install is new work and the slot is unnamed.                                                                                                                                                                                                                                                                                                                        | Fixed. Design 1 names the slot, its file and its scope (global).                                                                                                                                                |
| 2   | The plugin as an installer contradicts OD-19 and 0183 (Question 4).                                                                                                                                                                                                                                                                                                                                              | Fixed in a second step: the plugin keeps the 0183 decision, and does not install.                                                                                                                               |
| 3   | The order against 0183, design 2A, was open.                                                                                                                                                                                                                                                                                                                                                                     | Closed. 0183 design 2A is delivered on `main`.                                                                                                                                                                  |
| 4   | A silent loss of fusion reads against OD-13.                                                                                                                                                                                                                                                                                                                                                                     | Fixed. The report field is required (Question 2).                                                                                                                                                               |
| 5   | The cost left out the loss of grouping and of the fused entry, and named no test.                                                                                                                                                                                                                                                                                                                                | Fixed in Cost 1.                                                                                                                                                                                                |
| 6   | "What it touches" left out files, `reqs/`, the budget scripts; Question 3 was not a choice.                                                                                                                                                                                                                                                                                                                      | Fixed. Question 3 is folded into Question 1.                                                                                                                                                                    |
| 7   | The reversal of change 0085 needs an amendment record.                                                                                                                                                                                                                                                                                                                                                           | Fixed in the approval record.                                                                                                                                                                                   |
| 8   | Long sentences, "Not searched.", no undo for Design 3, long title, `[fact]` labels with no source.                                                                                                                                                                                                                                                                                                               | Fixed except the source pointers: the facts rest on the comment on issue #2341.                                                                                                                                 |
| 10  | Second review (Opus, read-only, at `b9816c4`, by the orchestrating session): 0183 design 2A is already on `main`; the touched list lacks `src/vite-planner.ts`, `src/vite.ts` and 0183 D4 and D5; `FuseReport` is missing from `exports`; the in-order runner already writes `NO_PLANNER` on the groups 2 to n; the bytes were not measured; a plugin page with a scope would run in order until 0183 design 2B. | Fixed. The dependency and Cost 3 are written as delivered. The list, `exports` and the bytes are corrected, and the test owed is named. The plugin page keeps today's behaviour (owner's answer of 2026-12-15). |
| 9   | No entry reversed.                                                                                                                                                                                                                                                                                                                                                                                               | Noted.                                                                                                                                                                                                          |

### Approval and plan record

- Decision: accepted. The owner answered Questions 1 and 2 on 2026-12-15 in the orchestrating session with "승인", to the recommendations: Question 1 take Design 1 (a page with no installed planner runs a scope in order, and `Device.chunk` follows `Device.fuse`); Question 2 `FuseReport` says the scope ran in order, with a field name that the owner sees at implementation (OD-14). The orchestrating session relayed the answer to the author of this proposal.
- OD-3 cost, as the orchestrating session put it to the owner: a host that wants the planner writes one import, `import 'typeshade/fuse'`.
- Re-confirmation: the second review showed that the text of the first revision changed a meaning that the owner had approved. A plugin page with a `device.fuse` scope, such as the ocean demo, would run in order until 0183, design 2B, bakes it. The orchestrating session asked the owner, with the recommendation first: "1번으로 진행할까요? 플러그인 페이지는 지금 동작을 유지하고, 플러그인 없는 페이지만 기본을 '순서대로'로 바꾸는 방식이에요." The owner answered on 2026-12-15: "네". The final text follows that answer: a plugin build keeps today's behaviour, and only a page with no plugin defaults to in order.
- Deviation: the first answer of the owner ("승인") was given on the first text, which let the plugin install the planner and held `Device.chunk` as Question 3. The text changed after two independent reviews. The re-confirmation above covers the change. Disposition: closed.
- Amendment: this proposal reverses a sentence of change 0085 (see above). Change 0085 is an accepted proposal and not an entry.
- Approved revision: the revision of pull request #2342 that carries this record. The merge reference is the merge commit of #2342.
- Approved scope: Design 1. Designs 2 and 3 are not approved.
- Responsibility: the orchestrating session splits the work and merges it (OD-17). The implementation is its own pull request.
- Milestones: none other than this proposal; 0183 design 2A is delivered. No duration or cost is estimated.
- Required validation: the tests and journeys named in "What it touches", `bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts`, `bun run reqs:sync`.

### Configuration and validation record

Delivery state: the code is delivered in pull request #2351, commit `6de38ce2`, and the text in the same pull request. The record below says what was delivered. The check results are not recorded here yet.

- **Delivered.** `fuseSlot.planner` replaces `fuseSlot.open` (`src/core/fuse-scope.ts`). `import 'typeshade/fuse'` installs the planner (`src/fuse.ts`). With no planner installed, `loadExecutor` loads `src/core/fuse-inorder.ts` (`src/core/fuse-executors.ts`). The plugin step keeps the planner for a build that mentions `fuse` (`withPlannerExecutor` in `src/vite-planner.ts`, used by `src/vite.ts`).
- **Question 2, the field.** `FuseReport` gains `readonly inOrder?: true` (`src/core/fuse-report.ts`). It is optional, and `mergeReports` sets it when every merged report has it. The owner sees the name in pull request #2351 (OD-14).
- **Text.** Rules 11.11 and 11.13 of `docs/language-design.md`, the surface text of `docs/use-typeshade-surface.md` and `AUTHORING.md`, `src/AGENTS.md`, the baked `src/__api__/surface.md` and change 0085 (marked as amended by 0196).
- **Checks run.** On 2026-12-16, at commit `2e49eb7c` and its parent, the implementing session ran `bunx tsc --noEmit -p .` (no errors), the affected tests and the policy tests (652 passed), `bun scripts/bundle-boundary.ts` (no FAIL), `bun run docs:refs` (0 dead), `bun scripts/changes.ts` (passes) and `python scripts/doorstop-check.py -C` (no warnings). Its full `bunx vitest run` before the last commit had 13 failures: 10 in `examples/mnist-training`, `scripts/affected-tests` and `scripts/doc-test-selection` are also red on `main` at `53eccf5`; the others came from a stale `dist/` or passed on re-run. The required checks of pull request #2351 are the CI record.
- **Bundle measurements (OD-18).** A no-split `bun build` of `createDevice`: 664,036 bytes with the planner, 352,772 bytes without it. The gzip budgets of `typeshade/fuse`, `typeshade/algorithms` and `typeshade/random` rose by 3 to 536 bytes to their measured numbers, under `scripts/bundle-ceiling.json`, which is not edited.
- **Doorstop.** The implementing session reviewed RULE-1111, RULE-1113 and SURF-071, and cleared the suspect links of SURF-033, SURF-038, SURF-066, SURF-069 and SURF-071 after reading the sections.
- **Deviation 1, open.** "What it touches" asks for no `src/core/passes` file in a `createDevice` bundle. One remains: `src/core/passes/atomic-fallback/names.ts` (147 bytes), the name table of change 0194's atomic fallback, which the runtime reads. It arrived on `main` after this text was drafted. The planner is gone. `src/bundle-no-planner.test.ts` pins that one file. Disposition: open, until the table moves out of `src/core/passes` or an amendment accepts it.
- **Deviation 2, open.** "What it touches" asks for bit equality of a fused and an in-order run on WebGPU and WebGL2. The tests compare the bits on the CPU tier, and the dispatches, groups and tiers on the fake WebGPU device and the stub WebGL2 context. No real GPU ran the comparison. Disposition: open.
- **Deviation 3, open.** Surface §69 keeps the text of change 0085. It is not false, but 0196 does not declare §69, so it is not changed here.

## What it owes downstream

- `typeshade.github.io`: the page on `fuse` says that a host imports `typeshade/fuse` to plan in the browser.
- `radiance`: a host that calls `device.fuse` or `device.chunk` and wants the plan adds the import.
- `vscode-typeshade`: the skill's text on `fuse`.
