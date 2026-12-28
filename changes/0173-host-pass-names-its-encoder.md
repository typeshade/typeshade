---
id: '0173'
title: A host that dispatches or draws into its own pass names the encoder that began the pass
status: implemented
rules:
  - '11.17'
surface:
  - 69
exports:
  - ComputePipeline
  - RenderPipeline
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The page of the host API that shows `pipeline.dispatch(pass, …)` and `pipeline.draw(pass, …)` on the host's own passes
---

**Document control**

| Field                         | Record                                                                                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0173, `status: implemented`. The front matter is the identity and lifecycle authority.                                                                                                                                                |
| Date and attribution          | 2026-12-08, UTC (the drafting date). A Claude Code session drafted it for the orchestrating session. On 2026-12-07 the owner delegated the decision to draft it ("제 답변 말고요, 당신이 결정하세요"). This is no approval.                    |
| Applicability / Effectivity   | `src/runtime/program.ts` (`ComputePipelineImpl.dispatch`, `RenderPipelineImpl.draw`), `src/runtime/runtime.ts` (`recordingInto`), `src/runtime/runtime/recording.ts`. The WebGPU tier and the CPU tier. No release version is assigned (OD-6). |
| Review baseline               | `origin/main` at `e42ab4e5` (2026-12-08).                                                                                                                                                                                                      |
| Review and revision authority | The pull request is #2105. Git records revisions. PR review and merge records establish decisions.                                                                                                                                             |

Each statement is labelled where the difference matters: **Fact** (read in the tree at the baseline), **Proposal**, **Estimate**.

## What changes

**Fact.** Pull request #2074 (commit `11b09ba6`) gave each frame and each host encoder its own list of pooled buffers (`Recording`, `src/runtime/runtime/recording.ts`). `RuntimeImpl.recordingInto` (`src/runtime/runtime.ts:425`) finds the list from the target of a record. A target that is a `GPUCommandEncoder` or a `Frame` has its own list.

**Fact.** A target that is a `GPUComputePassEncoder` or a `GPURenderPassEncoder` has none. WebGPU gives no way from a pass to the encoder that began it. `recordingInto` runs the record with no list (`src/runtime/runtime.ts:430`, `if (!('beginComputePass' in native)) return rolled()`). The buffers that the record takes (the packed uniform, an upload, a console buffer) go to the one list of the runtime (`BufferPool.#taken`).

**Fact.** `Runtime.submit(...encoders)` ends with `this.pool.release(settled)` (`src/runtime/runtime.ts:469`). That call returns the list of the runtime to the free pool. The runtime's own calls do the same (`src/runtime/host/entry-program.ts:224,247,341`; `src/runtime/host/draw-painters.ts:202`). So a submit of any encoder returns the buffers of every host pass that was recorded and is not yet submitted. This is OUT-D19 (`docs/audits/2026-12-outer-duplication.md`); #2074 left it open (its section "What stays open", item 1).

**Fact.** Reproduction, run at the baseline on `cpuRuntime()`. The program is the `SCALE` program of `src/runtime/runtime.host-encoders.test.ts` (`out[g.x] = xs[g.x] * params.scale`):

1. Begin a compute pass `passB` on encoder B. Call `pipeline.dispatch(passB, { params: { scale: 10 }, … }, 1)`. End the pass.
2. Do the same for encoder A with `scale = 1`.
3. `await rt.submit(A)`. This releases the shared list, with the uniform buffer of B.
4. Do the same for encoder C with `scale = 100`. It takes the buffer of B from the free pool and writes 100 into it.
5. `await rt.submit(B, C)`.

**Fact (inferred from the code, not reproduced).** The same shared list has a second effect on the console. A console buffer that a host-pass record takes is queued in the runtime's `#pending` list. `Runtime.submit` moves that list to the last encoder it is given (`src/runtime/runtime.ts:458-461`). So the console rows of a pass of B can be reported by `rt.submit(A)`. A test is owed to confirm it.

Observed: the output of B is `[100, 100, 100, 100]`. Expected: `[10, 10, 10, 10]`. The same program with encoders as targets (`dispatch(encB, …)`) gives `[10, 10, 10, 10]` since #2074. On WebGPU the recycled buffer is the one that B's command buffer reads, so the effect there is the same or worse (a `destroyBuffer` after `rt.destroy()` would also miss it).

