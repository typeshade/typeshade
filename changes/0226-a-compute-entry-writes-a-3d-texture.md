---
id: "0226"
title: A compute entry writes a 3D texture, with WGSL's texture_storage_3d
status: draft
rules:
  - "11.11"
surface:
  - 33
  - 36
  - 42
  - 46
  - 69
exports:
  - ShaderType
  - PackGlCompute
exports-removed: []
codes: []
examples: []
names:
  - texture_storage_3d
downstream:
  - repo: typeshade.github.io
    what: The pages that list the storage textures or the types of a binding. A code search for "texture_storage" on 2026-12-28 returned no file, and it reads the default branch only. Record 0226 in compiler-changes.md when the pin moves.
  - repo: vscode-typeshade
    what: The compiler pin, which brings the name to completion and hover. A code search for "texture_storage" on 2026-12-28 returned no file. Record 0226 in compiler-changes.md.
  - repo: radiance
    what: The indirect light can write its 3D textures in place of 24 buffer copies for each round of the light (engine/shaders/gi.shade.ts, engine/src/units/gi.ts). The waterfall of design record 0114 uses the name for its bed and its mist. Each is work of that repository and not a condition of this change.
---

**Document control**

| Field                         | Record                                                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0226`, `status: draft`. The front matter is the identity and lifecycle authority. `0224` and `0225` are the numbers of open pull requests #3324 and #3335.         |
| Date and attribution          | Written 2026-12-28 by a Claude agent, at the owner's request.                                                                                                                       |
| Request source                | Issue #3341, a need of `typeshade/radiance`. The owner answered "네" on 2026-12-28 to the question whether to write this draft. That is a request to write it and not its approval. |
| Applicability / Effectivity   | The front end, the language service, the WGSL backend, the reflection, the WebGL2 pass program and `typeshade/runtime`. The release version is unassigned.                          |
| Review baseline               | `main` at `7244106d7eb084c1ed034814eff235e4d3f04190`.                                                                                                                               |
| Review and revision authority | Git records the revisions. No pull request is assigned at the time of writing.                                                                                                      |

## What changes

An author can declare a 3D texture that a compute entry writes:

```ts
"use typeshade";
declare const density: texture_storage_3d<"rgba16float", "write">;

