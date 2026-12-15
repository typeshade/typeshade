---
id: '0177'
title: A host makes a texture of several mip levels, fills the levels, samples them with a mip filter and LOD clamps, and reads or draws into one level, on all three tiers
status: implemented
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
  - PassTargets
  - DepthAttachment
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API reference pages of `Texture`, `TextureOptions`, `SamplerOptions`, `Frame`, `PassTargets` and `DepthAttachment`, in English and in Korean, and the pages that quote surface §15, §46 and §69. Not searched. Each follows the new text. compiler-changes.md records 0177
  - repo: vscode-typeshade
    what: The skill's references/host.md bullets on `device.texture()`, `device.sampler()` and `texture.read()`. Not searched. compiler-changes.md records 0177
---

<!-- doc-refs: skip-file — a draft proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Proposal 0177. The front matter says `status: implemented` from milestone M6 (pull request #2310); it was `accepted` from the merge of #2182 to M5. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Date and attribution          | 2026-12-09, UTC (the drafting date, and the date of the revision after the orchestrating session's review and of the owner's decisions). A Claude Code session drafted it for the orchestrating session. Three Sonnet sub-agents took the measurements and the code reading that this text cites. The need comes from issue #637 and from the scratch ocean of draft pull request #2146 (`scratch/ocean/REPORT.md`, findings 2 and 3, section 8). This row is attribution, not approval.                                                                                                                                                                                                                                                                                           |
| Applicability / Effectivity   | `src/runtime/resources.ts`, `src/runtime/gl-draw/texture.ts`, `src/runtime/gl-draw/sampler.ts`, `src/runtime/option-keys.ts`, `src/runtime/device/texture-options.ts`, `src/runtime/program.ts`, `src/runtime/runtime.ts` (`PassTargets`, `DepthAttachment`), `src/runtime/runtime/frame.ts` (`viewOf`), `src/runtime/gl/frame.ts`, `src/runtime/runtime/cpu-memory-texture.ts`, `src/rhi/rhi.ts`, `src/rhi/webgpu.ts`, `src/rhi/webgl2.ts` (`createView`, `createSampler`, `fromNative`), `src/rhi/webgl2/`, `src/rhi/cpu/`, `src/core/cpu-texture.ts`, `src/core/gl-compute/storage-textures.ts`, `GlTextureImpl[CPU_MEMORY]` in `src/runtime/gl-draw/texture.ts`, Rule 11.11 and surface §69. Targets: WebGPU, WebGL2 and CPU tiers of `Device`. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `abddb2bf1`. Every "today" claim was read at that commit on 2026-12-09.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Review and revision authority | The pull request is #2182. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. An independent Opus review ran on the first revision. Its findings are answered in the "Revision after review" section. The owner's decisions are in "Owner's decisions on this proposal (2026-12-09)".                                                                                                                                                                                                                                                                                                                                                                                                |

Labels. **Fact** is read in the tree at the baseline. **Measured** is run on 2026-12-09, with the configuration given. **Specification** is read in WGSL, WebGPU, GLSL ES 3.00 or the OpenGL ES 3.0 and WebGL 2.0 texts, and not run here. **Inference** is the drafter's reading. **Proposal** is not implemented. **Decision** is the owner's answer.

## What changes

A texture that the runtime owns has one mip level today. A host cannot make a chain, fill it, sample it with a mip filter, or read one level. The scratch ocean wrote three footprint fades and a roughness transfer by hand because of this. Its next step (a froxel grid, temporal anti-aliasing, bloom) needs a chain and a way to write each level.

This proposal adds, for a 2D texture of one layer, on the WebGPU, WebGL2 and CPU tiers:

1. `TextureOptions.mipLevelCount` and `Texture.mipLevelCount`.
2. `SamplerOptions.mipmapFilter`, `lodMinClamp` and `lodMaxClamp`.
3. `Texture.view({ baseMipLevel, mipLevelCount })`, a `TextureView` that a binding or a pass target accepts.
4. `frame.generateMipmaps(texture)` and `texture.generateMipmaps()`. The levels are bit-exact against a CPU reference for the 8-bit and 10-bit unorm formats. Other formats have a measured tolerance.
5. `texture.read({ mipLevel })` and `texture.readFloats({ mipLevel })`.
6. Levels in the CPU texture, so that `textureLoad` and `textureDimensions` give the right level in a kernel.

No new author-facing name is proposed (`names: []`).

**Scope: why 2D first.** The WebGL2 tier refuses a layered or 3D texture today (`createTexture` in `src/rhi/webgl2.ts`: "A 3D or layered texture is not supported yet on the WebGL2 tier"). Layers and cubes are other groups of #637. The ocean's froxel grid is a 3D texture. This slice gives it no mip. Inference: a 3D texture extends this design without a breaking change. `view()` gains layer members, as WebGPU's `GPUTextureViewDescriptor` has them. WebGL2 renders one level and one slice with `framebufferTextureLayer(…, level, layer)`. A 3D texture with `mipLevelCount > 1` is refused as "not supported yet" until then. Copies, compressed uploads and anisotropy are also out of scope.

### Facts at the baseline

#### The shader side (measured on 2026-12-09, `compile()` and the language service, by a Sonnet sub-agent)

- F1. A shader can already write the level forms. `textureSampleLevel(t, s, uv, 2.0)` gives `textureSampleLevel(t, s, uv, 2.0)` on WGSL and `textureLod(t, uv, 2.0)` on GLSL ES 3.00. It compiles in a fragment, a vertex and a compute entry.
- F2. `textureLoad(t, c, level)` gives `textureLoad(t, vec2<i32>(1, 2), 2u)` and `texelFetch(t, ivec2(1, 2), int(2u))`. `textureDimensions(t, level)` gives `textureDimensions(t, 1u)` and `uvec2(textureSize(t, int(1u)))`. Surface §46 (A mip level on the size query) records this.
- F3. A level that is fractional or negative, or of the wrong integer type, is refused with `TS8041`. Both halves give the same code and text. The text for `1.5` is: "A texture mip level must be a whole number of 0 or more, got 1.5. WGSL rejects a fractional or negative one and GLSL ES 3.00 silently rounds it, so the two targets would disagree."
- F4. `textureSample` and `textureSampleBias` in a compute or a vertex entry are refused with `TS8099` ("is only valid in a fragment shader"). This is Rule 8.3. `textureSampleGrad` and `textureSampleLevel` are valid in any stage.
- F5. `textureSample` in a non-uniform branch is accepted, and the compiler rewrites it to `textureSampleGrad` with hoisted derivatives (Rule 8.5). In a loop with a non-uniform bound it gives `TS8052`, and `textureSampleLevel` in the same loop is accepted.
- F6. `textureNumLevels` is refused with `TS8004`: `Unknown function "textureNumLevels". Did you mean "textureNumLayers"?` The editor gives the same text. Surface §36 lists it under "Not here, by the audit's word". GLSL ES 3.00 has no `textureQueryLevels` (F27).
- F7. A storage texture has no level. `textureStore(dst, c, 1, v)` and `textureDimensions(dst, 1)` give `TS8019`.
- F8. The CPU oracle gives `[0, 0, 0, 1]` for every `textureSample*` and `[1, 1]` for an unbound `textureDimensions` (`GPU_STUBS` in `src/core/cpu-runtime/gpu-stubs.ts`). A kernel with a real `CpuTexture` (change 0077) loads and stores for real. `textureLoad` on a 4×4 `CpuTexture` gives the same texel at level 0 and level 2, and `textureDimensions(t, 1)` gives `[4, 4]` (`cpuTextureCall` in `src/core/cpu-texture.ts`). Both drop the level. WGSL gives a smaller level for both. The oracle does not follow WGSL here.
- F9. The editor adds `typescript 2769` to a plain `textureSampleLevel` on a `texture_depth_2d`, where `compile()` gives `TS8099` only. This is a Rule 12.7 gap that predates this proposal. This proposal does not close it. The hover of `textureDimensions` says "base mip level" where the call takes an optional level.

#### The host side (read from code)

- F10. `TextureOptions` has `size`, `format`, `dimension`, `sampleCount` and `storage` (`src/runtime/resources.ts`). `TextureImpl` passes no mip count to `createTexture`. `RhiTextureDesc` has no `mipLevelCount` (`src/rhi/rhi.ts`). `RhiTexture` has `width`, `height` and `format`.
- F11. `SamplerOptions` has `filter`, `address` and `compare`. `SamplerImpl` and `GlSamplerImpl` set `magFilter`, `minFilter` and `mipmapFilter` from `filter`. `RhiSamplerDesc` already has `mipmapFilter`. It has no LOD clamp.
- F12. The WebGPU backend passes `mipmapFilter` through. The WebGL2 backend does not read it. `createSampler` in `src/rhi/webgl2.ts` maps `minFilter` to `NEAREST` or `LINEAR` only (a test in `src/rhi/webgl2-device.test.ts` pins this). `texStorage2D` is called with one level (`createTexture` in `src/rhi/webgl2.ts`).
- F13. On WebGPU and the CPU RHI, a sampled binding, a storage binding and a render target take `TextureImpl.view()`, which is `createView` with no descriptor (`src/runtime/program.ts`, `viewOf` in `src/runtime/runtime/frame.ts`). On WebGPU that view has every level. A storage binding or an attachment of a view with more than one level is refused by WebGPU (Specification, not measured here). `GlTextureImpl` has no `view()`. WebGL2 binds `GlTextureImpl.handle`, a `GlTexture`, and the RHI's `createView` returns one cached `GlView` for each texture (`src/rhi/webgl2.ts`). `GlView` holds no level range. `PassTargets.color` and `DepthAttachment.target` are typed `Texture`, and `viewOf` falls through to `fromNative('view', t)` for any other object. A `TextureView` object would reach that call and fail, in `src/runtime/runtime/frame.ts` and in `src/runtime/gl/frame.ts`.
- F14. `read()` calls `readTexture`, which copies level 0 of layer 0 (`src/rhi/webgpu.ts`). The JSDoc says "first layer or slice". It never says "level 0". On WebGL2 the readback binds level 0 as a literal (`src/rhi/webgl2/texel-readback.ts`). `resize()` makes a new texture with the same format and layers and drops the view. What the texture held is gone.
- F15. The tiers differ in kind. `TextureImpl` serves the WebGPU and CPU RHIs. `GlTextureImpl` (`src/runtime/gl-draw/texture.ts`) serves WebGL2 and does not extend it. The CPU RHI binds buffers only. It refuses a texture binding and a sampler binding ("which the CPU tier does not support yet (Rule 8.24, Rule 11.7)", `src/rhi/cpu/device.ts`). The texture of the CPU RHI is one flat byte array. The core `CpuTexture` of a kernel (`src/core/cpu-texture.ts`) has no filtering ("a sampled read keeps the stub contract"). A texture reaches kernel memory through `[CPU_MEMORY]`: `CpuMemoryTexture` (`src/runtime/runtime/cpu-memory-texture.ts`) and `GlTextureImpl[CPU_MEMORY]` build a `CpuTexture` of level 0 only.
- F16. A WebGL2 storage texture is a pass program over word textures (change 0054, Rule 10.5). `imageIn` and `imageOut` in `src/core/gl-compute/storage-textures.ts` attach and read level 0 only. `imageIn` reads with `texelFetch(u_src, …, 0)`. `depthToColour` in `src/rhi/webgl2/texel-readback.ts` reads with `texelFetch(d, …, 0)`. In GLSL ES 3.00 that `0` counts from the texture's base level (F30).
- F17. `changes/0050-texture-write.md` is a draft of 2026-10-05. It already proposes `mipLevelCount`, `Texture.write({ layer, level })`, `generateMipmaps()` and level views, for WebGPU only. Its text is stale against `main`: it says the runtime runs on WebGPU only, it names `rt.texture()`, it does not know `GlTextureImpl`, the RHI (change 0120) or the CPU texture of kernels, and its bundle estimate is of 2026-10-05. `changes/0174-device-frames.md` (Decision 5) says mip levels "land on the shared `Texture` and on the RHI". 0050 attaches level 0 for a pass target and a storage binding that is a multi-level texture. This proposal refuses it (Decision 6).
- F18. The coverage table (`docs/capability-coverage.md`) has these mip rows: `GPUTexture.mipLevelCount` and `GPUTextureDescriptor.mipLevelCount` (gap on WebGL2, planned on WebGPU), `GPUTextureViewDescriptor.baseMipLevel` and `mipLevelCount` (raw on WebGPU, gap on WebGL2), `GPUSamplerDescriptor.lodMinClamp` and `lodMaxClamp` (raw on both), `GPUSamplerDescriptor.mipmapFilter` and `GPUMipmapFilterMode` (gap, #645), `GPUTexelCopyTextureInfo.mipLevel` (gap, #645).
- F19. The RHI conformance suite has 36 cases. `linear-minification` (`src/rhi/rhi-conformance/filtered-frame.ts`) uses `mipmapFilter: 'nearest'` and one level, so it pins the absence of mips. A case is a pair of files, `<case>.ts` and `<case>.test.ts`.

#### WebGL2 (measured on 2026-12-09)

Configuration: Chromium of `/opt/pw-browsers/chromium`, `WebGL 2.0 (OpenGL ES 3.0 Chromium)`, ANGLE on SwiftShader (Vulkan 1.3.0, SwiftShader Device (Subzero)), flags `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`. A sub-agent ran it. The scripts are not kept in the repository. The implementing pull request re-measures with a script that it keeps (Rule 13.3).

- F20. `texStorage2D` with a full chain works for every format of `src/rhi/webgl2/format.ts`. Level sizes are `max(1, floor(size / 2^n))`, as in WebGPU, for `5×3` (3 levels) and `100×37` (7 levels). A count that is too high gives `INVALID_OPERATION`.
- F21. `generateMipmap` works only for a format that is colour-renderable and filterable. Without an extension it works for the 8-bit unorm formats, `rgba8unorm-srgb` and `rgb10a2unorm`. The 16-bit float formats need `EXT_color_buffer_half_float` or `EXT_color_buffer_float`. `rg11b10ufloat` needs `EXT_color_buffer_float`. The 32-bit float formats need `EXT_color_buffer_float` and `OES_texture_float_linear`. It fails with `INVALID_OPERATION` for snorm, integer and depth formats. The blit chain of this proposal needs only a renderable format, because it reads with `texelFetch`.
- F22. Where both dimensions of the source level are even, `generateMipmap` matches the 2×2 box mean. Where a source dimension is odd it does not. The error is up to 120 of 255 on the test pattern. The driver result matches a bilinear sample at the destination texel centre within 0.5. The specification leaves the filter undefined, so another driver can differ.
- F23. Rendering into level `n` through `framebufferTexture2D(…, n)` works, with the viewport at the level size. Sampling the same texture while one level is attached fails at draw time with `INVALID_OPERATION`, whatever the sampler says. The check uses the texture's `TEXTURE_BASE_LEVEL` to `TEXTURE_MAX_LEVEL`. Setting `BASE_LEVEL = MAX_LEVEL = n − 1` with `texParameteri` and then attaching level `n` works. A manual chain gave 128, 64, 32, 16 as expected.
- F24. `TEXTURE_MIN_LOD` and `TEXTURE_MAX_LOD` are sampler parameters (`samplerParameterf`). `MIN_LOD > MAX_LOD` is accepted and `MAX_LOD` wins. WebGPU forbids that case. `TEXTURE_LOD_BIAS` does not exist (`INVALID_ENUM`). A `LINEAR` or `NEAREST` min filter on a texture with mips samples level 0.
- F25. The WebGPU pair (`minFilter`, `mipmapFilter`) maps to one GL min filter: (nearest, nearest) is `NEAREST_MIPMAP_NEAREST`, (linear, nearest) is `LINEAR_MIPMAP_NEAREST`, (nearest, linear) is `NEAREST_MIPMAP_LINEAR`, (linear, linear) is `LINEAR_MIPMAP_LINEAR`.
- F26. `LINEAR_MIPMAP_LINEAR` returns black for integer and depth formats, and for the 32-bit float formats without `OES_texture_float_linear`. `NEAREST_MIPMAP_NEAREST` works for all of them.
- F27. In GLSL ES 3.00, `textureLod`, `texelFetch(t, c, lod)`, `textureSize(t, lod)` and `textureGrad` compile and run in the fragment stage. `textureLod` also runs in the vertex stage. `textureQueryLevels` and `textureQueryLod` do not compile ("no matching overloaded function found"), and the extension `GL_ARB_texture_query_levels` is not accepted. The level count can reach a GLSL shader only as a uniform.
- F28. Implicit LOD in a fragment shader picks levels 0, 1, 2 and 3 for viewports of 16, 8, 4 and 2 pixels over a 16-texel texture. For ratios that are not powers of two the measured LOD is about 0.015 low.
- F29. Measured on this context, with levels of the values 255, 128, 64, 32 and 16 and `MAX_LEVEL` 4: `texelFetch` with a `lod` of 4, 5, 6, 10 and 100 returns the value of level 4, the last level, and an out-of-bounds coordinate returns `(0, 0, 0, 0)`. With `BASE_LEVEL` 1, `texelFetch` with `lod` 0 returns level 2 (64), where the reading of F30 gives level 1 (128). The tested `lod` values for `BASE_LEVEL` 1 returned the levels 2, 2, 2, 3, 4, 4 and 4 for `lod` −1 to 5. `textureSize` and `textureLod` were base-relative and agreed with F30.
- F30. Specification, stated by the orchestrating session's review and not re-read by this drafter: in GLSL ES 3.00, the `lod` of `texelFetch` and `textureSize` counts from `TEXTURE_BASE_LEVEL`. So a WebGL2 view that sets the base level matches the view-relative `textureLoad` and `textureDimensions` of WGSL. WebGL 2.0 ("Texel Fetches") is cited to require `0` for a fetch outside the texture, and WGSL allows `0` there. This proposal reads F29's "last level" result for a `lod` past the chain as a SwiftShader behaviour that the specification does not give. It is a driver cost to record. It is not a `target` row. The `BASE_LEVEL` 1, `lod` 0 result of F29 does not match F30 either. The implementing pull request re-measures both on a second driver before a test relies on a view whose base level is above 0.
- F31. Specification: in OpenGL ES 3.0, a texture that has levels and is sampled with a min filter that is not `NEAREST` or `LINEAR` is mipmap-incomplete when its levels do not form a full chain from `BASE_LEVEL` to `MAX_LEVEL`. An incomplete texture samples `(0, 0, 0, 1)`. A host `WebGLTexture` with level 0 only (Rule 11.17) sampled through a `LINEAR_MIPMAP_LINEAR` sampler is therefore incomplete. A texture that the runtime makes with `mipLevelCount` levels is complete. WebGPU has no such state.
- F32. Specification: WebGPU's `GPUSamplerDescriptor.lodMaxClamp` defaults to 32, `lodMinClamp` to 0 and `mipmapFilter` to `'nearest'`. A sampler does not know its texture.

The measurement did not run on WebGPU. Every WebGPU claim below that is not a Fact of the code is a Specification claim, and the implementing pull request measures it on Dawn before a test holds it (Rule 11.2, Rule 13.3).

## Why

The ocean measured the need. A texture with one level forced shader code to do what a sampler does. The code fades by pixel footprint (`dpdx`-based), transfers the lost slope variance to a roughness, and fades vertex displacement by grid spacing. A chain of hand-made textures would need one binding for each level. The froxel grid, the temporal anti-aliasing history and the bloom all use a chain or a single chosen level.

Most of the shader side exists (F1, F2). The gap is the host: no mip count, no way to fill a level, no mip filter on WebGL2, no view of one level, no read of one level. Issue #637 groups these.

Alternatives considered:

- **Leave the host to the escape hatch.** `Texture.texture` is the `GPUTexture` or `WebGLTexture` (Rule 11.17). A host on WebGPU makes a chain and views today. A host on WebGL2 has no typed route (F12, F18), and a `WebGLTexture` that the runtime made has one level (F12). OD-15 asks for parity. This does not give it.
- **Do only the WebGPU part, as 0050 does.** OD-15 puts WebGL2 parity before the first release. 0050's text names no WebGL2 form (F17). This does not follow OD-15.
- **Let the compiler pick the mip count.** The compiler does not own the texture. The host makes it, and a shader cannot know how many levels a host texture has (F6, F27). The count is data the host states.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3. No new author-facing name is proposed.
- OD-9. The runtime may produce a result by any code with the same meaning. The blit chain rests on it.
- OD-11. "WebGL2 has no X" is no reason to drop the tier. A form with no fallback yet is refused as "not supported yet".
- OD-13. A form with no single meaning is refused with its reason.
- OD-14. The owner decided each new name on 2026-12-09 (Decisions 1 to 3).
- OD-15. WebGL2 reaches parity with WebGPU before the first release.
- OD-17. The orchestrating agent decides what no entry leaves with the owner.
- OD-18. A bundle ceiling is raised in the pull request that meets it, inside this milestone (amended 2026-12-08).

### Decisions applied (not questions)

Each line is an application of an entry or a decision of the maintainer. The owner can correct each one.

- **No `textureNumLevels`** (OD-3). `names` stays `[]`. GLSL ES 3.00 has no level-count query (F27), so the runtime would inject a uniform for each texture. A shader that needs the count takes `texture.mipLevelCount` as a uniform or an override from the host. A later proposal can add the name.
- **0177 owns the mip members** (OD-17). `mipLevelCount`, the views by level and `generateMipmaps()` are in this proposal. A separate pull request amends 0050 to `write()`, `layers` and the dimension table. The amendment is not in this pull request.
- **The blit chain is the generation on every tier** (OD-15, OD-9). OD-15 allows a divergence where WebGL2 "can give only" that. A blit chain gives the WebGPU result on WebGL2. Native `generateMipmap` has an unspecified filter (F22), so it is not a defined divergence. The application is recorded here under OD-14.
- **A draw that samples two level ranges of one texture on WebGL2 is refused** (OD-11). The text is "not supported yet on the WebGL2 tier" and the reason (one texture has one level range, F23). The fallback by a copy to a second texture is recorded as open work.
- **No software sampler for the oracle** (OD-17). A software sampler is 0042 stage 2. The oracle gets levels for `textureLoad` and `textureDimensions` only.
- **`textureSample` in a compute entry stays refused** (OD-13, Rule 8.3). The ocean's froxel grid is a compute entry. A sample there has no derivatives and so no single level. The author writes `textureSampleLevel` with a level, which filters trilinear when the sampler's `mipmapFilter` is `'linear'`.

## Why the compiler cannot do it

Not applicable to the language: this proposal adds no author-facing name, rule or diagnostic code. It adds host members (`names: []`, `codes: []`).

For the host members, the question is whether the runtime can decide the value. It cannot decide these:

- The mip count. The host owns the texture, and the compiler sees only the shader. A shader cannot ask the count (F6).
- Which levels a host wants to write, read or bind. The shader names a texture, not a level.
- The LOD clamps and the mip filter. They are sampler state. A shader that says `textureSample` does not say them.

The runtime decides how a level is filled, how a view is made on each tier, which GL sampler a binding uses, and where a feedback loop must be broken. Those are in the plan and not in the host's text.

## What the shader author writes, per tier, after this proposal

This answers items 1 and 5 of the brief. No shader text changes. Each cell is the behaviour after the proposal. "Today" is F1 to F9, F27 to F30.

| Form                                        | WebGPU                                                                      | WebGL2                                                                               | CPU oracle and CPU kernels                                                                              |
| ------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `textureSample` (fragment)                  | The hardware picks the LOD. The mip filter and clamps are the sampler's     | `texture()`. The mip filter and clamps are the sampler's (F24, F25)                  | A stub, as today (F8)                                                                                   |
| `textureSample` (compute or vertex)         | Refused, `TS8099` (F4, OD-13)                                               | Refused, the same text                                                               | Refused, the same text                                                                                  |
| `textureSampleLevel(t, s, uv, l)`           | Level `l` clamped to the sampler's clamps and to the last level of the view | `textureLod`. The sampler's `MIN_LOD` and `MAX_LOD` clamp it                         | A stub, as today                                                                                        |
| `textureLoad(t, c, l)`                      | Level `l` of the bound view                                                 | `texelFetch(t, c, l)`. `l` counts from the view's base level (F30)                   | Level `l` of the `CpuTexture`. Changed: today the level is dropped (F8)                                 |
| `textureDimensions(t, l)`                   | The size of level `l` of the bound view                                     | `textureSize(t, l)`, base-relative (F30)                                             | The size of level `l`. Changed: today it is `[4, 4]` for any level (F8)                                 |
| `textureLoad` with `l` past the last level  | An invalid texel (Specification, not measured)                              | `0` by the WebGL 2.0 text (F30, not re-read). SwiftShader gives the last level (F29) | None is forced: WGSL does not settle it (Rule 11.5)                                                     |
| `textureStore` on a storage texture binding | Writes the one level that the bound `TextureView` names                     | The pass program writes that level (M3)                                              | A `CpuTexture` of one level in the first milestones. A mip texture is refused as kernel memory until M5 |

Implicit LOD (item 5). WebGPU and GLSL ES 3.00 pick the LOD by their own formulas, and the specifications allow a tolerance. WebGL2 measured 0.015 low for a ratio that is not a power of two (F28). The oracle has no derivatives (`dpdx` is a stub, F8). So a fragment that samples with implicit LOD is not byte-exact across targets. This is a `target` row of the determinism report (OD-15), held by a test that pins the WebGL2 figure. The tolerance on WebGPU is not measured here.

A compute entry has no derivatives (Rule 8.3). It samples with `textureSampleLevel` or `textureSampleGrad`, or loads with `textureLoad`. On WebGL2 a compute entry is a fragment pass program (Rule 11.8), so `textureLod` is in a fragment stage and is valid.

## The host surface (proposed)

All members below are host-facing. Each new name was decided in Decision 1, 2 or 3 (OD-14).

### Before and after

```ts
// before: one level, and `filter` sets the mip filter that WebGL2 ignores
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
  /** How it picks between levels. When omitted, the value of `filter`. WebGPU's own default is
   *  'nearest'. */
  readonly mipmapFilter?: 'nearest' | 'linear';
  /** The lowest level a sample reads. 0 when omitted. */
  readonly lodMinClamp?: number;
  /** The highest level a sample reads. 32 when omitted, as in WebGPU. */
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

// PassTargets.color and DepthAttachment.target accept `Texture | TextureView`.
```

`lodMaxClamp` cannot default to "the last level": a sampler does not know its texture (F32). A level past the last level of the bound view is clamped by the sampler state of each target.

Where each name comes from (Decision 1): WebGPU `GPUTextureDescriptor.mipLevelCount`, `GPUTextureViewDescriptor.baseMipLevel` and `mipLevelCount`, `GPUSamplerDescriptor.mipmapFilter`, `lodMinClamp` and `lodMaxClamp`, and `GPUTexelCopyTextureInfo.mipLevel`. `view()` is the name that `TextureImpl.view()` has (F13). `generateMipmaps` is in neither WebGPU nor WGSL. WebGL2 has `generateMipmap` (singular), and 0050 uses `generateMipmaps()`.

### The rules of the options (Proposal)

- `mipLevelCount` is a whole number from 1 to `floor(log2(max(width, height))) + 1`. A multisampled texture has 1 (WebGPU, Specification). A layered, 3D or cube texture with `mipLevelCount > 1` is refused as "not supported yet" on every tier in this slice.
- The refusal texts follow the style of `option-keys.ts`: a `TypeError` that names the call and what it takes. Each text is pinned by a test (Rule 12.5, OD-14 change 3). The words are chosen at implementation.
- A host texture (`fromNative`) has the levels the host gave it. `mipLevelCount` reads them on WebGPU. A WebGL2 host texture is a 0×0 handle with no format today (`fromNative('texture', …)` in `src/rhi/webgl2.ts`), so its count is unknown. The runtime treats it as one level.
- `lodMinClamp` and `lodMaxClamp` are numbers from 0. `lodMinClamp > lodMaxClamp` is refused with a `TypeError` on every tier. WebGPU refuses it and WebGL2 accepts it (F24), so the front check makes the tiers agree.
- `view()` with no options is every level, which is today's default view. `view({ baseMipLevel, mipLevelCount: 1 })` is one level. `baseMipLevel + mipLevelCount` past the texture's count is a `TypeError`. The WebGL2 RHI's `createView` takes the view descriptor and caches one `GlView` for each range. `fromNative('view', …)` of both RHIs accepts the runtime's own `TextureView` through `viewOf` before it reaches `fromNative`.
- A sampled binding takes a view of any range. A storage binding and a pass target take a view of exactly one level. A `Texture` of one level is accepted as it is today. A `Texture` of several levels given where a view of one level is needed is refused (Decision 6).
- `resize(width, height)` keeps `mipLevelCount` and makes the levels of the new size. It is refused when the new size holds fewer levels than the texture has. A host that wants fewer levels makes a new texture. What the texture held is gone, as today (F14).
- `read({ mipLevel })` reads one level, `0` when omitted. The default is unchanged, so no existing call changes. `mipLevel` past the count is a `TypeError`.

### The GL sampler of a binding on WebGL2 (Proposal)

With `mipmapFilter` defaulting to `filter`, a default sampler is `LINEAR_MIPMAP_LINEAR` on WebGL2 (F25). A host `WebGLTexture` with level 0 only is then mipmap-incomplete and samples `(0, 0, 0, 1)` (F31). So no program that binds such a texture may change. The design:

- `GlSampler` holds two native samplers: one with the mip min filter (F25) and one with `minFilter` alone (`NEAREST` or `LINEAR`).
- The runtime picks the sampler for each binding from the bound texture's level count. A texture of one level, and a host texture of unknown count, gets the non-mip sampler. A texture of more than one level gets the mip sampler.
- The LOD clamps are set on both samplers.
- A mip sampler on a texture whose view range is a single level is complete, because the range is one level (F31).

### The level range on WebGL2: texture state (Proposal)

`TEXTURE_BASE_LEVEL` and `TEXTURE_MAX_LEVEL` belong to the texture and outlive a draw (F23, F31). The rules:

1. Every bind of a runtime texture that has levels sets both values before the draw. A full view sets `0` and `n − 1`. A view of a range sets its first and last level.
2. The runtime's own paths set them too. `imageIn` and `depthToColour` read with `texelFetch(…, 0)`, which counts from the base level (F16, F30). Each sets the level it reads before it draws.
3. A host texture is never touched. The runtime does not write state on a `WebGLTexture` it did not make.
4. A host that reads `Texture.texture` on WebGL2 sees the state that the last runtime bind left. A host that draws with its own GL sets the values it needs (Rule 11.17).
5. A draw that samples one texture through two different ranges, or a range that meets the attached level, is refused (Decisions applied, F23).

### `generateMipmaps`: the filter rule (Proposal, decided in Decision 4)

The rule works on each axis alone. Take a source level of size `n` on one axis. The next level has size `m = max(1, floor(n / 2))` on that axis. Destination index `i` of that axis reads these source indices, the taps of `i`:

- `n = 1`: one tap, index `0`.
- `n = 2m` (even): two taps, indices `2i` and `2i + 1`.
- `n = 2m + 1` with `n > 1` (odd): three taps, indices `2i`, `2i + 1` and `2i + 2`.

All taps of one axis have equal weight. The 2D filter is the product of the two axes. Destination texel `(x, y)` reads every texel `(u, v)` with `u` in the taps of `x` on the x axis and `v` in the taps of `y` on the y axis. The number of texels read is `d = tx * ty`, with `tx` and `ty` each 1, 2 or 3. So `d` is 1, 2, 3, 4, 6 or 9.

Every source texel is read. An even axis reads `0` to `2m − 1` with no overlap. An odd axis reads `0` to `2m` and reads each even index from `2` to `2m − 2` twice, once for each of its two neighbours. The edge texels `0` and `2m` are read once.

Three cases, written out:

- **3×3 to 1×1.** `m = 1` on both axes. The taps are `{0, 1, 2}` on both. `d = 9`, and all 9 texels are read.
- **5×3 to 2×1.** x: `n = 5`, `m = 2`. Destination 0 takes `{0, 1, 2}` and destination 1 takes `{2, 3, 4}`. y: `n = 3`, `m = 1`, taps `{0, 1, 2}`. `d = 9` for both texels. Column 2 is read by both. All 15 texels are read.
- **3×1 to 1×1** with `r8unorm` texels `[0, 0, 255]`. x taps `{0, 1, 2}`, y has one tap. `d = 3` and `s = 255`. The result is `floor((2 * 255 + 3) / (2 * 3)) = floor(513 / 6) = 85`.

The reason, which the owner was given: the 2×2 rule with a clamp drops the last row or column of an odd level. That shifts the image by up to a texel at each odd level and loses the edge. The 3-tap rule reads every texel.

**The integer rule (unorm formats that are not sRGB).** Let `s` be the sum of the `d` stored integers. The result is `floor((2s + d) / (2d))`, which is `s / d` rounded half up. It checks as follows:

- `d = 1`: `floor((2s + 1) / 2) = s`.
- `d = 2`: `floor((2s + 2) / 4) = floor((s + 1) / 2)`.
- `d = 4`: `floor((2s + 4) / 8) = floor((s + 2) / 4) = (s + 2) >> 2`. This is the rule of 0050 for the case where both axes are even.

The largest `s` is `9 * 1023 = 9207` for a 10-bit channel, `9 * 255 = 2295` for an 8-bit channel and `9 * 3 = 27` for the 2-bit alpha of `rgb10a2unorm`. The value `2s + d` is at most 18423. A `u32` holds it with room to spare.

**The float rule.** A float format takes the f32 mean. The sum runs over the taps in row order: the texels of each row from the lowest x, then the rows from the lowest y. Each row sum is built from left to right, and the row sums are added from top to bottom. The mean is the sum divided by `d` as an f32 division. For `d = 4` this is `((a + b) + (c + d)) / 4`, the rule of 0050. An sRGB format takes the same mean of the linear values that a load gives and encodes it again.

What is promised, and what is not (Decision 5):

- **Bit-exact against the CPU reference.** `r8unorm`, `rg8unorm`, `rgba8unorm`, `bgra8unorm` and `rgb10a2unorm`. The blit shader loads each texel with `texelFetch` or `textureLoad` (never a sampler). It rebuilds the integer with `round(v * 255.0)` (`1023` for each 10-bit channel and `3` for the 2-bit channel of `rgb10a2unorm`). It adds the integers of the taps in `u32`, computes `floor((2s + d) / (2d))`, and writes `m / 255.0`, or the matching maximum. The store converts that float back to `m`. Inference: a stored value within a small fraction of a step of `m` converts back to `m`. The implementing pull request measures it on each tier.
- **A tolerance, measured and recorded as a `target` row (OD-15).** `rgba8unorm-srgb` and `bgra8unorm-srgb` (the decode and the encode use the hardware's precision), `r16float`, `rg16float` and `rgba16float` (the store rounds once from f32, and the rounding is the hardware's), `rg11b10ufloat`, and `r32float`, `rg32float` and `rgba32float`. GLSL ES 3.00 has no `precise` qualifier, so the compiler of a driver can reorder the f32 additions of the float rule. The division by `d` is an f32 division, which the specifications do not make exact for `d` of 3, 6 or 9. A tier that reorders or rounds differently differs in the last bit.
- **Why the integer rule, and not a shader mean.** A shader that writes `s / d / 255.0` leaves the rounding of a tie to the target's float-to-unorm conversion. For `d = 4`, a tie is a sum with `s mod 4 = 2`, which is about one texel in four for uniform data (Inference). 0050's own caveats say the same: sRGB decode and encode, f16 stores and rg11b10 stores are implementation-precision, and the unorm rule is written to be exact for a CPU reference.

How each tier runs it (Proposal, OD-9 and OD-15):

- **WebGPU.** A render pass for each level, with a blit shader. WebGPU has no built-in generation. The runtime makes one pipeline for each device and format.
- **WebGL2.** The same blit in GLSL ES 3.00, drawn into `framebufferTexture2D(…, level)` with `BASE_LEVEL` and `MAX_LEVEL` set to the source level (F23, F30). It reads the source with `texelFetch(src, c, 0)`, which is then the source level.
- **CPU tier.** The filter rule above, over the bytes of the level. It is the reference the other two are held to.
- **Formats.** A format that the blit pass cannot draw into is refused by name: snorm, integer, depth and compressed formats, and a float format on a WebGL2 context that lacks `EXT_color_buffer_float` or `EXT_color_buffer_half_float` (F21). The text says what the context lacks. This follows Rule 12.6, and the refusal is measured against the real API: F21 is that measurement. The implementing pull request measures each refusal again with its valid neighbours (Rule 13.3).
- **Non-power-of-two.** Level sizes follow `max(1, floor(size / 2))` on both tiers (F20). The tap rule reads every source texel of an odd level.
- **Order.** `frame.generateMipmaps(texture)` records into the frame's encoder, so it is ordered with the passes before and after it. `texture.generateMipmaps()` makes its own frame and submits it, as `read()` submits its copy. A frame that draws level 0 and has not been submitted is not seen by the second form (Decision 3).

### The WebGL2 tier: what it supports and what it refuses

From F20 to F32. "Supported" means the plan gives it a route. "Refused" means a `TypeError` that says "not supported yet on the WebGL2 tier" with the reason (OD-11).

| Form                                                                      | WebGL2                                                                                                                                                         |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A texture with a chain, 2D, one layer, a supported format                 | Supported: `texStorage2D` with `mipLevelCount` levels                                                                                                          |
| Non-power-of-two sizes                                                    | Supported: level sizes match WebGPU (F20)                                                                                                                      |
| Mip filter and LOD clamps                                                 | Supported: the GL sampler is chosen from the texture's level count (above), min filter from the pair (F25), clamps by `samplerParameterf` (F24)                |
| A default sampler on a host `WebGLTexture` of level 0 only                | Unchanged: the non-mip sampler is used, so the texture is complete (F31)                                                                                       |
| A sampled view of a level range                                           | Supported: the runtime sets `TEXTURE_BASE_LEVEL` and `TEXTURE_MAX_LEVEL` before each draw (rules above)                                                        |
| A draw that samples two different ranges of one texture                   | Refused: one texture has one level range (F23). The copy fallback is open work                                                                                 |
| A draw that samples a range and renders into one level of it              | Supported when the ranges do not meet. Refused when they meet, with the feedback-loop reason (F23)                                                             |
| A render target of one level                                              | Supported: `framebufferTexture2D(…, level)`, viewport at the level size                                                                                        |
| A storage texture of one level in a compute entry                         | Supported by M3: `imageIn` and `imageOut` take the level                                                                                                       |
| `generateMipmaps()`                                                       | Supported for the formats of F21 by the blit chain                                                                                                             |
| Trilinear sampling of integer, depth and unfiltered 32-bit float textures | Refused: GL gives black (F26). WebGPU refuses the filtering sampler for these formats already (surface §69)                                                    |
| `texelFetch` or `textureLoad` past the last level                         | Not refused. The WebGL 2.0 text requires `0` (F30, not re-read here). SwiftShader gives the last level (F29). Recorded as a driver cost, not as a `target` row |
| `texelFetch` through a view whose base level is above 0                   | Supported by F30's reading. SwiftShader's result differs (F29). A test that needs it is guarded to a context that agrees, and the difference is a driver cost  |
| A host-made `WebGLTexture` as a mip source                                | Refused: it is a 0×0 handle with no format (F15)                                                                                                               |

The runtime does not work around a driver defect. A driver cost goes into the list of costs of this proposal at implementation.

### The CPU tier

- The CPU RHI binds buffers only (F15). A mip texture on the CPU RHI is created and read and written by level, and it cannot be bound for sampling. A sampling binding stays refused with today's text.
- The core `CpuTexture` of a kernel gets levels in M5. `textureLoad(t, c, level)` and `textureDimensions(t, level)` follow WGSL (F8). Until M5, `CpuMemoryTexture` and `GlTextureImpl[CPU_MEMORY]` refuse a texture with more than one level as kernel memory, with "not supported yet". After M5 they expose the levels.
- `generateMipmaps()` on a CPU texture runs the filter rule over its bytes. It is the reference for the other two tiers.
- The oracle's `textureSample*` stay stubs (Decisions applied). This proposal fixes the semantics of a level so that a software sampler of 0042 stage 2 can read them: the sample's level is clamped to `[lodMinClamp, min(lodMaxClamp, mipLevelCount − 1)]`, a `'nearest'` mip filter picks one level, a `'linear'` mip filter mixes two. The exact rounding of the nearest pick is a WebGPU Specification detail that this text does not quote. 0042's stage 2 pins it.

### Interactions

- **Change 0050 (draft).** See Decisions applied. 0050's `write({ level })` takes a level of a texture that this proposal makes. 0050's `level` option and this proposal's `mipLevel` differ (Decision 1). 0050 attaches level 0 for a multi-level target (Decision 6).
- **`resize()`, `read()`, `readFloats()`.** Above. The JSDoc of `read()` gains "level 0 of the first layer" for the default.
- **A storage texture binding of one level.** A `TextureView` of one level. WebGPU takes it. WebGL2 takes it through M3.
- **A render target of one level.** A `TextureView` of one level. The pass size is the level's size, not the texture's. The viewport and the scissor default to the level size. `PassTargets` and `DepthAttachment` accept `Texture | TextureView`, in `src/runtime/runtime/frame.ts` and in `src/runtime/gl/frame.ts`.
- **A call's image (Rule 8.21).** A call that binds a `Texture` as its image binds every level, in WebGPU's default view. The call layer's `[DEVICE_VIEW]()` keeps that. Level selection in a call is not in this slice.
- **Device loss.** A texture's view is dropped on loss as `view()` is today. No new rule.

### Cost of the bundle (Estimate)

- Measured (a scratch sample, gzip -9 after `bun build --minify`): a 13-line WGSL blit, an 11-line GLSL blit and a 6-line JS box filter are 654 bytes. That sample has the 2×2 taps only.
- Fact: `typeshade/runtime` has a `bytes` budget of 197428 against a ceiling of 202065 (room 4637), and `split.initial` 64494 against 65292 (room 798). The figures are those of `scripts/bundle-budget.json` and `scripts/bundle-ceiling.json` at the baseline.
- Estimate, with its basis: change 0050's prototype was +2,982 bytes for WebGPU only, of which the filter was about 820 (its own draft, 2026-10-05). Change 0173 was estimated at 150 to 350 bytes and measured +657. The drafter's estimate for this proposal is 3,100 to 5,200 bytes in all: WebGPU 2,100 to 3,200, WebGL2 800 to 1,500 (the GLSL blit included), CPU 300 to 800. The 3-tap rule adds about 100 to 200 bytes over the 2×2 rule, for the tap count and the loop in each of the three implementations (Inference, not measured). `resources.ts` is in the eager entry, and `gl.js` is a deferred chunk. So the WebGPU part probably lands in `split.initial` and passes its ceiling. The figure is unknown until a prototype exists.
- The rule at the time of the work. Until the milestone ends, OD-18 (amended 2026-12-08) tells a pull request whose number would pass its ceiling to run `bun run bake:bundle-ceiling` and report each budget before and after. After the ceilings are set again, CLAUDE.md (Merging, the bundle budget) applies: if a number would pass its ceiling, stop and report to the owner.
- Fact: `src/runtime/resources.ts` has 346 lines, and the limit is 400. The change adds more than 54 lines. CLAUDE.md (File size) requires a move of one responsibility out of it first, in a commit of its own. M2 does that.

## Revision after review

The orchestrating session reviewed the first revision (head `f7e69ceb2`), and an independent Opus review ran. This section answers the findings. Each is fixed in the text above, with the section named.

| #   | Finding                                                                                          | Answer                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | "Same bytes on all tiers" is not supported. 0050's caveats were dropped.                         | Fixed. The filter rule gives bit-exactness for the 8-bit and 10-bit unorm formats only. Decision 5.                                                                                        |
| 2   | A default `mipmapFilter` makes a host `WebGLTexture` of level 0 incomplete on WebGL2.            | Fixed. The GL sampler is chosen from the level count (F31, "The GL sampler of a binding").                                                                                                 |
| 3   | `BASE_LEVEL` and `MAX_LEVEL` outlive a draw, and the runtime's own passes read relative to them. | Fixed. Five rules in "The level range on WebGL2".                                                                                                                                          |
| 4   | The `lod` of `texelFetch` counts from the base level. "Last level" is a driver behaviour.        | Fixed. F29 and F30 are rewritten. The WebGL2 table rows are corrected. The base-level 1 result stays unexplained and is re-measured.                                                       |
| 5   | `lodMaxClamp` cannot default to the last level.                                                  | Fixed. It defaults to 32 (F32). The JSDoc of `mipmapFilter` notes WebGPU's `'nearest'`.                                                                                                    |
| 6   | C1 is not a conflict.                                                                            | Fixed. It is an application of OD-15 under "Decisions applied". The question is dropped.                                                                                                   |
| 7   | Exports, applicability, F13, F6 and F15 are incomplete.                                          | Fixed. `PassTargets` and `DepthAttachment` are exports. The paths, F6, F13 and F15 are corrected. One path differs from the finding: `cpu-memory-texture.ts` is in `src/runtime/runtime/`. |
| 8   | The milestones leave no way to fill level 0 between generation and views. The bundle sentence.   | Fixed. Views in passes come before generation (the plan). The bundle rule has both cases.                                                                                                  |
| 9   | The odd-size clamp and the quality cost are not stated.                                          | Fixed. The owner chose the 3-tap rule (Decision 4), written exactly with the 3×1 example.                                                                                                  |
| 10  | A multi-level `Texture` as a target: 0050 attaches level 0, this text refuses.                   | Fixed. F17 states both. Decision 6.                                                                                                                                                        |
| 11  | The scope note on 2D is missing.                                                                 | Fixed. "Scope: why 2D first".                                                                                                                                                              |
| 12  | The questions were too many.                                                                     | Fixed. Six questions remain. Five are decisions applied.                                                                                                                                   |

One point of the review is not settled by code: the `BASE_LEVEL` 1 result of F29 matches neither the specification reading nor the earlier "base plus the larger of `lod` and base" reading. The implementing pull request re-measures it.

## Owner's decisions on this proposal (2026-12-09)

The orchestrating session showed the owner the six questions of the draft (head `23c5c9b51`), each with its recommendation. For Decision 4 it recommended the 3-tap rule, against the draft's own recommendation of the 2×2 rule, and said that "추천대로" would apply the 3-tap rule. The owner answered once, for all six: "추천대로 진행하세요." (English: "Go ahead as recommended.") Each decision below is that answer applied.

1. **The host names.** Accepted as proposed. The names are the WebGPU names: `TextureOptions.mipLevelCount`, `Texture.mipLevelCount`, `SamplerOptions.mipmapFilter`, `lodMinClamp` and `lodMaxClamp`, `view({ baseMipLevel, mipLevelCount })`, and `mipLevel` on `read()` and `readFloats()`. There is no `'full'` shortcut. `mipmapFilter` defaults to `filter`, and `lodMaxClamp` defaults to 32. 0050's `level` follows `mipLevel` when 0050 is amended.
2. **The level-selecting type.** Accepted: `texture.view({ baseMipLevel, mipLevelCount })` and the exported type `TextureView`. `texture.level(n)` is not added.
3. **The generate call.** Accepted: both `frame.generateMipmaps(texture)` and `texture.generateMipmaps()`.
4. **The filter for an odd size.** The 3-tap rule, not the 2×2 drop. The rule is written per axis in "`generateMipmaps`: the filter rule". The reason the owner was given: the 2×2 drop shifts the image at each odd level and loses the edge.
5. **Which formats are bit-exact.** Accepted: `r8unorm`, `rg8unorm`, `rgba8unorm`, `bgra8unorm` and `rgb10a2unorm` are bit-exact against the CPU reference. Each other format has a tolerance that the implementing pull request measures and records as a `target` row.
6. **A multi-level `Texture` as a pass target or a storage binding with no view.** Accepted: it is refused, with a text that names `view({ baseMipLevel, mipLevelCount: 1 })`. 0050 attaches level 0 here, so 0050 must follow when it is amended.

## What it touches

- Rule 11.11 (the program runtime): its sentence on what a `Texture` is and what the WebGL2 tier refuses gains the mip count, the views and the refusals above. Rule 11.14 and the coverage table: the rows of F18 change status. No rule is added or reversed.
- Surface §15 (textures and samplers), §46 (a mip level on the size query) and §69 (running a compiled program): the host text and the oracle's `textureLoad` and `textureDimensions` by level.
- Exports: `Texture`, `TextureOptions`, `SamplerOptions`, `Frame`, `PassTargets`, `DepthAttachment`, and `TextureView` (new). `src/__api__/surface.md` is re-baked.
- Codes: none. A host refusal is a `TypeError`. A refusal in the shader is a code that exists (`TS8041`, `TS8099`).
- Examples: none.
- Names: none.
- Gaps found and not closed here (F9): the editor's `TS2769` on a depth texture, and the hover text of `textureDimensions`. They have their own fix pull request.

### The plan: milestones, each one pull request

1. **M1. The RHI.** `RhiTextureDesc.mipLevelCount`, `RhiSamplerDesc.lodMinClamp` and `lodMaxClamp`, a view descriptor, a level on `readTexture` and `writeTexture`. WebGPU, WebGL2 (`texStorage2D` levels, the min filter map, the two native samplers, `samplerParameterf`, a `GlView` for each range) and CPU RHI. Conformance cases in `src/rhi/rhi-conformance/cases/`. Re-measure F20 to F30 with a kept script, and F29 and F30 on a second driver.
2. **M2. The host options.** Move one responsibility out of `resources.ts` first (its own commit). Then `mipLevelCount`, the sampler options, `option-keys.ts` and its test, `texture.view()`, `read({ mipLevel })`, the refusals, on `TextureImpl` and `GlTextureImpl`.
3. **M3. Views in passes and bindings.** A `TextureView` as a sampled range, a storage binding and a pass target on WebGPU. The same on WebGL2: the framebuffer level, the level-range rules, the feedback guard and the pass program's `imageIn` and `imageOut` by level. `PassTargets` and `DepthAttachment` accept it in both `frame.ts` files. After M3 a host fills level 0 of a texture with levels by a render pass, and the first test of generation can run.
4. **M4. Generation.** The blit chain on WebGPU and WebGL2, the CPU filter rule, `frame.generateMipmaps()` and `texture.generateMipmaps()`. A kept test holds the three tiers to the rule: bit-exact for the formats of Decision 5, a measured tolerance for the others.
5. **M5. The CPU texture's levels.** `textureLoad` and `textureDimensions` by level in `src/core/cpu-texture.ts`, and the levels in `CpuMemoryTexture` and `GlTextureImpl[CPU_MEMORY]`. This follows Rule 11.5 and WGSL. It may be a `Change: none, Rule 11.5` fix on its own.
6. **M6. Records.** The coverage rows, `CHANGELOG.md` with each bundle number, the API reference text, the downstream records. The amendment of 0050 is its own pull request, outside this plan.

Each milestone passes the gates of `AGENTS.md#tests` that it reaches. M1 and M4 pass the compile gate and the RHI conformance on the WebGL2 driver.

### Tests, both halves

- The shader side has no new form, so the two-half tests are for what changes in the answer: `textureLoad` and `textureDimensions` by level on a `CpuTexture` (M5). Use `bothTake` for `textureDimensions(t, 1)` and the level forms of F1 to F3, and `bothRefuse` for the fractional level (`TS8041`, code and text, Rule 12.5). `src/language-service/ambient-parity.test.ts` is the shape.
- The host side has no editor half. It has type checks: a test in the style of `src/runtime/device-options-types.test.ts` shows `tsc` refusing `mipLevelCount: 'full'` and a misspelled key.
- One RHI conformance case for each of: a chain read back by level, a trilinear sample between two flat levels, the clamps, a render into one level, a default sampler on a one-level texture (F31).
- A test of `option-keys.test.ts` for each new key on `TextureImpl`, `GlTextureImpl`, `SamplerImpl` and `GlSamplerImpl`.
- A journey in `journeys/` that makes a chain, generates it, samples it trilinear on WebGPU and WebGL2, and reads a level. The bit-exact formats give the same bytes on both tiers.
- A front-end refusal that stands in for a driver error is measured against the driver once, with its valid neighbours (Rule 12.6, Rule 13.3). The refusals of F21 and F26 are that case.

### Draft impact estimate

Known: the files above and the three tiers. Unknown: the bytes (3,100 to 5,200 is an estimate with the basis given). Unknown: the WebGPU measurements of F29, the implicit-LOD tolerance and the tolerances of Decision 5. Decisions to resolve before acceptance: none open. The owner answered Questions 1 to 6 as Decisions 1 to 6.

### Independent review record

An independent review of the first revision (head `f7e69ceb2`) ran: the orchestrating session read the text in full, and an Opus review ran. Their twelve findings and the answers are in "Revision after review". The commit that applied them is `23c5c9b51`. This drafter did not receive the Opus reviewer's own output. A second review of this revision has not run. The change that the owner's Decision 4 made (the 3-tap rule) was written after the review and is not covered by it.

### Approval and plan record

- **Decision.** The owner answered the six questions on 2026-12-09, in the conversation with the orchestrating session ("추천대로 진행하세요."). The decisions are in "Owner's decisions on this proposal (2026-12-09)". The answer covers the merge once the reviews and the required checks pass (OD-14, change 4).
- **Pull request.** #2182. The orchestrating session marks it ready and merges it.
- **Approved scope.** The front matter of this revision: rules 11.11 and 11.14, surface §15, §46 and §69, and the exports `Texture`, `TextureOptions`, `SamplerOptions`, `TextureView`, `Frame`, `PassTargets` and `DepthAttachment`. No code, no examples, no names and no diagnostic codes.
- **Independent review.** One Opus review of head `f7e69ceb2`, with the orchestrating session's own read. Verdict: fix first. Twelve findings. The drafting session applied them in commit `23c5c9b51`. This drafter did not receive the Opus review's own output. The record cites the orchestrating session's summary of it.
- **Milestones, as reordered after the review.** M1 the RHI. M2 the host options. M3 views in passes and bindings. M4 generation. M5 the CPU texture's levels. M6 records. Each is one pull request. Responsibilities and dates are not assigned.
- **Estimates.** The bundle estimate has its basis in "Cost of the bundle". No duration or cost estimate is established.

### Configuration and validation record

This record applies from milestone M6 (pull request #2310, dated 2026-12-15). Each claim names the check, the date and the configuration. A check that did not run is marked as not run.

**Accepted revision.** Pull request #2182, `status: accepted`. The approved design text above is not changed by the implementing pull requests.

**Implementing pull requests.**

| Milestone | Pull request | Merge commit                                                                                                                             | Scope                                                                                   |
| --------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| M1        | #2248        | `2374b51`                                                                                                                                | The RHI: levels, view descriptor, level on `readTexture` and `writeTexture`, LOD clamps |
| M2        | #2287        | `41103112`                                                                                                                               | The host options, `texture.view()`, `read({ mipLevel })`, the refusals                  |
| M3        | #2304        | `955e9674`                                                                                                                               | Views in passes and bindings, on WebGPU and WebGL2                                      |
| M4        | #2307        | not merged at this record; head `f748df242`. The orchestrator fills in the merge commit when this branch takes `main` after #2307 merges | `generateMipmaps()` on the three tiers, the filter rule, `scripts/rhi-mip-tolerance.ts` |
| M5        | #2289        | `747a3f59`                                                                                                                               | The levels of the CPU texture, in kernels and in the oracle                             |
| M6        | #2310        | not merged at this record                                                                                                                | The records, the coverage rows, the journey `journeys/mip-chain`                        |

M6 is stacked on M4. Its base is the branch of #2307 until that pull request merges, and then `main`.

**Delivered configuration.** `typeshade/runtime` takes `mipLevelCount` in `TextureOptions`, `mipmapFilter`, `lodMinClamp` and `lodMaxClamp` in `SamplerOptions`, `Texture.mipLevelCount`, `Texture.view()` and `Texture.generateMipmaps()`, `read({ mipLevel })`, `write({ mipLevel })`, and `Frame.generateMipmaps()`. `TextureView` is new. `PassTargets` and `DepthAttachment` take a `TextureView` of one level. `RhiDevice` gains `createRenderPipelineSync`. Rule 11.11, surface §15, §46 and §69, and the coverage rows of F18 state it. No diagnostic code, example or shader-side name is added.

**Functional validation.**

- The RHI conformance cases `mip-chain-read`, `mip-trilinear`, `mip-lod-clamp`, `mip-render-level`, `mip-sample-while-rendering`, `mip-default-sampler-one-level` and `mip-generate-*` ran on WebGPU and WebGL2 in Chromium 1243 on SwiftShader, one driver stack, on 2026-12-15 (M1, M3 and M4 pull requests).
- The tolerance of the formats that Decision 5 leaves out is in the table of the M4 record, run on 2026-12-15 with `scripts/rhi-mip-tolerance.ts`.
- The journey `journeys/mip-chain` (the journey of "Tests, both halves") ran on 2026-12-15 on the head of #2310 with `bun scripts/user-journey.ts` and `TYPESHADE_CHROMIUM` set to Chromium 1243 `chrome-headless-shell` on SwiftShader. The result is in "Journey" below.
- The unit gates of each milestone are in its pull request body. M6 ran `src/core/spec-conformance/capability-coverage.test.ts` (92 tests, 2026-12-15).
- Not run in any milestone: a native GPU, a second WebGL2 driver, and the CI shards before each pull request is ready.

**Journey.** The packed harness (`journeys/_harness.mjs`) ran 42 journeys and 198 runs and every check passed, `mip-chain#0` on WebGPU and on WebGL2 (the levels and the level 2 sample exact, the trilinear samples within one byte): the three levels of the generated chain (the bit-exact `rgba8unorm` format), the one-level view, the sample at level 2 and the trilinear samples at the levels of detail 0, 0.5, 1, 1.5 and 2 within one byte. After the harness, the later stages of `scripts/user-journey.ts` (the host-import project, the gallery examples) exit 1 in this container: 238 `FAIL` lines of "host import" with `OperationError: Instance dropped error in getCompilationInfo` and `undefined equals` on WebGPU. None names a mip journey or a file of this change. Inference, not confirmed: the container's WebGPU page for the second stage fails, and the change does not cause it. The stage was not run on a tree without the change. The verdict is the CI check `user journeys (packed tarball, WebGPU)`.

**Document validation.** On the head of #2310, on 2026-12-15: `bun run bake:capability-coverage` (0 defects, the table is re-baked), `bun run docs:refs`, `bun run docs:impact`, `bun run reqs:sync` and `python3 scripts/doorstop-check.py -C -e -F`. The results are in the pull request body.

**Coverage rows (F18).** The rows `GPUTextureDescriptor.mipLevelCount`, `GPUTexture.mipLevelCount`, `GPUTextureViewDescriptor.baseMipLevel` and `mipLevelCount`, `GPUSamplerDescriptor.mipmapFilter`, `lodMinClamp` and `lodMaxClamp`, `GPUMipmapFilterMode` and `GPUTexelCopyTextureInfo.mipLevel` are `typed` on both targets. `GPUTexture.createView()` and `GPUTextureView` are `typed` with the sub-gap that a view has no format, dimension, aspect or layer range. The WebGL2 rows `generateMipmap` and the sampler row are `typed` for the mip parts.

**Open items carried.**

| Item                                                                                                                                                           | Next action                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| M4 D9 (a): F29 and F30, the tolerance and the conformance cases on a second WebGL2 driver and a native GPU                                                     | Issue #2311. Measure on a native GPU and a second WebGL2 driver.                                                                                 |
| M4 D9 (b): ES 3.0 attachment of level n outside `[TEXTURE_BASE_LEVEL, TEXTURE_MAX_LEVEL]` in the WebGL2 blit                                                   | Issue #2312. Measure on a native driver.                                                                                                         |
| M4 D9 (d): a mip pipeline whose creation fails validation stays cached for the device                                                                          | Issue #2313. A failed validation is reported to the call and not retried.                                                                        |
| M3 D6: a compute dispatch on a storage view of level 1 or a ranged sampled view, on a real WebGL2 driver                                                       | Issue #2314. A real-driver case in the page of the compile gate.                                                                                 |
| F9: the editor's `TS2769` on a depth texture and the hover text of `textureDimensions`                                                                         | Their own fix pull request, outside this plan.                                                                                                   |
| The amendment of change 0050 (its text says the WebGL2 tier has no levels)                                                                                     | Its own pull request, outside this plan. Not done in M6.                                                                                         |
| Rule 11.11 and surface §69: the sentence "`generateMipmaps()` refuses a compressed texture" was dropped by #2308 (change 0186 C4) because M4 was not on `main` | Re-add it after #2308 merges. This pull request does it if #2308 merges first; otherwise the orchestrator does it when this branch takes `main`. |
| Downstream: `typeshade.github.io`, `vscode-typeshade`                                                                                                          | "What it owes downstream". The pin pull request checks them.                                                                                     |

**Status.** M6 finishes the compiler repository's work of this proposal, so the front matter says `status: implemented` (`changes/README.md`, The lifecycle, step 4). The open items above stay open. They are measurements on other drivers and follow-up fixes, and none changes the delivered text. Site and editor delivery and the compiler pins are tracked separately.

#### Deviations of milestone M1 (pull request #2248)

| #   | Deviation                                                                                                                                                                                                                                                                   | Disposition                                     |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| D1  | The text of the LOD-clamp refusal of the RHI differs between the CPU and WebGPU backends and the WebGL2 backend. Each text is pinned by its own test. A host never meets them: `device.sampler()` (M2) refuses a bad clamp first, on every tier, with one text (Rule 12.5). | Closed, the RHI texts stay an internal contract |

#### Deviations of milestone M2 (pull request #2287)

Each row is a difference between the approved text above and the delivered work. The approved design text is not changed.

| #   | Deviation                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Disposition  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| D1  | The internal `TextureImpl.view()` (an `RhiTextureView` for a bind group or a pass attachment) is renamed `rhiView()`, because the public `view()` now returns a `TextureView`. No author-facing name changes.                                                                                                                                                                                                                                                            | Closed       |
| D2  | `EAGER_SLACK_BYTES` of `scripts/bundle-boundary/eager-runtime.ts` rises to the measured number of milestone M2: 6394 on the tree of 2026-12-14, and 6410 after the merge with C1 of change 0186 and M5 (6404 on `main`). It is a constant of the boundary check and not a budget of `scripts/bundle-budget.json`. The orchestrating session accepted it on 2026-12-14.                                                                                                   | Closed       |
| D3  | A kernel-only texture (a format that frames do not hold) and `GlTextureImpl[CPU_MEMORY]` refused `mipLevelCount > 1` as "not supported yet" until M5. After M5 both build the levels (see the record of M5 below, D2 and D4).                                                                                                                                                                                                                                            | Closed       |
| D4  | Decision 6 has one pinned text for a `Texture` of more than one level as a pass target (colour or depth, WebGPU, CPU and WebGL2 frames) and as a storage binding (WebGPU `boundResource`, WebGL2 `storageOf`, a kernel call's storage image). Because a `TextureView` is refused until M3, the text says the texture is not supported yet there and that change 0177 makes `view({ baseMipLevel, mipLevelCount: 1 })` one. M3 changes the text to name the working form. | Closed by M3 |
| D5  | A call's sampled image (`[DEVICE_VIEW]()`) binds every level and is not refused, as "A call's image (Rule 8.21)" says. Only its storage use is refused (D4).                                                                                                                                                                                                                                                                                                             | Closed       |
| D6  | `resize()` checks the level count only for a texture of more than one level, so a texture of one level keeps the behaviour of `main`.                                                                                                                                                                                                                                                                                                                                    | Closed       |
| D7  | A `filter` that is no filter is refused by `device.sampler()` on the WebGPU tier with a text that names `filter` when `mipmapFilter` is omitted, and `mipmapFilter` otherwise.                                                                                                                                                                                                                                                                                           | Closed       |

#### Deviations of milestone M5 (pull request #2289)

Each row is a difference between the approved text above and the delivered work. The approved design text is not changed.

| #   | Deviation                                                                                                                                                                                                                                                                                                                          | Disposition                       |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| D1  | The oracle clamps a level past the last level to the last level, and a negative or NaN level to level 0, for `textureLoad` and `textureDimensions`. The approved table says that WGSL forces no result there. The clamp is one of the results WGSL allows and follows the rule for a coordinate outside the texture (surface §33). | Closed by this record (Rule 11.5) |
| D2  | `GlTextureImpl[CPU_MEMORY]` builds every level: it reads each level with `readTexture` into one `CpuTexture` of the texture's `mipLevelCount`, and its `flush` writes each level back. The approved text says that after M5 both expose the levels. The guard that M5 added is gone.                                               | Closed by the merge of M2         |
| D3  | A texture of more than one level as a CPU storage binding is refused by the `oneMip` check of M2 (Decision 6). M5 adds no refusal for it.                                                                                                                                                                                          | Closed                            |
| D4  | `kernelOnlyTexture` (`src/runtime/device/texture-options.ts`) builds a `CpuTexture` of the `mipLevelCount` that `device.texture()` was given, and no longer refuses it.                                                                                                                                                            | Closed by the merge of M2         |
| D5  | `EAGER_SLACK_BYTES` and the bundle budgets rise to the measured numbers (CHANGELOG entry).                                                                                                                                                                                                                                         | Closed                            |

Reviews of pull request #2289: an Opus review (merge after the guard of `GlTextureImpl[CPU_MEMORY]`) and a Sonnet review (approve after this record). Both findings are applied: the guard and its test, the end-to-end kernel test, the pinned negative and NaN level, the level-count assert of `CpuTexture`, and this section.

#### Deviations of milestone M3

Each row is a difference between the approved text above and the delivered work, or a choice that the text leaves open. The approved design text is not changed.

| #   | Deviation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Disposition |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| D1  | The Decision 6 texts name the working form now: "takes one mip level; this Texture has N mip levels. Pass texture.view({ baseMipLevel, mipLevelCount: 1 }) for the level (Rule 11.11)." for a `Texture`, and "takes a view of one mip level; this TextureView has N mip levels. Make it with view({ baseMipLevel, mipLevelCount: 1 }) (Rule 11.11)." for a view of more than one level. One check (`oneMip`) gives both on every tier. This closes D4 of M2.                                                                        | Closed      |
| D2  | A `TextureView` of a texture that another device made is refused with "takes a TextureView of a Texture that this device made." The check compares the device of the view's texture with the device of the frame, the program or the draw (`TextureImpl.rhi`, `GlTextureImpl.rhi`), so it covers a texture of the other tier and a texture of another device of the same tier. The text does not say which. A `Texture` given directly is not checked this way, as before. Tests: two fake WebGPU devices and two fake GL contexts. | Closed      |
| D3  | On WebGL2 a pass that renders into one level of a depth texture and samples another level of it is taken. `readsOwnDepth` compares the attached level with the sampled range, as the colour guard of the RHI does. Equivalence: a `Texture` or a view that leaves out the attached level is taken, and a `Texture` of every level, or a view whose range holds the attached level, is refused with the text it had (`SAMPLES_OWN_DEPTH`). For a texture of one level the result is as before. Test: `src/runtime/gl-draw.test.ts`.  | Closed      |
| D4  | The two-ranges refusal of a draw is the RHI's (M1). A dispatch of a compute entry on WebGL2 is not a draw of the RHI, so `GlComputePipelineImpl` makes the same refusal on its own bindings, with the text "binds levels A+B and C+D of one texture: two different level ranges of one texture are not supported yet on the WebGL2 tier, because one texture has one level range."                                                                                                                                                  | Closed      |
| D5  | The pass program of a compute entry picks the mip sampler of a `Sampler` for a texture of more than one level (`GlSampler.forLevels`) and sets `TEXTURE_BASE_LEVEL` and `TEXTURE_MAX_LEVEL` of a texture of the runtime in `drawPass`. A texture of one level and a host texture get no range. The storage texture of a pass program reads (`imageIn`) and writes (`imageOut`) its level, and `imageIn` sets the whole range again in its `finally`.                                                                                | Closed      |
| D6  | Open: a compute dispatch that reads and writes a storage texture view of level 1, and a sampled view of a range, has no test on a real WebGL2 driver (SwiftShader). The unit tests read the calls on a fake context. A real-driver case needs a compiled compute program in the browser page of the gate. F29 and F30 (a view whose base level is above 0) stay unmeasured on a second driver.                                                                                                                                      | Open        |
| D7  | The RHI conformance case `mip-sample-while-rendering` (a pass renders into level 1 while it samples a view of level 0 of the same texture) is added. It is refused on the CPU tier, which binds buffers only.                                                                                                                                                                                                                                                                                                                       | Closed      |

Notes, not deviations. `depthToColour` of `src/rhi/webgl2/texel-readback.ts` read a level already in M1, and M3 does not change it. The bundle budgets rise to the measured numbers (CHANGELOG entry), and no ceiling is passed.

#### Deviations of milestone M4

Each row is a difference between the approved text above and the delivered work, or a choice that the text leaves open. The approved design text is not changed.

| #   | Deviation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Disposition |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| D1  | The blit chain is one module over the RHI (`src/rhi/mipmaps/`), not one for each tier: it draws through `RhiDevice` on WebGPU and WebGL2 and pushes the CPU filter as a command of the CPU encoder. The WGSL and GLSL ES 3.00 texts are runtime strings, and the runtime reaches no compiler (`bun scripts/bundle-boundary.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Closed      |
| D2  | `RhiDevice` gains `createRenderPipelineSync`. A frame records into an encoder that cannot wait for a pipeline, and WebGPU has only the asynchronous form in the RHI. The WebGPU backend calls the synchronous `createRenderPipeline` of the device (once for each device and format, cached) and refuses a device without it. WebGL2 and the CPU tier were synchronous already.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Closed      |
| D3  | The text leaves a texture of one level open. `generateMipmaps()` does nothing for it, and the format refusal is checked first, so an snorm texture of one level is refused.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Closed      |
| D4  | The kernel-only CPU texture (a format that frames do not hold) has `generateMipmaps()`, and it always refuses with the format text, because no format that frames do not hold has a rule. `CpuTexture` of `src/core/cpu-texture.ts` has no such member, so that the filter does not enter the bundles of `typeshade/fuse`, `algorithms` and `random` (about 750 gzip bytes each, measured).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Closed      |
| D5  | The tolerance of the formats that Decision 5 leaves out is not a `target` row. The determinism report (surface §38) lists the operations of a compiled program, and `generateMipmaps` is a host call with no operation there. It is recorded below and held by `scripts/rhi-mip-tolerance.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Closed      |
| D6  | The WebGL2 render pass restores `TEXTURE_BASE_LEVEL` and `TEXTURE_MAX_LEVEL` of each texture it bound through a view of a part of its levels when it ends (`src/rhi/webgl2/pass-textures.ts`), so a host that reads `Texture.texture` after a generation sees the full range.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Closed      |
| D7  | `texture.generateMipmaps()` records and submits at the call when no kernel call waits in the queue, and behind it otherwise, as `write()` does. A failure of the submit or of its validation scope reaches the next `read()` or `readFloats()` of the texture once.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Closed      |
| D8  | The budgets rise to the measured numbers (CHANGELOG entry): `typeshade/runtime` `bytes` 210565 to 213726 (+3161), `split.initial` 72715 to 75434 (+2719), `split.total` 212256 to 215178 (+2922), and the eager slack to 6397. `split.initial` passes its ceiling of 73738, so `bun run bake:bundle-ceiling` ran on a clean committed tree in its own commit (OD-18, amended 2026-12-14). The estimate of "Cost of the bundle" was 3,100 to 5,200 bytes in all.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Closed      |
| D9  | Open: the conformance run and the tolerance were measured on one driver only (Chromium 1243, ANGLE on SwiftShader for WebGL2 and Dawn on SwiftShader for WebGPU, one stack). Next actions: (a) measure the tolerance of the float formats and the conformance cases on a native GPU and on a second WebGL2 driver, and re-measure F29 and F30, in M6 or a follow-up issue, before M6 closes D9; (b) measure on a native driver, before M6 closes D9, the ES 3.0 risk that the blit attaches level n while `TEXTURE_BASE_LEVEL` and `TEXTURE_MAX_LEVEL` name level n - 1 (an attachment outside [base, max]; it worked on SwiftShader, F23); (c) the journey of "Tests, both halves" and the coverage rows of F18 are done in M6 (#2310) and closed there; (d) a mip pipeline whose creation fails validation stays cached for the device (it is made once, and a failure reaches the call through its validation scope), and is not retried. | Open        |

Measured on 2026-12-15, on one driver: Chromium on SwiftShader, where WebGPU and WebGL2 ran on the same stack, so their agreement is no independent check. Command: `TYPESHADE_CHROMIUM=<chrome-headless-shell> bun scripts/rhi-mip-tolerance.ts` (the page bundles `recordMipmaps` and holds each tier to the float rule of `src/core/mip-filter.ts` over the same bytes; sizes 7x5 with 3 levels and 33x17 with 6 levels; WebGPU and WebGL2 agree with each other in every row):

| Format            | Against the float rule on the bytes (both tiers)           | WebGPU against WebGL2 |
| ----------------- | ---------------------------------------------------------- | --------------------- |
| `rgba8unorm-srgb` | 0 of 28 differ; 18 of 684 differ by 1 of 255               | 0 differ              |
| `rgba16float`     | 2 of 28 and 30 of 684 differ, by at most 1 ulp of the half | 0 differ              |
| `rgba32float`     | 0 differ                                                   | 0 differ              |
| `rg11b10ufloat`   | not compared with a reference (only the two tiers agree)   | 0 differ              |

The RHI conformance cases `mip-generate-unorm8`, `-worked-cases`, `-rgb10a2` and `-float-even` held WebGPU and WebGL2 bit-exact in the same run (the CPU backend runs the first, second and fourth; `rgb10a2unorm` is not a CPU format). The three worked cases of the filter rule are tests of `src/core/mip-filter.test.ts` and of the second case.

## What it owes downstream

- `typeshade.github.io`: the API reference pages of `Texture`, `TextureOptions`, `SamplerOptions`, `Frame`, `PassTargets`, `DepthAttachment` and the new `TextureView`, in English and Korean, read from the JSDoc at the pin. The pages that quote surface §15, §46 and §69. Not searched. The pin pull request checks them. `compiler-changes.md` records 0177.
- `vscode-typeshade`: the skill's `references/host.md`. Not searched. `compiler-changes.md` records 0177.
- Hosts that are not in `DOWNSTREAM_REPOS` (the ocean scratch, `radiance`, `typenn`, `typecv`, `typeaudio`): a host that calls `texture.texture.createView()` on WebGPU keeps working. A host texture with levels on WebGL2 is treated as one level (F15). Not searched.
