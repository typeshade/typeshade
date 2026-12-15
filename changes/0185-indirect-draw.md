---
id: '0185'
title: A host draws with the counts that a `Buffer<u32>` holds, on all three tiers of `Device`
status: accepted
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

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0185`, `status: accepted`. The front matter is the identity and lifecycle authority. At the baseline, the highest number on `main` is `0183`, and open pull request #2239 holds `0184`.                                                                                                                                                                                                                                             |
| Date and attribution          | Written 2026-12-12 (Asia/Seoul) by a Claude Code session at the owner's request. The need comes from the geometry streaming experiments of branch `claude/scratch-virtual-texture`. This row is attribution, not approval.                                                                                                                                                                                                                           |
| Applicability / Effectivity   | `src/runtime/program.ts` (`Geometry` and the draw of a render pipeline), `src/runtime/gl-draw/render-pipeline.ts`, `src/rhi/rhi.ts` (`RhiRenderPass`), `src/rhi/webgpu.ts`, `src/rhi/webgl2/render-pass.ts`, `src/rhi/cpu/render-pass.ts`, `src/core/coverage/webgpu-objects/command-mixins.ts`, surface §69, Rule 11.11, the coverage rows of group 5 (#636). Targets: the WebGPU, WebGL2 and CPU tiers of `Device`. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `35bd524fb316edd20748a11ec64401f2e2ba02a3`. Every "Fact" was read at that commit on 2026-12-12. Each downstream fact was read on branch `claude/scratch-virtual-texture` at `c61c9b27de3f4ad9722de21ab82a076ae2e12da0`.                                                                                                                                                                                                             |
| Review and revision authority | Pull request #2242 (a draft), branch `claude/proposal-0185-indirect-draw`. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. Two independent reviews ran on 2026-12-14 (see the independent review record below). The owner answered Questions 1 to 4 on 2026-12-14.                                                                                  |

Labels. **Fact** is read in the tree at the baseline. **Measured** is a result of the downstream experiments, with its configuration. Nothing was run for this proposal. **Specification** is the WebGPU or WebGL text as issue #636 records it, or as the drafter knows it. It was not re-read by the author. The reviewers found it right but did not re-read the specification either. **Inference** is the drafter's reading. **Proposal** is not implemented. **Decision** is the owner's answer, with its date.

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

/** Today's Geometry, unchanged, with two members that forbid the other form. */
interface DirectGeometry {
  readonly count: number;
  readonly instances?: number;
  readonly vertices?: /* as today */;
  readonly indices?: /* as today */;
  readonly indirect?: never;
  readonly offset?: never;
}

interface IndirectGeometry {
  /** The draw record: four `u32` elements, or five when `indices` is given. */
  readonly indirect: Buffer<u32>;
  /** The element of `indirect` where the record starts. 0 when omitted. */
  readonly offset?: number;
  readonly vertices?: /* as today */;
  readonly indices?: /* as today */;
  readonly count?: never;
  readonly instances?: never;
}
```

The `never` members make `{ count, indirect }` a type error. A union of two object types has no discriminant, and TypeScript's excess-property check alone would accept that object (review finding A3).

Export decision (Proposal). `Geometry` stays the only export. `DirectGeometry` and `IndirectGeometry` are not exported. `src/__api__/surface.md` shows `Geometry` as an interface today (line 1699). It becomes a type alias of the union, and the surface is re-baked. `RenderPass.draw` (line 1720) and `RenderPipeline.draw` take the same `Geometry`, so their signatures do not change.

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

The host writes element 3 of an indexed record, the signed base vertex, as the two's-complement bits of an `i32` in a `Buffer<u32>`. A test holds this (review finding A8).

## Facts at the baseline

### The host side (read from code)