**Proposal.** The host names the encoder of its pass. `ComputePipeline.dispatch` and `RenderPipeline.draw` take a fourth parameter, `{ encoder }`, and the runtime records into the list of that encoder.

**Proposal.** Option 1 below is the recommended form. A target that is a host pass and has no `{ encoder }` is refused with its reason. The refusal leaves no console row and no pooled buffer (change 0051 R5 and R6). A `{ encoder }` with a target that is not a host pass is refused too, so that no argument is ignored in silence. The refusal for a missing `{ encoder }` applies only when no recording scope is active: see "Inside `frame.pass`" below.

### Options

1. **`{ encoder }` as a required fourth argument for a host pass.** The host writes the encoder that it already holds. The runtime cannot learn it, and this form needs no wrapper object. It is a small change of two signatures. It narrows what the escape hatch accepts (Rule 11.17, Rule 13.9); OD-6 owes no warning release.
   - Variant 1b: the argument is optional, and a host pass with none keeps the shared list. The silent defect stays for a host that forgets the argument. This variant is listed for the owner and is not recommended.
   - Variant 1c: the argument is optional, and a host pass with none takes unpooled buffers, which the runtime never recycles. No host is refused. It loses for the reason of Option 3: the buffers of each such call stay until `rt.destroy()`, a leak that a host cannot see.
2. **The runtime begins the pass.** `Runtime.computePass(encoder, descriptor?)` and `Runtime.renderPass(encoder, descriptor)` call `beginComputePass` and `beginRenderPass`, remember the pass and its encoder, and return the host's native pass. A dispatch or draw into a pass the runtime did not begin is refused. The host cannot pass a wrong encoder. Its costs are three: two new `Runtime` methods, a rewrite of every `beginComputePass` and `beginRenderPass` call of the host, and more bytes (estimate below). Its one gain is the wrong-encoder case, which Option 1 covers in part (next section).
3. **No API change: host passes take fresh buffers that the pool never recycles.** The buffers of a host pass leave the shared list. The runtime destroys them at `rt.destroy()`. The defect goes away, and no host writes anything new. The cost is memory: a host that records one dispatch into a pass each frame leaks one uniform buffer each frame until `rt.destroy()`. The runtime cannot know when the command buffer of the pass is done, because it cannot reach the encoder.

Option 4 was considered and not drafted: the runtime finds the encoder of a pass by itself. WebGPU gives no member from `GPUComputePassEncoder` to its encoder, and the runtime cannot wrap `GPUCommandEncoder.prototype.beginComputePass` of a host's device without a global patch. #2074 reached the same finding.

### Example before and after (Option 1)

Before (the output of B is wrong at step 5 of the reproduction):

```ts
const passB = encoderB.beginComputePass();
pipeline.dispatch(passB, { params: { scale: 10 }, xs, out: outB }, 1);
passB.end();
// … another encoder is submitted; the uniform buffer of encoderB is recycled
await rt.submit(encoderB, encoderC); // outB reads [100, 100, 100, 100]
```

After:

```ts
const passB = encoderB.beginComputePass();
pipeline.dispatch(passB, { params: { scale: 10 }, xs, out: outB }, 1, { encoder: encoderB });
passB.end();
await rt.submit(encoderB, encoderC); // outB reads [10, 10, 10, 10]
```

A render pass reads the same way: `pipeline.draw(pass, bindings, geometry, { encoder })`. A dispatch into `encoderB` itself, into a `Frame`, and `frame.pass(…, (p) => p.draw(…))` do not change.

The refusal of `pipeline.dispatch(passB, bindings, 1)` reads, as the agent proposes the words (OD-14, change 3; a test pins each text):

> dispatch() into a GPUComputePassEncoder needs the encoder that began the pass: write dispatch(pass, bindings, workgroups, { encoder }).

### The wrong encoder

**Fact.** The runtime cannot check that `{ encoder }` is the encoder that began the pass. WebGPU has no member for it. A host that names the wrong encoder W has three outcomes:

1. W is submitted before the real encoder. The buffers of the pass are recycled at that submit, while the real encoder still reads them. The host reads the same wrong data as in the reproduction.
2. W is never submitted. The buffers stay in the list of W until `rt.destroy()`.
3. W is collected. The `WeakMap` entry of W goes, and `BufferPool.destroy` cannot reach its buffers.

**Proposal.** Two cheap refusals narrow the case:

