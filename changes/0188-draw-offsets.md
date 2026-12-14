---
id: '0188'
title: A host starts a direct draw of a `Geometry` at a first vertex, a first index, a base vertex and a first instance, on all three tiers of `Device`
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
    what: The skill's references/host.md gains a bullet on the draw offsets of a `Geometry`. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0188`, `status: draft`. The front matter is the identity and lifecycle authority. At the baseline, the highest number on `main` is `0186`. Open pull requests hold `0184` (#2244) and `0187` (#2239). No open pull request holds `0188`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Date and attribution          | Written 2026-12-14 (Asia/Seoul) by a Claude Code session that the orchestrating session started. It is the draw-offset half of issue #633, which Decision 4A of proposal 0185 puts first. This row is attribution, not approval.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Applicability / Effectivity   | `src/runtime/program.ts` (`Geometry` and the WebGPU and CPU draw), `src/runtime/gl-draw/render-pipeline.ts` (the WebGL2 draw), `src/rhi/rhi.ts` (`RhiRenderPass`), `src/rhi/webgl2/render-pass.ts`, `src/rhi/webgl2.ts` (`firstVertexLast`, the link of a program), `src/rhi/webgl2/first-vertex-last.ts`, `src/rhi/cpu/render-pass.ts`, `src/rhi/cpu/execute.ts`, `src/core/backends/glsl/entry-builtins.ts` and `src/core/backends/glsl/entry.ts` (the GLSL read of `instance_index`), the test doubles `src/runtime/testing/fake-device.ts` and `src/rhi/recording-rhi.ts`, surface §69, Rule 11.11, the coverage rows of group 2 (#633). Targets: the WebGPU, WebGL2 and CPU tiers of `Device`. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `5aae6500f923ae26f6404b77cbdb4ea334c6950c` (merge of #2242). Every "Fact" was read at that commit on 2026-12-14.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Review and revision authority | No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. Two independent reviews ran on 2026-12-14 (see the independent review record below). Pull request #2247 holds this draft.                                                                                                                                                                                                                                                                                                                                                                                                                        |

Labels. **Fact** is read in the tree at the baseline. **Specification** is the WebGPU, WebGL or GLSL ES 3.00 text, as issue #633 and proposal 0185 record it, or as the drafter or a reviewer recalls it. Nobody re-read the text for this proposal. Plan step D1 re-reads it before any step that depends on it. **Specification (D1)** is text that D1 re-read on 2026-12-14, with its URL. **Measured (D1)** is a result that D1 observed on 2026-12-14 (below). **Inference** is the drafter's reading. **Proposal** is not implemented. Nothing was run and nothing was measured for this proposal.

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

What every tier must give to the shader (Proposal, from S1 to S5 below):

| Value the vertex entry reads | Direct draw, no `indices`                 | Indexed draw                                         |
| ---------------------------- | ----------------------------------------- | ---------------------------------------------------- |
| `vertex_index`               | `firstVertex + k` for the k-th vertex     | The index value plus `baseVertex` (S5). Open item 1. |
| `@location` attributes       | Read at `firstVertex + k`                 | Read at the index value plus `baseVertex`            |
| `instance_index`             | `firstInstance + j` for the j-th instance | `firstInstance + j`                                  |

The names. `firstVertex`, `firstIndex`, `baseVertex` and `firstInstance` are the parameter names of `GPURenderCommandsMixin.draw()` and `drawIndexed()` and the names that issue #633 uses. `offset` and `indirect` are 0185's, and this proposal uses neither. Question 1 asks the owner to choose the spelling (OD-14).

### The refusals (Proposal)

Each refusal in this table is a `TypeError` thrown by `draw()` before it records anything. The refusals that need run-time data come later, in "The behaviour on each tier", with their time, in the form of Rule 11.11's refusal sentence and the precedent of change 0075. OD-13 holds: a form with no meaning is refused with its reason, and none is dropped with no word.

| Case                                                                                                              | Text                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| An offset is not a whole number, or `firstVertex`, `firstIndex` or `firstInstance` is below 0 or above 4294967295 | `geometry.${key} takes a whole number of 0 or more (a u32). Got ${describe(value)}.`                         |
| `baseVertex` is not a whole number of an `i32`                                                                    | `geometry.baseVertex takes a whole number from -2147483648 to 2147483647. Got ${describe(value)}.`           |
| `firstVertex` with `indices`                                                                                      | `geometry.firstVertex starts a draw without indices. An indexed draw starts with firstIndex and baseVertex.` |
| `firstIndex` or `baseVertex` without `indices`                                                                    | `geometry.${key} belongs to an indexed draw. This geometry gives no indices; use firstVertex.`               |
| The slice passes the end of a buffer whose length the host knows                                                  | `geometry.${key} ${n} and count ${count} pass the ${buffer}, which has ${length} ${what}.`                   |

A buffer whose length the host knows is a typed array, a `Buffer` and a `{ buffer, format }` whose `buffer` is such a value. For a host `GPUBuffer` or `WebGLBuffer` the runtime does not know the length, so it checks nothing (Rule 11.17). The check of `vertices` for an indexed draw would need the largest index, which the runtime does not scan (open item 3), so it checks only a draw without indices (`firstVertex + count`) and the index buffer (`firstIndex + count`). The text of 0185 (F10) says that the CPU RHI throws for an indexed draw past the index buffer. What WebGPU does for a direct draw past a bound buffer is Specification that nobody re-read: the recollection of a reviewer is a validation error. Open item 4 holds it. A host `WebGLBuffer` slice past its end is a GL error with no throw, and a host `GPUBuffer` is not checked (Rule 11.17). WebGL2 takes `first` as a `GLint`, so a `firstVertex` above 2147483647 is refused on WebGL2 when the pass runs: `not supported yet on the WebGL2 tier (Rule 11.11): firstVertex ${n} passes 2147483647.`

## Facts at the baseline

### The host side (read from code)

