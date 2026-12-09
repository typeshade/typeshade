---
id: '0177'
title: A host makes a texture of several mip levels, fills the levels, samples them with a mip filter and LOD clamps, and reads or draws into one level, on all three tiers
status: draft
rules:
  - '11.11'
  - '11.14'
surface:
  - 15
  - 46
  - 69
exports:
  - Texture
  - TextureOptions
  - SamplerOptions
  - TextureView
  - Frame
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API reference pages of `Texture`, `TextureOptions`, `SamplerOptions` and `Frame`, in English and in Korean, and the pages that quote surface §15, §46 and §69. Not searched. Each follows the new text. compiler-changes.md records 0177
  - repo: vscode-typeshade
    what: The skill's references/host.md bullets on `device.texture()`, `device.sampler()` and `texture.read()`. Not searched. compiler-changes.md records 0177
---

<!-- doc-refs: skip-file — a draft proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0177, `status: draft`. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Date and attribution          | 2026-12-09, UTC (the drafting date). A Claude Code session drafted it for the orchestrating session. Three Sonnet sub-agents took the measurements and the code reading that this text cites. The need comes from issue #637 and from the scratch ocean of draft pull request #2146 (`scratch/ocean/REPORT.md`, findings 2 and 3, section 8). This row is attribution, not approval.                                                                                                                                |
| Applicability / Effectivity   | `src/runtime/resources.ts`, `src/runtime/gl-draw/texture.ts`, `src/runtime/gl-draw/sampler.ts`, `src/runtime/option-keys.ts`, `src/runtime/device/texture-options.ts`, `src/runtime/program.ts`, `src/runtime/runtime/frame.ts`, `src/rhi/rhi.ts`, `src/rhi/webgpu.ts`, `src/rhi/webgl2.ts`, `src/rhi/webgl2/`, `src/rhi/cpu/`, `src/core/cpu-texture.ts`, `src/core/gl-compute/storage-textures.ts`, Rule 11.11 and surface §69. Targets: WebGPU, WebGL2 and CPU tiers of `Device`. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `abddb2bf1`. Every "today" claim was read at that commit on 2026-12-09.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Review and revision authority | No pull request number is assigned in this text. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it.                                                                                                                                                                                                                                                                                                                   |

Labels. **Fact** is read in the tree at the baseline. **Measured** is run on 2026-12-09, with the configuration given. **Specification** is read in WGSL, WebGPU or GLSL ES 3.00 and not run here. **Inference** is the drafter's reading. **Proposal** is not implemented. **Question** goes to the owner.

## What changes

A texture that the runtime owns has one mip level today. A host cannot make a chain, fill it, sample it with a mip filter, or read one level. The scratch ocean wrote three footprint fades and a roughness transfer by hand because of this. Its next step (a froxel grid, temporal anti-aliasing, bloom) needs a chain and a way to write each level.

This proposal adds, for a 2D texture of one layer, on the WebGPU, WebGL2 and CPU tiers:

1. `TextureOptions.mipLevelCount` and `Texture.mipLevelCount`.
2. `SamplerOptions.mipmapFilter`, `lodMinClamp` and `lodMaxClamp`.
3. `Texture.view({ baseMipLevel, mipLevelCount })`, a `TextureView` that a binding or a pass target accepts.
4. `frame.generateMipmaps(texture)` and `texture.generateMipmaps()`, with one exact filter rule on all tiers.
5. `texture.read({ mipLevel })` and `texture.readFloats({ mipLevel })`.
6. Levels in the CPU texture, so that `textureLoad` and `textureDimensions` give the right level in a kernel.