- A pass that was given one encoder is refused with another: "dispatch() was given a different encoder for this GPUComputePassEncoder than before: a pass belongs to one GPUCommandEncoder."
- An encoder that was already given to `rt.submit` is refused as stale: "dispatch() was given a GPUCommandEncoder that was submitted already: record into a new encoder."

The words are the agent's choice (OD-14, change 3), and a test pins each. They catch a host that is inconsistent, and a host that records after the submit. They do not catch a host that names one wrong encoder every time.

**Weighing against Option 2.** Option 2 closes the wrong-encoder case, and Option 1 does not. Option 2 costs two methods, a rewrite of every pass-begin call of each host, and more bytes. Option 1 keeps the host's `beginComputePass` and its descriptor as they are, and its refusals catch the usual mistakes. Option 1 still wins on that cost. Option 2 is a rejected alternative: the decision below takes Option 1.

### The submit of a host

**Fact.** A host that submits with `device.queue.submit` gives the runtime no event. Surface section 69 (`docs/use-typeshade-surface.md`, about line 11099) says that a host submits with `rt.submit(encoder)`. After a submit by another way, the buffers of that encoder stay in its list until `rt.destroy()`. The JSDoc of `ComputePipeline.dispatch` and `RenderPipeline.draw` will say so. **Fact.** Encoder targets have had this gap since #2074. This proposal does not close it. It is the same rule for a pass and an encoder.

### Inside `frame.pass`

**Fact.** `pipeline.draw(p.raw, …)` inside `frame.pass` (Rule 11.17) records correctly today. The frame's recording scope is active (`src/runtime/runtime/frame.ts:77-78`, `recordingInto` takes `frameScopes`). **Proposal.** The refusal applies only when no recording scope is active. Inside a frame, `{ encoder }` is not needed. `{ encoder: frame.encoder }` is accepted, and so is a `Frame` given as `encoder`, both with the frame's own list.

### What this change leaves open

**Fact.** Each of these is a separate defect with its own fix. None needs this proposal.

- The runtime's own calls (`entry-program.ts`, `draw-painters.ts`) release the one shared list. A call that is in flight while another call ends can lose its buffers. After this change, host passes are no longer in that list. Whether two runtime calls race on it is not tested here (**not verified**).
- A wrong encoder in `{ encoder }` that is the same every time cannot be detected on WebGPU (section "The wrong encoder"). The JSDoc says so.

## Why

OUT-D19 is a defect that gives a host wrong data with no error. #2074 closed it for encoders and frames. The path through a host pass stays open, and it is the path that Rule 11.17 names as an escape hatch (`ComputePipeline.dispatch(target, …)` into the host's own encoders).

The compiler cannot close it alone. The defect is in the lifetime of a runtime buffer, and the runtime is not the compiler. The runtime has no way from a pass to the encoder whose submit ends the lifetime.

## Owner's decisions

This proposal rests on these entries and reverses none.

- **OD-3** (the language stays small). OD-3 is about the language, and this change adds nothing to a `"use typeshade"` file. It adds one parameter of a host call. OD-3 is not an argument for or against Option 2. The reasons against Option 2 are its two methods, the rewrite of every pass-begin call and its bytes.
- **OD-5** (an object is passed as JavaScript passes it, with no qualifier). `{ encoder }` is the host's own object, passed as it is. No qualifier or wrapper is written.
- **OD-6** (nothing is released yet). The narrowing of the escape hatch owes no warning release.
- **OD-13** (a form with one meaning is read; a form with none or several is refused with its reason). A host pass with no named encoder has no known lifetime owner. The runtime refuses it and says why. OD-13 is about forms of a `"use typeshade"` program. It is applied here by analogy to a host call. Variants 1b and 1c would read it with a hidden meaning and is not recommended.
- **OD-14** (what stays with the owner). Option 1 adds a parameter that a host writes. The owner decides it. The proposal lists it in "What it touches". On 2026-12-07 the owner delegated this decision ("제 답변 말고요, 당신이 결정하세요"). The orchestrating session decided on 2026-12-08: Option 1, the argument required, the name `encoder`. The name was shown to the owner in the conversation on 2026-12-08. This is a record of the delegation and the decision. It is not the owner's approval of the merge.
- **OD-18** (the bundle ceiling is per milestone). The estimate is in "Draft impact estimate". No ceiling shapes the change.