- F1. `Geometry` has `count`, `instances`, `vertices` and `indices` (`src/runtime/program.ts:340-366`). It has no first vertex, first index, base vertex or first instance. Issue #633 tracks those.
- F2. The draw of a render pipeline on WebGPU and on the CPU tier ends in `pass.draw(geometry.count, instances)` (`src/runtime/program.ts:1945`) or `pass.drawIndexed(geometry.count, instances)` (`:1959`). The WebGL2 draw reads `geometry.count` and `geometry.instances` when `draw()` records, keeps them in a closure (`src/runtime/gl-draw/render-pipeline.ts:194-198`), and calls `p.draw` or `p.drawIndexed` when the closure `run` executes (`:213-214`). The escape hatch `RenderPipeline.draw(pass, bindings, geometry, host?)` takes the same `Geometry` (`src/__api__/surface.md:1701`). It also takes the `host.encoder` path.
- F3. `RhiRenderPass` has `draw(vertexCount, instanceCount?)` and `drawIndexed(indexCount, instanceCount?)`. It has no indirect member (`src/rhi/rhi.ts:246-247`). The RHI already has the buffer usage `'indirect'` (`src/rhi/rhi.ts:66`) and `RhiComputePass.dispatchWorkgroupsIndirect(buffer, byteOffset)` (`:266`). The CPU backend records each draw as a command that runs later (`src/rhi/cpu/render-pass.ts`).
- F4. Every resident `Buffer` has the usage `INDIRECT`: `USAGE.INDIRECT` is at `src/core/host-entry.ts:413`, and `RESIDENT_USAGE` includes it (`:419-424`). Change 0075 added it.
- F5. An entry call takes `{ indirect, offset? }` as its workgroup count (surface §67, change 0075). WebGPU records `dispatchWorkgroupsIndirect`. The CPU tier and WebGL2 read the counts from the host copy of the `Buffer` when the call runs (`src/core/host-compute/checked-entry.ts:49-100`: `indirectOf`, then `s.view()` in `countsOf`). `Frame.dispatch` takes numbers only (`src/__api__/surface.md`, `Frame`).
- F6. Change 0075 leaves indirect draw to "a later proposal, for the program runtime's draws" (`changes/0075-*.md`, Open items).
- F7. The coverage table gives `drawIndirect()`, `drawIndexedIndirect()` and `WEBGL_multi_draw` the status `gap (group 5, #636)` on both targets (`docs/capability-coverage.md`).
- F8. The WebGL2 backend issues `drawArraysInstanced(mode, 0, count, instances)` and `drawElementsInstanced(mode, count, type, 0, instances)`. The first vertex and the index offset are always 0 (`src/rhi/webgl2/render-pass.ts:190-191`).
- F9. On WebGL2 without `WEBGL_provoking_vertex`, a pipeline with a flat input draws through an index buffer that the backend builds from the count (`firstVertexLast`, `src/rhi/webgl2/render-pass.ts:186-189`). `src/rhi/webgl2.ts:140-181` builds and caches that buffer. Its cache key holds the topology, the index width and the count. It has no first vertex.
- F10. The CPU RHI throws a `TypeError` for an indexed draw whose index count passes the index buffer (`src/rhi/cpu/render-pass.ts:40-45`). WebGPU does not skip a non-indexed draw that passes the vertex buffer: it gives robust-access values.
- F11. `src/runtime/program.ts` (2019 lines) and `src/rhi/webgpu.ts` (495 lines) are in `scripts/file-size-baseline.json` and may not grow (`CLAUDE.md`, File size). `src/rhi/rhi.ts` (344 lines) and `src/rhi/webgl2/render-pass.ts` (287 lines) have room.
- F12. The rows of `drawIndirect()` and `drawIndexedIndirect()` come from `src/core/coverage/webgpu-objects/command-mixins.ts`. `docs/capability-coverage.md` is generated from them. The row of `WEBGL_draw_instanced_base_vertex_base_instance` is at `docs/capability-coverage.md:980`.

### WebGPU and WebGL2 (Specification, not re-read)