- F1. `Geometry` has `count`, `instances`, `vertices` and `indices` (`src/runtime/program.ts:340-366`). It has no first vertex, first index, base vertex or first instance. Issue #633 tracks them.
- F2. The WebGPU and CPU draw of a render pipeline ends in `pass.draw(geometry.count, instances)` (`src/runtime/program.ts:1945`) or `pass.drawIndexed(geometry.count, instances)` (`:1959`), where `instances` is `geometry.instances ?? 1` (`:1942`). The only check of the geometry is that `count` is a whole number of 0 or more (`:1903-1905`). The WebGL2 draw copies `geometry.count` and `geometry.instances` into two constants when `draw()` records (`src/runtime/gl-draw/render-pipeline.ts:194-195`) and calls `p.draw(count, instances)` or `p.drawIndexed(count, instances)` when the closure `run` executes (`:213-214`). The escape hatch `RenderPipeline.draw(pass, bindings, geometry, host?)` takes the same `Geometry` (`src/__api__/surface.md:1701`).
- F3. `RhiRenderPass` has `draw(vertexCount, instanceCount?)` and `drawIndexed(indexCount, instanceCount?)` (`src/rhi/rhi.ts:246-247`). It has no offset parameter. The WebGPU RHI hands the host's native render pass encoder through (`src/rhi/webgpu.ts:172-184`, `handle(this.native.beginRenderPass(...))`), so a native call with more arguments reaches the device once the interface type allows it (Inference).
- F4. The WebGL2 backend issues `gl.drawArraysInstanced(mode, 0, count, instances)` and `gl.drawElementsInstanced(mode, count, index.type, 0, instances)` (`src/rhi/webgl2/render-pass.ts:190-191`). The first vertex and the index byte offset are always 0. The attribute pointers are set in the same function with the offset `a.offset` of the attribute (`:155-175`).
- F5. On WebGL2 without `WEBGL_provoking_vertex`, a pipeline with a flat input draws through an index buffer that the backend builds from the count: `this.device.firstVertexLast(strip, count, index)` (`src/rhi/webgl2/render-pass.ts:187`). The function is at `src/rhi/webgl2.ts:140-187`, and the index builder it calls is `src/rhi/webgl2/first-vertex-last.ts`. A non-indexed draw builds the indices 0 to count (`:150-160`). An indexed draw has two paths. A buffer that lives only on the GPU is read back into one shared buffer on every draw, with no cache (`:165-174`). A buffer with a host copy caches the result under the key `strip wide count` (`:175-186`). The path applies to `TRIANGLES` and `TRIANGLE_STRIP` only (`render-pass.ts:186`). Neither path has a first vertex or a first index. `render-pass.ts:187-189` is a third draw call site, and it draws the built buffer with `drawElementsInstanced`.
- F6. The CPU RHI records `draw` and `drawIndexed` as commands that run later (`src/rhi/cpu/render-pass.ts:34-54`). Its `draw` helper loops `inst` from 0 to `instances` and calls `runVertex(index, inst)` (`src/rhi/cpu/execute.ts:226-231`). `runVertex` hands `index` to `vertex_index` and `inst` to `instance_index` (`:147-150`). It reads an attribute at `index` (`:157`). The indexed path reads each index from the index buffer at element `k` (`src/rhi/cpu/render-pass.ts:48-53`).
- F7. The GLSL backend reads `instance_index` as `gl_InstanceID` (`src/core/backends/glsl/entry-builtins.ts:9`) and wraps it in a cast only for a scalar that is not `i32`: `uint(gl_InstanceID)` for a `u32`, the bare `gl_InstanceID` for an `i32` (`:47-55`, `INT_INPUT_BUILTINS`). `builtinInRead` is a string function. Three sites call it: `src/core/backends/glsl/entry.ts:41`, `:56` and `:298`. `src/core/sot.ts:202` states the same mapping. `vertex_index` is read as `gl_VertexID` the same way. The manifest carries the GLSL text of each draw (`gl.vertices`, `gl.draws`), and the runtime never builds GLSL (Rule 11.11, `docs/language-design.md:1601`).
- F8. The WebGL2 RHI sets a uniform by name at link time: `gl.uniform1i(gl.getUniformLocation(program, entry.name ?? ''), unit)` for each sampled binding (`src/rhi/webgl2.ts:414`). The render pass sets no uniform per draw (a search of `src/rhi/webgl2/render-pass.ts` finds none). The GLSL backend declares a sampler uniform for each storage binding that it emulates (`src/core/backends/glsl/storage-emulation.ts:110`).
- F9. `src/rhi/webgpu.ts` (495 lines), `src/rhi/webgl2.ts` (502 lines) and `src/runtime/program.ts` (2019 lines) are in `scripts/file-size-baseline.json` (lines 49, 50 and 52) and may not grow (`CLAUDE.md`, File size). `src/rhi/webgl2.ts` has no room, and this change edits it. `src/rhi/webgpu.ts` needs no edit, because F3 says the native pass is handed through. `src/rhi/rhi.ts` (344 lines), `src/rhi/webgl2/render-pass.ts` (287 lines), `src/runtime/gl-draw/render-pipeline.ts` (255 lines), `src/rhi/cpu/execute.ts` (242 lines), `src/core/backends/glsl/entry-builtins.ts` (82 lines) and `src/core/backends/glsl/entry.ts` (361 lines) have room.
- F10. The coverage rows of `GPURenderCommandsMixin.draw()` and `drawIndexed()` say `typed`, "gap inside: group 2 (#633)" for each missing offset (`docs/capability-coverage.md:76-77`). The WebGL2 draw-calls row says the same (`:926`). The row of `WEBGL_draw_instanced_base_vertex_base_instance` is `gap (group 2, #633)` on both targets (`:980`). The rows come from `src/core/coverage/webgpu-objects/command-mixins.ts` and `src/core/coverage/webgl2-host/vertex-input-buffers-and-draws.ts`.

### WebGPU and WebGL2 (Specification, not re-read)

- S1. `GPURenderCommandsMixin.draw(vertexCount, instanceCount, firstVertex, firstInstance)` and `drawIndexed(indexCount, instanceCount, firstIndex, baseVertex, firstInstance)` take the offsets as direct arguments. A direct draw needs no device feature for a first instance. The feature `indirect-first-instance` concerns an indirect record only (0185, S2).
- S2. In WGSL, `vertex_index` for a draw without indices starts at `firstVertex` and grows by one for each vertex. `instance_index` starts at `firstInstance` and grows by one for each instance (0185, S4, for the instance side).
- S3. In GLSL ES 3.00, `gl_VertexID` for `drawArraysInstanced(mode, first, count, n)` starts at `first`. For `drawElementsInstanced` it is the index value that the index buffer holds. `gl_InstanceID` starts at 0 and does not include a first instance (0185, S4).
- S4. WebGL2 core has no base vertex and no first instance. `drawElementsInstanced` takes the first index as a byte offset (`firstIndex` × the index width). The extension `WEBGL_draw_instanced_base_vertex_base_instance` adds `drawArraysInstancedBaseInstanceWEBGL` and `drawElementsInstancedBaseVertexBaseInstanceWEBGL`. In GL, the base instance steps an instance-divisor attribute, and `gl_InstanceID` does not include it. A reviewer recalls shader built-ins `gl_BaseVertex` and `gl_BaseInstance` through the extension `ANGLE_base_vertex_base_instance_shader_builtin`. If a context has them, the uniform below is not needed there. The repository's fixture marks `WEBGL_draw_instanced_base_vertex_base_instance` as `"status": "draft"` (`src/core/spec-conformance/fixtures/webgl-extensions.json:638-639`), so a shipping browser may not expose it. Open item 2.
- S5. A reviewer recalls that the WGSL text says: for an indexed draw, `vertex_index` is the index buffer entry plus the `baseVertex` argument. This matches Vulkan's `gl_VertexIndex`. Under this reading, `vertex_index` includes the base vertex, and `gl_VertexID` of GL under a base vertex includes it too. The drafter first thought the opposite. Nobody re-read the text, so D1 reads it. The design below follows the recalled text. If D1 finds the opposite, this proposal is amended before D4.

### D1 readings and measurements (2026-12-14)

Plan step D1 re-read the texts of S1 to S5 on 2026-12-14. It measured what a browser could show. It changes no design text. Each result below is a **Specification (D1)** or **Measured (D1)** statement. The sentences in quotation marks are copied from the source as the source printed them. S1 to S5 above stay as the drafter wrote them. This subsection settles open items 1, 2, 4 and 5.

Measurement configuration. Chromium 158.0.8127.88 from the container's Playwright, ANGLE on SwiftShader (Vulkan 1.3, "SwiftShader Device (Subzero)"), 2026-12-14. WebGL2 results come from `WebGL2RenderingContext`. WebGPU results come from `navigator.gpu` with the flags `--enable-unsafe-webgpu --enable-features=Vulkan --use-webgpu-adapter=swiftshader`, on a page at `http://localhost`. The adapter reported vendor `google` and architecture `swiftshader`. The probes are scratch scripts and are not committed. Each probe draws points. The vertex shader writes `vertex_id`, `instance_id` and an attribute value `a[i] = i` into a float texture. A readback lists each invocation.