OD-1, OD-2, OD-4, OD-7 to OD-12, OD-15 to OD-17 do not apply: the change adds nothing to a `"use typeshade"` file, nothing to the WebGL2 tier (WebGL2 takes no host pass, Rule 11.17), and no refusal in `compile()`.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name of `src/__api__/author-names.md`, no rule sentence beyond the edit of Rule 11.17, no diagnostic code and no surface form of a `"use typeshade"` file. It adds one parameter of a host call.

For the same reason it is worth stating why the runtime cannot do it. WebGPU gives no member from `GPUComputePassEncoder` or `GPURenderPassEncoder` to its `GPUCommandEncoder`. The runtime sees the pass only when the host hands it over. The host is the one party that knows the encoder.

## What it touches

- Rule 11.17: the text for `RenderPipeline.draw(pass, …)` and `ComputePipeline.dispatch(target, …)` says that a host pass needs `{ encoder }`. The list of escape hatches does not change.
- Surface section 69: the sentence "A host that owns its encoders records with `pipeline.dispatch(encoder, …)` and `pipeline.draw(pass, …)`" gets the argument. The example of the refusal is new.
- Exports `ComputePipeline` and `RenderPipeline` (`src/__api__/surface.md`): the fourth parameter. `bun run bake:api-surface` after the change.
- Code: `src/runtime/program.ts` (the two signatures and the refusal), `src/runtime/runtime.ts` (`recordingInto` reads the encoder), `src/runtime/runtime/recording.ts`.
- Tests: `src/runtime/runtime.host-encoders.test.ts` gets the reproduction above, as a failing test first. A test of each refusal text. The WebGPU fake (`poolDevice`) gets a pass case. No language-service half: nothing here is a `"use typeshade"` program (`CLAUDE.md`, A test reads both halves).
- Documents: `docs/capability-coverage.md` rows of `GPUComputePassEncoder.dispatchWorkgroups()` and `GPURenderPassEncoder` members cite `ComputePipeline` by name and stay true. The line citations move.
- Names for the owner (OD-14), each written by a host and none by an author: (a) the option `encoder` of `ComputePipeline.dispatch` and `RenderPipeline.draw`; (b) the two refusal texts; (c) only if the owner picks Option 2, the methods `Runtime.computePass` and `Runtime.renderPass`. `names:` stays empty, because `src/__api__/author-names.md` lists names of a `"use typeshade"` file.

### Draft impact estimate

- **Estimate, bundle.** `typeshade/runtime` rises by 150 to 350 gzip bytes under Option 1. Basis: the fix of OUT-D19 in #2074 added 255 bytes for the recording lists, and this change adds one parameter, one lookup and two refusal sentences. Option 2 is estimated at 600 to 900 bytes (two methods, a `WeakMap`, two refusals). Option 3 is estimated at 50 to 150 bytes. No byte count is measured; it is unknown until implementation.
- **Fact, room.** `scripts/bundle-ceiling.json` (reference `2f68890e`, 2026-12-07) gives the ceiling of `typeshade/runtime`: `bytes` 188665, `split.initial` 54010, `split.total` 190230. `scripts/bundle-budget.json` at the baseline: 186559, 53177, 187903. The room is 2106, 833 and 2327 bytes. Each option fits (Option 2 at its upper estimate is the closest to `split.initial`). The implementing pull request raises each budget to the measured number only (OD-18). <!-- doc-refs: skip — the budget file is gone since 2026-12-24 (OD-18) -->
- **Estimate, work.** One implementing pull request, small (Option 1), about 2 source files and 3 test files. `src/runtime/program.ts` and `src/runtime/runtime.ts` are in `scripts/file-size-baseline.json` (2150 and 596 lines). The implementation first moves one responsibility out of each into a file of its own, then runs `bun run bake:file-size-baseline` (`CLAUDE.md`, File size). That move is a separate commit with `Move: pure`.
- **Compatibility.** Option 1 refuses a call that worked. A host that dispatches into a host pass writes the argument. `radiance`, `typenn`, `typecv` and `typeaudio` were not searched for such calls (**unknown**); the implementing pull request searches them.
- **Decisions to resolve before acceptance.** (1) Option 1, 2 or 3. (2) Required argument, variant 1b or variant 1c. (3) The word `encoder` for the option. Items 1 to 3 are decided by the orchestrating session as recorded in "Owner's decisions"; the owner can reverse them.

### Independent review record