- S1. `drawIndirect(buffer, byteOffset)` reads four `u32` words. `drawIndexedIndirect` reads five. The byte offset is a multiple of 4. The buffer needs `INDIRECT`.
- S2. Without the feature `indirect-first-instance`, a record with a first instance other than 0 draws nothing. WebGPU gives the host no way to read the record, so the runtime cannot see that this happened.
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
- **What blocks M1 on `typeshade/runtime` first.** M1 draws a slice of a pooled buffer with a first vertex and a first instance. A direct draw has no spelling for those (F1, #633). This proposal does not add them. Decision 4A sets the order: #633 comes first, or in the same milestone.

Alternatives that the drafter considered:

- **Read the count back, then draw.** Possible today. It costs a read-back in every frame, and the count is late.
- **Select on the host.** M1 does this, and at its scale it is cheap (M3). The cost grows with the number of tiles that the host visits. Where that passes a frame budget is not measured.
- **`RenderPass.raw`** (Rule 11.17). A WebGPU host can call `drawIndirect` on the raw pass after a draw that set the pipeline (Inference of #636, not built). It does not exist on WebGL2 or on the CPU tier.

## Owner's decisions

- OD-11 and OD-15. The WebGL2 tier gets the member. Where the tier lacks a capability, the text says "not supported yet". A defined divergence is a `target` row of the determinism report.
- OD-9. The runtime may use any code with the same result. WebGPU reads the record on the GPU. WebGL2 and the CPU tier read it from the host copy, as change 0075 does for a dispatch (F5).
- OD-13. The record has one layout on every tier: WebGPU's. A record that a tier can see and cannot draw is refused with "not supported yet". No such tier draws nothing in silence.
- OD-14. `indirect` and `offset` are names that change 0075 decided. The place of the record was a choice of form, so it went to the owner (Decision 1A).
- OD-3. The host states the buffer and the offset. It states no usage flag and no byte offset.

## Why the compiler cannot do it

The record is data that a call writes when the program runs. The compiler sees the module. It does not see the contents of a buffer or the order of a host's frame. This change is a member of `typeshade/runtime`. The language does not change, so there is no editor half.

## The behaviour on each tier (Proposal)

Where the record is read. WebGPU reads it on the GPU. The runtime reads it on the host for WebGL2 and for the CPU tier. The reading happens when the frame's pass runs, after every dispatch that the frame recorded before it (change 0174). It does not happen when `draw()` records.

| Tier   | A draw with `indirect`                                                                                                                                                                                                                                                                                                                                                |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WebGPU | The pipeline, the bind groups and the buffers are set as today. Then `pass.drawIndirect(buffer, byteOffset)`, or `pass.drawIndexedIndirect(buffer, byteOffset)` when the geometry has `indices`. `byteOffset` is 4 × `offset`. Nothing is read back. The new members reuse the buffer usage `'indirect'` (F3).                                                        |
| WebGL2 | The runtime resolves the record into a count, an instance count and a first vertex or first index. It reads the host copy of the resident `Buffer` that `residentState()` reaches (as F5), not the `RhiBuffer`. It brings that copy up to date first. Then it calls the existing `p.draw` or `p.drawIndexed` of the closure `run` (F2). The flat-input path is below. |
| CPU    | The runtime resolves the record in the same way, from the host bytes of the `Buffer`. Then it calls the existing `pass.draw` or `pass.drawIndexed` (F2).                                                                                                                                                                                                              |

The members `drawIndirect` and `drawIndexedIndirect` are in the `RhiRenderPass` interface. Only the WebGPU RHI implements them as a draw. The WebGL2 and CPU RHI throw a `TypeError`: "not supported yet: the runtime reads the record on the host on this tier". The runtime never calls them there. A conformance case holds this.

Where the host copy is brought up to date. The flush runs in the frame's pass, in the step that runs before the closure `run` of the draw. Plan step I2 names the function.

Cost on WebGL2 (Inference, not measured). When a pass program wrote the record, the host copy is brought up to date with a read of pixels. That read waits for the GPU. So an indirect draw on WebGL2 keeps the meaning and loses the gain.

The flat-input path on WebGL2 (Proposal). Without `WEBGL_provoking_vertex`, `firstVertexLast(strip, count, index)` builds the index buffer from a count (F9). The runtime calls it with the count that it resolved from the record. The cache key holds the topology, the index width and the count (F9). A record whose count changes each frame makes a new cache entry each time. A test holds this draw with a record and a flat input. The first vertex of a flat-input draw is 0, as in F8.

Limits on first instance (Proposal). One rule holds for a first instance other than 0:

- WebGL2 and the CPU tier see the record. They refuse it when the pass runs: `submit()` rejects with a `TypeError` that says "not supported yet on the ${tier} tier (Rule 11.11)" (OD-11, OD-13). The reason is S4. The work is open under issue #633.
- WebGPU cannot see the record (S2). A device without `indirect-first-instance` draws nothing for such a record. A device with it draws. That divergence is a `target` row of the determinism report (OD-15), and a test holds it.

Limits on base vertex (Proposal). A record with a base vertex other than 0 on an indexed draw is refused on WebGL2 when the pass runs: "not supported yet on the WebGL2 tier (Rule 11.11)". This is open work under issue #633. The OD-15 fallback is named there: use the extension `WEBGL_draw_instanced_base_vertex_base_instance` when the context has it (coverage row 980), else build a rebased index buffer on the host. WebGPU and the CPU tier draw a base vertex as the record says.

When the run-time data is checked (Proposal). `draw()` checks the shapes before it records anything: the types, the owner, the disposal and the offset against the length. The contents of the record are checked when the pass runs: the first instance, the base vertex and the counts against the vertex and index buffers.

## The refusals (Proposal)

This table is the single list. A shape refusal is thrown by `draw()` before it records anything. A content refusal is thrown when the pass runs: `submit()` rejects. Each is a `TypeError`. The shape refusals follow Rule 11.11's refusal sentence and the precedent of change 0075 (`src/core/host-compute/checked-entry.ts:70-100`). They are not front-end checks, so Rule 12.6 is not cited (review finding A9).

| Case                                                           | When      | Text                                                                                                                                                  |
| -------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `indirect` with `count` or `instances`                         | `draw()`  | `the geometry gives indirect and ${key}. An indirect draw reads its counts from the record.`                                                          |
| `indirect` is not a `Buffer<u32>`                              | `draw()`  | `geometry.indirect takes a Buffer<u32>. Got ${describe(value)}.`                                                                                      |
| `indirect` is a `Buffer` of another owner                      | `draw()`  | `geometry.indirect belongs to ${a}, and a draw of ${b} takes the Buffers of ${b}.`                                                                    |
| `indirect` is a disposed `Buffer`                              | `draw()`  | `geometry.indirect: this Buffer was disposed; make a new one with array().`                                                                           |
| `offset` is not a whole number of 0 or more                    | `draw()`  | `geometry.offset takes a whole number of elements. Got ${describe(value)}.`                                                                           |
| The record passes the end of the buffer                        | `draw()`  | `geometry.offset ${offset}: the record takes ${n} elements, and the Buffer has ${length}.`                                                            |
| The record `Buffer` is also a storage binding of the same draw | `draw()`  | `geometry.indirect is also binding "${name}". WebGPU cannot read a record from a buffer that the same draw binds as storage, so pass another Buffer.` |
| First instance other than 0 (WebGL2 and CPU)                   | Pass runs | `not supported yet on the ${tier} tier (Rule 11.11): the record gives a first instance of ${n}.`                                                      |
| Base vertex other than 0 (WebGL2)                              | Pass runs | `not supported yet on the WebGL2 tier (Rule 11.11): the record gives a base vertex of ${n}.`                                                          |
| Counts past the vertex or index buffer (WebGL2 and CPU)        | Pass runs | `the record asks for ${n} ${what}, and the ${buffer} has ${length}.`                                                                                  |

A record whose counts pass the vertex buffer or the index buffer is handled in two ways. WebGL2 and the CPU tier read the record, so they refuse it (last row; F10). WebGPU cannot see the record, and for a non-indexed draw its result is robust access, not a skip (F10). That behaviour is measured on a device and then recorded (Rule 13.3). Until then this proposal does not say that WebGPU draws nothing. Change 0075's rule for a count past the limit (D5) predates OD-13 (2026-12-05), and this proposal does not follow it for the draw.

## Scope: what is in, what is out

| Item                                                       | In or out                                                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| One record for each `draw()`, with and without `indices`   | In.                                                                                              |
| A record that a compute entry wrote in the same frame      | In.                                                                                              |
| A record that the host wrote with `buffer.set()`           | In. It needs no extra rule.                                                                      |
| A run of records in one call                               | Out. Decision 2A.                                                                                |
| A first instance other than 0                              | Out. Decision 3A. Refused, or a `target` row.                                                    |
| First vertex, first index and base vertex on a direct draw | Out. Issue #633 (Decision 4A: it comes first).                                                   |
| `indirect` on the escape hatch `RenderPipeline.draw`       | In. Same `Geometry`, checks and behaviour as `RenderPass.draw`, with and without `host.encoder`. |
| A host `GPUBuffer` as `indirect`                           | Out. `RenderPass.raw` is the escape hatch (Rule 11.17).                                          |
| A count buffer for the number of records                   | Out. WebGPU core has none (S3).                                                                  |
| An indirect count on `Frame.dispatch`                      | Out. Change 0075, D7, left it out.                                                               |

## Questions for the owner

The owner answered all four questions on 2026-12-14 with the recommended options, in the words "추천대로 진행해주세요" (English: "proceed as recommended").

1. **Where the record goes.**
   - **Decision (2026-12-14): Option A**, a field of `Geometry`, as written. Reason: the words of change 0075, and one `draw()` member. Risk: `Geometry` becomes a union of two forms. The `never` members hold the two forms apart. A plain `offset` is ambiguous once #633 adds first vertex, first index and base vertex, so #633 must name those members apart from `offset` (review finding A7).
   - Option B (not chosen): `count: { indirect, offset? }`.
   - Option C (not chosen): a second member, `pass.drawIndirect(pipeline, bindings, geometry, record)`.
2. **A run of records in one call.**
   - **Decision (2026-12-14): Option A**, out of the first slice. One record with an instance count draws every visible cluster when the vertex entry pulls its vertices (M1). WebGPU core issues n calls for n records (S3).
   - Option B (not chosen): in, with `draws: n`.
3. **A first instance other than 0.**
   - **Decision (2026-12-14): Option A**, the first slice defines 0 only. WebGL2 and the CPU tier refuse another value with "not supported yet" (OD-11, OD-13). WebGPU cannot see the record: a device without `indirect-first-instance` draws nothing, and a device with it draws. That divergence is a `target` row (OD-15). The wording of the earlier draft, "WebGL2 and the CPU tier draw nothing", is replaced (review finding A1).
   - Option B (not chosen): the runtime asks for the feature, and WebGL2 gets an added uniform. That work belongs with issue #633.
4. **The order against issue #633.**
   - **Decision (2026-12-14): Option A**, draw offsets on a direct draw come first, or in the same milestone. Reason: M1 cannot move to `typeshade/runtime` without them, and M3 shows no limit that an indirect draw removes today. Plan step I4 holds this dependency.
   - Option B (not chosen): this proposal first.

## Interactions

- **Change 0075 (implemented).** The same two words and the same unit. The `INDIRECT` usage already exists (F4).
- **Change 0174 (implemented).** The draw is recorded in a frame's pass. The record is read when the pass runs, after every dispatch that the frame recorded before it.
- **Change 0053 and change 0138.** `vertices` and `indices` stay as they are. `indirect` takes the same `Buffer`.
- **Issue #633.** See Decision 4A. It owns the first vertex, the first index, the base vertex on WebGL2 and the first-instance uniform for WebGL2 (S4).

## What it touches

- Rule 11.11: its sentence on draws gains the indirect form and the refusals of the table above. Rule 11.14 and the coverage table: the rows `drawIndirect()` and `drawIndexedIndirect()` change status and name their tests (Rule 11.18). The rows are sourced in `src/core/coverage/webgpu-objects/command-mixins.ts` (F12), and `docs/capability-coverage.md` is regenerated from them. The `WEBGL_multi_draw` rows stay `gap`. The row of `WEBGL_draw_instanced_base_vertex_base_instance` stays `gap` under #633. No rule is added or reversed.
- Exports: `Geometry`, a type alias of a union after the change. `src/__api__/surface.md` is re-baked.
- Surface §69: the text on a geometry and the example.
- A `target` row of the determinism report for the first instance on WebGPU (OD-15).
- No diagnostic code, no author name, no example file.

### The plan: milestones, each one pull request (Proposal)

Responsibilities and dates are not assigned. The order is I0, I1, I2, I3. I4 is the condition on #633.

1. **I0. The file-size moves.** `src/runtime/program.ts` and `src/rhi/webgpu.ts` are in the baseline (F11). One responsibility moves out of each, into a file of its own in a directory named for the module. The move is a commit of its own, and `bun run bake:file-size-baseline` follows (`CLAUDE.md`, File size; #2109 and #2107). The new draw checks go into a new file, for example `src/runtime/indirect-geometry.ts`. The bundle budget rule governs a rise (OD-18).
2. **I1. The RHI.** `drawIndirect(buffer, byteOffset)` and `drawIndexedIndirect(buffer, byteOffset)` on `RhiRenderPass`. WebGPU implements them. WebGL2 and the CPU RHI refuse (above). The change touches `src/rhi/rhi-contract.test.ts`, `src/rhi/rhi-contract-gaps.test.ts`, `src/runtime/testing/fake-device.ts` and the RHI recording doubles (`src/rhi/recording-rhi.ts`). A conformance case in `src/rhi/rhi-conformance/cases/` follows `indirect-dispatch.ts`.
3. **I2. The host member.** The two forms of `Geometry`, the refusals and their tests. The paths are `src/runtime/program.ts` (WebGPU and the CPU tier, F2), `src/runtime/gl-draw/render-pipeline.ts` (WebGL2, F2), the flat-input path (F9) and the escape hatch `RenderPipeline.draw`. The resolution on the host runs when the pass runs. I2 names the function that flushes the host copy before the closure `run`.
4. **I3. The texts.** Surface §69, Rule 11.11, the coverage rows in `command-mixins.ts` and the regenerated table, the `target` row, and a journey in Chromium.
5. **I4. The dependency (Decision 4A).** The draw offsets of issue #633 merge first, or in the same milestone. I2 does not build the first-instance and base-vertex fallbacks. They stay open work under #633.

### Tests, both halves (Proposal)

- The member is a host member, so it has no editor half. A type test shows that `{ count, indirect }` and `{ instances, indirect }` do not compile, and that `{ indirect }` and `{ count }` do.
- On each tier, the pixels of an indirect draw equal the pixels of the direct draw with the same counts.
- With `indices` and a first index other than 0, on each tier.
- A count of 0 draws nothing, on each tier.
- Each refusal of the table, with its valid neighbour: the shape refusals, the first instance other than 0 on WebGL2 and the CPU tier, the base vertex other than 0 on WebGL2, and the counts past the buffers on WebGL2 and the CPU tier.
- The first instance other than 0 on WebGPU: a device without `indirect-first-instance` draws nothing, and a device with it draws. This is the `target` row. The behaviour of a record past the buffers on WebGPU is measured on a device and recorded (Rule 13.3).
- A base vertex of -1 that the host wrote as `0xffffffff` in a `Buffer<u32>` (review finding A8).
- A recording-device test on the WebGPU RHI: the exact `drawIndirect` call and its byte offset. A fake-context test on WebGL2: the exact arguments of the resolved draw.
- One frame where `frame.dispatch` writes the record and a later `pass.draw({ indirect })` reads it, with no read between them. On WebGPU, the test shows that the same `GPUBuffer` is bound with the usage `INDIRECT`. On WebGL2, the frame-order test of change 0174 and a journey for the read of pixels.
- A WebGL2 draw with a flat input and a record, with and without `WEBGL_provoking_vertex`.
- `indirect` on the escape hatch `RenderPipeline.draw`, with and without `host.encoder`.
- The RHI conformance case and the contract tests of I1.

### Draft impact estimate

Known: the files and the three tiers above. Unknown: the size in the bundle. This proposal did not read the budgets and did not build a prototype, so it gives no number. Change 0050 read a room of 577 bytes in `split.initial` on 2026-12-09. The refusal texts go to the eager entry, so the ceiling rule applies (OD-18). Step I0 moves code and can change a gzip size. Duration and cost are not estimated.

### Open items

- A measurement in which the host's selection or the number of draws limits a frame, on a phone or on a larger scene. Without it, the need is the coverage gap alone.
- That a `Buffer` which `frame.dispatch` wrote is read as `indirect` by a later pass of the same frame, with no host copy between them on WebGPU. The review did not read that path either. A test in I2 holds it.
- The cost of the read on WebGL2.
- S1 to S4 against the specification text. The reviewers found them right but did not re-read the specification.
- The WebGPU behaviour for a record whose counts pass the buffers. It is measured on a device, then recorded (Rule 13.3).
- The first instance, the base vertex on WebGL2 and the first-instance uniform: open work under issue #633, with the OD-15 fallback named above.
- The bundle size. No prototype exists, so no number exists.

### Independent review record

Two independent reviews ran on 2026-12-14 at branch head `51e4b2ec`, against `origin/main` at `35bd524`. Reviewer A was a Claude Opus sub-agent. Reviewer B was a Claude Sonnet sub-agent. Neither wrote the proposal. Both read the proposal as it stands with the owner's answers 1A, 2A, 3A and 4A.

Facts F1 to F9 and S1 to S4: both reviewers found them right. Line fixes were made to F2, F3, F4, F5, F6 and F7. Each finding was checked against `origin/main` before the fix was written.

| Finding                                                                              | Kind       | Disposition                                                                                                                              |
| ------------------------------------------------------------------------------------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| A1 First instance handled three ways; a silent no-op on CPU and WebGL2 breaks OD-13. | Blocking   | Fixed. One rule in "Limits on first instance" and Decision 3A: WebGL2 and CPU refuse; WebGPU is a `target` row.                          |
| A2 / B8 "Draws nothing on every tier" is false (F10).                                | Should fix | Fixed. The refusals table, last row, and the paragraph after it. WebGPU is measured, then recorded.                                      |
| A3 The union has no discriminant.                                                    | Should fix | Fixed. `never` members in "The members". A type test is in the tests.                                                                    |
| A4 Base vertex on WebGL2 has no fallback.                                            | Should fix | Fixed. "Limits on base vertex": "not supported yet", open work under #633, OD-15 fallback named.                                         |
| A5 / B1 The WebGL2 and CPU read is in the wrong layer.                               | Blocking   | Fixed. The runtime resolves the record on the host when the pass runs and calls the existing draw. Only the WebGPU RHI draws indirectly. |
| B2 The flat-input path has no rule and no test.                                      | Blocking   | Fixed. "The flat-input path on WebGL2", and a test.                                                                                      |
| B3 Three paths read `geometry.count`, with the escape hatch.                         | Should fix | Fixed. Fact F2, a scope row, and tests.                                                                                                  |
| B4 File size of `program.ts` and `webgpu.ts`.                                        | Should fix | Fixed. Fact F11 and plan step I0.                                                                                                        |
| B5 A new RHI member touches contract tests and doubles.                              | Should fix | Fixed. Plan step I1.                                                                                                                     |
| B7 Coverage source and the form of `Geometry`.                                       | Should fix | Fixed. Fact F12, the export decision in "The members", and "What it touches".                                                            |
| B8 Refusals: owner, disposal, and when the data is checked.                          | Should fix | Fixed. One table with a "When" column.                                                                                                   |
| A6 Name the RHI parameter `byteOffset`; reuse `'indirect'`.                          | Nit        | Fixed. The WebGPU row and F3.                                                                                                            |
| A7 `offset` is ambiguous after #633.                                                 | Nit        | Kept as a risk in Decision 1A. #633 names its members apart.                                                                             |
| A8 Signed base vertex in a `Buffer<u32>`.                                            | Nit        | Fixed. A note under the record table, and a test.                                                                                        |
| A9 Rule 12.6 is about the front end.                                                 | Nit        | Fixed. The refusals cite Rule 11.11 and change 0075.                                                                                     |
| A10 / B9 Frame-order and per-tier tests.                                             | Should fix | Fixed. "Tests, both halves".                                                                                                             |
| A11 The #633 dependency has no place in the plan.                                    | Nit        | Fixed. Plan step I4.                                                                                                                     |
| B10 No measured need.                                                                | Note       | Kept, and stated in "Why". The owner decided with this stated.                                                                           |

The five review questions of `changes/README.md`, answered briefly:

1. What the author learns. One form of `Geometry`: `{ indirect, offset? }` in place of `{ count, instances? }`. The record layout is WebGPU's. The two words are known from change 0075.
2. Whether the compiler can do it. No. The record is run-time data, and the compiler sees only the module.
3. Conflicts. OD-13 against a silent no-op was the one conflict. The proposal resolves it by refusal, and OD-13 answers it, so it is no question for the owner.
4. Before and after. See "Before and after".
5. What it removes. The read-back of a count in each frame. No name and no rule is removed.

### Approval and plan record

- Decision. On 2026-12-14 the owner answered Questions 1 to 4 with the recommended options: 1A, 2A, 3A, 4A. The words were "추천대로 진행해주세요". "Questions for the owner" records each one.
- PR evidence. Pull request #2242, branch `claude/proposal-0185-indirect-draw`. Merging it with `status: accepted` is the agreement (`changes/README.md`, Accepted). Git records the approved revision. This document does not name its own commit hash.
- Scope. This document as merged. The impact declarations in the front matter are final: Rules 11.11, 11.14 and 11.18, surface 69, the export `Geometry`, no code, no example, no name.
- Independent review. Two reviews ran (above). No finding is open.
- Milestones. I0 to I4 in "The plan". No date and no assignee is set.
- Validation required. The tests in "Tests, both halves", the gates of `AGENTS.md#tests` that the change reaches, `bun run docs:impact`, `bun run docs:refs` and the bundle boundary check.
- Resources. Not estimated. See "Draft impact estimate".

### Configuration and validation record

This record does not yet apply. Nothing is implemented. Acceptance of the plan is not execution of the plan.

### Deviation record (I1, 2026-12-14)

I1 delivers the RHI members. It found two differences between the approved text and the delivered work. Neither changes a decision, a question or a step of the plan. Status stays `accepted`.

| ID  | Deviation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Disposition                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1  | "The behaviour on each tier" and step I1 say that the CPU RHI throws a `TypeError` for `drawIndirect` and `drawIndexedIndirect`, and that the runtime resolves the record on the host. The CPU RHI instead implements both as deferred commands, as `dispatchWorkgroupsIndirect` is (`src/rhi/cpu/compute-pass.ts`). Each command reads the record from the bytes of the `CpuBuffer` when the pass runs. Reason: `RhiRenderPass` has no hook that runs host code when a CPU pass runs. The commands of a CPU pass run in `rhi.submit` (`src/runtime/runtime/frame.ts:93`), and `draw()` records them earlier (`src/runtime/program.ts:1809`). A host-side read at `draw()` time would read the record before the frame's dispatches and kernel calls ran. The CPU tier also refuses a `Buffer` as a binding of a dispatch (`src/runtime/program.ts:1596-1598`), so the bytes of the `CpuBuffer` and the host copy differ only by the upload that `bufferFor` makes (`src/core/resident.ts:293`). The CPU RHI refuses a first instance other than 0 with the text of the refusal table (`the record gives a first instance of ${n}`). It reads the base vertex as an `i32`, so `0xffffffff` is -1. A count past the index buffer, a vertex past the vertex buffer and a record past its buffer are `TypeError`s of the RHI. Their texts are not the text of the refusal table (`the record asks for ${n} ${what}, and the ${buffer} has ${length}.`). They are the texts of the direct draw, for example `The indexed draw reads 3 indices from 4, past the index buffer's 6.`, and, for a record past its buffer, `drawIndirect: 4 words from byte ${b} do not fit a buffer of ${size}.` The table has no row for a record past its buffer, because `draw()` refuses it as a shape before anything is recorded. | Open, for step I2. I2 chooses whether the runtime calls the CPU RHI members, as it does on WebGPU, or reads the host copy. The text of "The behaviour on each tier" and of the CPU row of the table is corrected in step I3. Step I3 also says which layer owns the text of the counts-past row on the CPU tier: the RHI's texts above, or the table's text. The WebGL2 RHI throws as the text says. |
| V2  | The text of F10 says that WebGPU gives robust access for a non-indexed draw that passes a bound buffer. For a direct draw and for an index range the specification says validation error (change 0188, R4, deviation V2 of 0188).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Open: corrected in the text of step I3. This record does not rewrite F10.                                                                                                                                                                                                                                                                                                                            |

### Deviation record (I2, 2026-12-15)

I2 delivers the host member. It updates V1 of the I1 record and adds the differences below. None changes a decision, a question or a step of the plan. Status stays `accepted`.

| ID  | Deviation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Disposition                                                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1  | Update of V1 (I1). The runtime calls `drawIndirect` and `drawIndexedIndirect` on WebGPU and on the CPU tier, with byte offset 4 × `offset`. On WebGPU the buffer is the resident `GPUBuffer` of the `Buffer`, made with the usage `INDIRECT` (`RESIDENT_USAGE`). A `Buffer` that an earlier `frame.dispatch` wrote is the same `GPUBuffer`, and the draw does not upload over it (`bufferFor` with `writes` false uploads only when the host copy is the newer). On WebGPU the host copy goes to the device with `queue.writeBuffer` when `draw()` records (`bufferFor`), so a `set()` between `draw()` and `submit()` is not seen on WebGPU. The CPU tier has no `GPUDevice`, so the runtime takes a pooled `CpuBuffer` and writes the host copy into it when `draw()` records. The CPU tier matches WebGPU. WebGL2 reads the host copy when the pass runs and does see such a `set()`. Measured by the reviewer: record `[0,1,0,0]`, `draw()`, `set([3,1,0,0])`, `submit()` draws nothing on WebGPU and the CPU tier, and draws 3 vertices on WebGL2. This divergence predates this pull request for every resident `Buffer` (a WebGL2 vertex `Buffer` is also read when the pass runs). The CPU tier refuses a `Buffer` as a binding of a dispatch (`src/runtime/program.ts`), so a `frame.dispatch` that writes the record on the CPU tier is unreachable and has no test. The test of a record that the host wrote runs on the CPU tier. A pre-existing bug is outside this change: on the CPU tier a direct draw with `vertices: Buffer` throws "Cannot read properties of null (reading 'createBuffer')", because `residentGeometryBuffer` in `src/runtime/program/geometry-buffers.ts` calls `bufferFor` with a null native device. It goes to its own bug-fix pull request. | Open, for step I3. I3 corrects "The behaviour on each tier" and the CPU row: WebGPU and the CPU tier call the RHI members. I3 states the order of the host write and the pass in the texts, and pins it with a test (OD-13). |
| V3  | The counts-past refusal on the CPU tier keeps the text of the CPU RHI (`The indexed draw reads ${n} indices from ${first}, past the index buffer's ${length}.`, and for a vertex range the RHI's own text), and not the text of the table. The runtime does not pin the table text on the CPU tier. The pool rounds up the size of a `CpuBuffer`, so a slice of an index buffer that passes the end by less than the rounding is not seen on the CPU tier.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Open. Disposition for I3: say that the CPU RHI owns this refusal and its text.                                                                                                                                               |
| V4  | The shape refusal "a Buffer of another owner" needs the owner of the draw. The runtime had none. `src/runtime/device-owners.ts` holds a `WeakMap` from the `RhiDevice` of a runtime to the owner of the `Device` that made the runtime (`src/runtime/device/frame-layer.ts` sets it). A runtime that no `Device` made is the default owner's. A `Buffer` of `array()` is the default owner\'s. So `createRuntime()` draws take `array()` Buffers, and a `Device` takes `device.array()` Buffers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Closed. Made part of the approved text by this record.                                                                                                                                                                       |
| V5  | WebGL2 `${n}` of the counts-past text is the end of the range that the record asks for: the first vertex or first index plus the count. `${what}` is `vertices` or `indices`. `${buffer}` is `vertex buffer` or `index buffer`. The length is counted in elements.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Closed. Made part of the approved text by this record.                                                                                                                                                                       |
| V6  | On WebGL2 the refusals of a first instance and of a base vertex run before the test for a count of 0 or an instance count of 0, as the CPU RHI does. A record with a count of 0 and a first instance other than 0 is refused. The text says only that a count of 0 draws nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Open, for step I3. I3 states the order.                                                                                                                                                                                      |
| V7  | The text "not a `Buffer<u32>`" has two forms: `geometry.indirect takes a Buffer<u32>. Got ${describe(value)}.` for a value that is no `Buffer`, and `geometry.indirect takes a Buffer<u32>. Got a Buffer of ${describe(view)}.` for a `Buffer` of another element.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Closed. Made part of the approved text by this record.                                                                                                                                                                       |
| V8  | `Geometry` is the union of two inline object types, so that the doc comments stay inside the definition that `src/__api__/surface.md` lists (`scripts/comment-policy.ts`). `IndirectGeometry` is `Extract<Geometry, { indirect: Buffer<u32> }>` and `DirectGeometry` is the rest. Both are exported from `src/runtime/geometry.ts` for the modules of the runtime, and no package entry exports them. The members `vertices` and `indices` are written twice, and the second pair has a short doc comment. The surface line of `Geometry` now spells out the members.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Closed. The package exports are those of the front matter.                                                                                                                                                                   |
| V9  | `EAGER_SLACK_BYTES` of `scripts/bundle-boundary/eager-runtime.ts` rises from 6390 to 6403, the measured number. The new modules change the module boundaries. The ceilings of `scripts/bundle-ceiling.json` are not edited.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Closed. The number is a check threshold and not a budget of `scripts/bundle-budget.json`. The owner may revise it.                                                                                                           |
| V10 | Not delivered in I2: the test of a first instance other than 0 on WebGPU with and without `indirect-first-instance`, and the measurement of a record past the buffers on WebGPU. They need a device.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Open, for step I3 (the `target` row and the journey).                                                                                                                                                                        |
| V11 | The refusal "the record `Buffer` is also a storage binding of the same draw" narrows to the bindings that the fragment entry writes (`PackEntry.bindings[].writes`). Read-only storage and uniform bindings of the same `Buffer` are not refused, since WebGPU allows `INDIRECT` with them in one usage scope and the text would be false there. The text of the table is kept for the writable case (OD-12, OD-13: a form with one meaning is read). A gap remains: another draw of the same render pass that binds the record as `read_write` storage is a WebGPU validation error that this check does not see.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Open, for step I3 (text).                                                                                                                                                                                                    |

The function that flushes the host copy before the closure `run` on WebGL2 is `ResidentArrayState.sync()` (`src/core/resident.ts`). The closure that `recordPass` returns (`src/runtime/gl-draw/record-pass.ts`) calls it for each state of `step.residents` whose copy is on the device. `GlRenderPipelineImpl#record` adds the state of `indirect` to `residents`.

## What it owes downstream

- `typeshade.github.io`: the API reference page of `Geometry` and the pages that quote surface §69. Not searched.
- `vscode-typeshade`: the skill's `references/host.md` gains a bullet on a draw with `indirect`. Not searched.
- Hosts that are not in `DOWNSTREAM_REPOS` (the scratch tracks, `radiance`): a GPU-side selection can draw without a read-back. Nothing breaks, because the direct form of `Geometry` does not change.
