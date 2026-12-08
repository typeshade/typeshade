---
id: '0173'
title: A host that dispatches or draws into its own pass names the encoder that began the pass
status: draft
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
| Identity and status           | Proposal 0173, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                      |
| Date and attribution          | 2026-12-08, UTC (the drafting date). A Claude Code session drafted it for the orchestrating session. On 2026-12-07 the owner delegated the decision to draft it ("제 답변 말고요, 당신이 결정하세요"). This is no approval.                    |
| Applicability / Effectivity   | `src/runtime/program.ts` (`ComputePipelineImpl.dispatch`, `RenderPipelineImpl.draw`), `src/runtime/runtime.ts` (`recordingInto`), `src/runtime/runtime/recording.ts`. The WebGPU tier and the CPU tier. No release version is assigned (OD-6). |
| Review baseline               | `origin/main` at `e42ab4e5` (2026-12-08).                                                                                                                                                                                                      |
| Review and revision authority | No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions.                                                                                                                                       |

Each statement is labelled where the difference matters: **Fact** (read in the tree at the baseline), **Proposal**, **Estimate**.

## What changes

**Fact.** Pull request #2074 (commit `11b09ba6`) gave each frame and each host encoder its own list of pooled buffers (`Recording`, `src/runtime/runtime/recording.ts`). `RuntimeImpl.recordingInto` (`src/runtime/runtime.ts:425`) finds the list from the target of a record. A target that is a `GPUCommandEncoder` or a `Frame` has its own list.

**Fact.** A target that is a `GPUComputePassEncoder` or a `GPURenderPassEncoder` has none. WebGPU gives no way from a pass to the encoder that began it. `recordingInto` runs the record with no list (`:428`, `if (!('beginComputePass' in native)) return rolled()`). The buffers that the record takes (the packed uniform, an upload, a console buffer) go to the one list of the runtime (`BufferPool.#taken`).

**Fact.** `Runtime.submit(...encoders)` ends with `this.pool.release(settled)` (`:469`). That call returns the list of the runtime to the free pool. The runtime's own calls do the same (`src/runtime/host/entry-program.ts:224,247,341`; `src/runtime/host/draw-painters.ts:202`). So a submit of any encoder returns the buffers of every host pass that was recorded and is not yet submitted. This is OUT-D19 (`docs/audits/2026-12-outer-duplication.md`); #2074 left it open (its section "What stays open", item 1).

**Fact.** Reproduction, run at the baseline on `cpuRuntime()`. The program is the `SCALE` program of `src/runtime/runtime.host-encoders.test.ts` (`out[g.x] = xs[g.x] * params.scale`):

1. Begin a compute pass `passB` on encoder B. Call `pipeline.dispatch(passB, { params: { scale: 10 }, … }, 1)`. End the pass.
2. Do the same for encoder A with `scale = 1`.
3. `await rt.submit(A)`. This releases the shared list, with the uniform buffer of B.
4. Do the same for encoder C with `scale = 100`. It takes the buffer of B from the free pool and writes 100 into it.
5. `await rt.submit(B, C)`.

Observed: the output of B is `[100, 100, 100, 100]`. Expected: `[10, 10, 10, 10]`. The same program with encoders as targets (`dispatch(encB, …)`) gives `[10, 10, 10, 10]` since #2074. On WebGPU the recycled buffer is the one that B's command buffer reads, so the effect there is the same or worse (a `destroyBuffer` after `rt.destroy()` would also miss it).

**Proposal.** The host names the encoder of its pass. `ComputePipeline.dispatch` and `RenderPipeline.draw` take a fourth parameter, `{ encoder }`, and the runtime records into the list of that encoder.

**Proposal.** Option 1 below is the recommended form. A target that is a host pass and has no `{ encoder }` is refused with its reason. The refusal leaves no console row and no pooled buffer (change 0051 R5 and R6). A `{ encoder }` with a target that is not a host pass is refused too, so that no argument is ignored in silence.

### Options

1. **`{ encoder }` as a required fourth argument for a host pass.** The host writes the encoder that it already holds. The runtime cannot learn it, and this form needs no wrapper object. It is a small change of two signatures. It narrows what the escape hatch accepts (Rule 11.17, Rule 13.9); OD-6 owes no warning release.
   - Variant 1b: the argument is optional, and a host pass with none keeps the shared list. The silent defect stays for a host that forgets the argument. This variant is listed for the owner and is not recommended.