- Reviewer: a stronger model than the drafter, run by the orchestrating session.
- Date: 2026-12-08.
- Revision reviewed: `a9aecf5e` (the first push of this proposal).
- The reviewer reproduced the defect on `origin/main` `e42ab4e5` with `cpuRuntime()`: B reads `[100, 100, 100, 100]`.
- Finding: no blocking finding. Option 1 stays the recommendation.

Findings and the author's answers. The author is the drafting session, and each answer is the amendment in the commit after `a9aecf5e`.

| #   | Finding                                                                                                                     | Answer                                                                                                                                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The wrong encoder is not discussed.                                                                                         | Fixed. Section "The wrong encoder": three outcomes, two refusals, weighing against Option 2.                                                             |
| 2   | `device.queue.submit` is not discussed.                                                                                     | Fixed. Section "The submit of a host".                                                                                                                   |
| 3   | `pipeline.draw(p.raw, …)` inside `frame.pass` records correctly today.                                                      | Fixed. Section "Inside `frame.pass`".                                                                                                                    |
| 4   | Variant 1c (optional, unpooled) is not listed.                                                                              | Fixed. Listed under Option 1, with the reason it loses.                                                                                                  |
| 5   | The work estimate omits the file-size baseline of `program.ts` and `runtime.ts`.                                            | Fixed. "Estimate, work".                                                                                                                                 |
| 6   | Wrong line citations; OD-3 is argued against Option 2; OD-13 is applied without saying how; the console rows are not named. | Fixed. Citations are `src/runtime/runtime.ts:430` and `:469`. OD-3 and OD-13 are restated. The console-rows effect is named, inferred, with a test owed. |
| 7   | The review record and the owner's decisions are empty.                                                                      | Fixed. This record and the OD-14 bullet.                                                                                                                 |

The text of the full review is not reproduced here. The findings above are the ones that the orchestrating session passed to the author.

### Approval and plan record

- Decision: the orchestrating session accepted proposal 0173 on 2026-12-08, under OD-17 and the owner's delegation of 2026-12-07 ("제 답변 말고요, 당신이 결정하세요").
- Evidence: PR #2105, head `b2385540`. `typecheck + unit` and `traceability (Doorstop)` were green on that head, and no review thread was open. The name `encoder` was shown to the owner in the conversation on 2026-12-08 with the example before and after. It is a host name, not an author-facing name.
- Approved revision: the text at `b2385540`, with this amendment of the status and records only.
- Scope: Option 1 only. A required `{ encoder }` for a host pass; the two refusals of "The wrong encoder"; the refusal for a missing `{ encoder }` only outside a recording scope. Options 2 and 3 and variants 1b and 1c are rejected.
- Responsibilities and dates: unassigned. No milestone date is agreed.
- Implementation plan:
  1. If `bun run bake:file-size-baseline` needs it, a `Move: pure` split of `src/runtime/program.ts` and `src/runtime/runtime.ts`, one responsibility out of each.
  2. The failing reproduction test, in a commit of its own.
  3. The change, with `bun run bake:api-surface` and a `CHANGELOG.md` entry that gives the measured bytes.
- Implementation result: see "Implementation record" below.

### Implementation record

- Accepted revision: the text at `68348b81` (`main`). Implementing pull requests: #2107 (the change) and #2109 (a prerequisite internal cleanup, merged as `main` at `08e49a86`, `Change: none`). Commits of #2107: `b0588493` (the failing reproduction), `e90c9980` (the change), `ebfcd166` (the logic moved to `src/runtime/program/host-pass-encoder.ts`), `54e2d11c` (a second move for room), `578b5b20` (budgets), and the commits of the review round. The head of #2107 at merge is the delivered configuration.
- Delivered: Option 1 only. `ComputePipeline.dispatch(pass, bindings, workgroups, { encoder })` and `RenderPipeline.draw(pass, bindings, geometry, { encoder })`. The logic is in `src/runtime/program/host-pass-encoder.ts` (`recordsVia`, `passEncoders`, `submittedEncoders`, `activeFramePasses`). `RuntimeImpl.recordingInto` and `submit` of `src/runtime/runtime.ts`, `FrameImpl` of `src/runtime/runtime/frame.ts` and the two WebGL2 pipelines call it. `src/runtime/runtime/recording.ts` is not touched.
- Observed results: on `cpuRuntime()`, B reads `[10, 10, 10, 10]` where the baseline gave `[100, 100, 100, 100]`. On a scratch worktree at the test commit `b0588493` with the final tests, 8 of the 12 tests of `src/runtime/runtime.host-encoders.test.ts` of that time failed, the reproduction and the console-rows test among them. The console rows of a pass are reported at the submit of its own encoder.
- Bytes (`bun scripts/bundle-boundary.ts`, gzip, `typeshade/runtime`): `bytes` 186127 to 186784 (+657), `split.initial` 53228 to 53768 (+540), `split.total` 188007 to 188600 (+593). Ceilings 188665, 54010, 190230 are not passed. The six refusal sentences are about 230 bytes of it.
- Validation: the policy tests, `src/runtime`, `src/core/spec-conformance`, the build, the lint, the format check, `bun run docs:refs`, `bun scripts/changes.ts`, `bun run reqs:sync`, `python scripts/doorstop-check.py -C` (after `doorstop review RULE-1117`), `bun scripts/bundle-boundary.ts`. CI runs the compile gate, the journeys and the unit shards on the pull request.
- Document audit: Rule 11.17, surface section 69, `src/__api__/surface.md`, the JSDoc of the two methods, `CHANGELOG.md`, `src/AGENTS.md` and `src/runtime/AGENTS.md` follow the delivered code.

