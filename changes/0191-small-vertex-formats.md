---
id: '0191'
title: A host stores a vertex attribute as an 8-bit, 16-bit or packed value, and the shader still reads a `f32`, `i32` or `u32` vector, on all three tiers of `Device`
status: draft
rules:
  - '6.8'
  - '11.11'
  - '11.18'
surface:
  - 69
exports:
  - RenderState
  - RenderPipeline
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API reference page of `RenderState` and `RenderPipeline` and the pages that quote surface §69. Not searched.
  - repo: vscode-typeshade
    what: The skill's references/host.md gains a bullet on `vertexFormats`. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0191`, `status: draft`. The front matter is the identity and lifecycle authority. At the baseline, the highest number on `main` is `0188`.                                                                                                                                                                                                                                                                                                                                                                   |
| Date and attribution          | Written 2026-12-14 (Asia/Seoul) by a Claude Code session that the orchestrating session started. The owner approved the drafting on 2026-12-14 ("네"). It is the small-vertex-format part of issue #633. This row is attribution, not approval.                                                                                                                                                                                                                                                                               |
| Applicability / Effectivity   | `src/core/vertex-layout.ts` (the layout and the format table), `src/runtime/program.ts` (`RenderState`, `RenderPipeline`, `#gpuRender`), `src/runtime/gl-draw/render-programs.ts` (the WebGL2 pipeline), `src/runtime/geometry.ts` (the check of `vertices`), `src/rhi/webgl2/vertex-format.ts`, `src/rhi/webgl2/render-pass.ts`, `src/rhi/cpu/vertex-fetch.ts`, surface §69, Rules 6.8 and 11.11, the coverage rows of group 2 (#633). Targets: the WebGPU, WebGL2 and CPU tiers of `Device`. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `5087433a4c661fe7d9ddce3f132da6fae38ffb6f` (merge of #2262). Every "Fact" was read at that commit on 2026-12-14.                                                                                                                                                                                                                                                                                                                                                                                             |
| Review and revision authority | No pull request is assigned yet. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it.                                                                                                                                                                                                                                                                                                                                             |

Labels. **Fact** is read in the tree at the baseline. **Specification** is the WebGPU, WebGL or GLSL ES 3.00 text as the drafter recalls it. Nobody re-read it for this proposal, and plan step S1 re-reads it before any step that depends on it. **Inference** is the drafter's reading. **Proposal** is not implemented. Nothing was run and nothing was measured for this proposal.

## What changes

The runtime reads a vertex buffer of 4-byte values only. A host that stores a colour as four bytes, or a normal as two 16-bit integers, cannot say so. It widens each value to `f32` and spends 4 times the bytes. Or it leaves `typeshade/runtime` and writes the pipeline by hand.

After this change, a host states the storage of an attribute when it makes the render pipeline. The shader file does not change. The shader reads `vec4<f32>`, and the device converts the stored bytes.

### Scope of this proposal

- In: the 8-bit, 16-bit and packed members of `GPUVertexFormat` on a vertex attribute, on the WebGPU, WebGL2 and CPU tiers.
- Out, each with its own proposal (`changes/README.md`): the per-instance step mode, a second vertex buffer, and a `Buffer` that holds bytes. Issue #633 stays open for them. Proposal 0188 puts the same items out of its scope.
- Out: a helper that packs host numbers into the bytes of a layout (open question 6).

### Before and after

Shader. The same file serves both versions.

```ts
"use typeshade";
interface VsOut { p: builtin<"position">; c: location<0, vec4>; }
@vertex export function vs(pos: location<0, vec3>, color: location<1, vec4>): VsOut {
  return { p: vec4(pos, 1.), c: color };
}
@fragment export function fs(c: location<0, vec4>): vec4 { return c; }
```

```ts
// Before. `color` is four f32: 28 bytes for each vertex.
const mesh = await device.load(program).render({ targets: [format] });
const verts = new Float32Array(7 * count); // x, y, z, r, g, b, a
pass.draw(mesh, {}, { count, vertices: verts });
```

```ts
// After (Proposal). `color` is four unorm bytes: 16 bytes for each vertex.
const mesh = await device.load(program).render({
  targets: [format],
  vertexFormats: { color: 'unorm8x4' },
});
const { arrayStride, attributes } = mesh.vertexLayout; // 16; pos float32x3 at 0, color unorm8x4 at 12
const bytes = new ArrayBuffer(arrayStride * count);
// The host writes pos at offset 0 and color at offset 12 of each 16 bytes.
pass.draw(mesh, {}, { count, vertices: new Uint8Array(bytes) });
```

`color` reaches the shader as a `vec4` of `f32` in 0 to 1 on every tier.

### The members (Proposal)

```ts
export interface RenderState {
  /** The storage of attributes of the vertex entry that are not 32-bit values, by attribute name.
   *  The value is a `GPUVertexFormat`. An attribute that is not named keeps the 32-bit format of its type. */
  readonly vertexFormats?: Readonly<Record<string, GPUVertexFormat>>;
}

export interface RenderPipeline {
  /** The vertex buffer layout that this pipeline binds: the shape of `reflect().vertex`. */
  readonly vertexLayout?: VertexLayout;
}
```

`GPUVertexFormat` here is the string union of WebGPU, written as plain strings so the host needs no WebGPU types. The key is the `name` that `reflect().vertex` reports for the attribute (Rule 6.8). `vertexLayout` is absent for an entry with no `@location` input.

### What each format means (Proposal)

The shader type of an attribute decides which formats it accepts. The component count of the format equals the component count of the type.

| Shader type (per component)   | Accepted `GPUVertexFormat` members                                                                                                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `f32`, `vec2`, `vec3`, `vec4` | `float32` family (today); `float16`, `float16x2`, `float16x4`; `unorm8`, `unorm8x2`, `unorm8x4`; `snorm8`, `snorm8x2`, `snorm8x4`; `unorm16`, `unorm16x2`, `unorm16x4`; `snorm16`, `snorm16x2`, `snorm16x4`; on a `vec4`: `unorm10-10-10-2`, `snorm10-10-10-2`, `unorm8x4-bgra` |
| `u32`, `vec2u`, `vec4u`       | `uint32` family (today); `uint8`, `uint8x2`, `uint8x4`; `uint16`, `uint16x2`, `uint16x4`                                                                                                                                                                                        |
| `i32`, `vec2i`, `vec4i`       | `sint32` family (today); `sint8`, `sint8x2`, `sint8x4`; `sint16`, `sint16x2`, `sint16x4`                                                                                                                                                                                        |

WebGPU has no 3-component form of an 8-bit or 16-bit format, so a `vec3` takes only the 32-bit format. `GPUVertexFormat` has 42 members (`@webgpu/types` 0.1.74 in `node_modules`). 12 are 32-bit and have a typed form already (change 0025). 27 are 8-bit or 16-bit, and 3 are packed (`unorm10-10-10-2`, `snorm10-10-10-2`, `unorm8x4-bgra`). This proposal adds the 30.

Conversion (Specification, not re-read). `unorm` gives the integer divided by its largest value (255 or 65535). `snorm` gives the integer divided by its largest positive value (127 or 32767), and not below -1. `float16` gives the exact `f32` of the half. `unorm10-10-10-2` has three 10-bit and one 2-bit unsigned channel, the first channel in the lowest bits. `unorm8x4-bgra` is `unorm8x4` with the first and the third channel exchanged. A `uint` or `sint` format gives the integer.

### The layout (Proposal)

Rule 6.8 says that `@location` inputs are "tightly packed in the order written". With a 2-byte or 1-byte attribute this cannot hold, because WebGPU needs an attribute offset that is a multiple of the smaller of 4 and the format size, and an array stride that is a multiple of 4 (Specification, not re-read). The Proposal changes the text:

- An attribute sits at the next offset that is a multiple of `min(4, its byte size)`.
- The stride is the end of the last attribute, rounded up to a multiple of 4.

A layout of 4-byte formats only has no padding, so each existing manifest, `reflect().vertex` and `packModule()` result stays byte for byte as it is. `reflect()` and the manifest report the 32-bit layout that the shader's types give. `RenderPipeline.vertexLayout` reports the layout that the pipeline binds, which is the same layout with the `vertexFormats` laid in.

### The refusals (Proposal)

Each refusal is a `TypeError` that `render()` throws before it makes a pipeline. OD-13 holds: a form with no meaning is refused with its reason.

| Case                                                                      | Text                                                                                                                                       |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| A key that the vertex entry does not read                                 | `render(): vertexFormats names "${key}", which "${entry}" does not read. It reads ${names}.`                                               |
| A value that is no `GPUVertexFormat`                                      | `render(): vertexFormats.${key} "${value}" is not a vertex format. Use a GPUVertexFormat such as "unorm8x4".`                              |
| A format of another scalar or another component count than the type       | `render(): vertexFormats.${key} "${format}" gives ${n} ${scalar} component(s). "${key}" is a ${type}. Use ${accepted}.`                    |
| A key whose attribute is an emulated `f64`                                | `render(): vertexFormats.${key}: an f64 attribute crosses as float32x2, its two f32 halves, and takes no other format.`                    |
| `vertices` is a `Buffer` and an attribute is not a 32-bit value           | `geometry.vertices: a Buffer holds 32-bit elements and cannot hold "${key}" as ${format}. Pass a typed array or a host buffer.`            |
| A vertex slice that ends inside a vertex (`bytes % arrayStride` is not 0) | `geometry.vertices holds ${bytes} bytes, which is not a whole number of vertices of ${arrayStride} bytes.`                                 |
| WebGL2 or CPU, a host `WebGLBuffer` with `unorm8x4-bgra` (see "WebGL2")   | `not supported yet on the WebGL2 tier (Rule 11.11): unorm8x4-bgra reads a typed array or a Buffer, and "${key}" reads a host WebGLBuffer.` |

The case of a count that is not equal (a `unorm8x4` read as a `vec2`) has one meaning in WebGPU, which fills or drops components. The Proposal refuses it as "not supported yet" with the sentence "Use ${accepted}". Question 4 asks about it.

## Facts at the baseline

- F1. `vertexFormat(t)` maps `f32`, `i32`, `u32` and their vectors to `float32`, `sint32`, `uint32` and `x2` to `x4` (`src/core/vertex-layout.ts:105-124`). An emulated `f64` is `float32x2`. Each attribute sits at `offset += fmt.size` with no padding (`:79`).
- F2. The compiler computes the layout, and the manifest carries it as `PackEntry.vertex` (`src/core/vertex-attributes.ts`). `reflect().vertex` and `packModule()` read the same function (`src/core/vertex-layout.ts` header).
- F3. The WebGPU pipeline builds `vertex.buffers` from `vs.vertex` (`src/runtime/program.ts:1440-1450`). The WebGL2 pipeline does the same (`src/runtime/gl-draw/render-programs.ts:105-118`). Neither reads another source of formats.
- F4. The RHI under the runtime handles formats already. `glVertexFormat` maps `float32`, `float16`, `unorm8`, `snorm8`, `unorm16`, `snorm16`, the `uint` and `sint` formats, with 1 to 4 components, to a GL type, an integer flag and a normalized flag (`src/rhi/webgl2/vertex-format.ts`). It throws for `unorm10-10-10-2`, `snorm10-10-10-2` and `unorm8x4-bgra` (`src/rhi/webgl2/vertex-format.test.ts:31`). `GlRenderPass` calls `vertexAttribIPointer` for an integer format and `vertexAttribPointer` with the normalized flag for the others (`src/rhi/webgl2/render-pass.ts:239-255`).
- F5. The CPU RHI decodes `float`, `unorm`, `snorm`, `uint` and `sint` of 8, 16 and 32 bits, and `float16` by an exact half decoder (`src/rhi/cpu/vertex-fetch.ts:9-60`). It throws for the two 10-bit formats and for bgra.
- F6. The RHI conformance suite has a case for `unorm8x4`, `sint16x2`, `snorm16x2`, `uint8x4`, `uint16x2` and `float16x2`, with an explicit byte stride of 24 (`src/rhi/rhi-conformance/cases/vertex-formats.ts`).
- F7. No path of `typeshade/runtime` reaches these formats. An author of a host that wants one writes the pipeline by hand, as one user did (issue #633).
- F8. `geometryKind` fixes the element of a `Buffer` of vertices from the attribute formats. It gives no element when the formats differ (`src/core/resident/kind-decision.ts:36-52`).
- F9. `RenderState` has `vertex`, the name of the vertex entry (`src/runtime/program.ts:277-281`). A pipeline takes one vertex entry, so the formats of one pipeline belong to one entry.

## Why

The shader needs no change. WGSL reads `vec4<f32>` whether the bytes were `float32x4` or `unorm8x4`. The choice is a property of the data the host owns, and WebGPU puts it in `GPUVertexBufferLayout`, a host object.

The cost of no choice is memory and bandwidth. A mesh of 1 million vertices with a colour as `f32` takes 12 MB more than as `unorm8x4` (arithmetic: 16 − 4 bytes each). A normal as `snorm16x2` takes half of `float32x2`. These are the reasons that engines use these formats.

Three spellings were weighed.

1. **A host option on the render pipeline** (`vertexFormats` of `RenderState`). Recommended.
2. **A shader option on the attribute**, `color: location<1, vec4, { format: "unorm8x4" }>`. The layout then comes from the compiler, and the manifest, `reflect()` and `packModule()` agree with no new host member. Costs: a new option name in a file that WGSL does not give, so Rule 13.6 asks a §9.3 row. The language-service types, the `TS8028` option check and Rule 12.7 follow. The shader file then fixes how a host stores data, and the same shader cannot read `f32` data in one scene and `unorm8` data in another (OD-3).
3. **A storage type in the shader**, `color: location<1, unorm8x4>`. It adds a type family whose value type is another type. The cost is the same as for 2, and more (OD-3).
4. **A host option on the draw** (`Geometry`) was weighed and dropped. The pipeline needs the layout when it is made, and a draw comes after.

Spelling 1 adds nothing to a `"use typeshade"` file. It follows the place of WebGPU's own choice, and it follows OD-3.

Its cost is that `reflect().vertex` and the manifest no longer tell the whole story of the bytes a pipeline binds. `RenderPipeline.vertexLayout` covers this for a host that uses the runtime. A host that builds its own pipeline from the manifest reads the 32-bit layout and gets what it gets today.

## Owner's decisions

- OD-3. The language stays small. The proposal adds no construct, no type and no name to a `"use typeshade"` file.
- OD-9. What the program means is the values the shader reads. How the host stores them is not part of that meaning.
- OD-11 and OD-15. WebGL2 provides each format. It has `HALF_FLOAT`, the normalized byte and short types and the packed 10-10-10-2 types. The one with no attribute type, `unorm8x4-bgra`, gets an emulation (see "WebGL2").
- OD-12 and OD-13. A form with one meaning is read. A form with no meaning is refused with its reason. The refusal of an unequal component count is temporary and says "not supported yet".
- OD-14. A new name waits for the owner. `vertexFormats` and `vertexLayout` are new names that a host writes (question 2). The words of a refusal do not wait.
- OD-18, the amendment of 2026-12-14. The ceiling rule applies as that amendment says. Change 0191 is not on the list of that milestone (question 7).

The proposal reverses no entry.

## Why the compiler cannot do it

The compiler sees the shader. It does not see the bytes. For `color: location<1, vec4>`, `float32x4`, `unorm8x4` and `float16x4` give the same shader and different buffers. The host owns the choice.

The runtime cannot infer it from the data either. A `Uint8Array` can hold `uint8x4` or `unorm8x4`. The pipeline is made before any data exists. One buffer can mix formats in one stride.

Why a host member and not the compiler: the proposal adds no author-facing name, rule or code to a shader file. It adds two members to the host surface (`changes/README.md`, "A need from a downstream repository"). Issue #633 is the link.

## The behaviour on each tier (Proposal)

### WebGPU

`#gpuRender` builds `vertex.buffers[0]` from the entry's slots with the formats of `vertexFormats` laid in, by the layout above. WebGPU converts the bytes, so the work is the layout and the check. The pipeline cache key includes the effective formats (Inference, to read at S2).

### WebGL2

- `glVertexFormat` gains `unorm10-10-10-2` and `snorm10-10-10-2` as `UNSIGNED_INT_2_10_10_10_REV` and `INT_2_10_10_10_REV` with the normalized flag and size 4 (Specification: WebGL 2.0 accepts both types in `vertexAttribPointer`, not re-read).
- `float16` is `HALF_FLOAT`, a core type of WebGL2 (already in the table, F4).
- `unorm8x4-bgra` has no attribute type in WebGL2. The lowering is a copy at upload with the first and the third byte of that attribute exchanged. A typed array is copied at each draw. A `Buffer` keeps one copy, which `markChanged` makes stale. Proposal 0188 records the same kind of copy for rebased indices. A host `WebGLBuffer` is bound as it is (Rule 11.17) and cannot be copied, so it is refused (the last refusal above). This is the OD-15 order: an extension first, and an emulation when none gives the result.
- A normalized or integer format needs the shader input to be the matching type. The type check above guarantees it.

### CPU

The CPU RHI decodes every 8-bit, 16-bit and 32-bit format already (F5). The Proposal adds the two 10-bit formats and bgra to `attributeFormat` and `readComponent`. `compile().eval` takes values and reads no buffer, so it does not change.

### What the tiers must agree on

An integer format gives the same integer on every tier. `float16` gives the same `f32` on every tier, because the widening of a half is exact. `unorm` and `snorm` give the integer over its largest value. The tiers agree to the tolerance of the platform: WebGPU and GL specify the division, and a driver may differ in the last bit (Inference, not measured). The conformance case uses a tolerance of 0.01 (F6). A measured difference is a `target` row of the determinism report, as OD-15 says.

## What it touches

- Rule 6.8. The words "tightly packed in the order written" change to the alignment rule above, and the rule says that `RenderPipeline.vertexLayout` reports what a pipeline binds. Rule 13.2 applies: the rule changes first, in the same pull request as the first step.
- Rule 11.11. The refusals above, and the sentence of the host surface that names `vertexFormats`.
- Rule 11.18. Each tier that the coverage table marks `typed` names a test.
- Surface §69. A bullet "What a vertex attribute is stored as (change 0191)" with the example of "Before and after".
- Exports `RenderState` and `RenderPipeline` of `src/__api__/surface.md`. `bun run bake:api-surface` regenerates it.
- `src/core/vertex-layout.ts`. A function that lays out slots with formats, and the format table (scalar kind, bits, component count, accepted shader type). The layout of the shader types stays the default. The file has 127 lines, and the limit is 400.
- `src/rhi/webgl2/vertex-format.ts`, `src/rhi/cpu/vertex-fetch.ts`. The new formats. A copy for bgra goes in a file of its own.
- The coverage rows of group 2: the `GPUVertexFormat` enum cell, the vertex attribute `format` and `offset` cells, and the WebGL2 `vertexAttribPointer` and `vertexAttribIPointer` cell. `bun run bake:capability-coverage` moves a cell only when its named test exists.
- Not touched: `docs/language-design.md` rules about the shader file, `src/__api__/author-names.md`, any diagnostic code, the language service and its ambient library. Rule 12.7 has nothing to read, because no spelling of a `"use typeshade"` file changes. `src/both-halves-policy.test.ts` names no `TS8xxx` code here.

### The plan: steps, each one pull request (Proposal)

1. S1. Re-read the WebGPU and WebGL 2.0 text for the alignment rule, the 10-bit channel order and the `snorm` division. Amend this proposal for each difference. Measure the WebGL2 attribute types on a driver (Rule 13.3).
2. S2. Rule 6.8 text, the layout function, `vertexFormats` and `vertexLayout` on WebGPU, the refusals, the cache key, and the type check. Formats that WebGL2 and the CPU already decode.
3. S3. The two 10-bit formats on WebGL2 and the CPU tier.
4. S4. `unorm8x4-bgra`: the CPU decode and the WebGL2 copy.
5. S5. The coverage re-bake, surface §69, the changelog and the render-case frame.

S4 can be dropped without changing S2 and S3, if the owner leaves bgra out (question 5).

### Tests, both halves (Proposal)

The proposal changes no spelling of a `"use typeshade"` file, so no test reads the language service. Each test below reads the compiler and the host.

- `src/core/vertex-layout.test.ts`: the layout of mixed formats (offsets, padding, stride), and that a layout of 4-byte formats is as before.
- A test of the refusals of `render()`, one per row, with the exact text (Rule 12.5).
- `src/rhi/webgl2/vertex-format.test.ts` and a CPU test for each new format.
- `src/runtime/render-state-types.test.ts`: the type of `vertexFormats` and `vertexLayout`.
- The render case (`scripts/render-case.ts` and `src/render-case.test.ts`): a draw of `unorm8x4`, `snorm16x2`, `float16x2` and `uint8x4` through `typeshade/runtime`, on WebGPU and on WebGL2, at the bottom, at the top and at one middle value of each range. The CPU tier has its own test with the same numbers.
- The existing conformance case (F6) stays.

### Draft impact estimate

Known: the file list above. Estimate: the runtime bundle gains the layout function and the format table. The drafter expects 600 to 1,200 bytes gzip. The basis is a table of 40 names and one alignment function. Nothing was measured, and the size is unknown until S2. OD-18 and `CLAUDE.md` (Merging) govern a rise past a ceiling. The compiler bundles do not change (no emit change). The step costs are unknown.

Decisions to resolve before acceptance: the questions below.

## Questions for the owner

The recommendation comes first in each item. Each item lists the action, the reason, the risk and whether it can be undone.

1. **Where the format is said.**
   - Recommendation: a host member, `RenderState.vertexFormats` (spelling 1).
   - Reason: it adds nothing to a shader file (OD-3). WebGPU puts the choice on the host.
   - Risk: `reflect()` and the manifest do not report the packed layout. `RenderPipeline.vertexLayout` does.
   - Undone: until implemented, yes. Spelling 2 can be added later with its own proposal and an option name.
   - Other choices: a shader option (spelling 2), a storage type (spelling 3).
2. **The names.**
   - Recommendation: `vertexFormats` on `RenderState`, keyed by the attribute name that `reflect().vertex` reports, with WebGPU's format strings as values. `vertexLayout` on `RenderPipeline`. The names follow `GPUVertexState`, `GPUVertexFormat` and `GPUVertexBufferLayout`.
   - Reason: a name comes from WebGPU. `RenderState` already says `vertex`.
   - Risk: two attributes of one name (two struct parameters with a field `c`) make the key ambiguous. The Proposal refuses the key and names the entry.
   - Undone: before implementation, yes.
   - Other choices: key by location number, `formats`, `layout`.
3. **The change of "tightly packed".**
   - Recommendation: align each attribute to `min(4, size)` and round the stride up to 4. WebGPU forces this.
   - Reason: an existing layout does not change. Only a new small format pads.
   - Risk: the stride of a mixed layout is not the sum of the sizes.
   - Undone: before implementation, yes.
4. **An unequal component count.**
   - Recommendation: refuse "not supported yet" (the sentence in the refusals) for this proposal.
   - Reason: WebGPU gives it one meaning, so a later step can read it (OD-13). The refusal keeps the first step small.
   - Risk: a host that wants `unorm8x2` in a `vec4` writes `vec4(a.xy, 0., 1.)` in the shader.
   - Undone: yes.
5. **The packed formats and bgra.**
   - Recommendation: the two 10-bit formats are in (WebGL2 has the types). `unorm8x4-bgra` is in, as the last step, with the copy at upload (OD-15).
   - Reason: OD-15 says an emulation is used when no extension gives the result.
   - Risk: a host `WebGLBuffer` with bgra is refused. A copy costs one pass over the vertices at each draw of a typed array.
   - Undone: yes. S4 can be dropped.
6. **A packing helper.**
   - Recommendation: out. The host writes the bytes with a `DataView` and `vertexLayout`.
   - Reason: a helper is one more export, and the owner's answer on the shape of its name is open (OD-14).
   - Risk: every host writes the rounding of `unorm` by itself.
   - Undone: yes. A helper can follow in its own proposal.
7. **The bundle ceiling.**
   - Recommendation: apply the amendment of OD-18 of 2026-12-14 to this change too.
   - Reason: the amendment names changes 0188, 0050, 0177, 0186 and 0185 only. Without it, the first step that passes a ceiling stops and reports.
   - Risk: a bundle grows past 3% and nobody asks.
   - Undone: yes.

## Interactions

- Change 0188 (draw offsets) counts `firstVertex` in vertices of the layout. A layout with a stride of 16 bytes works with it with no change.
- Change 0185 (indirect draw) reads the same vertex buffer. It does not change.
- The step mode and the second vertex buffer need their own proposal. A second buffer would take its own `vertexFormats` key set.

## What it removes

Nothing is removed. A host that wrote the pipeline by hand to get one of these formats can use `render()`.

### Independent review record

Not yet done. This record does not yet apply. The independent review of `changes/README.md` runs before the owner decides. It records the reviewer, the date, the revision and each finding with its answer.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's answers to the questions above, the merge of this proposal as `accepted`, the finalized impact declarations and the validation evidence listed in "Tests, both halves". The owner has approved the drafting only.

### Configuration and validation record

This record does not yet apply. Delivery will require the accepted revision, the implementing pull requests, the delivered configuration, the observed results of the gates (`typecheck + unit`, `compile gate (Tint + WebGL2)`, `user journeys`) and the document audit. No result exists now.

## What it owes downstream

Expected work, not yet agreed:

- `typeshade.github.io`: the API reference page of `RenderState` and `RenderPipeline`, and the pages that quote surface §69. The search for names that the change renames found nothing to rename, because the change renames nothing. The site pin records `0191` in `compiler-changes.md` when it takes a compiler that carries the change.
- `vscode-typeshade`: the skill's `references/host.md` gains a bullet on `vertexFormats` and `vertexLayout`.
- Radiance, TypeNN, TypeCV and TypeAudio: nothing owed. They are not listed in `downstream`.