No new author-facing name is proposed (`names: []`). Question 1 asks about `textureNumLevels`. A layered, 3D, cube or multisampled texture is out of scope. So are copies between textures, compressed uploads and anisotropy (issue #637).

### Facts at the baseline

#### The shader side (measured on 2026-12-09, `compile()` and the language service, by a Sonnet sub-agent)

- F1. A shader can already write the level forms. `textureSampleLevel(t, s, uv, 2.0)` gives `textureSampleLevel(t, s, uv, 2.0)` on WGSL and `textureLod(t, uv, 2.0)` on GLSL ES 3.00. It compiles in a fragment, a vertex and a compute entry.
- F2. `textureLoad(t, c, level)` gives `textureLoad(t, vec2<i32>(1, 2), 2u)` and `texelFetch(t, ivec2(1, 2), int(2u))`. `textureDimensions(t, level)` gives `textureDimensions(t, 1u)` and `uvec2(textureSize(t, int(1u)))`. Surface §46 (A mip level on the size query) records this.
- F3. A level that is fractional or negative, or of the wrong integer type, is refused with `TS8041`. Both halves give the same code and text. The text for `1.5` is: "A texture mip level must be a whole number of 0 or more, got 1.5. WGSL rejects a fractional or negative one and GLSL ES 3.00 silently rounds it, so the two targets would disagree."
- F4. `textureSample` and `textureSampleBias` in a compute or a vertex entry are refused with `TS8099` ("is only valid in a fragment shader"). This is Rule 8.3. `textureSampleGrad` and `textureSampleLevel` are valid in any stage.
- F5. `textureSample` in a non-uniform branch is accepted, and the compiler rewrites it to `textureSampleGrad` with hoisted derivatives (Rule 8.5). In a loop with a non-uniform bound it gives `TS8052`, and `textureSampleLevel` in the same loop is accepted.
- F6. `textureNumLevels` is refused with `TS8004` ("Unknown function"). The editor gives the same text. Surface §36 lists it under "Not here, by the audit's word". GLSL ES 3.00 has no `textureQueryLevels` (F27).
- F7. A storage texture has no level. `textureStore(dst, c, 1, v)` and `textureDimensions(dst, 1)` give `TS8019`.
- F8. The CPU oracle gives `[0, 0, 0, 1]` for every `textureSample*` and `[1, 1]` for an unbound `textureDimensions` (`GPU_STUBS` in `src/core/cpu-runtime/gpu-stubs.ts`). A kernel with a real `CpuTexture` (change 0077) loads and stores for real. `textureLoad` on a 4×4 `CpuTexture` gives the same texel at level 0 and level 2, and `textureDimensions(t, 1)` gives `[4, 4]` (`cpuTextureCall` in `src/core/cpu-texture.ts`). Both drop the level. WGSL gives a smaller level for both. The oracle does not follow WGSL here.
- F9. The editor adds `typescript 2769` to a plain `textureSampleLevel` on a `texture_depth_2d`, where `compile()` gives `TS8099` only. This is a Rule 12.7 gap that predates this proposal. This proposal does not close it. The hover of `textureDimensions` says "base mip level" where the call takes an optional level.

#### The host side (read from code)

- F10. `TextureOptions` has `size`, `format`, `dimension`, `sampleCount` and `storage` (`src/runtime/resources.ts`). `TextureImpl` passes no mip count to `createTexture`. `RhiTextureDesc` has no `mipLevelCount` (`src/rhi/rhi.ts`). `RhiTexture` has `width`, `height` and `format`.
- F11. `SamplerOptions` has `filter`, `address` and `compare`. `SamplerImpl` and `GlSamplerImpl` set `magFilter`, `minFilter` and `mipmapFilter` from `filter`. `RhiSamplerDesc` already has `mipmapFilter`. It has no LOD clamp.
- F12. The WebGPU backend passes `mipmapFilter` through. The WebGL2 backend does not read it. `createSampler` in `src/rhi/webgl2.ts` maps `minFilter` to `NEAREST` or `LINEAR` only (a test in `src/rhi/webgl2-device.test.ts` pins this). `texStorage2D` is called with one level (`createTexture` in `src/rhi/webgl2.ts`).
- F13. A sampled binding, a storage binding and a render target all take `TextureImpl.view()`, which is `createView` with no descriptor (`src/runtime/program.ts`, `src/runtime/runtime/frame.ts`). On WebGPU that view has every level. A storage binding or an attachment of a view with more than one level is refused by WebGPU (Specification, not measured here). So a texture of several levels cannot be a storage binding or a target today.
- F14. `read()` calls `readTexture`, which copies level 0 of layer 0 (`src/rhi/webgpu.ts`). The JSDoc says "first layer or slice". It never says "level 0". On WebGL2 the readback binds level 0 as a literal (`src/rhi/webgl2/texel-readback.ts`). `resize()` makes a new texture with the same format and layers and drops the view. What the texture held is gone.
- F15. The tiers differ in kind. `TextureImpl` serves the WebGPU and CPU RHIs. `GlTextureImpl` (`src/runtime/gl-draw/texture.ts`) serves WebGL2 and does not extend it. The CPU RHI binds buffers only. It refuses a texture binding and a sampler binding ("which the CPU tier does not support yet (Rule 8.24, Rule 11.7)", `src/rhi/cpu/device.ts`). `CpuTexture` of the CPU RHI is one flat byte array. The core `CpuTexture` of a kernel (`src/core/cpu-texture.ts`) has no filtering ("a sampled read keeps the stub contract").
- F16. A WebGL2 storage texture is a pass program over word textures (change 0054, Rule 10.5). `imageIn` and `imageOut` in `src/core/gl-compute/storage-textures.ts` attach and read level 0 only.
- F17. `changes/0050-texture-write.md` is a draft of 2026-10-05. It already proposes `mipLevelCount`, `Texture.write({ layer, level })`, `generateMipmaps()` and level views, for WebGPU only. Its text is stale against `main` in these ways: it says the runtime runs on WebGPU only, it names `rt.texture()`, it does not know `GlTextureImpl`, the RHI (change 0120) or the CPU texture of kernels, and its bundle estimate is of 2026-10-05. `changes/0174-device-frames.md` (Decision 5) says mip levels "land on the shared `Texture` and on the RHI".
- F18. The coverage table (`docs/capability-coverage.md`) has these mip rows: `GPUTexture.mipLevelCount` and `GPUTextureDescriptor.mipLevelCount` (gap on WebGL2, planned on WebGPU), `GPUTextureViewDescriptor.baseMipLevel` and `mipLevelCount` (raw on WebGPU, gap on WebGL2), `GPUSamplerDescriptor.lodMinClamp` and `lodMaxClamp` (raw on both), `GPUSamplerDescriptor.mipmapFilter` and `GPUMipmapFilterMode` (gap, #645), `GPUTexelCopyTextureInfo.mipLevel` (gap, #645).
- F19. The RHI conformance suite has 36 cases. `linear-minification` (`src/rhi/rhi-conformance/filtered-frame.ts`) uses `mipmapFilter: 'nearest'` and one level, so it pins the absence of mips. A case is a pair of files, `<case>.ts` and `<case>.test.ts`.

#### WebGL2 (measured on 2026-12-09)

Configuration: Chromium of `/opt/pw-browsers/chromium`, `WebGL 2.0 (OpenGL ES 3.0 Chromium)`, ANGLE on SwiftShader (Vulkan 1.3.0, SwiftShader Device (Subzero)), flags `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`. A sub-agent ran it. The scripts are not kept in the repository. The implementing pull request re-measures with a script that it keeps (Rule 13.3).

- F20. `texStorage2D` with a full chain works for every format of `src/rhi/webgl2/format.ts`. Level sizes are `max(1, floor(size / 2^n))`, as in WebGPU, for `5×3` (3 levels) and `100×37` (7 levels). A count that is too high gives `INVALID_OPERATION`.
- F21. `generateMipmap` works only for a format that is colour-renderable and filterable. Without an extension it works for the 8-bit unorm formats, `rgba8unorm-srgb` and `rgb10a2unorm`. The 16-bit float formats need `EXT_color_buffer_half_float` or `EXT_color_buffer_float`. `rg11b10ufloat` needs `EXT_color_buffer_float`. The 32-bit float formats need `EXT_color_buffer_float` and `OES_texture_float_linear`. It fails with `INVALID_OPERATION` for snorm, integer and depth formats.
- F22. Where both dimensions of the source level are even, `generateMipmap` matches the 2×2 box mean. Where a source dimension is odd it does not. The error is up to 120 of 255 on the test pattern. The driver result matches a bilinear sample at the destination texel centre within 0.5. The specification leaves the filter undefined, so another driver can differ.
- F23. Rendering into level `n` through `framebufferTexture2D(…, n)` works, with the viewport at the level size. Sampling the same texture while one level is attached fails at draw time with `INVALID_OPERATION`, whatever the sampler says. The check uses the texture's `TEXTURE_BASE_LEVEL` to `TEXTURE_MAX_LEVEL`. Setting `BASE_LEVEL = MAX_LEVEL = n − 1` with `texParameteri` and then attaching level `n` works. A manual chain gave 128, 64, 32, 16 as expected.
- F24. `TEXTURE_MIN_LOD` and `TEXTURE_MAX_LOD` are sampler parameters (`samplerParameterf`). `MIN_LOD > MAX_LOD` is accepted and `MAX_LOD` wins. WebGPU forbids that case. `TEXTURE_LOD_BIAS` does not exist (`INVALID_ENUM`). A `LINEAR` or `NEAREST` min filter on a texture with mips samples level 0.
- F25. The WebGPU pair (`minFilter`, `mipmapFilter`) maps to one GL min filter: (nearest, nearest) is `NEAREST_MIPMAP_NEAREST`, (linear, nearest) is `LINEAR_MIPMAP_NEAREST`, (nearest, linear) is `NEAREST_MIPMAP_LINEAR`, (linear, linear) is `LINEAR_MIPMAP_LINEAR`.
- F26. `LINEAR_MIPMAP_LINEAR` returns black for integer and depth formats, and for the 32-bit float formats without `OES_texture_float_linear`. `NEAREST_MIPMAP_NEAREST` works for all of them.
- F27. In GLSL ES 3.00, `textureLod`, `texelFetch(t, c, lod)`, `textureSize(t, lod)` and `textureGrad` compile and run in the fragment stage. `textureLod` also runs in the vertex stage. `textureQueryLevels` and `textureQueryLod` do not compile ("no matching overloaded function found"), and the extension `GL_ARB_texture_query_levels` is not accepted. The level count can reach a GLSL shader only as a uniform.
- F28. Implicit LOD in a fragment shader picks levels 0, 1, 2 and 3 for viewports of 16, 8, 4 and 2 pixels over a 16-texel texture. For ratios that are not powers of two the measured LOD is about 0.015 low.
- F29. `texelFetch` with a `lod` past the chain returns the last level on this context. A WGSL `textureLoad` past the chain returns an "invalid texel" (Specification, not measured here: WebGPU does not run in the scratch Chromium without a secure origin, and no WebGPU measurement was made). With `BASE_LEVEL` above 0, `texelFetch` on SwiftShader behaves as base + max(lod, base), which looks like a driver defect. `textureLod` and `textureSize` are correct.

The measurement did not run on WebGPU. Every WebGPU claim below that is not a Fact of the code is a Specification claim, and the implementing pull request measures it on Dawn before a test holds it (Rule 11.2, Rule 13.3).

## Why

The ocean measured the need. A texture with one level forced shader code to do what a sampler does. The code fades by pixel footprint (`dpdx`-based), transfers the lost slope variance to a roughness, and fades vertex displacement by grid spacing. A chain of hand-made textures would need one binding for each level. The froxel grid, the temporal anti-aliasing history and the bloom all use a chain or a single chosen level.

Most of the shader side exists (F1, F2). The gap is the host: no mip count, no way to fill a level, no sampler filter between levels on WebGL2, no view of one level, no read of one level. Issue #637 groups these.

Alternatives considered:

- **Leave the host to the escape hatch.** `Texture.texture` is the `GPUTexture` or `WebGLTexture` (Rule 11.17). A host on WebGPU makes a chain and views today. A host on WebGL2 has no typed route (F12, F18), and `Texture.texture` on WebGL2 holds a texture with one level (F12). OD-15 asks for parity. This does not give it.
- **Do only the WebGPU part, as 0050 does.** OD-15 puts WebGL2 parity before the first release. 0050's text names no WebGL2 form (F17). This does not follow OD-15.
- **Let the compiler pick the mip count.** The compiler does not own the texture. The host makes it, and a shader cannot know how many levels a host texture has (F6, F27). The count is data the host states.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3. No new author-facing name is proposed. Question 1 recommends none.
- OD-9. The compiler and the runtime may produce a result by any code with the same meaning. The blit chain of Question 6 rests on it.
- OD-11. "WebGL2 has no X" is no reason to drop the tier. The WebGL2 route for each form is in the plan. A form with no fallback yet is refused as "not supported yet".
- OD-13. A form with no single meaning is refused with its reason. `textureSample` in a compute entry stays refused (F4): its level has no single meaning without derivatives.
- OD-14. Each new name is a question for the owner. Questions 1 to 9 list them.
- OD-15. WebGL2 reaches parity with WebGPU before the first release. A divergence that only WebGL2 can give is recorded as a `target` row. Question 6 asks how OD-15 reads for the mip filter.
- OD-18. A bundle ceiling is raised in the pull request that meets it, inside this milestone (amended 2026-12-08).

## Why the compiler cannot do it

Not applicable to the language: this proposal adds no author-facing name, rule or diagnostic code. It adds host members (`names: []`, `codes: []`).

For the host members, the question is whether the runtime can decide the value. It cannot decide these:

- The mip count. The host owns the texture, and the compiler sees only the shader. A shader cannot ask the count (F6).
- Which levels a host wants to write, read or bind. The shader names a texture, not a level.
- The LOD clamps and the mip filter. They are sampler state. A shader that says `textureSample` does not say them.

The runtime can decide how a level is filled, how a view is made on each tier, and where a feedback loop must be broken. Those are in the plan and not in the host's text.

## What the shader author writes, per tier, after this proposal

This answers items 1 and 5 of the brief. No shader text changes. Each cell is the behaviour after the proposal. "Today" is F1 to F9, F27 to F29.

| Form                                        | WebGPU                                                                  | WebGL2                                                                    | CPU oracle and CPU kernels                                                                            |
| ------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `textureSample` (fragment)                  | The hardware picks the LOD. The mip filter and clamps are the sampler's | `texture()`. The mip filter and clamps are the sampler's (F25, F24)       | A stub, as today (F8). A software sampler is 0042 stage 2 (Question 10)                               |
| `textureSample` (compute or vertex)         | Refused, `TS8099` (F4, OD-13)                                           | Refused, the same text                                                    | Refused, the same text                                                                                |
| `textureSampleLevel(t, s, uv, l)`           | Level `l` clamped to the sampler's clamps and to the last level         | `textureLod`. The sampler's `MIN_LOD` and `MAX_LOD` clamp it              | A stub, as today                                                                                      |
| `textureLoad(t, c, l)`                      | Level `l` of the bound view                                             | `texelFetch(t, c, l)`. The runtime sets the level range of the view (F23) | Level `l` of the `CpuTexture`. Changed: today the level is dropped (F8)                               |
| `textureDimensions(t, l)`                   | The size of level `l` of the bound view                                 | `textureSize(t, l)`                                                       | The size of level `l`. Changed: today it is `[4, 4]` for any level (F8)                               |
| `textureLoad` with `l` past the last level  | An invalid texel (Specification, not measured)                          | The last level (F29)                                                      | The oracle follows WGSL where WGSL settles it (Rule 11.5). WGSL does not settle it, so none is forced |
| `textureStore` on a storage texture binding | Writes the one level that the bound `TextureView` names                 | The pass program writes that level (M5)                                   | A `CpuTexture` of one level only in M4; levels in a storage binding follow M5                         |

Implicit LOD (item 5). WebGPU and GLSL ES 3.00 pick the LOD by their own formulas, and the specifications allow a tolerance. WebGL2 measured 0.015 low for a ratio that is not a power of two (F28). The oracle has no derivatives (`dpdx` is a stub, F8). So a fragment that samples with implicit LOD is not byte-exact across targets. This is a `target` row of the determinism report (OD-15), held by a test that pins the WebGL2 figure. The tolerance on WebGPU is not measured here.

A compute entry has no derivatives (Rule 8.3). It samples with `textureSampleLevel` or `textureSampleGrad`, or loads with `textureLoad`. On WebGL2 a compute entry is a fragment pass program (Rule 11.8), so `textureLod` is in a fragment stage and is valid.

## The host surface (proposed)

All members below are host-facing. Each new name is a question for the owner (OD-14). Each has its source: WebGPU (the specification member of the same name), or WGSL, or neither (marked).

### Before and after

```ts
// before: one level, and the sampler's mip filter is the filter on WebGL2's one level
const t = device.texture({ size: [1024, 1024], format: 'rgba8unorm' });
const s = device.sampler({ filter: 'linear' });

// after
const t = device.texture({ size: [1024, 1024], format: 'rgba8unorm', mipLevelCount: 11 });
const s = device.sampler({ filter: 'linear', mipmapFilter: 'linear', lodMaxClamp: 8 });

const frame = device.frame();
frame.pass({ color: [t.view({ baseMipLevel: 0, mipLevelCount: 1 })] }, (pass) => {
  /* draw level 0 */
});
frame.generateMipmaps(t);
await frame.submit();
const bytes = await t.read({ mipLevel: 3 });
```

### The members

```ts
export interface TextureOptions {
  // size, format, dimension, sampleCount and storage stay as they are.
  /** The number of mip levels, 1 when omitted. Level n is max(1, floor(size >> n)). */
  readonly mipLevelCount?: number;
}

export interface SamplerOptions {
  // filter, address and compare stay as they are.
  /** How it picks between levels. When omitted, the value of `filter`. */
  readonly mipmapFilter?: 'nearest' | 'linear';
  /** The lowest level a sample reads. 0 when omitted. */
  readonly lodMinClamp?: number;
  /** The highest level a sample reads. The last level when omitted. */
  readonly lodMaxClamp?: number;
}

export interface TextureView {
  readonly texture: Texture;
  readonly baseMipLevel: number;
  readonly mipLevelCount: number;
}

export interface Texture {
  readonly mipLevelCount: number;
  view(options?: { baseMipLevel?: number; mipLevelCount?: number }): TextureView;
  generateMipmaps(): void;
  read(options?: { mipLevel?: number }): Promise<Uint8Array>;
  readFloats(options?: { mipLevel?: number }): Promise<Float32Array>;
}

export interface Frame {
  generateMipmaps(texture: Texture): void;
}
```

Where each name comes from:

| Name                                         | Source                                                                                                                    |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `mipLevelCount` (texture and view)           | WebGPU `GPUTextureDescriptor.mipLevelCount`, `GPUTexture.mipLevelCount`, `GPUTextureViewDescriptor.mipLevelCount`         |
| `baseMipLevel`                               | WebGPU `GPUTextureViewDescriptor.baseMipLevel`                                                                            |
| `mipmapFilter`, `lodMinClamp`, `lodMaxClamp` | WebGPU `GPUSamplerDescriptor`                                                                                             |
| `mipLevel`                                   | WebGPU `GPUTexelCopyTextureInfo.mipLevel`. WGSL calls the argument `level`. Question 8                                    |
| `view()`                                     | WebGPU `GPUTexture.createView()`. The name `view` is the runtime's own (`TextureImpl.view()` exists, F13)                 |
| `generateMipmaps`                            | Neither WebGPU nor WGSL. WebGL2 has `generateMipmap` (singular). `changes/0050-texture-write.md` uses `generateMipmaps()` |

### The rules of the options (Proposal)

- `mipLevelCount` is a whole number from 1 to `floor(log2(max(width, height))) + 1`. A multisampled texture has 1 (WebGPU, Specification). A layered, 3D or cube texture with `mipLevelCount > 1` is refused as "not supported yet" on every tier in this slice.
- The refusal texts follow the style of `option-keys.ts`: a `TypeError` that names the call and what it takes. Each text is pinned by a test (Rule 12.5, OD-14 change 3). The words are chosen at implementation.
- A host texture (`fromNative`) has the levels the host gave it. `mipLevelCount` reads them on WebGPU. A WebGL2 host texture is a 0×0 handle with no format today (F15), so its count is refused as "not supported yet".
- `lodMinClamp` and `lodMaxClamp` are numbers from 0. `lodMinClamp > lodMaxClamp` is refused with a `TypeError` on every tier. WebGPU refuses it and WebGL2 accepts it (F24), so the front check makes the tiers agree.
- `mipmapFilter` omitted is `filter`. This keeps today's meaning on WebGPU, where `filter: 'linear'` already sets a linear mip filter (F11). On WebGL2 it changes what a texture with levels samples (F12): today it samples level 0.
- `view()` with no options is every level, which is today's default view. `view({ baseMipLevel, mipLevelCount: 1 })` is one level. `baseMipLevel + mipLevelCount` past the texture's count is a `TypeError`.
- A sampled binding takes a view of any range. A storage binding and a pass target take a view of exactly one level. A `Texture` given where a view is expected is `texture.view()`, as `Texture` is accepted today (F13). A target of a texture with more than one level and no explicit view is refused, with a text that says "use texture.view({ baseMipLevel, mipLevelCount: 1 })". Today the same call fails inside WebGPU.
- `resize(width, height)` keeps `mipLevelCount` and makes the levels of the new size. It is refused when the new size holds fewer levels than the texture has (`mipLevelCount` past `floor(log2(max)) + 1`), as 0050 proposes. A host that wants fewer levels makes a new texture. What the texture held is gone, as today (F14).
- `read({ mipLevel })` reads one level, `0` when omitted. The default is unchanged, so no existing call changes. `mipLevel` past the count is a `TypeError`.

### `generateMipmaps`: the filter rule (Proposal)

Level `n` of a 2D texture comes from level `n − 1`. Texel `(x, y)` of level `n` takes the four texels `(2x, 2y)`, `(2x + 1, 2y)`, `(2x, 2y + 1)` and `(2x + 1, 2y + 1)` of level `n − 1`. Each coordinate is clamped to the last column and row of that level.

- A unorm format that is not sRGB takes `(a + b + c + d + 2) >> 2` of the stored integers.
- A float format takes the f32 mean `((a + b) + (c + d)) * 0.25`, stored as the format stores a value.
- An sRGB format takes the f32 mean of the linear values and encodes it again.

These are the rules of 0050 (The mip chain). They are chosen so that a CPU reference computes the same bytes. The generation reads with `textureLoad`, never through a sampler. So it works for a 32-bit float format that has no linear filter (F26). Sampling the result with a linear filter needs the feature, as it does for level 0.

How each tier runs it (Proposal, OD-9 and OD-15):

- **WebGPU.** A render pass for each level, with a blit shader. WebGPU has no built-in generation. The runtime makes one pipeline for each device and format.
- **WebGL2.** The same blit shader in GLSL ES 3.00, drawn into `framebufferTexture2D(…, level)` with `BASE_LEVEL` and `MAX_LEVEL` set to the source level (F23). This gives the same bytes as WebGPU. The native `generateMipmap` gives other bytes on an odd size (F22). Question 6 asks which one the owner wants.
- **CPU tier.** A box filter over the bytes of the level. It is the reference the other two are held to.
- **Formats.** A format that the blit pass cannot draw into is refused by name: snorm, integer, depth and compressed formats, and a float format on a WebGL2 context that lacks `EXT_color_buffer_float` or `EXT_color_buffer_half_float` (F21). The text says what the context lacks. This follows Rule 12.6, and the refusal is measured against the real API: F21 is that measurement. The implementing pull request measures each refusal again with its valid neighbours (Rule 13.3).
- **Non-power-of-two.** Level sizes follow `max(1, floor(size / 2))` on both tiers (F20). The last row or column of an odd level does not reach the next level. A dimension of 1 reads its one texel twice.
- **Order.** `frame.generateMipmaps(texture)` records into the frame's encoder, so it is ordered with the passes before and after it. `texture.generateMipmaps()` makes its own frame and submits it, as `read()` submits its copy. A frame that draws level 0 and has not been submitted is not seen by the second form. Question 5 asks.

### The WebGL2 tier: what it supports and what it refuses

From F20 to F29. "Supported" means the plan gives it a route. "Refused" means a `TypeError` that says "not supported yet on the WebGL2 tier" with the reason (OD-11).

| Form                                                                      | WebGL2                                                                                                                        |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| A texture with a chain, 2D, one layer, a supported format                 | Supported: `texStorage2D` with `mipLevelCount` levels                                                                         |
| Non-power-of-two sizes                                                    | Supported: level sizes match WebGPU (F20)                                                                                     |
| Mip filter and LOD clamps                                                 | Supported: min filter from the pair (F25), `samplerParameterf` for the clamps (F24)                                           |
| A sampled view of a level range                                           | Supported by `TEXTURE_BASE_LEVEL` and `TEXTURE_MAX_LEVEL` set on the texture before each draw (texture state, not view state) |
| A draw that samples two different ranges of one texture                   | Refused: one texture has one level range (F23). A fallback by a copy to a second texture is later work (Question 9)           |
| A draw that samples a range and renders into one level of it              | Supported when the ranges do not meet, by setting the range (F23). Refused when they meet, with the feedback-loop reason      |
| A render target of one level                                              | Supported: `framebufferTexture2D(…, level)`, viewport at the level size                                                       |
| A storage texture of one level in a compute entry                         | Supported by M5: `imageIn` and `imageOut` take the level                                                                      |
| `generateMipmaps()`                                                       | Supported for the formats of F21 by the blit chain                                                                            |
| Trilinear sampling of integer, depth and unfiltered 32-bit float textures | Refused: GL gives black (F26). WebGPU refuses the filtering sampler for these formats already (surface §69)                   |
| `texelFetch` past the chain                                               | Not refused. It gives the last level (F29). Recorded as a `target` row against WebGPU's "invalid texel"                       |
| A host-made `WebGLTexture` as a mip source                                | Refused: it is a 0×0 handle with no format (F15)                                                                              |

The SwiftShader `texelFetch` defect with `BASE_LEVEL > 0` (F29) means a view of a range that does not start at 0 cannot use `texelFetch` on that driver. The runtime does not work around a driver defect. A test that needs it is guarded to the context that runs it, and the defect is recorded as a cost.

### The CPU tier

- The CPU RHI binds buffers only (F15). A mip texture on the CPU RHI is created and read and written by level, and it cannot be bound for sampling. A sampling binding stays refused with today's text.
- The core `CpuTexture` of a kernel gets levels. `textureLoad(t, c, level)` and `textureDimensions(t, level)` follow WGSL (F8). `textureStore` writes level 0 of a storage binding in this slice.
- `generateMipmaps()` on a CPU texture runs the box filter over its bytes. It is the reference for the other two tiers.
- The oracle's `textureSample*` stay stubs (Question 10). This proposal fixes the semantics of a level so that a software sampler of 0042 stage 2 can read them: the sample's level is clamped to `[lodMinClamp, min(lodMaxClamp, mipLevelCount − 1)]`, a `'nearest'` mip filter picks one level, a `'linear'` mip filter mixes two. The exact rounding of the nearest pick is a WebGPU Specification detail that this text does not quote. 0042's stage 2 pins it.

### Interactions

- **Change 0050 (draft).** 0050 declares `mipLevelCount`, `Texture.layers`, `write({ layer, level })`, `generateMipmaps()` and the dimension table of views, for WebGPU only (F17). This proposal covers the mip members on three tiers. If this proposal is accepted, 0050 loses `mipLevelCount`, `generateMipmaps()` and the level part of its views, and keeps `write()`, `layers` and the dimension table. 0050's `write({ level })` takes a level of a texture that this proposal makes. 0050's `level` option and this proposal's `mipLevel` differ (Question 8). The amendment of 0050 is its own pull request. It is not in this one. Question 2 asks.
- **`resize()`.** Above.
- **`read()` and `readFloats()`.** Above. The JSDoc gains "level 0 of the first layer" for the default.
- **A storage texture binding of one level.** A `TextureView` of one level. WebGPU takes it. WebGL2 takes it through M5. A `Texture` of several levels given as a storage binding is refused with the text that names `view()`.
- **A render target of one level.** A `TextureView` of one level. The pass size is the level's size, not the texture's. This changes `frame.pass`: the viewport and the scissor default to the level size.
- **A call's image (Rule 8.21).** A call that binds a `Texture` as its image binds every level, in WebGPU's default view. The call layer's `[DEVICE_VIEW]()` keeps that. Level selection in a call is not in this slice.
- **Device loss.** A texture's view is dropped on loss as `view()` is today. No new rule.

### Cost of the bundle (Estimate)

- Measured (a scratch sample, gzip -9 after `bun build --minify`): a 13-line WGSL blit, an 11-line GLSL blit and a 6-line JS box filter are 654 bytes.
- Fact: `typeshade/runtime` has a `bytes` budget of 197428 against a ceiling of 202065 (room 4637), and `split.initial` 64494 against 65292 (room 798). The figures are those of `scripts/bundle-budget.json` and `scripts/bundle-ceiling.json` at the baseline.
- Estimate, with its basis: change 0050's prototype was +2,982 bytes for WebGPU only, of which the filter was about 820 (its own draft, 2026-10-05). Change 0173 was estimated at 150 to 350 bytes and measured +657. The drafter's estimate for this proposal is 3,000 to 5,000 bytes in all: WebGPU 2,000 to 3,000, WebGL2 800 to 1,500, CPU 300 to 800. `resources.ts` is in the eager entry, and `gl.js` is a deferred chunk. So the WebGPU part probably lands in `split.initial` and passes its ceiling. The figure is unknown until a prototype exists. Under the OD-18 amendment the implementing pull request runs `bun run bake:bundle-ceiling` and reports the numbers.
- Fact: `src/runtime/resources.ts` has 346 lines, and the limit is 400. The change adds more than 54 lines. CLAUDE.md (File size) requires a move of one responsibility out of it first, in a commit of its own. M2 does that.

## Conflicts and tensions (item 7)

CLAUDE.md says the agent does not choose between two principles. Two cases are named. Each is a question.

**C1. OD-15 and the mip filter of `generateMipmaps` (Question 6).**

- Source A, OD-15: "Where WebGL2 can give only a defined divergence … the form is supported. The divergence is a `target` row of the determinism report." And: "an emulation that gives the same result when it does not [have the extension]."
- Source B, OD-9: the compiler and the runtime may use any code with the same meaning. The only bound is the same result.
- Reading 1: WebGL2 has a native `generateMipmap`. Its result differs from WebGPU's blit on an odd size (F22). OD-15 allows a recorded divergence. The runtime calls `generateMipmap` and saves a GLSL blit, a pipeline and bytes.
- Reading 2: WebGL2 can give the same result with a blit chain, so the divergence is not one that "only" WebGL2 can give. OD-15 asks for the emulation. The runtime ships the GLSL blit.
- One example, a `5×3` texture, level 1 (`3×2`): under Reading 1 the texel `(2, 0)` is a bilinear sample on this driver and another driver may give another value. Under Reading 2 it is `(a + b + c + d + 2) >> 2` of the four clamped texels, on every tier. Measured on SwiftShader, the two differ by up to 120 of 255 on the test pattern (F22).
- The drafter's recommendation, which the owner may reverse, is Reading 2. Reason: the filter is unspecified in GL, a test cannot hold it across drivers, and the ocean's fades depend on the levels. Cost: about 500 to 900 more bytes in `split.total` and one more pipeline per format.

**C2. Rule 8.3, OD-13 and a trilinear sample in a compute entry (no question).**

- Rule 8.3: implicit-LOD sampling is valid in the fragment stage only.
- The ocean's froxel grid is a compute entry and wants trilinear filtering.
- OD-13 answers it: `textureSample` in a compute entry has no single meaning (no derivatives), so it is refused. `textureSampleLevel` with an explicit level gives trilinear filtering when the sampler's mip filter is `linear`. The author writes the level. No question is needed, and the application of OD-13 is recorded here.

**T1. Order of a mip generation and Device frames (Question 5).**

- 0174 (accepted) makes a frame one encoder, and a host that owns encoders records into them. 0050 (draft) makes `generateMipmaps()` an immediate call that submits its own encoder.
- A texture drawn into by an unsubmitted frame is not seen by the immediate form. The ocean regenerates levels each frame after a pass. The frame form is ordered. The immediate form is shorter for a load-time bake.
- This is a design question and not a conflict between entries. It is listed because 0050 and 0174 point two ways.

## Questions for the owner

Each question is a decision for the owner (OD-14). The recommendation is first. The proposal stays a draft until the owner answers.

1. **A shader name for the level count: `textureNumLevels`.**
   - Action: do not add it. The host passes `texture.mipLevelCount` as a uniform or an override when a shader needs it.
   - Reason: GLSL ES 3.00 has no level-count query (F27). The runtime would have to inject a uniform for each texture, as it injects the `_fp64` guard. OD-3 says the language stays small. WGSL has the name (surface §36 lists it as not spelled), so Rule 13.6 would allow it.
   - Risk: a shader that wants the count carries one more binding.
   - Undoable: yes. A later proposal adds the name. Declared `names: []` here.
2. **Who owns the mip members: this proposal or 0050.**
   - Action: this proposal owns `mipLevelCount`, views by level and `generateMipmaps()`. A separate pull request amends 0050 to write, layers and the dimension table.
   - Reason: 0050 is a WebGPU-only text of 2026-10-05 and is stale (F17). OD-15 needs three tiers.
   - Risk: 0050's `write({ level })` waits on this proposal. The two drafts must agree on the option names (Question 8).
   - Undoable: yes, before either is accepted.
3. **The name and the form of the texture's mip count option.**
   - Action: `TextureOptions.mipLevelCount: number` and `Texture.mipLevelCount`. Source: WebGPU. No `'full'` shortcut.
   - Reason: it is WebGPU's name, and 0050 uses it. A shortcut is another construct (OD-3).
   - Risk: a host writes `Math.floor(Math.log2(Math.max(w, h))) + 1` each time.
   - Undoable: yes. A later proposal adds a shortcut.
4. **The type that selects levels: `texture.view({ baseMipLevel, mipLevelCount })` returning `TextureView`.**
   - Action: add the `TextureView` type, and let a binding and a pass target accept it.
   - Reason: it uses WebGPU's descriptor names, covers a sampled range and one level with one construct, and has a WebGL2 form (F23).
   - Risk: a new exported type, and one more thing for a host to learn. The alternative `texture.level(n)` is shorter and covers one level only.
   - Undoable: partly. A removed export breaks downstream hosts. Nothing is released (OD-6).
5. **The call that generates levels.**
   - Action: add `frame.generateMipmaps(texture)` (recorded, ordered with passes) and `texture.generateMipmaps()` (makes its own frame, submits at once). Both names are new.
   - Reason: a per-frame chain after a pass needs the first. A load-time bake is shorter with the second (T1).
   - Risk: two ways to do one thing. The drafter sees no way to cover both needs with one call.
   - Undoable: yes. Drop the second form.
6. **The filter of `generateMipmaps` on WebGL2: how OD-15 reads (conflict C1).**
   - Action (Reading 2, recommended): a runtime blit chain on all tiers, with the box rule above.
   - Alternative (Reading 1): native `generateMipmap` on WebGL2, and a `target` row that records the divergence on an odd size.
   - Reason: see C1.
   - Risk of the recommendation: bytes (500 to 900, unmeasured). Risk of the alternative: a host sees different levels on two tiers, and a test cannot pin a driver's filter.
   - Undoable: yes. The choice is inside the runtime.
7. **The sampler names: `mipmapFilter`, `lodMinClamp`, `lodMaxClamp`, and `mipmapFilter` defaulting to `filter`.**
   - Action: add the three options, WebGPU's names.
   - Reason: they are the descriptor members of the coverage table (F18). The default keeps WebGPU's behaviour today (F11).
   - Risk: on WebGL2 a texture with levels now samples trilinear by default, where it sampled level 0. Nothing could have had levels before, so no program changes.
   - Undoable: yes.
8. **The name of the level option of `read()`: `mipLevel` or `level`.**
   - Action: `mipLevel`. Source: WebGPU `GPUTexelCopyTextureInfo.mipLevel`.
   - Reason: the other new options use WebGPU's names. WGSL's argument name is `level`, and 0050 uses `level`.
   - Risk: 0050's `write({ level })` must follow, or the host surface has two spellings.
   - Undoable: yes, before acceptance.
9. **A draw that samples two ranges of one texture on WebGL2.**
   - Action: refuse as "not supported yet on the WebGL2 tier" with the reason (F23). Record the copy-to-a-second-texture fallback as open work (OD-11).
   - Reason: texture state has one level range.
   - Risk: a host that reads level 0 and level 3 of one texture in one draw runs on WebGPU only until the fallback exists.
   - Undoable: yes. The fallback is later work.
10. **A software sampler for the oracle.**
    - Action: no. This proposal gives the oracle levels for `textureLoad` and `textureDimensions` only. The sampler stays 0042 stage 2.
    - Reason: filtering is no part of the CPU texture today (F15), and a sampler is its own proposal.
    - Risk: a differential test of a trilinear sample has no oracle reference.
    - Undoable: yes.

## What it touches

- Rule 11.11 (the program runtime): its sentence on what a `Texture` is and what the WebGL2 tier refuses gains the mip count, the views and the refusals above. Rule 11.14 and the coverage table: the rows of F18 change status. No rule is added or reversed.
- Surface §15 (textures and samplers), §46 (a mip level on the size query) and §69 (running a compiled program): the host text and the oracle's `textureLoad` and `textureDimensions` by level.
- Exports: `Texture`, `TextureOptions`, `SamplerOptions`, `Frame`, and `TextureView` (new). `src/__api__/surface.md` is re-baked.
- Codes: none. A host refusal is a `TypeError`. A refusal in the shader is a code that exists (`TS8041`, `TS8099`).
- Examples: none.
- Names: none. Question 1 recommends none.
- Gaps found and not closed here (F9): the editor's `TS2769` on a depth texture, and the hover text of `textureDimensions`. They have their own fix pull request.

### The plan: milestones, each one pull request

1. **M1. The RHI.** `RhiTextureDesc.mipLevelCount`, `RhiSamplerDesc.lodMinClamp` and `lodMaxClamp`, a view descriptor, a level on `readTexture` and `writeTexture`. WebGPU, WebGL2 (`texStorage2D` levels, the min filter map, `samplerParameterf`) and CPU RHI. Conformance cases in `src/rhi/rhi-conformance/cases/` (a mip chain read back, trilinear between two flat levels, clamps). Re-measure F20 to F29 with a kept script.
2. **M2. The host options.** Move one responsibility out of `resources.ts` first (its own commit). Then `mipLevelCount`, the sampler options, `option-keys.ts` and its test, `texture.view()`, `read({ mipLevel })`, the refusals, on `TextureImpl` and `GlTextureImpl`.
3. **M3. Generation.** The blit chain on WebGPU and WebGL2, the CPU box filter, `frame.generateMipmaps()` and `texture.generateMipmaps()`. A kept test that holds the three tiers to the rule above.
4. **M4. The CPU texture's levels.** `textureLoad` and `textureDimensions` by level in `src/core/cpu-texture.ts`. This follows Rule 11.5 and WGSL. It may be a `Change: none, Rule 11.5` fix on its own.
5. **M5. Views in passes.** A `TextureView` as a storage binding and a pass target on WebGPU. The same on WebGL2: the framebuffer level, the pass program's `imageIn` and `imageOut` by level, the level range of a sampled binding, and the feedback guard.
6. **M6. Records.** The coverage rows, `CHANGELOG.md` with each bundle number, the API reference text, the downstream records. The amendment of 0050 is its own pull request, outside this plan.

Each milestone passes the gates of `AGENTS.md#tests` that it reaches. M1 and M3 pass the compile gate and the RHI conformance on the WebGL2 driver.

### Tests, both halves

- The shader side has no new form, so the two-half tests are for what changes in the answer: `textureLoad` and `textureDimensions` by level on a `CpuTexture` (M4). Use `bothTake` for `textureDimensions(t, 1)` and the level forms of F1 to F3 with `bothRefuse` for the fractional level (`TS8041`, code and text, Rule 12.5). `src/language-service/ambient-parity.test.ts` is the shape.
- The host side has no editor half. It has type checks: a test in the style of `src/runtime/device-options-types.test.ts` shows `tsc` refusing `mipLevelCount: 'full'` and a misspelled key.
- One RHI conformance case for each of: a chain read back by level, a trilinear sample between two flat levels, the clamps, a render into one level.
- A test of `option-keys.test.ts` for each new key on `TextureImpl`, `GlTextureImpl`, `SamplerImpl` and `GlSamplerImpl`.
- A journey in `journeys/` that makes a chain, generates it, samples it trilinear on WebGPU and WebGL2, and reads a level. Both tiers give the same bytes for the generated levels.
- A front-end refusal that stands in for a driver error is measured against the driver once, with its valid neighbours (Rule 12.6, Rule 13.3). The refusals of F21 and F26 are that case.

### Draft impact estimate

Known: the files above and the three tiers. Unknown: the bytes (3,000 to 5,000 is an estimate with the basis given). Unknown: the WebGPU measurements of F29 and of the implicit-LOD tolerance. Decisions to resolve before acceptance: Questions 1 to 10.

### Independent review record

Not yet applicable. No independent review has run on this draft. `README.md` (Independent review) requires one before the owner decides. The orchestrating session arranges it.

### Approval and plan record

This record does not yet apply. Acceptance requires the actual decision, the PR evidence, the approved scope and the agreed milestones. The milestones above are the drafter's proposal.

### Configuration and validation record

This record does not yet apply. Delivery requires the accepted revision, the implementing commits, the delivered configuration, the functional validation (the gates, the RHI conformance and the journey) and the document validation (`bun run docs:refs`, `bun run docs:impact`, `bun run reqs:sync`), each with date and tested configuration.

Checks run for this draft: see the pull request body.

## What it owes downstream

- `typeshade.github.io`: the API reference pages of `Texture`, `TextureOptions`, `SamplerOptions`, `Frame` and the new `TextureView`, in English and Korean, read from the JSDoc at the pin. The pages that quote surface §15, §46 and §69. Not searched. The pin pull request checks them. `compiler-changes.md` records 0177.
- `vscode-typeshade`: the skill's `references/host.md`. Not searched. `compiler-changes.md` records 0177.
- Hosts that are not in `DOWNSTREAM_REPOS` (the ocean scratch, `radiance`, `typenn`, `typecv`, `typeaudio`): a host that calls `texture.texture.createView()` on WebGPU keeps working. A host texture with levels on WebGL2 is refused (Question 9, F15). Not searched.
