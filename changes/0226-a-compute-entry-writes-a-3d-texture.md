---
id: '0226'
title: A compute entry writes a 3D texture, with WGSL's texture_storage_3d
status: implemented
rules:
  - '8.23'
  - '11.11'
surface:
  - 33
  - 36
  - 42
  - 46
  - 65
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

| Field                         | Record                                                                                                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0226`, `status: implemented`. The front matter is the identity and lifecycle authority. `0224` and `0225` are the numbers of open pull requests #3324 and #3335.                                 |
| Date and attribution          | Written 2026-12-28 UTC by a Claude agent, at the owner's request.                                                                                                                                                 |
| Request source                | Issue #3341, a need of `typeshade/radiance`. The owner answered "네" on 2026-12-28 to the question whether to write this draft. The owner accepted the proposal on 2026-12-28 (KST), as the approval record says. |
| Applicability / Effectivity   | The front end, the language service, the WGSL backend, the reflection, the WebGL2 pass program and `typeshade/runtime`. The release version is unassigned.                                                        |
| Review baseline               | `main` at `7244106d7eb084c1ed034814eff235e4d3f04190`.                                                                                                                                                             |
| Review and revision authority | Git records the revisions. The pull request is #3348.                                                                                                                                                             |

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
- Stage 1 adds a check of the dimension. A runtime `Texture`, or a view of one, whose dimension is not
  that of the storage binding is refused at the binding, with both dimensions in the text. Today only
  WebGPU's own validation refuses it, when the bind group is made. The check covers the storage
  bindings of all three dimensions. A sampled binding and a host's own `GPUTexture` keep WebGPU's
  validation.
- `rgba8snorm` with `storage: true` cannot be made on WebGPU today, in 2D or 3D. The runtime always asks
  for the render usage, and the format does not have it. This proposal does not change that.

### D3. WebGL2

A compute entry runs on WebGL2 as a pass program. That program holds a storage texture as a memory
root of words, layer after layer (surface §33). The slices of a 3D texture take the same form.

- The executor reads the texture into the root through a `sampler3D` before the first pass. It draws the
  root back into each slice with `framebufferTextureLayer` after the last.
- An access outside the texture follows the rule of the 2D form: a store is dropped, and a load reads
  the nearest texel inside.
- The runtime of the WebGL2 tier makes no 3D and no array `Texture` today, and it refuses a
  `texture_storage_2d_array` binding for that reason. In stage 1 it refuses the 3D binding in the same
  way, as "not supported yet" (OD-11).
- Stage 2 makes the 3D `Texture` on that tier. This table is its scope:

| Use of a 3D `Texture` on WebGL2                   | In stage 2                              |
| ------------------------------------------------- | --------------------------------------- |
| `device.texture()` with `dimension: '3d'`         | Yes, with one mip level                 |
| A storage binding of a compute entry              | Yes                                     |
| A sampled `texture_3d` binding of a compute entry | Yes                                     |
| A sampled `texture_3d` binding of a draw          | Yes, since a picture reads the volume   |
| `resize()`, `destroy()`                           | Yes. `resize()` keeps the depth         |
| `read()` and `readFloats()`                       | The first slice, as on WebGPU           |
| `write()`                                         | "Not supported yet", as on WebGPU today |
| An array `Texture`                                | "Not supported yet", as today           |

- `rgba8snorm` with a write stays "not supported yet" on this tier, as it is for the 2D form.

### D4. The CPU tier

The CPU tier does not run an entry that reaches a texture today (Rules 8.24 and 11.8). Issue #3341 asks
that it runs this one. This proposal declines that part: the gap is one of every texture kind, and not
of the dimension. The refusal names the binding, as it does for the 2D form.

### D5. What is not in this proposal

- `texture_storage_1d`. No need for it is known (Question 2). Its two refusals change to say "not
  supported yet", as OD-9 asks: `TS8099` in a `declare`, and `TS8002` on a parameter, which suggests
  `texture_storage_2d` today.
- **A 3D storage texture as a parameter of a kernel function.** It makes no kernel function, as a
  `texture_storage_2d_array` makes none (Rule 8.22). Beside an array parameter it is refused as "not
  supported yet", with a sentence in Rule 8.23 and surface §65. Without the refusal the call would run
  on the CPU and drop the third coordinate with no word, against OD-13. The array form has that fault
  today, which is issue #3349.
- A 3D texture with more than one mip level in `typeshade/runtime`. It is "not supported yet" today for
  each 3D texture. Issue #3341 asks for two levels as the source and the target of a pass. This
  proposal declines that part. Two textures serve a pass in its place.
- `read()` of a slice past the first.
- Atomic operations on a texture.

Issue #3341 stays open for the parts that are declined here: the CPU tier and the mip levels.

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

3. **The measurement.** `README.md` asks for a time of the workaround on a device before a language change
   for a downstream need. Does the acceptance wait for it? Recommended: no. The time does not decide the
   form: no compiler work gives a 3D texture that an entry writes. The owner's desktop measures it with
   the first use in `typeshade/radiance`. Cost: the gain in time is unknown at acceptance.

**The answers.** The owner answered on 2026-12-28 (KST): "네 세 가지 모두 추천대로 하고 CI 통과하면 병합해주세요".

1. The language takes the name `texture_storage_3d`.
2. `texture_storage_1d` does not come.
3. The acceptance does not wait for the time on a device. The first use in `typeshade/radiance` measures
   it.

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
- **OD-14.** The new name went to the owner, who accepted it (Question 1).
- **OD-20.** The declaration carries TSDoc, and go-to-definition opens it.

## Why the compiler cannot do it

The dimension of a texture is a fact of the host's resource. The program must state it, because the
layout of the bind group and the coordinate of each call depend on it.

The compiler could turn a storage buffer into a 3D texture only if it owned the resource. It does not:
the host makes the texture, and a later pass samples it. The copy from the buffer is a call of the
host, outside the program that the compiler reads. So compiler work cannot remove it.

The downstream issue is #3341. It gives the workaround and its count of copies. It gives no time
measurement on a device, which `README.md` (A need from a downstream repository) asks for. That is
an open point that the owner accepted (Question 3).

## What it touches

- **Name `texture_storage_3d`.** WGSL's, in `src/__api__/author-names.md`.
- **Rule 8.23.** The refusal of a 3D storage texture as a kernel's parameter (stage 1).
- **Rule 11.11.** The check of the dimension (stage 1), and the 3D `Texture` of the WebGL2 tier
  (stage 2).
- **Surface §33.** The type, the 3D row of the calls and the WebGL2 paragraph.
- **Surface §36.** Its list of what is not here names the storage 1D and 3D textures.
- **Surface §42 and §46.** The coordinate of a 3D storage texture and what `textureDimensions` gives.
- **Surface §65.** The kernel parameters that are refused.
- **Surface §69.** What the runtime binds on each tier.
- **Export `ShaderType`.** The `dim` of its `storage-texture` member gains `'3d'`.
- **Export `PackGlCompute`.** The `dim` of a storage texture gains `'3d'`.
- **No code.** `TS8002` and `TS8099` keep their numbers. The text for `texture_storage_1d` changes.
- **No example.** The cases go into the compile gate (`scripts/compile-gate.ts` and
  `scripts/compute-case.ts`), as they do for the 2D form.
- **Documents that change with it and are no criterion.** Appendix A of `docs/language-design.md`,
  `docs/roadmap.md` row 13c, `docs/capability-coverage.md` and the list `STORAGE_1D_3D` of
  `src/core/spec-conformance/coredef-texture-overloads.test.ts`, and the handle types of
  `packages/mcp/skills/typeshade/references/language.md`. The two gap rows point at the closed
  issue #162 today.

**Stages.** Each stage is one pull request.

1. **The language and WebGPU.** D1, D2, the refusals of D3 and D5, and the pass program with a 3D root.
2. **WebGL2.** The 3D `Texture` in the runtime of that tier, by the table of D3.

**Validation evidence that the implementation owes:**

- Both halves (Rule 12.7) on the same sources: each accepted form of D1 with its hover, and each refusal
  with its code and text.
- The compile gate: Tint takes each accepted form, and a device builds the layout for each pair of
  format and access.
- A test that a kernel function with a 3D storage texture is refused in both halves, and that no store is
  lost.
- A run on WebGPU that writes a volume and samples it between two slices.
- Stage 2: the same run on WebGL2 gives the same values, with a size whose three sides differ.
- The emit of the 2D forms does not change by a byte.

### Draft impact estimate

- **Technical work.** `dim` is `'2d' | '2d-array'` in the IR, and several places test for `'2d-array'`
  or `'2d'` alone. Each would read `'3d'` wrongly with no type error, so each becomes a `switch` that
  the type checker holds complete:
  - The identity of the type: `typeKey` in `src/core/ir/types.ts`. A 3D type would take the key of
    the 2D type.
  - The front end: `src/compiler/ts/written-context.ts`,
    `src/compiler/ts/lower/expression-call/storage-depth.ts` and
    `src/compiler/ts/host-face/kernel-params.ts`.
  - The backends and passes: `src/core/backends/wgsl/spelling.ts`,
    `src/core/passes/gl-compute/storage-textures.ts`, and `TEXTURE_MEASURES` in
    `src/core/passes/derivative-rewrite/purity.ts`.
  - The executor and the runtime: `src/core/gl-compute/storage-textures.ts`,
    `src/runtime/gl/binding-values.ts` and `src/core/cpu-texture.ts`.
  - The editor: the tag in `src/language-service/ambient/texture-types.ts` is a boolean for the array
    and needs a third value. The calls are in `src/language-service/ambient/texture-access.ts`, and
    the texts are under `src/language-service/docs/`.
- **Compatibility.** A program that compiles today compiles to the same text. A file that declares its
  own type of that name is not searched for.
- **Dependencies and tools.** None.
- **Bundle size.** Unknown. The compiler grows by the type and its texts, and
  `typeshade/runtime` grows in stage 2.
- **Duration and cost.** Unknown.
- **Downstream effort.** The front matter lists it. The change in `typeshade/radiance` is optional.

### Independent review record

**Review 1.** Reviewer: a Claude agent that did not write the proposal. Date: 2026-12-28 UTC.
Revision reviewed: `773e737db`. Verdict: the direction holds, and no entry is reversed. The reviewer
ran the browser measurement again, and each result of the table was the same.

| #   | Finding                                                                                            | Answer                                                                               |
| --- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1   | Blocks. A kernel function would take a 3D storage texture on the CPU and lose the third coordinate | Fixed: D5 refuses it. The fault of the array form is issue #3349                     |
| 2   | D2 gave a check of the dimension as present. None exists                                           | Fixed: stage 1 adds it, and D2 gives its reach                                       |
| 3   | The list of places that read `'3d'` as 2D was incomplete                                           | Fixed in the draft impact estimate                                                   |
| 4   | Two requests of #3341 were declined with no word                                                   | Fixed: D4 and D5 name them                                                           |
| 5   | Stage 2 had too little scope for its own evidence                                                  | Fixed: the table of D3                                                               |
| 6   | The workaround has no measurement on a device                                                      | Open. No hardware GPU is in reach of the session. The owner accepted it (Question 3) |
| 7   | The 1D refusal has two texts                                                                       | Fixed: D5 names both                                                                 |
| 8   | `rgba8snorm` with `storage: true` cannot be made on WebGPU                                         | Kept, and named in D2: the 2D form has the same gap                                  |
| 9   | The words on the executor and on the CPU tier's refusal were not exact                             | Fixed in D3 and D4                                                                   |
| 10  | The timezone and the pull request were missing                                                     | Fixed                                                                                |

The answers to the five questions:

- An author learns one WGSL name and a `vec3` coordinate.
- The compiler cannot do it, since the dimension belongs to the host's resource.
- No rule conflicts. OD-13 holds with the fix of finding 1.
- The example before and after is in "What changes".
- The language loses nothing. A program that writes a volume loses the packing, the second buffer and
  the copies.

### Approval and plan record

The owner answered the three questions on 2026-12-28 (KST), as recorded under them, and asked for the merge
when the required checks are green. The merge of this proposal with `status: accepted` records the
acceptance. Stage 1 is implemented (the record below). Stage 2 is implemented (the record below), so the status is
`implemented`.

### Configuration and validation record

**Stage 1** (branch `claude/magical-galileo-vet7tx`, 2026-12-28): D1, D2, the refusals of D3 and D5, and
the pass program with a 3D root. Commits `7ba916bd8` (issue #3349), `3cc9d27fe` (the stage),
`8111d3f2f` (accessor parameter names, Rule 3.2) and `f7c720b22` (the findings of two independent
reviews) and `01f1a1fec` (the editor change kept to storage textures). `8ab844571` and `8cd771d88` move two tables out of `type-map.ts` first. A Claude sub-agent
wrote the implementation.

Checks, on 2026-12-28 with Bun 1.5.0 and Chrome for Testing 159.0.8154.112 on SwiftShader:

1. Both halves of each accepted form and each refusal: `src/compiler/ts/storage-texture-3d.test.ts`.
2. `bun run gate:compile` at the tree of `f7c720b22`, `AGENTS.md` apart: 676 examples, no failure.
3. Its volume leg (`scripts/volume-arm.ts`): a compute entry writes a 5 by 3 by 4 volume on WebGPU and on
   the WebGL2 pass program, and both give the computed texels. A second entry on WebGPU samples the
   volume linearly between two slices and reads the mean of them.
4. The same leg builds a pipeline at view dimension 3d for each format and access that the language
   accepts: 36 pairs, `bgra8unorm` write among them. A bind group is built for each but `rgba8snorm`,
   which no 3D texture with `storage: true` can have.
5. Seven planted faults of the 3D arithmetic, the sampler and `TEXTURE_MEASURES`: a unit test fails for
   each, and the volume leg fails for five. It cannot see a dropped depth bound of a store, and it has no
   `textureDimensions` under a derivative.
6. `bun run gate:boundary`: every number is under its ceiling.

Not run: a device with a real GPU. The whole unit suite and the user journeys are not part of this record.

Deviations and open items:

- The 3D overloads of `textureLoad`, `textureStore` and `textureDimensions` come before the 2D ones, so
  the editor's own error on a wrong 2D coordinate is `TS2769`. For a storage texture it is hidden beside
  `TS8041`, and the error of another argument stays. A sampled texture keeps it, as on `main`. Disposition:
  closed.
- The executed runs are a leg of the compile gate. No program joined `scripts/compute-case.ts` in stage 1, which "What
  it touches" names: each program there is compared on the WebGL2 runtime, and that refused 3D.
  Disposition: closed, stage 2 adds the program case `volume`.
- A `Texture` of one layer on a `texture_storage_2d_array` binding is now a `TypeError` at the binding. A
  review measured that WebGPU's validation refused it before, so only the words change. Disposition:
  closed.
- Beyond the proposal, from the reviews: a storage texture name with no type arguments says that it needs
  a format; a vertex entry's refusal writes `textureDimensions` and `textureNumLayers` as the author does;
  a kernel loop that stores into a 3D storage texture gets no 2D address advice (Rules 2.1 and 12.5).
  Disposition: closed.
- Stage 2, the 3D `Texture` of the WebGL2 tier. Disposition: closed by stage 2.

**Stage 2** (branch `claude/magical-galileo-vet7tx`, 2026-12-28): the 3D `Texture` of the WebGL2 tier by the
table of D3. A Claude sub-agent wrote the implementation.

- `device.texture({ size, dimension: '3d', format })` makes one mip level on `TEXTURE_3D`. The draw programs
  take a `sampler3D`, which `glStageOf` of `src/core/manifest/gl-stage.ts` did not admit.
- Formats, measured on 2026-12-28 with the headless shell 1243 of Playwright on SwiftShader, on a 5 by 3 by 4
  texture: WebGL2 creates each colour format. It attaches a slice of each to a framebuffer except `r8snorm`,
  `rg8snorm` and `rgba8snorm`. It refuses each depth format. A linear sample between two slices gave the mean
  for the 8-bit normalized formats and `r16float`, `rg16float`, `rgba16float`, `r32float`, `rg32float` and
  `rgba32float`. It was not measured for `rgb10a2unorm` and `rg11b10ufloat`.

Checks of stage 2 are in the body of its pull request, with the commit that each ran on. The unit tests are
`src/runtime/gl-volume-texture.test.ts`, `src/rhi/webgl2-volume.test.ts` and
`src/runtime/gl-compute-textures.test.ts`. The volume leg writes, samples and draws the volume through
`typeshade/runtime` on WebGPU and on WebGL2, and the program case `volume` of `scripts/compute-case.ts` holds
WebGL2 to WebGPU.

Deviations of stage 2:

- `generateMipmaps()` on a 3D texture does nothing and is no `TypeError`, since Rule 11.11 says so for a
  texture of one level, and WebGPU does the same. Disposition: closed.
- A draw takes a host `WebGLTexture` made for `TEXTURE_3D` on a `texture_3d` binding, as a compute entry
  does. Disposition: closed.
- A 3D `Texture` as a kernel function's 2D texture is refused on every tier. Before, the CPU tier read and
  wrote its first slice with no error (measured on 2026-12-29), and WebGPU gave a validation error. The fix
  is a commit of its own, `Change: none, OD-13`. Disposition: closed.
- A draw with a `texture_cube` binding has no WebGL2 program, as before this change. A draw with a
  `texture_2d_array` binding has one, and it binds what it is given as `TEXTURE_2D`. It draws black with no
  exception, for a runtime 2D `Texture` (no GL error) and for a host `WebGLTexture` of `TEXTURE_2D_ARRAY`
  (`INVALID_OPERATION`). Measured on 2026-12-29 on SwiftShader. It has been so since change 0054
  (`cc776b9c9`, 2026-10-06). Disposition: open, not in this proposal. Next action: the orchestrating
  session decides on an issue.
- Found by the review of this stage on a real WebGL2 context, and fixed: a native texture of the wrong
  target in a 3D slot drew the volume of an earlier draw. `bindTexture` failed (`INVALID_OPERATION`) and the
  earlier texture stayed on the unit. A 3D texture's `.texture` in a 2D slot did the same within a pass. Now
  a draw and a pass program bind `null` to the target first, so a wrong target reads black. The `.texture`
  of a runtime `Texture` of the other dimension is now the `TypeError` of the `Texture` itself, in a draw and
  in a compute entry. Disposition: closed.

## What it owes downstream

- **typeshade.github.io.** Read the pages that list the types of a binding, and add the name where the
  2D form stands. Not read for this draft.
- **vscode-typeshade.** The pin. The name comes with the ambient library. Not read for this draft.
- **radiance.** The pin, and then the choice of that repository to write its volumes directly.

No downstream work has started.