2. **The runtime begins the pass.** `Runtime.computePass(encoder, descriptor?)` and `Runtime.renderPass(encoder, descriptor)` call `beginComputePass` and `beginRenderPass`, remember the pass and its encoder, and return the host's native pass. A dispatch or draw into a pass the runtime did not begin is refused. The host cannot pass a wrong encoder. The host rewrites each `beginComputePass` and `beginRenderPass` call, and the runtime types two descriptors. Two new `Runtime` methods are a larger surface (OD-3).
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

### What this change leaves open

**Fact.** Each of these is a separate defect with its own fix. None needs this proposal.

- The runtime's own calls (`entry-program.ts`, `draw-painters.ts`) release the one shared list. A call that is in flight while another call ends can lose its buffers. After this change, host passes are no longer in that list. Whether two runtime calls race on it is not tested here (**not verified**).
- A wrong encoder in `{ encoder }` cannot be detected on WebGPU. The JSDoc says so.

## Why

OUT-D19 is a defect that gives a host wrong data with no error. #2074 closed it for encoders and frames. The path through a host pass stays open, and it is the path that Rule 11.17 names as an escape hatch (`ComputePipeline.dispatch(target, …)` into the host's own encoders).

The compiler cannot close it alone. The defect is in the lifetime of a runtime buffer, and the runtime is not the compiler. The runtime has no way from a pass to the encoder whose submit ends the lifetime.

## Owner's decisions

This proposal rests on these entries and reverses none.

- **OD-3** (the compiler's work is not pushed onto the author). The author writes the encoder only because the runtime cannot learn it (section "Why the compiler cannot do it"). Option 3 asks the author for nothing and costs memory. Option 1 is recommended over it because Option 3 leaks, and a leak is a defect a host cannot see.
- **OD-5** (an object is passed as JavaScript passes it, with no qualifier). `{ encoder }` is the host's own object, passed as it is. No qualifier or wrapper is written.
- **OD-6** (nothing is released yet). The narrowing of the escape hatch owes no warning release.
- **OD-13** (a form with one meaning is read; a form with none or several is refused with its reason). A host pass with no named encoder has no known lifetime owner. The runtime refuses it and says why. Variant 1b would read it with a hidden meaning and is not recommended.
- **OD-14** (what stays with the owner). Option 1 adds a parameter that a host writes. The owner decides it. The proposal lists it in "What it touches".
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
- **Fact, room.** `scripts/bundle-ceiling.json` (reference `2f68890e`, 2026-12-07) gives the ceiling of `typeshade/runtime`: `bytes` 188665, `split.initial` 54010, `split.total` 190230. `scripts/bundle-budget.json` at the baseline: 186559, 53177, 187903. The room is 2106, 833 and 2327 bytes. Each option fits (Option 2 at its upper estimate is the closest to `split.initial`). The implementing pull request raises each budget to the measured number only (OD-18).
- **Estimate, work.** One implementing pull request, small (Option 1), about 2 source files and 3 test files.
- **Compatibility.** Option 1 refuses a call that worked. A host that dispatches into a host pass writes the argument. `radiance`, `typenn`, `typecv` and `typeaudio` were not searched for such calls (**unknown**); the implementing pull request searches them.
- **Decisions to resolve before acceptance.** (1) Option 1, 2 or 3. (2) Required argument or variant 1b. (3) The word `encoder` for the option.

### Independent review record

Not yet done. An agent or a person that did not write this proposal reviews it against `changes/README.md` (Independent review) before the owner decides. This record does not yet apply.

### Approval and plan record

This record does not yet apply. Acceptance will require the evidence in `changes/README.md`: the owner's decision on the three questions above, the merge as `accepted`, and the review record.

### Configuration and validation record

This record does not yet apply. Delivery will require: the implementing pull requests with `Change: 0173`, `bun run docs:impact`, `bun run docs:refs`, `bun scripts/changes.ts`, `bun run bake:api-surface`, the policy tests, `bun scripts/bundle-boundary.ts`, and the tests of the reproduction on the CPU RHI and the fake device.

## What it owes downstream

- `typeshade.github.io`: the page of the host API that shows `pipeline.dispatch(pass, …)` or `pipeline.draw(pass, …)` on a host's own pass takes the fourth argument. The implementing pull request searches the site for `dispatch(` with a pass and for `beginComputePass`. The search is pending.
- `vscode-typeshade`: the editor reads the ambient library of the language service. A call of a host's own pass is host code, not a `"use typeshade"` file, so the editor owes no change. Pending the check of the skill text for `beginComputePass`.
- `radiance`, `typenn`, `typecv`, `typeaudio`: each is searched for `.dispatch(` and `.draw(` on a host pass at implementation. Unknown until searched.