Deviations and their dispositions:

| #   | Deviation                                                                                                                                                                                                                                                            | Disposition                                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | The measured bytes are above the estimate of 150 to 350.                                                                                                                                                                                                             | Closed: accepted by the orchestrating session on 2026-12-08, each number under its ceiling.                                                       |
| D2  | A `{ encoder }` that is no `GPUCommandEncoder` or `Frame` is refused with the sentence of the missing encoder. The proposal does not list this case.                                                                                                                 | Closed: accepted on 2026-12-08, pinned by `src/runtime/program/host-pass-encoder.test.ts`.                                                        |
| D3  | Rule 11.17 got its sentence after the list of hatches, not inside it, because `ESCAPE_HATCHES` parses the list.                                                                                                                                                      | Closed: accepted on 2026-12-08.                                                                                                                   |
| D4  | The test fake `poolDevice` returns a new pass for each `beginComputePass` and `beginRenderPass`.                                                                                                                                                                     | Closed: accepted on 2026-12-08.                                                                                                                   |
| D5  | The room in `program.ts` and `runtime.ts` came from `Change: none` internal cleanups, not a `Move: pure`. `move-declarations.ts` refuses `program.ts`. A prerequisite pull request cannot reserve room, since the baseline holds the exact size.                     | Closed: accepted on 2026-12-08.                                                                                                                   |
| D6  | Amendment A1. Inside `frame.pass`, a host pass with no `{ encoder }` is accepted only when it is the raw pass of the active frame pass. The text "only when no recording scope is active" was wider: a pass of the host's own encoder inside a scope had the defect. | Closed: made part of the approved text by this amendment. The reason of the proposal (`p.raw` records correctly) holds; the sentence is narrowed. |
| D7  | WebGL2 refuses `{ encoder }` with the sentence of a target that is no host pass (no argument is ignored in silence). The proposal names the refusal only for WebGPU.                                                                                                 | Closed: made part of the approved text by this amendment.                                                                                         |
| D8  | A pass is bound to its encoder only after the record succeeds, and the encoder of a frame is marked submitted at `Frame.submit()`.                                                                                                                                   | Closed: made part of the approved text by this amendment.                                                                                         |

Open items: TypeScript cannot require the argument (the target is `object`; overloads would need the WebGPU types in the `.d.ts`). An encoder that is collected without a submit loses its buffers (inherited from #2074). A host that submits with `device.queue.submit` keeps the buffers of its encoder until `rt.destroy()`; the JSDoc says so.

## What it owes downstream

- `typeshade.github.io`: the page of the host API that shows `pipeline.dispatch(pass, …)` or `pipeline.draw(pass, …)` on a host's own pass takes the fourth argument. The implementing pull request searches the site for `dispatch(` with a pass and for `beginComputePass`. The search is pending.
- `vscode-typeshade`: the editor reads the ambient library of the language service. A call of a host's own pass is host code, not a `"use typeshade"` file, so the editor owes no change. Pending the check of the skill text for `beginComputePass`.
- `radiance`, `typenn`, `typecv`, `typeaudio`: each is searched for `.dispatch(` and `.draw(` on a host pass at implementation. Unknown until searched.