- R1 (S1, S2). Specification (D1), https://www.w3.org/TR/webgpu/ §17.2.1: `draw(vertexCount, instanceCount, firstVertex, firstInstance)` has `firstVertex` "Offset into the vertex buffers, in vertices, to begin drawing from." and `firstInstance` "First instance to draw." Its Queue timeline step reads "Draw instanceCount instances, starting with instance firstInstance, of primitives consisting of vertexCount vertices, starting with vertex firstVertex". The steps of `draw` and `drawIndexed` name no device feature. The feature "indirect-first-instance" appears only with the indirect parameters: "The value corresponding to firstInstance must be 0, unless the "indirect-first-instance" feature is enabled." So S1 holds.
- R2 (S2). Specification (D1), https://www.w3.org/TR/WGSL/ §13.3.1.1.14: "For a non-indexed draw, the first vertex has an index equal to the firstVertex argument of the draw, whether provided directly or indirectly. The index is incremented by one for each additional vertex in the draw instance." §13.3.1.1.6: "The first instance has an index equal to the firstInstance argument of the draw, whether provided directly or indirectly. The index is incremented by one for each additional instance in the draw." So S2 holds. Measured (D1), WebGPU: `draw(3, 2, 5, 7)` gave `vertex_index` 5, 6, 7 and `instance_index` 7, 8, and read the attribute at 5, 6, 7.
- R3 (S5, open item 1). Specification (D1), https://www.w3.org/TR/WGSL/ §13.3.1.1.14: "For an indexed draw, the index is equal to the index buffer entry for the vertex, plus the baseVertex argument of the draw, whether provided directly or indirectly." https://www.w3.org/TR/webgpu/ §17.2.1: `baseVertex` is "Added to each index value before indexing into the vertex buffers." Measured (D1), WebGPU: `drawIndexed(3, 2, 3, 100, 7)` over the indices 10, 11, 12 gave `vertex_index` 110, 111, 112, the attribute read at 110, 111, 112 and `instance_index` 7, 8. `drawIndexed(3, 2, 3, -5, 0)` gave 5, 6, 7. So `vertex_index` includes `baseVertex`, and S5 holds. Open item 1 is settled: the design needs no amendment.
- R4 (open item 4). Specification (D1), https://www.w3.org/TR/webgpu/ §17.2.1, steps of `draw`: "All of the requirements in the following steps must be met. If any are unmet, invalidate this and return." For each vertex buffer with `stepMode` "vertex" the strideCount is `firstVertex + vertexCount`, and "(strideCount − 1) × stride + lastStride must be ≤ bufferSize". For "instance" it is `firstInstance + instanceCount`. The steps of `drawIndexed` require "firstIndex + indexCount ≤ this.[[index_buffer_size]] ÷ this.[[index_format]]'s byte size". Their check of `stepMode` "vertex" buffers does not depend on the index values, and the Note says: "WebGPU applications should never use index data with indices out of bounds of any bound vertex buffer that has GPUVertexStepMode "vertex". WebGPU implementations have different ways of handling this, and therefore a range of behaviors is allowed. Either the whole draw call is discarded, or the access to those attributes out of bounds is described by WGSL's invalid memory reference." So a direct draw past a bound vertex buffer is a validation error, and an indexed draw past the index buffer is a validation error. An index value past a vertex buffer is not. Measured (D1), WebGPU: `draw(3, 1, 254, 0)` over a 1024-byte buffer of 4-byte vertices gave the validation error "Vertex range (first: 254, count: 3) requires a larger buffer (1028) than the bound buffer size (1024) of the vertex buffer at slot 0 with stride 4." `drawIndexed(3, 1, 8, 0, 0)` over a 20-byte `uint16` buffer gave "Index range (first: 8, count: 3, format: IndexFormat::Uint16) does not fit in index buffer size (20)." `drawIndexed(3, 1, 3, 250, 0)` over a 256-vertex buffer (rebased indices 260 to 262) raised no validation error and drew no point. Open item 4 is settled. The reviewer's recollection holds for a direct draw and for the index buffer. The text of 0185 (F10) that says "robust access" does not hold for these two cases; see the deviation record.
- R5 (S3, open item 2). Specification (D1), https://registry.khronos.org/OpenGL-Refpages/ (es3.0 `gl_VertexID`, read through https://github.com/KhronosGroup/OpenGL-Refpages, file `es3.0/gl_VertexID.xml`): "gl_VertexID is a vertex language input variable that holds an integer index for the vertex. The index is implicitly generated by glDrawArrays and other commands that do not reference the content of the GL_ELEMENT_ARRAY_BUFFER, or explicitly generated from the content of the GL_ELEMENT_ARRAY_BUFFER by commands such as glDrawElements." `glDrawArrays`: "uses count sequential elements from each enabled array to construct a sequence of geometric primitives, beginning with element first." `gl_InstanceID`: "holds the integer instance number of the current primitive in an instanced draw command such as glDrawArraysInstanced." The sentence that `gl_VertexID` starts at `first` is not in these pages. D1 did not read the ES 3.0 specification PDF or the GLSL ES 3.00 PDF: `registry.khronos.org` returned HTTP 403 to the container. Measured (D1), WebGL2: `drawArraysInstanced(POINTS, 5, 3, 2)` gave `gl_VertexID` 5, 6, 7 and `gl_InstanceID` 0, 1, and the attribute read at 5, 6, 7. `drawElementsInstanced(POINTS, 3, UNSIGNED_SHORT, 6, 2)` over the indices 10, 11, 12 gave `gl_VertexID` 10, 11, 12 (the index value). S3 holds as measured on one driver.
- R6 (S4, open item 2). Specification (D1), https://raw.githubusercontent.com/KhronosGroup/WebGL/main/extensions/WEBGL_draw_instanced_base_vertex_base_instance/extension.xml (the source of https://registry.khronos.org/webgl/extensions/WEBGL_draw_instanced_base_vertex_base_instance/): "The vertex shader extension GL_ANGLE_base_vertex_base_instance is not added. The vertex shader builtins gl_BaseVertex and gl_BaseInstance are not added." And: "drawElementsInstancedBaseVertexBaseInstanceWEBGL is equivalent to drawElementsInstanced except that the value of the base vertex passed into driver is baseVertex instead of zero, and that the first element within those instanced vertex attributes is specified in baseInstance." The extension is a draft: its history reads "2019/09/25 Move to draft." and "2021/05/26 Removed GLSL extension and builtins." Its sample code sets `baseVertex` and `baseInstance` through uniforms, so a shader that needs them gets them by uniform. The ANGLE text https://raw.githubusercontent.com/google/angle/main/extensions/ANGLE_base_vertex_base_instance_shader_builtin.txt (Status "Incomplete") says for `gl_BaseVertex`: "This value is also added to the <gl_VertexID>." and for `gl_BaseInstance`: "Note that this value is not added to the <gl_InstanceID>". That extension is an ES extension of ANGLE and is not a WebGL extension. Measured (D1), WebGL2: the extension object exists only with the Chromium flag `--enable-webgl-draft-extensions` (`getExtension` returned null without it). The vertex shader `gl_BaseVertex` and `gl_BaseInstance` did not compile with or without `#extension GL_ANGLE_base_vertex_base_instance_shader_builtin : require`: "'GL_ANGLE_base_vertex_base_instance_shader_builtin' : extension is not supported" and "'gl_BaseVertex' : undeclared identifier". `drawElementsInstancedBaseVertexBaseInstanceWEBGL(POINTS, 3, UNSIGNED_SHORT, 6, 2, 100, 7)` over the indices 10, 11, 12 gave `gl_VertexID` 110, 111, 112, the attribute read at 110, 111, 112, and `gl_InstanceID` 0, 1 (the base instance 7 is not in it). With `baseVertex` 5 it gave 15, 16, 17. `drawArraysInstancedBaseInstanceWEBGL(POINTS, 5, 3, 2, 7)` gave `gl_VertexID` 5, 6, 7 and `gl_InstanceID` 0, 1. So under the WebGL extension `gl_VertexID` includes the base vertex, as S5 expects, and `gl_InstanceID` excludes the base instance, as S4 says. A context has no `gl_BaseVertex` and no `gl_BaseInstance`. Open item 2 is settled. Point 5 of "First instance on WebGL2" has no case: the uniform is the only route to the first instance.
- R7 (S4). Measured (D1), WebGL2: `drawElementsInstanced` takes the first index as a byte offset (6 bytes selected the indices 10, 11, 12 of a `uint16` buffer). Not measured: the extension's behaviour on a driver other than SwiftShader, and WebGPU on a hardware adapter. The WebGL2 core claim "no base vertex and no first instance" rests on the absence of such arguments in the core `WebGL2RenderingContext` calls that the probes used. D1 did not read the WebGL 2.0 specification text for it.
- R8 (open item 5). S1 to S5 against the text: S1 holds (R1). S2 holds (R2). S3 holds as measured, with its first sentence read only in the reference page (R5). S4 holds, and its recalled built-ins do not exist in WebGL (R6). S5 holds (R3).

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
- OD-15. A capability that a WebGL2 extension gives uses the extension when the context has it, and an emulation that gives the same result when it does not. For the base vertex, the order is the extension, then the rebased index buffer that proposal 0185 names (0185, "Limits on base vertex"). For the first instance, the extension does not give `instance_index` its value (S4), so the emulation is the compiler's uniform. A form stays "not supported yet" only where neither gives the same result.
- OD-9. The emitted code does not have to look like the source. The GLSL read of `instance_index` gains a term (F7). This is the compiler's work.
- OD-3. The host states the first element of its slice. The compiler and the runtime state the uniform, the byte offset and the rebased indices.
- OD-13. A form with no meaning is refused with its reason: the refusals table.
- OD-14. The four names are new names that an author of a host reads. They stay with the owner (Question 1). The refusal texts are the agent's (OD-14, change 3). The order of the work is the agent's too: the first instance is part of this change, because OD-11 and OD-15 require its fallback.
- Cost of OD-15, recorded: the extension is marked draft in the fixture, so a CI browser cannot reach the "extension first" path. A fake-context test is the only check of that path. This is a cost of the entry and not a reason to change the design.
- OD-6. Nothing is released. A change of a name costs no downstream pin.
- Decision 4A of proposal 0185 (2026-12-14): the draw offsets come first or in the same milestone.

