---
id: '0185'
title: A host draws with the counts that a `Buffer<u32>` holds, on all three tiers of `Device`
status: draft
rules:
  - '11.11'
  - '11.14'
  - '11.18'
surface:
  - 69
exports:
  - Geometry
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API reference page of `Geometry` and the pages that quote surface §69. Not searched.
  - repo: vscode-typeshade
    what: The skill's references/host.md gains a bullet on a draw with `indirect`. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0185`, `status: draft`. The front matter is the identity and lifecycle authority. At the baseline, the highest number on `main` is `0183`, and open pull request #2239 holds `0184`.                                                                                                                                                                                          |
| Date and attribution          | Written 2026-12-12 (Asia/Seoul) by a Claude Code session at the owner's request. The need comes from the geometry streaming experiments of branch `claude/scratch-virtual-texture`. This row is attribution, not approval.                                                                                                                                                                     |
| Applicability / Effectivity   | `src/runtime/program.ts` (`Geometry` and the draw of a render pipeline), `src/runtime/gl-draw/render-pipeline.ts`, `src/rhi/rhi.ts` (`RhiRenderPass`), `src/rhi/webgpu.ts`, `src/rhi/webgl2/render-pass.ts`, `src/rhi/cpu/render-pass.ts`, surface §69, Rule 11.11, the coverage rows of group 5 (#636). Targets: the WebGPU, WebGL2 and CPU tiers of `Device`. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `35bd524fb316edd20748a11ec64401f2e2ba02a3`. Every "Fact" was read at that commit on 2026-12-12. Each downstream fact was read on branch `claude/scratch-virtual-texture` at `c61c9b27de3f4ad9722de21ab82a076ae2e12da0`.                                                                                                                                                       |
| Review and revision authority | No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. No independent review has run.                                                                                                                                                                               |

Labels. **Fact** is read in the tree at the baseline. **Measured** is a result of the downstream experiments, with its configuration. Nothing was run for this draft. **Specification** is the WebGPU or WebGL text as issue #636 records it, or as the drafter knows it. It was not re-read. **Inference** is the drafter's reading. **Proposal** is not implemented. **Decision** is the owner's answer.

## What changes

A draw takes its counts from the host today. `Geometry.count` and `Geometry.instances` are numbers. A count that a compute entry wrote must come back to the host before the draw can use it.

After this change, a `Geometry` gives `indirect` in place of `count` and `instances`. `indirect` is a `Buffer<u32>` that holds one draw record. The GPU reads the record when the draw runs. The host reads nothing back.

### Before and after

```ts
// Before. The count comes back to the host, then the host draws.
frame.dispatch(cull, { clusters, view, visible, counts }, groups);
await frame.submit();
const [n] = await counts.read(); // a read-back in every frame
const next = device.frame();
next.pass(targets, (pass) =>
  pass.draw(rocks, bindings, { count: 3 * TRIANGLES, instances: n }));
await next.submit();
```

```ts
// After (Proposal). One frame. The GPU reads the record.
frame.dispatch(cull, { clusters, view, visible, record }, groups);
frame.pass(targets, (pass) =>
  pass.draw(rocks, bindings, { indirect: record }));
await frame.submit();
```

### The members (Proposal)

```ts
export type Geometry = DirectGeometry | IndirectGeometry;

/** Today's Geometry, unchanged. */
interface DirectGeometry {
  readonly count: number;
  readonly instances?: number;
  readonly vertices?: /* as today */;
  readonly indices?: /* as today */;
}

interface IndirectGeometry {
  /** The draw record: four `u32` elements, or five when `indices` is given. */
  readonly indirect: Buffer<u32>;
  /** The element of `indirect` where the record starts. 0 when omitted. */
  readonly offset?: number;
  readonly vertices?: /* as today */;
  readonly indices?: /* as today */;
}
```

The record has WebGPU's layout (Specification).

| Element | Without `indices` | With `indices`       |
| ------- | ----------------- | -------------------- |
| 0       | vertex count      | index count          |
| 1       | instance count    | instance count       |
| 2       | first vertex      | first index          |
| 3       | first instance    | base vertex (signed) |
| 4       |                   | first instance       |

Where each name comes from. `indirect` and `offset` are the words of change 0075, with the same unit: `offset` counts elements, not bytes. No new name is added.

A record with a vertex count of 0 or an instance count of 0 draws nothing. No tier throws for it.

## Facts at the baseline

### The host side (read from code)

- F1. `Geometry` has `count`, `instances`, `vertices` and `indices` (`src/runtime/program.ts:340-366`). It has no first vertex, first index, base vertex or first instance. Issue #633 tracks those.
- F2. The WebGPU draw of a render pipeline ends in `pass.draw(geometry.count, instances)` or `pass.drawIndexed(geometry.count, instances)` (`src/runtime/program.ts:1942-1959`). The WebGL2 draw does the same (`src/runtime/gl-draw/render-pipeline.ts:194-214`).
- F3. `RhiRenderPass` has `draw(vertexCount, instanceCount?)` and `drawIndexed(indexCount, instanceCount?)`. It has no indirect member (`src/rhi/rhi.ts:246-247`). The CPU backend records each draw as a command that runs later (`src/rhi/cpu/render-pass.ts`).
- F4. Every `Buffer` of scalars has the usage `INDIRECT` (`src/core/host-entry.ts`, `USAGE.INDIRECT`; coverage row `GPUBufferUsage.INDIRECT`; change 0075).
- F5. An entry call takes `{ indirect, offset? }` as its workgroup count (surface §67, change 0075). WebGPU records `dispatchWorkgroupsIndirect`. The CPU tier and WebGL2 read the counts from the host copy when the call runs. `Frame.dispatch` takes numbers only (`src/__api__/surface.md`, `Frame`).
- F6. Change 0075 leaves indirect draw to "a later proposal, for the program runtime's draws" (its Open items).
- F7. The coverage table gives `drawIndirect()`, `drawIndexedIndirect()` and `WEBGL_multi_draw` the status `gap (group 5, #636)` on both targets (`docs/capability-coverage.md`).
- F8. The WebGL2 backend issues `drawArraysInstanced(mode, 0, count, instances)` and `drawElementsInstanced(mode, count, type, 0, instances)`. The first vertex and the index offset are always 0 (`src/rhi/webgl2/render-pass.ts:190-191`).
- F9. On WebGL2 without `WEBGL_provoking_vertex`, a pipeline with a flat input draws through an index buffer that the backend builds from the count (`firstVertexLast`, `src/rhi/webgl2/render-pass.ts:186-189`).

### WebGPU and WebGL2 (Specification, not re-read)

- S1. `drawIndirect(buffer, byteOffset)` reads four `u32` words. `drawIndexedIndirect` reads five. The byte offset is a multiple of 4. The buffer needs `INDIRECT`.
- S2. Without the feature `indirect-first-instance`, a record with a first instance other than 0 draws nothing.
- S3. WebGPU core has no call that issues a run of records. WebGL2 has the extension `WEBGL_multi_draw`. Its counts come from host arrays, not from a buffer.
- S4. `instance_index` in WGSL includes the first instance. `gl_InstanceID` in GLSL ES 3.00 does not.

### Downstream (Measured, not in this repository's tests)

Source: `scratch/vt/mesh-gpu/REPORT.md` and `runtime/gpu.ts` on branch `claude/scratch-virtual-texture`. Configuration: RTX 2080, Chrome 158 headless with the real GPU, 1920 × 1080, 64 copies of a scan of 679,936 triangles, tile LOD at a 2 px error.

- M1. The shader is TypeShade (`shaders/coast.shade.ts`). The vertex entry pulls its vertices from storage buffers by `vertex_index` and `instance_index`. The pipeline and the draws are raw WebGPU: `device.createRenderPipeline` and `pass.draw(item.tris * 3, 1, item.firstIndex, item.instance)` (`runtime/gpu.ts:51` and `:168`).
- M2. Draws in a frame: mean 131, p95 201, max 227. At a 1 px error, or at 3840 × 2160: mean 289, max 547.
- M3. CPU time of a frame for selection, decode and encode: 0.4 ms median, 1.2 ms p95. GPU time of a frame: 0.16 ms median.

## Why

- **The gap is recorded.** No typed spelling issues an indirect draw (F3, F7). Issue #636 asks for a proposal. Change 0075 gave the compute side and left the draw side open (F6).
- **What it gives a web page.** A compute entry can select what is visible and write the record. The draw reads it in the same frame. No result crosses to the host, so the page does not wait for a read-back and does not draw from a count that is one frame old (Inference: a WebGPU read-back is asynchronous). With one record and an instance count, the number of draw calls does not grow with the number of visible clusters (M1's shader already draws this way from a host count).
- **What the measurements do not show.** M2 and M3 give no case where the host's selection or the number of draws limits a frame. At 131 draws the direct path costs 0.4 ms on a desktop. No phone was measured and no scene above 64 copies. `changes/README.md` asks that a downstream need arrive with a workaround and a measurement. The workaround exists (M1). The measurement that shows a limit does not. "Open items" lists it.
- **What blocks M1 on `typeshade/runtime` first.** M1 draws a slice of a pooled buffer with a first vertex and a first instance. A direct draw has no spelling for those (F1, #633). This proposal does not add them. Question 4 asks the order.

Alternatives that the drafter considered:

- **Read the count back, then draw.** Possible today. It costs a read-back in every frame, and the count is late.
- **Select on the host.** M1 does this, and at its scale it is cheap (M3). The cost grows with the number of tiles that the host visits. Where that passes a frame budget is not measured.
- **`RenderPass.raw`** (Rule 11.17). A WebGPU host can call `drawIndirect` on the raw pass after a draw that set the pipeline (Inference of #636, not built). It does not exist on WebGL2 or on the CPU tier.

## Owner's decisions

- OD-11 and OD-15. The WebGL2 tier gets the member. Where the tier lacks a capability, the text says "not supported yet". A defined divergence is a `target` row of the determinism report.
- OD-9. The runtime may use any code with the same result. WebGPU reads the record on the GPU. WebGL2 and the CPU tier read it from the host copy, as change 0075 does for a dispatch.
- OD-13. The record has one layout on every tier: WebGPU's.
- OD-14. `indirect` and `offset` are names that change 0075 decided. The place of the record (Question 1) is a choice of form, so it stays with the owner.
- OD-3. The host states the buffer and the offset. It states no usage flag and no byte offset.

## Why the compiler cannot do it

The record is data that a call writes when the program runs. The compiler sees the module. It does not see the contents of a buffer or the order of a host's frame. This change is a member of `typeshade/runtime`. The language does not change, so there is no editor half.

## The behaviour on each tier (Proposal)

| Tier   | A draw with `indirect`                                                                                                                                                                                                                                                                                                                       |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WebGPU | The pipeline, the bind groups and the buffers are set as today. Then `drawIndirect(buffer, 4 × offset)`, or `drawIndexedIndirect` when the geometry has `indices`. Nothing is read back.                                                                                                                                                     |
| WebGL2 | The backend reads the record from the host copy of the `Buffer`, brought up to date, when the pass runs (as F5). Then `drawArraysInstanced(mode, firstVertex, count, instances)` or `drawElementsInstanced(mode, count, type, firstIndex × indexSize, instances)`. The index buffer of F9 is built from the record's count and first vertex. |
| CPU    | The recorded command reads the record from the buffer's bytes when it runs (F3).                                                                                                                                                                                                                                                             |

Cost on WebGL2 (Inference, not measured). When a pass program wrote the record, the host copy is brought up to date with a read of pixels. That read waits for the GPU. So an indirect draw on WebGL2 keeps the meaning and loses the gain.

Limits on WebGL2 (Proposal). A record with a base vertex other than 0 or a first instance other than 0 is refused when the pass runs: `submit()` rejects with a `TypeError` that says "not supported yet on the WebGL2 tier (Rule 11.11)". The reason is S4 and the missing extension of issue #633.

## The refusals (Proposal)

`draw()` checks these before it records anything (Rule 12.6). Each is a `TypeError` that names the entry.

| Case                                        | Text                                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `indirect` with `count` or `instances`      | `the geometry gives indirect and ${key}. An indirect draw reads its counts from the record.` |
| `indirect` is not a `Buffer<u32>`           | `geometry.indirect takes a Buffer<u32>. Got ${describe(value)}.`                             |
| `offset` is not a whole number of 0 or more | `geometry.offset takes a whole number of elements. Got ${describe(value)}.`                  |
| The record passes the end of the buffer     | `geometry.offset ${offset}: the record takes ${n} elements, and the Buffer has ${length}.`   |

A record whose counts pass the vertex buffer or the index buffer draws nothing on every tier, and no tier throws for it. This follows change 0075's rule for a count past the limit. What WebGPU does for such a record must be measured on a device before this text is kept (Rule 13.3).

## Scope: what is in, what is out

| Item                                                       | In or out                                               |
| ---------------------------------------------------------- | ------------------------------------------------------- |
| One record for each `draw()`, with and without `indices`   | In.                                                     |
| A record that a compute entry wrote in the same frame      | In.                                                     |
| A record that the host wrote with `buffer.set()`           | In. It needs no extra rule.                             |
| A run of records in one call                               | Question 2.                                             |
| A first instance other than 0                              | Question 3.                                             |
| First vertex, first index and base vertex on a direct draw | Out. Issue #633.                                        |
| A host `GPUBuffer` as `indirect`                           | Out. `RenderPass.raw` is the escape hatch (Rule 11.17). |
| A count buffer for the number of records                   | Out. WebGPU core has none (S3).                         |
| An indirect count on `Frame.dispatch`                      | Out. Change 0075, D7, left it out.                      |

## Questions for the owner

1. **Where the record goes.**
   - Option A (recommended): a field of `Geometry`, as written. Reason: the words of change 0075, and one `draw()` member. Risk: `Geometry` becomes a union of two forms.
   - Option B: `count: { indirect, offset? }`, the place that change 0075 uses for a dispatch. Risk: the record holds more than a count, so the name `count` misleads.
   - Option C: a second member, `pass.drawIndirect(pipeline, bindings, geometry, record)`. Reason: WebGPU's name. Risk: a second set of checks, and a twin for the escape hatch `RenderPipeline.draw`.
2. **A run of records in one call** (for example `draws: n`, with the records packed one after another).
   - Option A (recommended): out of the first slice. Reason: one record with an instance count draws every visible cluster when the vertex entry pulls its vertices (M1). WebGPU core issues n calls for n records anyway (S3), so the gain is only the runtime's own work for each draw, and that is not measured.
   - Option B: in. Reason: a list of tiles with different index ranges needs no host loop. Cost: one new name, and each record then needs its own identity, which is the first instance of Question 3.
3. **A first instance other than 0.**
   - Option A (recommended): the first slice defines 0 only. WebGPU without the feature draws nothing for another value (S2), and WebGL2 and the CPU tier do the same. A host device that enabled `indirect-first-instance` draws on WebGPU, and that divergence is a `target` row (OD-15).
   - Option B: the runtime asks for the feature where the adapter has it. WebGL2 then needs an added uniform in the emitted GLSL (S4). That is compiler work, and it belongs with issue #633.
4. **The order against issue #633.**
   - Option A (recommended): draw offsets on a direct draw come first, or in the same milestone. Reason: M1 cannot move to `typeshade/runtime` without them, and M3 shows no limit that an indirect draw removes today.
   - Option B: this proposal first. A host could write offsets into a record on WebGPU. That uses an indirect draw as a workaround, and WebGL2 refuses a base vertex.

## Interactions

- **Change 0075 (implemented).** The same two words and the same unit. The `INDIRECT` usage already exists (F4).
- **Change 0174 (implemented).** The draw is recorded in a frame's pass. The record is read when the pass runs, after every dispatch that the frame recorded before it.
- **Change 0053 and change 0138.** `vertices` and `indices` stay as they are. `indirect` takes the same `Buffer`.
- **Issue #633.** See Question 4.

## What it touches

- Rule 11.11: its sentence on draws gains the indirect form and the WebGL2 refusals. Rule 11.14 and the coverage table: the rows `drawIndirect()` and `drawIndexedIndirect()` change status and name their tests (Rule 11.18). The `WEBGL_multi_draw` rows stay `gap`. No rule is added or reversed.
- Exports: `Geometry`. `src/__api__/surface.md` is re-baked.
- Surface §69: the text on a geometry and the example.
- No diagnostic code, no author name, no example file.

### The plan: milestones, each one pull request (Proposal)

1. **I1. The RHI.** `drawIndirect(buffer, offset)` and `drawIndexedIndirect(buffer, offset)` on `RhiRenderPass`, for WebGPU, WebGL2 and the CPU backend. Conformance cases in `src/rhi/rhi-conformance/`.
2. **I2. The host member.** The two forms of `Geometry`, the refusals and their tests, on `src/runtime/program.ts` and `src/runtime/gl-draw/render-pipeline.ts`.
3. **I3. The texts.** Surface §69, Rule 11.11, the coverage rows, and a journey in Chromium.

### Tests, both halves (Proposal)

- The member is a host member, so it has no editor half. A type test shows that `{ count, indirect }` does not compile.
- On each tier, the pixels of an indirect draw equal the pixels of the direct draw with the same counts.
- With `indices` and a first index other than 0, on each tier.
- A count of 0 draws nothing. A record past the buffers draws nothing.
- Each refusal, with its valid neighbour.
- A recording-device test on the WebGPU RHI: the exact `drawIndirect` call and its byte offset. A fake-context test on WebGL2: the exact arguments.
- One frame where a dispatch writes the record and a pass draws from it, with no read between them.

### Draft impact estimate

Known: the files and the three tiers above. Unknown: the size in the bundle. This draft did not read the budgets and did not build a prototype, so it gives no number. Change 0050 read a room of 577 bytes in `split.initial` on 2026-12-09. The refusal texts go to the eager entry, so the ceiling rule applies (OD-18). Duration and cost are not estimated.

### Open items

- A measurement in which the host's selection or the number of draws limits a frame, on a phone or on a larger scene. Without it, the need is the coverage gap alone.
- That a `Buffer` which `frame.dispatch` wrote is read as `indirect` by a later pass of the same frame, with no host copy between them on WebGPU. This draft did not read that path.
- The cost of the read on WebGL2.
- S1 to S4 against the specification text.

### Independent review record

No independent review has run.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's answers to Questions 1 to 4, an independent review by a reviewer who did not write this text, and a proposal-only pull request.

### Configuration and validation record

This record does not yet apply. Nothing is implemented and nothing was run.

## What it owes downstream

- `typeshade.github.io`: the API reference page of `Geometry` and the pages that quote surface §69. Not searched.
- `vscode-typeshade`: the skill's `references/host.md` gains a bullet on a draw with `indirect`. Not searched.
- Hosts that are not in `DOWNSTREAM_REPOS` (the scratch tracks, `radiance`): a GPU-side selection can draw without a read-back. Nothing breaks, because the direct form of `Geometry` does not change.
