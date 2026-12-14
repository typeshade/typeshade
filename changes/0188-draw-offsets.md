---
id: '0188'
title: A host starts a direct draw of a `Geometry` at a first vertex, a first index, a base vertex and a first instance, on all three tiers of `Device`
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
    what: The skill's references/host.md gains a bullet on the draw offsets of a `Geometry`. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0188`, `status: draft`. The front matter is the identity and lifecycle authority. At the baseline, the highest number on `main` is `0186`. Open pull requests hold `0184` (#2244) and `0187` (#2239). No open pull request holds `0188`.                                                                                                                                                                                                                                                                                                     |
| Date and attribution          | Written 2026-12-14 (Asia/Seoul) by a Claude Code session that the orchestrating session started. It is the draw-offset half of issue #633, which Decision 4A of proposal 0185 puts first. This row is attribution, not approval.                                                                                                                                                                                                                                                                                                                              |
| Applicability / Effectivity   | `src/runtime/program.ts` (`Geometry` and the WebGPU and CPU draw), `src/runtime/gl-draw/render-pipeline.ts` (the WebGL2 draw), `src/rhi/rhi.ts` (`RhiRenderPass`), `src/rhi/webgpu.ts`, `src/rhi/webgl2/render-pass.ts`, `src/rhi/webgl2.ts` (`firstVertexLast`), `src/rhi/cpu/render-pass.ts`, `src/rhi/cpu/execute.ts`, `src/core/backends/glsl/entry-builtins.ts` (the GLSL read of `instance_index`), surface §69, Rule 11.11, the coverage rows of group 2 (#633). Targets: the WebGPU, WebGL2 and CPU tiers of `Device`. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `5aae6500f923ae26f6404b77cbdb4ea334c6950c` (merge of #2242). Every "Fact" was read at that commit on 2026-12-14.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Review and revision authority | No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. The independent review record below has the two reviews.                                                                                                                                                                                                                                                                                                                    |

Labels. **Fact** is read in the tree at the baseline. **Specification** is the WebGPU, WebGL or GLSL ES 3.00 text, as issue #633 and proposal 0185 record it, or as the drafter knows it. The drafter did not re-read it for this proposal. **Inference** is the drafter's reading. **Proposal** is not implemented. Nothing was run and nothing was measured for this proposal.

## What changes

A direct draw starts at the first vertex or the first index of its buffers, and at instance 0. `Geometry` has no member to start elsewhere. A host that keeps many meshes in one pooled buffer must pass the first vertex some other way. A host that draws a slice of an instance range cannot say where the range starts.

After this change, a direct `Geometry` takes four members of WebGPU's own spelling: `firstVertex`, `firstIndex`, `baseVertex` and `firstInstance`. Each is a count of elements, not bytes. Each is 0 when omitted. A draw that omits all four draws as today.

### Scope of this proposal

- In: the four draw offsets on a **direct** draw of `Geometry` (`RenderPass.draw` and `RenderPipeline.draw`), on the WebGPU, WebGL2 and CPU tiers.
- Out: the other items of issue #633. These are the 8-bit and 16-bit and packed vertex formats, the per-instance step mode and a second vertex buffer. Each needs its own proposal (`changes/README.md`). Issue #633 stays open for them.
- Out: the offsets inside an indirect record. Proposal 0185 owns the record. Its first instance and its base vertex are the work that 0185 leaves "open work under #633" (0185, Decision 3A and "Limits on base vertex"). This proposal gives the direct form. The indirect form can reuse the same WebGL2 and CPU lowerings. See "Interactions".

### Before and after

```ts
// Before. A host that pools meshes in one buffer has no way to say where a draw starts.
// It binds a slice of the buffer, or it falls to `RenderPass.raw` and loses WebGL2 and the CPU tier.
pass.draw(rocks, bindings, { vertices: pool, count: 3 * tile.triangles });
```

```ts
// After (Proposal). One pooled buffer. The draw says where its slice starts.
pass.draw(rocks, bindings, {
  vertices: pool,
  count: 3 * tile.triangles,
  firstVertex: tile.firstVertex,
  firstInstance: tile.instance,
});
```

### The members (Proposal)

```ts
export interface Geometry {
  readonly count: number;
  readonly instances?: number;
  readonly vertices?: /* as today */;
  readonly indices?: /* as today */;
  /** The vertex of `vertices` where a draw without `indices` starts. 0 when omitted. */
  readonly firstVertex?: number;
  /** The index of `indices` where an indexed draw starts. 0 when omitted. */
  readonly firstIndex?: number;
  /** A whole number that an indexed draw adds to each index it reads. 0 when omitted. May be negative. */
  readonly baseVertex?: number;
  /** The instance number of the first instance. 0 when omitted. */
  readonly firstInstance?: number;
}
```

The unit is the element. `firstVertex` counts vertices of the layout that the manifest's vertex entry reads (Rule 6.8), not bytes. `firstIndex` counts indices, not bytes. This is the unit of WebGPU's `draw` and `drawIndexed` and of change 0075's `offset`. The host states no byte offset and no usage flag (OD-3).

What each tier gives to the shader (Specification, not re-read; see S1 to S5 below):

| Value the vertex entry reads | Direct draw, no `indices`                 | Indexed draw                                              |
| ---------------------------- | ----------------------------------------- | --------------------------------------------------------- |
| `vertex_index`               | `firstVertex + k` for the k-th vertex     | The index value that the index buffer holds. Open item 1. |
| `@location` attributes       | Read at `firstVertex + k`                 | Read at the index value plus `baseVertex`                 |
| `instance_index`             | `firstInstance + j` for the j-th instance | `firstInstance + j`                                       |

The names. `firstVertex`, `firstIndex`, `baseVertex` and `firstInstance` are the parameter names of `GPURenderCommandsMixin.draw()` and `drawIndexed()` and the names that issue #633 uses. `offset` and `indirect` are 0185's, and this proposal uses neither. Question 1 asks the owner to choose the spelling (OD-14).

### The refusals (Proposal)

Each refusal is a `TypeError` thrown by `draw()` before it records anything, in the form of Rule 11.11's refusal sentence and the precedent of change 0075. OD-13 holds: a form with no meaning is refused with its reason, and none is dropped with no word.

| Case                                                                                                              | Text                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| An offset is not a whole number, or `firstVertex`, `firstIndex` or `firstInstance` is below 0 or above 4294967295 | `geometry.${key} takes a whole number of 0 or more (a u32). Got ${describe(value)}.`                         |
| `baseVertex` is not a whole number of an `i32`                                                                    | `geometry.baseVertex takes a whole number from -2147483648 to 2147483647. Got ${describe(value)}.`           |
| `firstVertex` with `indices`                                                                                      | `geometry.firstVertex starts a draw without indices. An indexed draw starts with firstIndex and baseVertex.` |
| `firstIndex` or `baseVertex` without `indices`                                                                    | `geometry.${key} belongs to an indexed draw. This geometry gives no indices; use firstVertex.`               |
| The slice passes the end of a buffer whose length the host knows                                                  | `geometry.${key} ${n} and count ${count} pass the ${buffer}, which has ${length} ${what}.`                   |

A buffer whose length the host knows is a typed array, a `Buffer` and a `{ buffer, format }` whose `buffer` is such a value. For a host `GPUBuffer` or `WebGLBuffer` the runtime does not know the length, so it checks nothing (Rule 11.17). With `baseVertex`, the check on `vertices` reads the largest index. It is open item 3. WebGPU gives robust-access values for a draw past the vertex buffer and the CPU RHI throws for an indexed draw past the index buffer (0185, F10, which this proposal does not re-read). The refusal before the draw makes the three tiers say the same word for the case that the host can see.

## Facts at the baseline

### The host side (read from code)

- F1. `Geometry` has `count`, `instances`, `vertices` and `indices` (`src/runtime/program.ts:340-366`). It has no first vertex, first index, base vertex or first instance. Issue #633 tracks them.
- F2. The WebGPU and CPU draw of a render pipeline ends in `pass.draw(geometry.count, instances)` (`src/runtime/program.ts:1945`) or `pass.drawIndexed(geometry.count, instances)` (`:1959`), where `instances` is `geometry.instances ?? 1` (`:1942`). The only check of the geometry is that `count` is a whole number of 0 or more (`:1903-1905`). The WebGL2 draw copies `geometry.count` and `geometry.instances` into two constants when `draw()` records (`src/runtime/gl-draw/render-pipeline.ts:194-195`) and calls `p.draw(count, instances)` or `p.drawIndexed(count, instances)` when the closure `run` executes (`:213-214`). The escape hatch `RenderPipeline.draw(pass, bindings, geometry, host?)` takes the same `Geometry` (`src/__api__/surface.md:1701`).
- F3. `RhiRenderPass` has `draw(vertexCount, instanceCount?)` and `drawIndexed(indexCount, instanceCount?)` (`src/rhi/rhi.ts:246-247`). It has no offset parameter. The WebGPU RHI hands the host's native render pass encoder through (`src/rhi/webgpu.ts:172-184`, `handle(this.native.beginRenderPass(...))`), so a native call with more arguments reaches the device once the interface type allows it (Inference).
- F4. The WebGL2 backend issues `gl.drawArraysInstanced(mode, 0, count, instances)` and `gl.drawElementsInstanced(mode, count, index.type, 0, instances)` (`src/rhi/webgl2/render-pass.ts:190-191`). The first vertex and the index byte offset are always 0. The attribute pointers are set in the same function with the offset `a.offset` of the attribute (`:155-175`).
- F5. On WebGL2 without `WEBGL_provoking_vertex`, a pipeline with a flat input draws through an index buffer that the backend builds from the count: `this.device.firstVertexLast(strip, count, index)` (`src/rhi/webgl2/render-pass.ts:187`). The function is at `src/rhi/webgl2.ts:140-183`. A non-indexed draw builds the indices 0 to count (`:148-161`). An indexed draw reads the source indices from the host copy or from the GPU and caches the result on the buffer under the key `strip wide count` (`:176-183`). Neither path has a first vertex or a first index.
- F6. The CPU RHI records `draw` and `drawIndexed` as commands that run later (`src/rhi/cpu/render-pass.ts:34-54`). Its `draw` helper loops `inst` from 0 to `instances` and calls `runVertex(index, inst)` (`src/rhi/cpu/execute.ts:226-231`). `runVertex` hands `index` to `vertex_index` and `inst` to `instance_index` (`:147-150`). It reads an attribute at `index` (`:157`). The indexed path reads each index from the index buffer at element `k` (`src/rhi/cpu/render-pass.ts:48-53`).
- F7. The GLSL backend reads `instance_index` as `gl_InstanceID` (`src/core/backends/glsl/entry-builtins.ts:9`) and wraps it in the target's type: `uint(gl_InstanceID)` for a `u32` (`:49-55`, `INT_INPUT_BUILTINS`). `src/core/sot.ts:202` states the same mapping. `vertex_index` is read as `gl_VertexID` the same way. The manifest carries the GLSL text of each draw (`gl.vertices`, `gl.draws`), and the runtime never builds GLSL (Rule 11.11, `docs/language-design.md:1601`).
- F8. The WebGL2 RHI sets a uniform by name at link time: `gl.uniform1i(gl.getUniformLocation(program, entry.name ?? ''), unit)` for each sampled binding (`src/rhi/webgl2.ts:414`). The render pass sets no uniform per draw (a search of `src/rhi/webgl2/render-pass.ts` finds none). The GLSL backend declares a sampler uniform for each storage binding that it emulates (`src/core/backends/glsl/storage-emulation.ts:110`).
- F9. `src/runtime/program.ts` (2019 lines) and `src/rhi/webgpu.ts` (495 lines) are in `scripts/file-size-baseline.json` (lines 50 and 52) and may not grow (`CLAUDE.md`, File size). `src/rhi/rhi.ts` (344 lines), `src/rhi/webgl2/render-pass.ts` (287 lines), `src/runtime/gl-draw/render-pipeline.ts` (255 lines), `src/rhi/cpu/execute.ts` (242 lines) and `src/core/backends/glsl/entry-builtins.ts` (82 lines) have room.
- F10. The coverage rows of `GPURenderCommandsMixin.draw()` and `drawIndexed()` say `typed`, "gap inside: group 2 (#633)" for each missing offset (`docs/capability-coverage.md:76-77`). The WebGL2 draw-calls row says the same (`:926`). The row of `WEBGL_draw_instanced_base_vertex_base_instance` is `gap (group 2, #633)` on both targets (`:980`). The rows come from `src/core/coverage/webgpu-objects/command-mixins.ts` and `src/core/coverage/webgl2-host/vertex-input-buffers-and-draws.ts`.

### WebGPU and WebGL2 (Specification, not re-read)

- S1. `GPURenderCommandsMixin.draw(vertexCount, instanceCount, firstVertex, firstInstance)` and `drawIndexed(indexCount, instanceCount, firstIndex, baseVertex, firstInstance)` take the offsets as direct arguments. A direct draw needs no device feature for a first instance. The feature `indirect-first-instance` concerns an indirect record only (0185, S2).
- S2. In WGSL, `vertex_index` for a draw without indices starts at `firstVertex` and grows by one for each vertex. `instance_index` starts at `firstInstance` and grows by one for each instance (0185, S4, for the instance side).
- S3. In GLSL ES 3.00, `gl_VertexID` for `drawArraysInstanced(mode, first, count, n)` starts at `first`. For `drawElementsInstanced` it is the index value that the index buffer holds. `gl_InstanceID` starts at 0 and does not include a first instance (0185, S4).
- S4. WebGL2 core has no base vertex and no first instance. `drawElementsInstanced` takes the first index as a byte offset (`firstIndex` × the index width). The extension `WEBGL_draw_instanced_base_vertex_base_instance` adds `drawArraysInstancedBaseInstanceWEBGL` and `drawElementsInstancedBaseVertexBaseInstanceWEBGL`. In GL, the base instance steps an instance-divisor attribute, and `gl_InstanceID` does not include it. The WebGL text is not re-read. Open item 2.
- S5. WebGPU adds `baseVertex` to the index when it fetches an attribute. What `vertex_index` reads in an indexed draw with a base vertex (the index value, or the index value plus the base vertex) is not settled by what the drafter knows. Open item 1.

## Why

- **The gap is recorded and the owner ordered the work.** F10 lists each offset as a gap of group 2 (#633). Decision 4A of proposal 0185 puts these offsets "first, or in the same milestone" as indirect draw.
- **What it lets a host do.** A host pools many meshes or tiles in one buffer and draws a slice with one `Geometry`. The downstream experiment of 0185 (M1, `pass.draw(item.tris * 3, 1, item.firstIndex, item.instance)`) calls the native pass with a first vertex and a first instance because `Geometry` has no spelling for them (0185, M1; this proposal did not re-read it). With the four members, that experiment moves onto `typeshade/runtime` and runs on WebGL2 and the CPU tier too.
- **Why all three tiers.** OD-11 and OD-15 say that a feature WebGL2 lacks is TypeShade's work to provide. WebGL2 core has the first vertex and the first index (S3, S4). It lacks the base vertex and the first instance. Both have a lowering (below).

Alternatives that the drafter considered:

- **`RenderPass.raw`** (Rule 11.17). A WebGPU host can pass the offsets to the native pass. It does not exist on WebGL2 or on the CPU tier.
- **Bind a slice of the buffer.** A host can bind the vertex buffer at a byte offset today only through the native pass, not through `Geometry`. It does not give a first instance or a base vertex.
- **One nested member**, for example `start: { vertex, index, instance }`. It adds a word that is not WebGPU's. Question 1 lists it.

## Owner's decisions

This proposal reverses no entry. It rests on:

- OD-11. WebGL2 has no base vertex and no first instance in core (S4). That is a fact about the API, not a reason to drop the form on the tier. The runtime and the compiler provide it.
- OD-15. A capability that a WebGL2 extension gives uses the extension when the context has it, and an emulation that gives the same result when it does not. For the base vertex, the order is the extension, then the attribute shift. For the first instance, the extension does not give `instance_index` its value (S4), so the emulation is the compiler's uniform. A form stays "not supported yet" only where neither gives the same result.
- OD-9. The emitted code does not have to look like the source. The GLSL read of `instance_index` gains a term (F7). This is the compiler's work.
- OD-3. The host states the first element of its slice. The compiler and the runtime state the uniform, the byte offset and the attribute shift.
- OD-13. A form with no meaning is refused with its reason: the refusals table.
- OD-14. The four names are new names that an author of a host reads. They stay with the owner (Question 1). The refusal texts are the agent's (OD-14, change 3).
- OD-6. Nothing is released. A change of a name costs no downstream pin.
- Decision 4A of proposal 0185 (2026-12-14): the draw offsets come first or in the same milestone.

## Why the compiler cannot do it

The members are members of `typeshade/runtime`'s `Geometry`. The language does not change, so there is no editor half and no author-facing name in `src/__api__/author-names.md` (`names: []`). The offsets are run-time data of a host's draw. The compiler sees the module and not the host's frame, so it cannot choose where a draw starts.

The compiler does one part of the work on WebGL2, because the first instance changes what `instance_index` means in the emitted GLSL (below). This part is the compiler's, not the author's (OD-3).

## The behaviour on each tier (Proposal)

| Tier   | The four offsets                                                                                                                                                                                                                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WebGPU | `pass.draw(count, instances, firstVertex, firstInstance)` or `pass.drawIndexed(count, instances, firstIndex, baseVertex, firstInstance)` on the native pass (S1). `RhiRenderPass.draw` and `drawIndexed` gain the same trailing parameters (F3). No device feature is asked for.                                                            |
| WebGL2 | First vertex and first index: core arguments (S3, S4). Base vertex: the extension when the context has it, else an attribute shift. First instance: a uniform that the compiler emits and the runtime sets. Each is below.                                                                                                                  |
| CPU    | `runVertex(index, inst)` reads the start values. A non-indexed draw gives `vertex_index` = `firstVertex + k` and reads the attribute at the same value. An indexed draw reads the index at `firstIndex + k`. `instance_index` = `firstInstance + inst`. The attribute read adds `baseVertex`. The RHI members take the new parameters (F6). |

### First instance on WebGL2: what the compiler and the runtime must do

Fact. The emitted GLSL reads `instance_index` as `uint(gl_InstanceID)` (F7). `gl_InstanceID` starts at 0 for every draw (S3, S4).

Inference. WGSL's `instance_index` includes the first instance (S2). A program that reads `instance_index` as a key into a storage buffer (the downstream experiment M1 does) reads the wrong element on WebGL2 once `firstInstance` is not 0. The extension does not repair this: the base instance of the extension steps a divisor attribute and does not enter `gl_InstanceID` (S4). TypeShade has no per-instance attribute (step mode is outside this proposal), so the extension has no use here.

Proposal. This is the work, with OD-11 and OD-9 as the basis:

1. The GLSL backend declares one `uniform highp uint` in each vertex shader that reads `instance_index`. Its name is compiler-internal and cannot collide with an author's name. It is not an author-facing name.
2. The backend reads `instance_index` as `(uint(gl_InstanceID) + <the uniform>)`. For an `i32` target the sum is wrapped in the same cast that `builtinInRead` applies today (`entry-builtins.ts:49-55`).
3. The runtime looks up the uniform location by name when the pipeline links. When the program has it, `RhiRenderPass` sets it before each draw: `firstInstance` for the draw, 0 when the geometry gives none. A program that has no such uniform sets nothing.
4. WGSL does not change. The CPU tier does not use GLSL.

Cost. Every GLSL vertex shader that reads `instance_index` gains a uniform and an add, whether or not any host passes a `firstInstance`, because the compiler cannot know the host's draws (Inference). The `emittedGlsl` text of `reflect()`, the GLSL goldens and the compile gate's links change. A `bun run bake:*` of the affected goldens follows. The WebGL2 draw sets one uniform per draw. The bundle effect is not measured (OD-18).

A fragment shader does not read `instance_index` in WGSL (it is a vertex built-in), so only vertex shaders change.

### First vertex and first index on WebGL2

- Without indices: `gl.drawArraysInstanced(mode, firstVertex, count, instances)` (F4, S3). `gl_VertexID` starts at `firstVertex`, as `vertex_index` does (S2, S3).
- With indices: `gl.drawElementsInstanced(mode, count, index.type, firstIndex × width, instances)`, with `width` 2 for `uint16` and 4 for `uint32` (F4, S4). `gl_VertexID` is the index value.

The flat-input path (F5). Without `WEBGL_provoking_vertex`, `firstVertexLast` builds the index buffer for a count. The runtime passes the new values to it:

- Without indices, the built indices run from `firstVertex` to `firstVertex + count - 1`, so `gl_VertexID` and the attribute fetch match the direct path. The cache holds one buffer of `count` and the offset is added when the buffer is read, or the key gains `firstVertex`. The choice is an implementation detail that a test pins: the draw and its pixels. The proposal does not say which.
- With indices, the source indices are read from `firstIndex`, and the cache key gains `firstIndex` (F5, key `strip wide count`).

A test holds each of the four flat-input cases, with and without the extension (F5).

### Base vertex on WebGL2

Proposal (OD-15 order):

1. When the context has `WEBGL_draw_instanced_base_vertex_base_instance`, the runtime calls `drawElementsInstancedBaseVertexBaseInstanceWEBGL` with the base vertex and a base instance of 0.
2. When it does not, the runtime shifts each per-vertex attribute pointer by `baseVertex × arrayStride` bytes. It does this where it sets the pointers today (F4, `render-pass.ts:155-175`), and the draw then uses `baseVertex` 0. `gl_VertexID` stays the index value. The attribute read at the index equals the attribute that WebGPU reads at the index plus `baseVertex` (S5, first half). A shift that would give a negative byte offset (the first index plus `baseVertex` is below 0 for the smallest index) is refused when the pass runs: `geometry.baseVertex ${n} reaches a vertex before the start of the buffer.` WebGPU's draw for that case is not defined by what the drafter knows, and the refusal follows OD-13.

Inference. Both paths give the same attribute values. What `vertex_index` reads in an indexed draw with a base vertex (S5, second half) decides whether the path also needs the uniform of the first-instance work for the base vertex. Open item 1 holds the measurement. The measurement comes before the step that builds the base vertex.

Whether the extension's `gl_VertexID` includes the base vertex is Specification that the drafter did not re-read. Open item 2.

## Scope: what is in, what is out

| Item                                                                          | In or out                                                                                |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `firstVertex`, `firstIndex`, `baseVertex`, `firstInstance` on `Geometry`      | In.                                                                                      |
| `RenderPass.draw` and `RenderPipeline.draw` (with and without `host.encoder`) | In. One `Geometry`, one set of checks.                                                   |
| The compiler's uniform for `instance_index` on WebGL2                         | In. Question 2 asks whether it is in this change or in a later one.                      |
| 8-bit, 16-bit and packed vertex formats                                       | Out. Issue #633, own proposal.                                                           |
| Per-instance step mode (`stepMode`, `vertexAttribDivisor`)                    | Out. Issue #633, own proposal.                                                           |
| A second vertex buffer                                                        | Out. Issue #633, own proposal.                                                           |
| The offsets inside an indirect record                                         | Out. Proposal 0185 owns the record. This proposal gives it the lowerings (Interactions). |
| `drawRangeElements`, `WEBGL_multi_draw`                                       | Out. Group 5 (#636) and 0185, Decision 2A.                                               |
| A host `GPUBuffer` slice by a byte offset                                     | Out. `RenderPass.raw` is the escape hatch (Rule 11.17).                                  |

## Questions for the owner

1. **The spelling of the four members (new names, OD-14).**
   - **Recommendation: Option A.** Four flat members of `Geometry`: `firstVertex`, `firstIndex`, `baseVertex`, `firstInstance`. Reason: they are the parameter names of WebGPU's `draw` and `drawIndexed`, which the owner's rules take as the host's vocabulary, and issue #633 uses them. They do not collide with 0185's `indirect` and `offset`. Risk: `Geometry` has four more optional members. Each applies to one of the two forms (the refusals table). Undoable: yes. Nothing is released (OD-6), and a rename is one pull request.
   - Option B: one nested member, `start: { vertex?, index?, instance?, baseVertex? }`. Reason: one new word. Risk: it is not WebGPU's spelling, `baseVertex` does not fit under "start", and a reader must learn a second vocabulary. Undoable: yes.
   - Option C: reuse `offset` for the first index or the first vertex. Not offered: 0185 uses `offset` for the element of the record (0185, Decision 1A, review finding A7), and two meanings for one word are the ambiguity that A7 recorded.
2. **First instance on WebGL2: in this change or in a later one.**
   - **Recommendation: Option A.** The compiler's uniform is in this change, implemented as its own step (plan step D2). Reason: OD-11 says a missing WebGL2 feature is TypeShade's work, and the downstream experiment that needs the offsets uses the first instance (M1). Without it, `firstInstance` works on WebGPU and the CPU tier and not on WebGL2. Risk: the emitted GLSL of every vertex shader that reads `instance_index` changes, with a uniform and an add. The goldens, `emittedGlsl` and the compile gate change. The cost is a uniform set in each draw. Undoable: yes until release (OD-6).
   - Option B: the first slice refuses `firstInstance` other than 0 on WebGL2 with "not supported yet on the WebGL2 tier (Rule 11.11)" and records the uniform as open work under #633. Reason: no change of the emit in this change. Risk: the downstream host cannot move to WebGL2 and the tier keeps a gap that OD-15 says must close before the first release. Undoable: yes.

No question remains for the base vertex: OD-15 gives the order (the extension, then the attribute shift) and Open item 1 gives the measurement that comes first.

## Interactions

- **Proposal 0185 (accepted).** Its `DirectGeometry` has `indirect?: never` and `offset?: never`. This proposal adds the four members to the direct form. 0185's `IndirectGeometry` gets four more `never` members (`firstVertex?`, `firstIndex?`, `baseVertex?`, `firstInstance?: never`), because an indirect draw takes these values from its record. The text of the refusal for "indirect with `count` or `instances`" extends to "indirect with `firstVertex`, ...". If this proposal merges first (Decision 4A), `Geometry` is the interface above and 0185's implementation changes it to the union. If 0185's implementation merges first, this proposal's implementation adds the members to `DirectGeometry` and the `never` members to `IndirectGeometry`. Either order works.
- **0185's first instance and base vertex in a record.** Those two are open work under #633 (0185, "Limits on first instance" and "Limits on base vertex"). The lowerings of this proposal are the ones that 0185 needs: the uniform for the first instance, and the extension or the attribute shift for the base vertex. The runtime reads the record on the host on WebGL2 and the CPU tier (0185, "The behaviour on each tier"), so it can pass the values to the same RHI parameters. This proposal does not lift 0185's refusals. A later change does.
- **Change 0053 and change 0138.** `vertices` and `indices` stay as they are.
- **Change 0174.** The draw is recorded in a frame's pass. The WebGL2 closure `run` reads the offsets that `draw()` copied when it recorded (F2). The offsets are plain numbers and need no flush.

## What it touches

- Rule 11.11: its sentence on draws gains the four members and their refusals. Rule 11.14 and the coverage table: the rows of `GPURenderCommandsMixin.draw()`, `drawIndexed()`, the WebGL2 draw-calls row and the row of `WEBGL_draw_instanced_base_vertex_base_instance` change status and name their tests (Rule 11.18). Their sources are in `src/core/coverage/webgpu-objects/command-mixins.ts` and `src/core/coverage/webgl2-host/vertex-input-buffers-and-draws.ts` (F10). `docs/capability-coverage.md` is regenerated with `bun run bake:capability-coverage`. The `WEBGL_multi_draw` rows stay `gap`. No rule is added or reversed.
- Exports: `Geometry` gains four members. `src/__api__/surface.md` is re-baked.
- Surface §69: the text on a geometry and the example.
- The GLSL backend: `entry-builtins.ts` and the comment of `sot.ts:202` (Question 2, Option A). The GLSL goldens and `emittedGlsl` are re-baked.
- No diagnostic code, no author name, no example file.

### The plan: steps, each one pull request (Proposal)

Responsibilities and dates are not assigned.

1. **D0. The file-size moves.** `src/runtime/program.ts` and `src/rhi/webgpu.ts` are in the baseline (F9). The new draw checks go into a new file, for example `src/runtime/draw-offsets.ts`. The move of one responsibility out of each file is a commit of its own, and `bun run bake:file-size-baseline` follows (`CLAUDE.md`, File size). The bundle budget rule governs a rise (OD-18).
2. **D1. The measurements** (open items 1 and 2), on a device. They give the facts that the base-vertex step needs (Rule 13.3).
3. **D2. The first instance.** The compiler's uniform, the RHI parameter and the runtime's per-draw set, on WebGL2. Question 2.
4. **D3. The members and the three tiers.** `Geometry`, the refusals, the RHI parameters on all three RHI, the WebGPU and CPU draws, the WebGL2 first vertex and first index with the flat-input path. The members `firstInstance` reaches WebGL2 through D2.
5. **D4. The base vertex on WebGL2.** The extension path and the attribute shift.
6. **D5. The texts.** Surface §69, Rule 11.11, the coverage rows and the regenerated table, and a journey in Chromium.

### Tests, both halves (Proposal)

The members are host members, so they have no editor half. The compiler half of the first instance is the emit: `compile()`'s GLSL for `instance_index`.

- A type test: each member compiles with a number, and a non-number does not.
- On each tier, the pixels of a draw with `firstVertex`, with `firstIndex` and with `baseVertex` equal the pixels of a direct draw of the same slice that the host cut out by hand. A draw with `firstInstance` equals the draw whose shader reads `instance_index + n` with `firstInstance` 0.
- A vertex entry that reads `vertex_index` and `instance_index` and pulls its data from a storage buffer (M1's shape), on each tier, with each offset not 0.
- Each refusal of the table, with its valid neighbour.
- A fake-context test on WebGL2: the exact arguments of `drawArraysInstanced`, `drawElementsInstanced` and the extension call, and the pointer offsets of the attribute shift. A context with the extension and a context without it.
- A flat-input draw on WebGL2 with each offset, with and without `WEBGL_provoking_vertex` (F5).
- A recording-device test on the WebGPU RHI: the exact `draw` and `drawIndexed` arguments.
- The emit of `instance_index` as a `u32` and as an `i32`: the uniform and the add (D2). A golden of the GLSL.
- `RenderPipeline.draw` with and without `host.encoder`.
- A base vertex of -1 with the smallest index 0 is refused on WebGL2 without the extension, and its result on WebGPU is recorded (Rule 13.3).
- The RHI conformance cases that follow `indexed-instanced-quad.ts` (`src/rhi/rhi-conformance/cases/`).

### Draft impact estimate

Known: the files and the three tiers above. Unknown: the size in the bundle and the size of the GLSL goldens' diff. This proposal did not read the budgets and did not build a prototype, so it gives no number. The refusal texts go to the eager entry, so the ceiling rule applies (OD-18). Step D0 moves code and can change a gzip size. Duration and cost are not estimated.

### Open items

1. What `vertex_index` reads in an indexed draw with a base vertex on WebGPU: the index value, or the index value plus the base vertex (S5). Measured on a device in D1, then recorded (Rule 13.3). If it includes the base vertex, D4 also adds the base vertex to the read of `vertex_index` on WebGL2 (the same uniform as D2) and on the CPU tier.
2. What `gl_VertexID` reads under `WEBGL_draw_instanced_base_vertex_base_instance` for an indexed draw with a base vertex, and whether the extension gives the base instance to `gl_InstanceID`. The drafter did not re-read the text (S4). Measured on a WebGL2 driver in D1.
3. The check of a vertex buffer against a base vertex: it needs the largest index that the index buffer holds. The host knows it only after a scan. The proposal does not say that the runtime scans. It checks `firstIndex + count` against the index buffer, and `firstVertex + count` against the vertex buffer for a draw without indices. A slice past the vertex buffer in an indexed draw is the device's behaviour (0185, F10).
4. S1 to S5 against the specification text.
5. The bundle size. No prototype exists.
6. A downstream measurement that shows a limit that the offsets remove is not in this repository. The need rests on the coverage gap and on M1 (0185).

### Independent review record

Not yet done. Two independent reviews will run before the owner decides: a Claude Opus sub-agent and a Claude Sonnet sub-agent, neither of which wrote this text. The findings and the dispositions are recorded here.

### Approval and plan record

This record does not yet apply. Acceptance will require the actual decision of the owner on Questions 1 and 2, the pull request evidence, the approved revision and scope, finalized impact declarations, agreed steps and the validation evidence below. No approver, date or schedule is invented here.

Validation required at acceptance of the implementation: the tests in "Tests, both halves", the gates of `AGENTS.md#tests` that the change reaches, `bun run docs:impact`, `bun run docs:refs`, the golden and API-surface bakes, the compile gate and the bundle boundary check.

### Configuration and validation record

This record does not yet apply. Nothing is implemented. Delivery will require the accepted revision, the implementing commits and pull requests, the delivered configuration and the observed results.

## What it owes downstream

- `typeshade.github.io`: the API reference page of `Geometry` and the pages that quote surface §69. Not searched.
- `vscode-typeshade`: the skill's `references/host.md` gains a bullet on the draw offsets. Not searched.
- Hosts that are not in `DOWNSTREAM_REPOS` (the scratch tracks, `radiance`): a pooled-buffer host can draw a slice with `Geometry` and need not call the native pass. Nothing breaks, because a `Geometry` that omits the four members does not change.