## Why the compiler cannot do it

The members are members of `typeshade/runtime`'s `Geometry`. The language does not change, so there is no editor half and no author-facing name in `src/__api__/author-names.md` (`names: []`). The offsets are run-time data of a host's draw. The compiler sees the module and not the host's frame, so it cannot choose where a draw starts. The compiler cannot supply these values for the author's draw.

The compiler does one part of the work on WebGL2, because the first instance changes what `instance_index` means in the emitted GLSL (below). This part is the compiler's, not the author's (OD-3).

## The behaviour on each tier (Proposal)

| Tier   | The four offsets                                                                                                                                                                                                                                                                                                                                                                                |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WebGPU | `pass.draw(count, instances, firstVertex, firstInstance)` or `pass.drawIndexed(count, instances, firstIndex, baseVertex, firstInstance)` on the native pass (S1). `RhiRenderPass.draw` and `drawIndexed` gain the same trailing parameters (F3). No device feature is asked for.                                                                                                                |
| WebGL2 | First vertex and first index: core arguments (S3, S4). Base vertex: the extension when the context has it, else a rebased index buffer. First instance: a uniform that the compiler emits and the runtime sets. Each is below.                                                                                                                                                                  |
| CPU    | `runVertex` takes two numbers where it takes one today: the fetched index for the attribute read, and the value of `vertex_index`. A draw without indices gives both as `firstVertex + k`. An indexed draw reads the index at `firstIndex + k` and gives both as the index plus `baseVertex` (S5). `instance_index` is `firstInstance + inst`. The bounds check uses `firstIndex + indexCount`. |

### First instance on WebGL2: what the compiler and the runtime must do

Fact. The emitted GLSL reads `instance_index` as `uint(gl_InstanceID)` for a `u32` and as `gl_InstanceID` for an `i32` (F7). `gl_InstanceID` starts at 0 in every draw (S3, S4).

Inference. WGSL's `instance_index` includes the first instance (S2). A program that uses `instance_index` as a key into a storage buffer (the downstream experiment M1 does) reads the wrong element on WebGL2 once `firstInstance` is not 0. The extension's base instance does not enter `gl_InstanceID` (S4), and TypeShade has no per-instance attribute (step mode is out of scope), so the draw call of the extension does not repair this.

Fact. Only a vertex entry reads `instance_index`. The built-in check refuses it elsewhere (`src/compiler/ts/builtin-check.ts:291`).

Proposal (OD-11, OD-9):

1. The GLSL backend declares one `uniform highp uint` in each vertex shader that reads `instance_index`. The declaration is made at the module emit in `entry.ts`, because `builtinInRead` is a string function (F7). One constant in `src/core` names the uniform. The name has a reserved prefix that an author's name cannot take. Precedents: the dispatch uniform of `src/compute/runner/webgl2.ts:102` and the `_phx_*` names of `src/runtime/gl-compute/draw-pass.ts:19-41` (read by the Opus reviewer; not re-read by the drafter).
2. The read of `instance_index` becomes `(uint(gl_InstanceID) + u)` for a `u32` and `(gl_InstanceID + int(u))` for an `i32`. GLSL ES 3.00 has no implicit conversion between `int` and `uint`, so each form needs its own cast. A test compiles both through the compile gate.
3. The runtime looks up the uniform location when it links the pipeline. `RhiRenderPass` sets it before each draw: `firstInstance`, or 0 when the geometry gives none.
4. A draw whose vertex entry reads `instance_index`, and whose program has no such uniform, refuses a `firstInstance` other than 0 when the pass runs: `not supported yet on the WebGL2 tier (Rule 11.11): the program of "${name}" was built without the first-instance uniform.` This covers a manifest from an older compiler and a hand-written RHI program such as `src/rhi/rhi-conformance/cases/indexed-instanced-quad.ts:33`. A program with no read of `instance_index` ignores the value, because it has no use for it.
5. When a context has the built-in `gl_BaseInstance` (S4), the backend may read it in place of the uniform. This is not part of this proposal. D1 decides whether it is.
6. WGSL does not change. The CPU tier does not use GLSL.

Cost. Every GLSL vertex shader that reads `instance_index` gains a uniform and an add, whether or not any host passes a `firstInstance`, because the compiler cannot know the host's draws (Inference). The checks that pin the GLSL change: the GLSL goldens, `emittedGlsl` of `reflect()`, `reflect-sampler-pairs.test.ts`, `manifest.test.ts` and the compile gate's links. Each is re-baked with its `bun run bake:*` command. The WebGL2 draw sets one uniform per draw. The bundle effect is not measured (OD-18).