@compute([4, 4, 4])
export function fill(id: builtin<"global_invocation_id">): void {
  textureStore(density, id, vec4(1.));
}
```

**Before.** `compile()` refuses it, and the text does not say that the form is missing:

```text
TS8099 declare "density" must be uniform<T>, storage<T>, a texture, a sampler, override<T> or extern<T>.
```

The author packs each texel into a storage buffer by hand. The host then copies the buffer into the
3D texture.

**After.** It compiles to WGSL's own type:

```wgsl
@group(0) @binding(0) var density: texture_storage_3d<rgba16float, write>;
textureStore(density, id, vec4<f32>(1.0));
```

### D1. The type

`texture_storage_3d<F, A>` is the WGSL type of that name.

- `F` and `A` are the formats and the access modes that `texture_storage_2d` takes, with the same
  refusals. `A` is `"write"` when it is omitted. `"read_write"` takes `"r32uint"`, `"r32sint"` and
  `"r32float"` only. `"bgra8unorm"` is `"write"` only and needs its feature.
- `textureStore(t, at, texel)`, `textureLoad(t, at)` and `textureDimensions(t)` take it. `at` is a
  `vec3i` or a `vec3u`. `textureDimensions` gives a `vec3u`.
- A 3D texture has no layers. `textureNumLayers(t)` is refused, and so is a store with a `vec2` and
  a layer.
- The stage rules of a storage texture hold (surface §43): a write is refused in a vertex entry.

### D2. The host

- The reflection gives `textureDim: '3d'` for the binding. The layout of the bind group gets the view
  dimension `3d`.
- On WebGPU, `typeshade/runtime` binds a `Texture` that the host made with
  `{ size: [w, h, d], dimension: '3d', format, storage: true }`. Those options exist today.
- A `Texture` of another dimension is refused at the binding, with both dimensions in the text.

### D3. WebGL2

A compute entry runs on WebGL2 as a pass program. That program holds a storage texture as a memory
root of words, layer after layer (surface §33). The slices of a 3D texture take the same form.

- The pass program reads the texture through a `sampler3D`, and it draws the root back into each
  slice with `framebufferTextureLayer`.
- An access outside the texture follows the rule of the 2D form: a store is dropped, and a load reads
  the nearest texel inside.
- The runtime of the WebGL2 tier makes no 3D `Texture` today. Stage 2 adds it. Until then the tier
  refuses the binding as "not supported yet" (OD-11).
- `rgba8snorm` with a write stays "not supported yet" on this tier, as it is for the 2D form.

### D4. The CPU tier

The CPU tier does not run an entry that reaches a texture today (Rules 8.24 and 11.8). This proposal
does not change that. The refusal names the 3D texture as it names the 2D one.

### D5. What is not in this proposal

- `texture_storage_1d`. No need for it is known (Question 2). Its refusal changes to say "not
  supported yet", as OD-9 asks.
- A 3D storage texture as the parameter that makes a kernel function (Rule 8.22). A
  `texture_storage_2d_array` does not make one either.
- A 3D texture with more than one mip level in `typeshade/runtime`, and `read()` of a slice past the
  first. Both are "not supported yet" today for each 3D texture.
- Atomic operations on a texture.

## Why

**The need.** A fluid grid or a volume of light writes a 3D texture in one pass, and a later pass reads
it through a linear sampler. Issue #3341 gives two cases in `typeshade/radiance` at `c8601e4`:

- The indirect light packs its texels into a storage buffer. It then makes 24 `copyBufferToTexture`
  calls for each round of the light: 4 textures, 2 volumes, 3 copies each.
- The light in the air writes a `texture_storage_2d_array`. A sampler does not filter between the
  layers of an array.

**The cost of the workaround.** It needs a second copy of the volume in memory. For a 128 x 128 x 128
volume of `rgba16float` that is 16 MiB, by arithmetic. It also needs a copy for each write, the
packing by hand and a native call outside the `Device`. The time of a copy is not measured.

**What was measured.** On 2026-12-28, in Chromium 159.0.8154.112 on SwiftShader, in a cloud
container. No hardware GPU ran.

| Question                                                                           | Result                                                                                      |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Tint: a store with a `vec3u` and a `vec3i`, a load, `textureDimensions` as `vec3u` | accepts                                                                                     |
| Tint: a store with a `vec2`, with a `vec2` and a layer, and with the wrong texel   | `no matching call to 'textureStore(…)'`                                                     |
| Tint: `textureNumLayers`, a load on `"write"`, a level on `textureDimensions`      | `no matching call`                                                                          |
| Device: the 16 core formats at `write-only` and `read-only`, view dimension `3d`   | all accepted, as for `2d`                                                                   |
| Device: the formats at `read-write`, view dimension `3d`                           | `r32uint`, `r32sint` and `r32float` only, as for `2d`                                       |
| Tint: `texture_storage_3d<rgba8unorm, read_write>`                                 | accepts, where the device refuses the layout. The refusal of surface §33 is needed here too |
| Device: a 4 x 4 x 4 volume written, then sampled halfway between two slices        | 1.5, the mean of the slices 1 and 2                                                         |
| WebGL2: a draw into each slice of a `TEXTURE_3D`, for the 16 core formats          | 15 are complete. `rgba8snorm` is incomplete (`0x8cd6`)                                      |
| WebGL2: the drawn volume sampled halfway between two slices                        | 1.5                                                                                         |

`bgra8unorm` was not measured at the view dimension `3d`. The implementation measures it on a device
with the feature.

**Alternatives.**

| Alternative                                                     | Why not                                                                                                                              |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Keep the buffer and the copy                                    | The cost above, in each program that writes a volume                                                                                 |
| Let `texture_storage_2d_array` write a 3D texture               | By the WebGPU specification a 3D texture has no `2d-array` view (not measured here), and the name would then mean two things (OD-13) |
| One name for each dimension, such as `texture_storage<"3d", …>` | It is not a WGSL name (Rule 2.1), and two names exist already                                                                        |
| Wait for the WebGL2 runtime and ship both tiers at once         | The need is on WebGPU. Stage 1 refuses the other tier as "not supported yet", which OD-11 permits while the work stays recorded      |

### Questions for the owner

1. **The name.** Does the language take `texture_storage_3d`? Recommended: yes. It is one new name. An
   author who knows `texture_storage_2d` and `texture_3d` learns no new rule. Cost: the language has
   one more type.
2. **The 1D form.** Does `texture_storage_1d` come too? Recommended: no. No program needs it, and a
   `texture_storage_2d` of height 1 or a storage array does its work. Cost: a WGSL type stays without
   a spelling, and its refusal says so.

## Owner's decisions

This proposal reverses no entry.

- **OD-3.** The author states one fact that the compiler cannot know: the binding is a 3D texture. The
  layout, the pass program and the checks are the compiler's work.
- **OD-9 and OD-12.** The refusal today is a gap. The new text of `TS8099` for the 1D form says "not
  supported yet".
- **OD-11 and OD-15.** WebGL2 gets the form through its pass program. Stage 2 is part of this
  proposal.
- **OD-13.** A form with no meaning on a 3D texture, such as `textureNumLayers`, is refused with its
  reason.
- **OD-14.** The new name goes to the owner (Question 1).
- **OD-20.** The declaration carries TSDoc, and go-to-definition opens it.

## Why the compiler cannot do it

The dimension of a texture is a fact of the host's resource. The program must state it, because the
layout of the bind group and the coordinate of each call depend on it.

The compiler could turn a storage buffer into a 3D texture only if it owned the resource. It does not:
the host makes the texture, and a later pass samples it. The copy from the buffer is a call of the
host, outside the program that the compiler reads. So compiler work cannot remove it.

The downstream issue is #3341. It gives the workaround and its count of copies. It gives no time
measurement on a device, which `README.md` (A need from a downstream repository) asks for. That is
an open point of this draft.

## What it touches

- **Name `texture_storage_3d`.** WGSL's, in `src/__api__/author-names.md`.
- **Rule 11.11.** The program runtime of the WebGL2 tier makes and binds a 3D `Texture` (stage 2).
- **Surface §33.** The type, the 3D row of the calls and the WebGL2 paragraph.
- **Surface §36.** Its list of what is not here names the storage 1D and 3D textures.
- **Surface §42 and §46.** The coordinate of a 3D storage texture and what `textureDimensions` gives.
- **Surface §69.** What the runtime binds on each tier.
- **Export `ShaderType`.** The `dim` of its `storage-texture` member gains `'3d'`.
- **Export `PackGlCompute`.** The `dim` of a storage texture gains `'3d'`.
- **No code.** `TS8002` and `TS8099` keep their numbers. The text for `texture_storage_1d` changes.
- **No example.** The cases go into the compile gate (`scripts/compile-gate.ts` and
  `scripts/compute-case.ts`), as they do for the 2D form.
- **Documents that change with it and are no criterion.** Appendix A of `docs/language-design.md`,
  `docs/roadmap.md` row 13c, `docs/capability-coverage.md` and the list `STORAGE_1D_3D` of
  `src/core/spec-conformance/coredef-texture-overloads.test.ts`. The two gap rows point at the closed
  issue #162 today.

**Stages.** Each stage is one pull request.

1. **The language and WebGPU.** D1, D2 and the refusals of D3 and D5.
2. **WebGL2.** The pass program with a 3D root, and a 3D `Texture` in the runtime of that tier.

**Validation evidence that the implementation owes:**

- Both halves (Rule 12.7) on the same sources: each accepted form of D1 with its hover, and each refusal
  with its code and text.
- The compile gate: Tint takes each accepted form, and a device builds the layout for each pair of
  format and access.
- A run on WebGPU that writes a volume and samples it between two slices.
- Stage 2: the same run on WebGL2 gives the same values, with a size whose three sides differ.
- The emit of the 2D forms does not change by a byte.

### Draft impact estimate

- **Technical work.** `dim` is `'2d' | '2d-array'` in the IR, and several places choose with a test
  for `'2d-array'` alone (`src/core/backends/wgsl/spelling.ts`, `src/compiler/ts/written-context.ts`,
  `src/compiler/ts/lower/expression-call/storage-depth.ts`,
  `src/core/passes/gl-compute/storage-textures.ts`). Each would read `'3d'` as 2D with no error, so
  each becomes a `switch` that the type checker holds complete.
- **Compatibility.** A program that compiles today compiles to the same text. A file that declares its
  own type of that name is not searched for.
- **Dependencies and tools.** None.
- **Bundle size.** Unknown. The compiler grows by the type and its texts, and
  `typeshade/runtime` grows in stage 2.
- **Duration and cost.** Unknown.
- **Downstream effort.** The front matter lists it. The change in `typeshade/radiance` is optional.

### Independent review record

No review has run yet. The owner decides after it (`README.md`, Independent review).

### Approval and plan record

This record does not yet apply. Acceptance needs the owner's answers to Questions 1 and 2 and the
independent review.

### Configuration and validation record

This record does not yet apply. Delivery needs the evidence listed above, with the commits and the
configuration that it ran on.

## What it owes downstream

- **typeshade.github.io.** Read the pages that list the types of a binding, and add the name where the
  2D form stands. Not read for this draft.
- **vscode-typeshade.** The pin. The name comes with the ambient library. Not read for this draft.
- **radiance.** The pin, and then the choice of that repository to write its volumes directly.

No downstream work has started.
