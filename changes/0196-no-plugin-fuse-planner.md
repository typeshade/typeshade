---
id: '0196'
title: A page that imports createDevice and never asks for a planned fusion carries no fuse planner, also with a bundler that does not split and no plugin
status: draft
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
    what: The bundle notes and the page on `fuse`. Not searched.
  - repo: radiance
    what: Calls `fuse` and `chunk` on a device. Not searched. A host that relies on a planned fusion owes the import named in Design 1.
  - repo: vscode-typeshade
    what: The skill's text on `fuse`. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change proposal `0196`, `status: draft`. The front matter is the lifecycle authority.                                                                                                |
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

**Design 1. The planner is installed, not imported (recommended).** The call path holds a slot for an executor. The module that `runPlan` shares (0183, 2A) holds the scratch phases, the pre-call checks, the resident state and the `FuseReport`. The default executor runs the calls in order, which gives the bits of the calls run apart (Rule 11.13). A page installs the planner in one of two ways: the plugin installs it for a scope that it did not bake (0183), or the host imports `typeshade/fuse`, whose module already runs a side effect at load (`fuseSlot.open`, `src/fuse.ts`). `createDevice` imports neither.

- Gain: a page that imports only `createDevice` has no static or dynamic edge to `fuse-plan`. The 347,732 bytes leave a non-splitting bundle with no plugin. A splitting bundler is unchanged for such a page, since the chunk was lazy.
- Cost 1: a host that calls `device.fuse` or `device.chunk` and never imports `typeshade/fuse` and has no plugin runs in order. It loses the single submission of WebGPU. Rule 11.13 holds, since the bits are the same. Change 0085 ("`Device.fuse` works without this import") is read again, and its text changes.
- Cost 2: the loss is silent unless the `FuseReport` says so. The implementation adds a field or a note to the report that says the scope ran in order. The owner decides in Question 2.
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
- OD-6: nothing is released, so reading change 0085 again owes no warning release.
- OD-3: the compiler does the work. Design 1 adds no name.

## Why the compiler cannot do it

Not applicable: this proposal adds no name, rule, code or surface form. The compiler cannot decide it alone, because it changes what a host that imports only `createDevice` gets from `device.fuse`. OD-14 leaves a choice of meaning with the owner.

## Questions for the owner

Each item gives the action, the reason, the risk and whether it can be undone. The recommendation is first.

1. **Take Design 1.**
   - Action: a device with no installed planner runs a scope in order. Importing `typeshade/fuse`, or the plugin, installs the planner.
   - Reason: it is the only design with a gain for a bundler with no plugin that adds no name.
   - Risk: a host that relied on `device.fuse` planning with no import loses its fusion until it adds the import. Change 0085 is read again.
   - Undo: restore the static executor in a later change (OD-6). Alternatives: Design 2 (nothing), Design 3 (not recommended).
2. **Tell the page when a scope ran in order.**
   - Action: the `FuseReport` says the scope ran in order. A console note is not added.
   - Reason: OD-13 reads against a silent drop.
   - Risk: a field on `FuseReport` is a name an author reads (OD-14). The owner decides it.
   - Undo: remove the field before release (OD-6).
3. **`Device.chunk` follows `Device.fuse`.**
   - Action: `chunkedPlan` takes the same slot, so a page that chunks and does not install the planner runs each chunk in order.
   - Reason: `chunkedPlan` calls `runScope`, so it reaches the planner too.
   - Risk: the loss of the single submission applies to chunked work as well.
   - Undo: as in Question 1.

## What it touches

- Rule 11.13: the text gains the in-order default and the installed planner.
- Rule 11.11: the sentence on the executor chunk is read again.
- Surface §71 (a chain of kernel calls in one dispatch): the line on `Device.fuse` without an import.
- Code: `src/core/fuse-record.ts`, `src/core/fuse-executors.ts`, `src/core/fuse-plan.ts`, `src/runtime/device/chunk-plan.ts`, `src/fuse.ts`, and the shared module of 0183 (2A).
- Change 0085's text on the executor loading.
- Bundle budgets (OD-18): `typeshade/runtime` rises by the shared module and the in-order runner and falls by the planner for a non-splitting build. `scripts/bundle-boundary.ts` measures `split.*`; the implementation says how.
- Tests of both halves (`CLAUDE.md`): the language service half does not change. A test asserts a no-split bundle of `createDevice` holds no file of `src/core/passes`. Another asserts that `typeshade/fuse` installs the planner and that an in-order scope gives the bits of the planned scope.
- The user journeys: a page that imports `typeshade/fuse` still runs a planned scope on WebGPU and on WebGL2.

### Draft impact estimate

- Known: the planner is 347,732 bytes of 658,624 in a no-split bun build.
- Unknown: the bytes of the shared module and of the in-order runner, the Vite no-split and split numbers after the change, the time of the work.
- Dependency: proposal 0183 stage 2A builds the shared module. This proposal either builds on it or takes it first. The owner or the implementer orders the two.
- Decision before acceptance: Questions 1 to 3.

### Independent review record

No review has run. This record does not yet apply.

### Approval and plan record

This record does not yet apply. Acceptance requires the owner's answers to Questions 1 to 3.

### Configuration and validation record

This record does not yet apply. Delivery requires the tests and the bundle measurements named in "What it touches".

## What it owes downstream

- `typeshade.github.io`: the page on `fuse` says that a host imports `typeshade/fuse` to plan in the browser.
- `radiance`: a host that calls `device.fuse` or `device.chunk` and wants the plan adds the import.
- `vscode-typeshade`: the skill's text on `fuse`.