### First vertex and first index on WebGL2

- Without indices: `gl.drawArraysInstanced(mode, firstVertex, count, instances)` (F4, S3). `gl_VertexID` starts at `firstVertex`, as `vertex_index` does (S2, S3).
- With indices: `gl.drawElementsInstanced(mode, count, index.type, firstIndex × width, instances)`, with `width` 2 for `uint16` and 4 for `uint32` (F4, S4). `gl_VertexID` is the index value.

The flat-input path (F5) has three draw call sites to change, and two read paths:

- Without indices, the built indices run from `firstVertex` to `firstVertex + count - 1`, so `gl_VertexID` and the attribute fetch match the direct path. The shared buffer holds `count` indices and the runtime adds the offset when it reads them, or its key gains `firstVertex`. A test pins the pixels. The proposal does not say which.
- With indices and a host copy, the source indices are read from `firstIndex`, and the cache key gains `firstIndex` and `baseVertex`.
- With indices and a buffer on the GPU only, the read-back starts at `firstIndex × width` and takes `min(count, size / width - firstIndex)` indices. This path has no cache.
- The draw at `render-pass.ts:189` uses the extension call when the base vertex is not 0 and the context has the extension, or draws a buffer whose indices already include `baseVertex`.

A test holds each flat-input case, with and without `WEBGL_provoking_vertex`.

### Base vertex on WebGL2

Proposal (OD-15 order; the fallback is the one that proposal 0185 names):

1. When the context has `WEBGL_draw_instanced_base_vertex_base_instance`, the runtime calls `drawElementsInstancedBaseVertexBaseInstanceWEBGL` with the base vertex and a base instance of 0. Under S5, the extension's `gl_VertexID` includes the base vertex. D1 checks this on a driver (open item 2).
2. When it does not, the runtime draws a rebased index buffer. It builds it on the host from the index values plus `baseVertex`, as it builds the flat-input buffer today (F5). `gl_VertexID` is then the index plus `baseVertex`, and the attribute fetch reads the same vertex. Both equal what WebGPU reads (S5). A `uint16` buffer whose rebased values pass 65535 is widened to `uint32`. The restart value stays unshifted. The runtime refuses a rebased value below 0 when it builds the buffer, when the pass runs: `geometry.baseVertex ${n} gives the index ${i} a value below 0.` A test holds the refusal. What WebGPU does for such an index is open item 1.

The rebase reads the host copy of the index buffer, or reads the GPU buffer back, as the flat-input path does (F5). Its cost on WebGL2 is a read of the index range for each distinct `(firstIndex, count, baseVertex)`. It is not measured.

## Scope: what is in, what is out

| Item                                                                          | In or out                                                                                                                                                     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firstVertex`, `firstIndex`, `baseVertex`, `firstInstance` on `Geometry`      | In.                                                                                                                                                           |
| `RenderPass.draw` and `RenderPipeline.draw` (with and without `host.encoder`) | In. One `Geometry`, one set of checks. The WebGL2 draw has its own count check (`gl-draw/render-pipeline.ts:66-73`), so the new checks reach both draw paths. |
| The compiler's uniform for `instance_index` on WebGL2                         | In (plan step D2).                                                                                                                                            |
| 8-bit, 16-bit and packed vertex formats                                       | Out. Issue #633, own proposal.                                                                                                                                |
| Per-instance step mode (`stepMode`, `vertexAttribDivisor`)                    | Out. Issue #633, own proposal.                                                                                                                                |
| A second vertex buffer                                                        | Out. Issue #633, own proposal.                                                                                                                                |
| The offsets inside an indirect record                                         | Out. Proposal 0185 owns the record. This proposal gives it the lowerings (Interactions).                                                                      |
| `drawRangeElements`, `WEBGL_multi_draw`                                       | Out. Group 5 (#636) and 0185, Decision 2A.                                                                                                                    |
| A host `GPUBuffer` slice by a byte offset                                     | Out. `RenderPass.raw` is the escape hatch (Rule 11.17).                                                                                                       |

## Questions for the owner

1. **The spelling of the four members (new names, OD-14).**
   - **Recommendation: Option A.** Four flat members of `Geometry`: `firstVertex`, `firstIndex`, `baseVertex`, `firstInstance`. Reason: they are the parameter names of WebGPU's `draw` and `drawIndexed` and the names of issue #633 (drafter's inference: no entry or rule says that a host's vocabulary is WebGPU's). They do not collide with 0185's `indirect` and `offset`. Risk: `Geometry` has four more optional members, and `count` and `instances` are not WebGPU's spellings, so the type mixes two vocabularies. Each new member applies to one of the two forms (the refusals table). Undoable: yes. Nothing is released (OD-6), and a rename is one pull request.
   - Option B: one nested member, `start: { vertex?, index?, instance?, baseVertex? }`. Reason: one new word. Risk: it is not WebGPU's spelling, `baseVertex` does not fit under "start", and a reader learns a second vocabulary. Undoable: yes.
   - **Decision (2026-12-14).** The owner chose Option A: the four flat members `firstVertex`, `firstIndex`, `baseVertex`, `firstInstance`. The owner's words were "네" (yes). The owner gave them in the orchestrating session's conversation, after Options A and B were shown with A recommended. This approves the four names (OD-14). The implementing pull request still shows one example before and after and waits for the owner's "merge", because it adds author-facing host members (`CLAUDE.md`, Merging).
   - Option C: reuse `offset` for the first index or the first vertex. Not offered. 0185 uses `offset` for the element of the record (0185, Decision 1A, review finding A7), and two meanings for one word are the ambiguity that A7 recorded.

The first instance on WebGL2 is not a question. OD-11 and OD-15 require its fallback, so it is part of this change (step D2). The base vertex is not a question either: OD-15 gives the order (the extension, then the emulation) and 0185 names the emulation.

## Interactions

- **Proposal 0185 (accepted).** Its `DirectGeometry` has `indirect?: never` and `offset?: never`. This proposal adds the four members to the direct form. 0185's `IndirectGeometry` gets four more `never` members, because an indirect draw takes these values from its record. The refusal for "indirect with `count` or `instances`" extends to "indirect with `firstVertex`, ...". If this proposal merges first (Decision 4A), `Geometry` is the interface above and 0185's implementation changes it to the union. If 0185's implementation merges first, this implementation adds the members to `DirectGeometry` and the `never` members to `IndirectGeometry`. Inference: either order works, because the two forms are disjoint. A type test in each implementation holds it.
- **0185's rebased index buffer.** 0185 says the OD-15 fallback for a base vertex is "build a rebased index buffer on the host". This proposal adopts it and does not deviate from it.
- **0185's first instance and base vertex in a record.** Those are open work under #633 (0185, "Limits on first instance" and "Limits on base vertex"). The lowerings here are the ones that 0185 needs. 0185 refuses a record's first instance on the CPU tier with the reason of S4, a GLSL fact. The CPU tier has no GLSL, so after this change that refusal has no reason and a later change can lift it. This proposal does not lift 0185's refusals.
- **Change 0053 and change 0138.** `vertices` and `indices` stay as they are.
- **Change 0174.** The draw is recorded in a frame's pass. The WebGL2 closure `run` reads the offsets that `draw()` copied when it recorded (F2). The offsets are plain numbers and need no flush.

## What it removes

It removes the need for a host that pools its buffers to call `RenderPass.raw` or the native pass for a first vertex or a first instance (0185, M1). It closes four coverage gaps of group 2 (F10). It removes no name and no rule.

## What it touches

- Rule 11.11: its sentence on draws gains the four members and their refusals. Rule 11.14 and the coverage table: the rows of `GPURenderCommandsMixin.draw()`, `drawIndexed()`, the WebGL2 draw-calls row and the row of `WEBGL_draw_instanced_base_vertex_base_instance` change status and name their tests (Rule 11.18). Their sources are in `src/core/coverage/webgpu-objects/command-mixins.ts` and `src/core/coverage/webgl2-host/vertex-input-buffers-and-draws.ts` (F10). `docs/capability-coverage.md` is regenerated with `bun run bake:capability-coverage`. If `Geometry` moves to a file of its own (D0), the sources `src/runtime/program.ts#Geometry...` of those rows and the lines of `src/__api__/surface.md` change with it. The `WEBGL_multi_draw` rows stay `gap`. No rule is added or reversed.
- Exports: `Geometry` gains four members. `src/__api__/surface.md` is re-baked.
- Surface §69: the text on a geometry and the example.
- The GLSL backend: `entry-builtins.ts`, `entry.ts` and the comment of `sot.ts:202`. The checks that pin the GLSL are re-baked (First instance, Cost).
- The test doubles that take the RHI parameters: `src/runtime/testing/fake-device.ts:76-77` and `src/rhi/recording-rhi.ts:90-91` drop extra arguments today. The WebGL2 fake-context tests and the conformance runner `src/rhi/rhi-conformance.test.ts` change with them.
- No diagnostic code, no author name, no example file.

### The plan: steps, each one pull request (Proposal)

Responsibilities and dates are not assigned.

1. **D0. The file-size move.** Move one responsibility out of `src/runtime/program.ts`, for example `Geometry` and its checks to `src/runtime/geometry.ts`. Make the move a commit of its own. Run `bun run bake:file-size-baseline`. Do the same for `src/rhi/webgl2.ts`, for example `firstVertexLast` to `src/rhi/webgl2/`. `src/rhi/webgpu.ts` needs no move. The bundle budget rule governs a rise (OD-18).
2. **D1. The reading and the measurements.** Re-read the WebGPU, WGSL and WebGL texts for S1 to S5. Measure on a device what `vertex_index` reads under a base vertex. Measure on a WebGL2 driver what `gl_VertexID` reads under the extension, and whether `gl_BaseInstance` exists (Rule 13.3). The proposal does not say who owns a device. This step needs one.
3. **D2. The RHI parameters.** Add the trailing parameters to `RhiRenderPass.draw` and `drawIndexed`, on all three RHI, the fake device and the recording double. WebGL2 and the CPU RHI accept them and draw with them for the first vertex and the first index.
4. **D3. The first instance.** The compiler's uniform, the per-draw set on WebGL2, the CPU `instance_index`, and the refusal of point 4 of "First instance on WebGL2".
5. **D4. The `Geometry` members.** The members, the refusals, the WebGPU and CPU draws, and the WebGL2 draw with the flat-input path.
6. **D5. The base vertex on WebGL2.** The extension path and the rebased index buffer, and the CPU `baseVertex`. This step comes after D1.
7. **D6. The texts.** Surface §69, Rule 11.11, the coverage rows and the regenerated table, and a journey in Chromium.

### Tests, both halves (Proposal)

The members are host members, so they have no editor half. The compiler half of the first instance is the emit: `compile()`'s GLSL for `instance_index`.

- A type test: each member compiles with a number, and a non-number does not.
- On each tier, the pixels of a draw with `firstVertex`, with `firstIndex` and with `baseVertex` equal the pixels of a direct draw of the same slice that the host cut out by hand. A draw with `firstInstance` equals the draw whose shader reads `instance_index + n` with `firstInstance` 0.
- A vertex entry that reads `vertex_index` and `instance_index` and pulls its data from a storage buffer (M1's shape), on each tier, with each offset not 0.
- Each refusal of the table, with its valid neighbour, and the refusal of a missing uniform.
- A fake-context test on WebGL2: the exact arguments of `drawArraysInstanced`, `drawElementsInstanced` and the extension call, and the rebased buffer. A context with the extension and a context without it. This is the only check of the extension path (cost of OD-15).
- A flat-input draw on WebGL2 with each offset, on the three call sites and both read paths, with and without `WEBGL_provoking_vertex`.
- A recording-device test on the WebGPU RHI, and a test that the fake device and the recording double see all five arguments of `drawIndexed`.
- The emit of `instance_index` as a `u32` and as an `i32`: the uniform and the add, compiled through the compile gate. A golden of the GLSL.
- The CPU tier: a `uint16` index buffer with `baseVertex`, the bounds check with `firstIndex`, and `vertex_index` against the attribute read.
- `RenderPipeline.draw` with and without `host.encoder`.
- A rebased `uint16` buffer that passes 65535, and a rebased value below 0.
- The RHI conformance cases that follow `indexed-instanced-quad.ts` (`src/rhi/rhi-conformance/cases/`).

### Draft impact estimate

Known: the files and the three tiers above. Unknown: the size in the bundle and the size of the diff of the GLSL goldens. This proposal did not read the budgets and did not build a prototype, so it gives no number. The refusal texts go to the eager entry, so the ceiling rule applies (OD-18). Step D0 moves code and can change a gzip size. Duration and cost are not estimated.

### Open items

1. What `vertex_index` reads in an indexed draw with a base vertex (S5). Settled by D1 on 2026-12-14 (R3): the index plus the base vertex, in the text and as measured on WebGPU. The design stands.
2. What `gl_VertexID` reads under the extension for an indexed draw with a base vertex, and whether `gl_BaseInstance` exists in a context (S4). Settled by D1 on 2026-12-14 (R6), on one driver (Chromium 158, SwiftShader): `gl_VertexID` includes the base vertex, and `gl_BaseInstance` does not exist. Not measured on a hardware driver.
3. The check of a vertex buffer against a base vertex needs the largest index. The runtime does not scan for it.
4. What WebGPU does for a direct draw past a bound buffer. Settled by D1 on 2026-12-14 (R4): a validation error, in the text and as measured. An index value past a vertex buffer is a range of behaviours, not a validation error.
5. S1 to S5 against the specification text. Settled by D1 on 2026-12-14 (R8). Two corrections to the recalled text are in the deviation record.
6. The bundle size. No prototype exists.
7. No downstream measurement shows a limit that the offsets remove. The need rests on the coverage gap and on M1 (0185).

### Independent review record

Two independent reviews ran on 2026-12-14 at branch head `2a205eb`, against `origin/main` at `5aae650`. Reviewer A was a Claude Opus sub-agent. Reviewer B was a Claude Sonnet sub-agent. Neither wrote the proposal.

| Finding                                                                                                        | Kind       | Disposition                                                                                                        |
| -------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------ |
| A1 / B1 The attribute shift contradicts 0185's rebased index buffer, and its negative-offset refusal is wrong. | Blocking   | Fixed. "Base vertex on WebGL2" adopts the rebased index buffer. The refusal reads a rebased value below 0.         |
| A2 `vertex_index` under a base vertex is not handled honestly. Recalled text: index plus base vertex.          | Blocking   | Fixed. S5, the semantics table, the CPU row and the base vertex section follow the recalled text. D1 re-reads it.  |
| A3 / B3 The `i32` emit has no cast, so the sum does not compile.                                               | Blocking   | Fixed. Two forms: `uint(gl_InstanceID) + u` and `gl_InstanceID + int(u)`. A test through the compile gate.         |
| A4 The uniform needs state in `entry.ts`, a shared name and a precedent.                                       | Should fix | Fixed. First instance, point 1. `entry.ts` is in Applicability.                                                    |
| A5 A program without the uniform drops `firstInstance` in silence.                                             | Should fix | Fixed. First instance, point 4: a refusal.                                                                         |
| A6 The negative base vertex refusal has the wrong time and the wrong condition.                                | Should fix | Fixed with A1.                                                                                                     |
| A7 / A10 The flat-input path has three call sites and two read paths. F5 is stale.                             | Should fix | Fixed. F5 and "First vertex and first index on WebGL2".                                                            |
| A8 The extension is marked draft, and CI cannot reach it.                                                      | Should fix | Fixed. Recorded as a cost of OD-15, with a fake-context test.                                                      |
| A9 / B4 D0 names the wrong files. `webgl2.ts` is at its limit, `webgpu.ts` needs no move.                      | Should fix | Fixed. F9 and D0.                                                                                                  |
| A10 WebGPU past a bound buffer is probably a validation error, not robust access.                              | Should fix | Kept as open item 4 with the reviewer's recollection. D1 reads the text.                                           |
| A11 Question 2 is not an owner question.                                                                       | Should fix | Fixed. Question 2 is removed. The first instance is in this change under OD-11 and OD-15. Question 1 gains a risk. |
| A12 Labels: S1 to S5 are recalled text.                                                                        | Should fix | Fixed. The label definition says "recalls". The unlabelled sentence is a Fact.                                     |
| A13 "What does it remove" is not answered.                                                                     | Should fix | Fixed. "What it removes".                                                                                          |
| A14, A15, A16 The `GLint` limit, the CPU bounds check and 0185's CPU refusal.                                  | Nit        | Fixed. The refusals paragraph, the CPU row, Interactions.                                                          |
| B2 The extension may not be the only source of base built-ins (`gl_BaseInstance`).                             | Should fix | Fixed. S4, First instance point 5, D1 and open item 2.                                                             |
| B5 / B6 The test doubles, `first-vertex-last.ts` and the CPU bounds check are not named.                       | Should fix | Fixed. "What it touches", D2 and the tests.                                                                        |
| B7 The step order is unclear. B8 The CPU split of the fetched index and `vertex_index` is not named.           | Should fix | Fixed. D2 comes before D3. The CPU row names the split.                                                            |
| B9 The reason of Question 1 cites a rule that does not exist.                                                  | Should fix | Fixed. It is the drafter's inference.                                                                              |
| B10 The uniform's effect on the manifest and sampler-pair tests is not named.                                  | Nit        | Fixed. First instance, Cost.                                                                                       |
| B11 / B12 Mixed labels, "Either order works" without a check. Sentences over 25 words.                         | Nit        | Fixed in part. "Either order works" is an Inference. Long sentences were shortened where the edit touched them.    |
| B13 The review record named its reviewers before the reviews.                                                  | Nit        | Fixed. This record.                                                                                                |

No finding is open. Open items 1, 2 and 4 are facts that D1 settles, and none changes a question for the owner.

### Approval and plan record

- Decision. On 2026-12-14 the owner answered Question 1 with Option A. The words were "네". "Questions for the owner" records it.
- PR evidence. Pull request #2247, branch `claude/proposal-0188-draw-offsets`. Merging it with `status: accepted` is the agreement (`changes/README.md`, Accepted). Git records the approved revision. This document does not name its own commit hash.
- Scope. This document as merged. The impact declarations in the front matter are final: Rules 11.11, 11.14 and 11.18, surface 69, the export `Geometry`, no code, no example, no name.
- Independent review. Two reviews ran (above). No finding is open.
- Milestones. D0 to D6 in "The plan". No date and no assignee is set.
- Validation required. The tests in "Tests, both halves", the gates of `AGENTS.md#tests` that the change reaches, `bun run docs:impact`, `bun run docs:refs`, the golden and API-surface bakes, the compile gate and the bundle boundary check.
- Resources. Not estimated. See "Draft impact estimate".

### Deviation record (D1, 2026-12-14)

D1 found no result that contradicts the design. It found two differences between a recalled sentence and the text. Neither changes a decision, a question or a step of the plan. Status stays `accepted`.

| Id  | Difference                                                                                                                                                                                                                                                          | Disposition                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1  | S4 recalls the built-ins `gl_BaseVertex` and `gl_BaseInstance` through `ANGLE_base_vertex_base_instance_shader_builtin`, and says "If a context has them, the uniform below is not needed there". The WebGL extension adds neither (R6), and Chromium rejects them. | Closed for this proposal: the uniform is the only route, and point 5 of "First instance on WebGL2" has no case. The sentence of S4 stays as the drafter wrote it, and R6 corrects it. |
| V2  | The text of proposal 0185 (F10) says that WebGPU gives robust access for a draw past a bound buffer. For a direct draw and for an index range the text says validation error (R4). This proposal's refusal table is consistent with it.                             | Open, for 0185. This proposal does not edit 0185. Its implementing pull request or an amendment of 0185 corrects F10. No step of 0188 waits on it.                                    |

### Deviation record (D2, 2026-12-14)

Pull request #2254. Status stays `accepted`.

| Id   | Difference                                                                                                                                                                                                   | Disposition                                                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| D2-1 | The CPU RHI gets `baseVertex` and `firstInstance` in D2. The plan gives the CPU `firstInstance` to D3 and the CPU `baseVertex` to D5.                                                                        | Closed. Both cost a few lines and share the code of the first vertex. D3 and D5 keep the compiler uniform and the WebGL2 lowering.   |
| D2-2 | The CPU keeps one index number for the attribute read and for `vertex_index`. The CPU row of the behaviour table names two numbers.                                                                          | Closed. Under S5 both equal the index plus `baseVertex`, so one number gives the same result.                                        |
| D2-3 | The WebGL2 RHI refuses every `baseVertex` and every `firstInstance` other than 0 when the pass runs. Point 4 of "First instance on WebGL2" lets a program with no read of `instance_index` ignore the value. | Open until D3 and D5. D3 replaces the refusal of `firstInstance` with the uniform and the refusal of point 4. D5 lifts `baseVertex`. |
| D2-4 | In the flat-input path without indices, the plain index buffer is rebuilt when `firstVertex` changes. The proposal leaves open whether the offset is added on read or enters the key.                        | Closed for D2. The cost of alternating `firstVertex` values is not measured.                                                         |

### Deviation record (D3, 2026-12-14)

Pull request #2259. Status stays `accepted`.

| Id   | Difference                                                                                                                                                                                                                                                                                                                                                                                                          | Disposition                                                                                                                                                                                                                                               |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D3-1 | The uniform is named `typeshade_first_instance` (`GL_FIRST_INSTANCE` in `src/core/gl-host-uniforms.ts`). The proposal asks for "a reserved prefix that an author's name cannot take". D3 reserves the exact name through `GLSL_KERNEL_AND_STAGE_GLOBALS`, as it does for `_start` and `typeshade_frag_pos`, and adds no prefix check.                                                                               | Closed. The name is internal, and an author name of that spelling takes the fresh spelling (`glsl-first-instance.test.ts` holds a module const, a helper function and a local). A prefix rule would change the spelling of other names and is not needed. |
| D3-2 | The CPU `instance_index` of `firstInstance + inst` was done in D2 (D2-1). D3 adds no CPU code.                                                                                                                                                                                                                                                                                                                      | Closed.                                                                                                                                                                                                                                                   |
| D3-3 | The i32 form `(gl_InstanceID + int(u))` cannot be written by an author, because `instance_index` is `u32` (TS8003). A unit test of `builtinInRead` holds it. No example and no case of the compile gate reads `instance_index`, so the gate does not reach the `u32` form either. The tests hold the emitted vertex GLSL of a small program (an inline snapshot in `src/compiler/ts/glsl-first-instance.test.ts`).  | Closed for the i32 form. The `u32` form is open in D3-9.                                                                                                                                                                                                  |
| D3-4 | The runtime tells "the vertex entry reads `instance_index`" from the vertex text: a match of `gl_InstanceID` and no declaration of `typeshade_first_instance`. The program has no other record of the entry. The emitter always writes the gather, so a linker can report the uniform inactive. A program that declares the uniform is never refused.                                                               | Closed. A hand-written program that names `gl_InstanceID` only in a comment is refused for a `firstInstance` other than 0, when it does not declare the uniform.                                                                                          |
| D3-5 | The GLSL goldens do not change: no example reads `instance_index`. The tests that pinned `uint(gl_InstanceID)` (`glsl-builtin-spellings`, `glsl-comment-invariants-*`) are updated by hand.                                                                                                                                                                                                                         | Closed.                                                                                                                                                                                                                                                   |
| D3-6 | The Rule 3.2 list of `docs/language-design.md` (line 274) names the writer-declared names and misses `typeshade_first_instance`. A commit that edits Rule 3.2 needs it in the proposal's `rules`.                                                                                                                                                                                                                   | Open, for D6. D6 edits the rule texts and gains Rule 3.2 for this one name, with `reqs:sync` and the review of `RULE-0302`.                                                                                                                               |
| D3-7 | D2-3 closes for `firstInstance`. The WebGL2 RHI no longer refuses it by value, except for point 4. `baseVertex` stays refused until D5.                                                                                                                                                                                                                                                                             | Open until D5 for `baseVertex`.                                                                                                                                                                                                                           |
| D3-8 | OD-18: `typeshade/runtime`, `typeshade/emit` and `typeshade/fuse` budgets rise to the measured size, and `EAGER_SLACK_BYTES` rises from 6262 to 6326 (the code is in its plain form). Each number stays under its ceiling.                                                                                                                                                                                          | Closed.                                                                                                                                                                                                                                                   |
| D3-9 | The proposal's Validation asks for the uniform and the add, compiled through the compile gate, and a golden of the GLSL. D3 adds an inline snapshot of the emitted vertex GLSL and `compile()` and language-service tests. The compile gate (Tint and WebGL2) does not run the emitted form: no example reads `instance_index`, and adding one needs a proposal. The conformance case of D3 uses hand-written GLSL. | Open. A later step that adds an example reading `instance_index` (D4 or D6) runs the emitted form through the compile gate and closes this row.                                                                                                           |

### Deviation record (D4, 2026-12-14)

Pull request to be numbered (draft). Status stays `accepted`.

| Id    | Difference                                                                                                                                                                                                                                                                                                                                                                       | Disposition                                                                                                                                                                                                  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D4-1  | The task of D4 names an ambient declaration of `Geometry` in the language service. None exists: a search of `src/language-service` and `src/compiler` finds no declaration of `Geometry`. `Geometry` is a host type that TypeScript reads from `src/runtime/geometry.ts`. The proposal says the members have no editor half.                                                     | Closed. The type half is a `expectTypeOf` test of the four members and a `@ts-expect-error` probe in `src/runtime/geometry-offsets.test.ts`. No `TS8xxx` code is added, so `bothTake` has no source to read. |
| D4-2  | `src/runtime/gl-draw/render-pipeline.ts` had its own count check, with the same text as `checkGeometryCount`. D4 replaces it with `checkGeometry`, so both draw paths share the checks. A draw with no offset keeps the call `draw(count, instances)` and `drawIndexed(count, instances)` of the RHI.                                                                            | Closed. The sentence of a bad `count` is unchanged.                                                                                                                                                          |
| D4-3  | `firstVertex` with `indices` is refused when the member is present, also when its value is 0. The proposal table says "`firstVertex` with `indices`" and does not say whether 0 counts.                                                                                                                                                                                          | Closed for D4. The member names a form, and the refusal names the right members. A host that writes `firstVertex: 0` for an indexed draw changes it.                                                         |
| D4-4  | `describe(value)` of the refusal texts writes the type and the value: `Got number -1.`. The proposal's examples are the template and not the printed text.                                                                                                                                                                                                                       | Closed. The tests pin the printed text.                                                                                                                                                                      |
| D4-5  | The slice check reads typed arrays and a `Buffer` whose host copy has 32-bit elements. A vertex buffer needs the stride of the vertex entry, so a fractional vertex count prints as given (`3.5 vertices`). A host `GPUBuffer`, a `WebGLBuffer` and an indexed `vertices` buffer are not checked (open item 3).                                                                  | Closed for D4.                                                                                                                                                                                               |
| D4-6  | The WebGL2 manifest check (`src/core/manifest/gl-stage.ts`) refused every program whose GLSL declares `typeshade_first_instance`: "its GLSL declares a uniform ... the draw does not bind". D3 tested the RHI with hand-written GLSL, so no test reached the runtime path. D4 skips that one name in the check and adds a runtime test.                                          | Closed. This is a fix of D3. `typeshade/emit` bytes rise by 18.                                                                                                                                              |
| D4-7  | OD-18: `typeshade/runtime` and `typeshade/emit` budgets rise to the measured size (`CHANGELOG.md` has the numbers). `EAGER_SLACK_BYTES` stays 6326, because the eager chunk is 6322 over. Each number stays under its ceiling.                                                                                                                                                   | Closed.                                                                                                                                                                                                      |
| D4-8  | D3-9 stays open: no example reads `instance_index`, so the compile gate does not run the emitted form. `bun run gate:compile` did not run in this container (no Chromium).                                                                                                                                                                                                       | Open for D6.                                                                                                                                                                                                 |
| D4-9  | D4 does not edit surface §69, Rule 11.11 or the coverage rows. Their gap text ("gap inside: group 2 (#633)") is now stale for the first vertex, first index and first instance.                                                                                                                                                                                                  | Open for D6.                                                                                                                                                                                                 |
| D4-10 | The evidence of the coverage rows of `GPURenderCommandsMixin.draw()` and `drawIndexed()` quoted `p.draw(count` and `p.drawIndexed(count`, text that D4 removes from `render-pipeline.ts`. The coverage test forces the quote to change. D4 changes the quoted text to `drawGeometry(p, geometry)` and regenerates `docs/capability-coverage.md`. Only the evidence cell changes. | Closed. The wording of the gap cells is D6's.                                                                                                                                                                |

### Configuration and validation record

This record does not yet apply. Nothing is implemented. Acceptance of the plan is not execution of the plan.

## What it owes downstream

- `typeshade.github.io`: the API reference page of `Geometry` and the pages that quote surface §69. Not searched.
- `vscode-typeshade`: the skill's `references/host.md` gains a bullet on the draw offsets. Not searched.
- Hosts that are not in `DOWNSTREAM_REPOS` (the scratch tracks, `radiance`): a pooled-buffer host can draw a slice with `Geometry` and need not call the native pass. Nothing breaks, because a `Geometry` that omits the four members does not change.
