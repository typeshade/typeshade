---
id: '0050'
title: A host writes bytes into a region of one layer and one mip level of a `Texture`, and reads one layer back, on all three tiers of `Device`
status: implemented
rules:
  - '11.11'
  - '11.14'
  - '11.18'
surface:
  - 15
  - 69
exports:
  - Texture
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API reference page of `Texture`, in English and in Korean, and the pages that quote surface §15 and §69. Not searched. Each follows the new text. compiler-changes.md records 0050
  - repo: vscode-typeshade
    what: The skill's references/host.md bullet on `texture.read()` gains a bullet on `texture.write()`. The webview's checker texture (`packages/vscode-typeshade/src/webview/canvas.ts`) may use `write()` instead of the device's queue; that is the editor's choice. Not searched. compiler-changes.md records 0050
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity and status           | Change proposal `0050`, `status: implemented` from amendment A3 (2026-12-15); it was `accepted` before. The front matter is the identity and lifecycle authority.                                                                                                                                                                                                                                                                                |
| Date and attribution          | First written 2026-10-05 (UTC) for the engine typeshade/radiance. Revised 2026-12-09 (UTC) by a Claude Code session that the orchestrating session assigned. The need of this revision comes from the scratch ocean (draft pull request #2146, `scratch/ocean/FINDINGS-4a.md`, finding 6, read on branch `claude/scratch-ocean-measurement` at `7cc9ec4d4`). The first text is replaced. This row is attribution, not approval.                  |
| Applicability / Effectivity   | `src/runtime/resources.ts`, `src/runtime/gl-draw/texture.ts`, `src/core/cpu-texture.ts` (`CpuTexture`), `src/rhi/rhi.ts`, `src/rhi/webgpu.ts`, `src/rhi/webgl2.ts`, `src/rhi/webgl2/`, `src/rhi/cpu/`, `src/runtime/option-keys.ts`, `src/core/coverage/` (the rows that cite 0050), surface §15 and §69, Rule 11.11 and the coverage table. Targets: the WebGPU, WebGL2 and CPU tiers of `Device` (change 0174). No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `0924397726f7fe76f6a9be2bc665ab5fc6ada326`. Every "Fact" was read at that commit on 2026-12-09.                                                                                                                                                                                                                                                                                                                                 |
| Review and revision authority | Pull request #2187, branch `claude/0050-texture-write-revision`. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. One Opus independent review of head `0328b22e` ran on 2026-12-09 (Independent review record).                                                                                                                                  |

Labels. **Fact** is read in the tree at the baseline. **Measured** is run on 2026-12-09 with the configuration given. **Specification** is read in the WebGPU, WGSL or OpenGL ES 3.0 and WebGL 2.0 text and not run here. **Inference** is the drafter's reading. **Proposal** is not implemented. **Decision** is the owner's answer.

## What changes

A texture that `device.texture()` makes has no way to take texels from the host. A host fills it with a pass that draws into it, or with its own WebGPU call on `Texture.texture` (Rule 11.17). The second route does not exist on WebGL2 and on the CPU tier. The scratch ocean had to upload cached texel data through a buffer and a compute entry that `textureStore`s each tile, because `Texture` has no `write()`. It also found that `Texture.readFloats()` returns only the first layer of an array texture.

This proposal adds, on the WebGPU, WebGL2 and CPU tiers:

1. `Texture.write(data, { layer, mipLevel, origin, size })`. It writes bytes into a rectangle of one layer and one mip level of a 2D or 2D-array texture.
2. A `layer` option on `Texture.read()` and `Texture.readFloats()`. Their `mipLevel` option is that of change 0177.

It adds no author-facing name (`names: []`). A host reads these members, not a `"use typeshade"` file (Question 1; the owner accepted them).

This revision follows change 0177 (accepted 2026-12-09). The first text of 0050 held more: `mipLevelCount`, level views and `generateMipmaps()`. Those belong to 0177 and are removed here. The first text also read an image source and said the runtime is WebGPU only. Both are changed (below).

### Before and after

```ts
// before: a host cannot put bytes into a texture, and read() gives layer 0 only
const atlas = device.texture({ size: [256, 256, 4], format: 'rgba16float' });
const bytes = await atlas.read(); // layer 0

// after
const halves = new Uint16Array(256 * 256 * 4); // the format's own bytes: 4 halves a texel
atlas.write(halves, { layer: 2 }); // the whole of layer 2, mip level 0
atlas.write(tile, { layer: 2, origin: [64, 64], size: [32, 32] }); // a 32 × 32 tile
const layer2 = await atlas.read({ layer: 2 });
const levelOne = await atlas.read({ layer: 2, mipLevel: 1 }); // 0177's mipLevel
```

### The members (Proposal)

```ts
export interface Texture {
  // texture, format, width, height, resize, destroy stay as they are.
  // mipLevelCount and view() are those of change 0177.
  /**
   * Write texels into one layer and one mip level. `layer` and `mipLevel` are 0 when omitted.
   * `origin` is `[x, y]` in texels of that level, `[0, 0]` when omitted. `size` is `[width, height]`,
   * and when omitted it is the rest of the level from `origin`.
   *
   * `data` is the texels' bytes in the layout `read()` gives: rows tightly packed, the top row
   * first, as many bytes to a texel as the format has, channels in the format's order. Its
   * `byteLength` is `width × height × bytes of a texel`, exactly. The runtime reads a typed array
   * from its `byteOffset` for its `byteLength` and ignores its element type.
   * ...
   */
  write(
    data: ArrayBufferView,
    options?: {
      readonly layer?: number;
      readonly mipLevel?: number;
      readonly origin?: readonly [number, number];
      readonly size?: readonly [number, number];
    },
  ): void;
  read(options?: { readonly layer?: number; readonly mipLevel?: number }): Promise<Uint8Array>;
  readFloats(options?: { readonly layer?: number; readonly mipLevel?: number }): Promise<Float32Array>;
}
```

Where each name comes from. `mipLevel` is 0177's Decision 1. `origin` is the member of `GPUTexelCopyTextureInfo` (Specification). `size` is the argument of `GPUQueue.writeTexture` (Specification). `write` is the verb of `GPUQueue.writeTexture` and of the RHI's `writeTexture` (Fact, `src/rhi/rhi.ts`). `layer` is not a WebGPU name. WebGPU gives a layer as the `z` of `origin`. The first text of 0050 and the ocean's ask both use `layer`, because `Texture` names a layer elsewhere (`size[2]`, surface §69 "first layer"). The options type is written inline, as 0177 writes its own, so no export is added.

The default of `read()` and `readFloats()` does not change: layer 0, level 0. No existing call changes its result.

## Facts at the baseline

#### The host side (read from code)

- F1. `Texture` has `texture`, `format`, `width`, `height`, `resize()`, `read()`, `readFloats()` and `destroy()`. Nothing writes texels (`src/runtime/resources.ts`).
- F2. `Device.texture(options | object)` returns one of three classes. `TextureImpl` serves the WebGPU tier and the CPU tier (it uses the RHI). `GlTextureImpl` serves WebGL2 and does not extend it (`src/runtime/gl-draw/texture.ts`). The core `CpuTexture` of a kernel call (`src/core/cpu-texture.ts`) serves a format that the frames of a tier do not hold (`kernelOnlyTexture` in `src/runtime/device/texture-options.ts`: it throws for a layered, 3D or multisampled texture and for a gap format, and makes a `CpuTexture` otherwise).
- F3. The RHI has `writeTexture(texture, data, bytesPerRow, width, height)` and `readTexture(texture, bytesPerTexel)` on the three backends (`src/rhi/rhi.ts:314-321`). Both take the whole of level 0 of layer 0. WebGPU passes `{ texture }` and `{ bytesPerRow }` and the size `[width, height, 1]` (`src/rhi/webgpu.ts:304-316`). WebGL2 calls `texSubImage2D(TEXTURE_2D, 0, 0, 0, …)` after `pixelState(gl, 1)`, swaps red and blue of a `bgra` format first (`swappedRedBlue`), and sets `UNPACK_ROW_LENGTH` when `bytesPerRow` is not a whole row (`src/rhi/webgl2.ts:243-274`). The CPU backend copies rows into `bytes` at layer 0 (`src/rhi/cpu/device.ts:118-130`). Today three places call `writeTexture`: `GlTextureImpl[CPU_MEMORY]` (`src/runtime/gl-draw/texture.ts:151`), the draw layer (`src/runtime/gl-draw/drawing.ts:22`) and the runtime's 1 × 1 white texture (`src/runtime/runtime.ts:392`). The last two write one white texel at layer 0, level 0. The new signature keeps them working with a default region.
- F4. The CPU backend's `CpuTexture` allocates `width × height × layers × bytes`, and `readTexture` and `writeTexture` take layer 0 only (`src/rhi/cpu/canvas.ts`, `src/rhi/cpu/device.ts`). Its formats are `rgba8unorm`, `bgra8unorm`, `rg8unorm`, `r8unorm`, `rgba8uint`, the 32-bit float, uint and sint formats, `rgba16float` and the depth formats (`src/rhi/cpu/format.ts`). It holds no sRGB, `r16float`, `rg16float`, `rgb10a2unorm` or `rg11b10ufloat`.
- F5. The WebGL2 backend creates a 2D texture of one layer only. `createTexture` in `src/rhi/webgl2.ts` refuses a layered or 3D texture with "A 3D or layered texture is not supported yet on the WebGL2 tier." The constructor of `GlTextureImpl` (`src/runtime/gl-draw/texture.ts`, line 36) refuses it first, with another text: "texture(): the WebGL2 tier makes 2D textures of one layer; an array or a 3D texture is not here yet." It creates every format of `specOf` in `src/rhi/webgl2/format.ts`: the named `r`, `rg`, `rgba` and `bgra` formats of 8, 16 and 32 bits in the kinds that function lists, sRGB 8-bit, `rgb10a2unorm`, `rgb10a2uint`, `rg11b10ufloat` and the depth formats.
- F6. `layoutOf(format)` (`src/runtime/resources.ts`) gives the bytes of a texel. It covers the named formats, the packed formats and `depth32float`. It returns `undefined` for a compressed format and for the other depth and stencil formats. `read()` and `readFloats()` refuse those with "cannot copy a … texture back".
- F7. `read()` on WebGL2 refuses an `snorm` format with "not supported yet on the WebGL2 tier, as a target or as a read-back (Rule 11.11)" (`#read` in `src/runtime/gl-draw/texture.ts`). The WebGL2 read-back binds level 0 as a literal (`src/rhi/webgl2/texel-readback.ts`), and a layered texture does not exist there (F5).
- F8. A read orders as surface §69 says. Its copy is recorded and submitted before it awaits, so it follows every submit made before the call and precedes every one made after. On WebGL2 `read()` and a frame's `submit()` both go through `kernelQueue.run` (`src/runtime/gl-draw/texture.ts:137`, `src/runtime/gl/frame.ts:50`). A frame recorded and not yet submitted is not read.
- F9. `TextureImpl.read()` on WebGPU copies layer 0, level 0 (`readTexture` in `src/rhi/webgpu.ts:318-340`). The JSDoc says "first layer or slice". It never says "level 0" (0177, F14).
- F10. `Texture.texture` is the escape hatch (Rule 11.17). A WebGPU host can call `device.native.queue.writeTexture` on it. It must derive `bytesPerRow` and the texel size again (`docs/capability-coverage.md` rows `GPUQueue.writeTexture()` and `GPUQueue.copyExternalImageToTexture()`: "planned (0050)" on WebGPU, "gap (group 6, #637)" on WebGL2). A WebGL2 row for `texSubImage2D` says "write and mipmaps: not supported yet on the WebGL2 tier, change 0050 covers WebGPU".
- F11. The stale text. The first 0050 says "The program runtime runs on WebGPU only", names `rt.texture()`, does not know `GlTextureImpl`, the RHI (change 0120), `Device` (change 0174) or the core `CpuTexture`, and has a bundle estimate of 2026-10-05. Change 0174 (Decision 5) records that texture write "lands on the shared `Texture` and on the RHI".
- F12. Change 0177 is accepted and not implemented. `rg 'mipLevelCount|mipLevel' src --include=*.ts` finds only coverage sources. Its M1 adds "a level on `readTexture` and `writeTexture`" to the RHI. Its Decision 6 refuses a multi-level `Texture` as a pass target or storage binding with no view. It refuses a layered, 3D or cube texture with `mipLevelCount > 1`. A multi-level texture is therefore always 2D with one layer. A2 (2026-12-15): this fact is the baseline's. Change 0177 is `implemented` since #2310, and its M1 to M6 are on `main` ("Interactions" and "Amendments").

#### WebGL2 (measured on 2026-12-09)

Configuration: Chromium of `/opt/pw-browsers`, WebGL 2.0, flags `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`, extensions `EXT_color_buffer_float`, `EXT_color_buffer_half_float` and `OES_texture_float_linear` present. The renderer string reads `WebKitWebGL` (masked), so the ANGLE backend is not read from the context; it is the configuration of 0177's measurements by its flags. The script is not kept in the repository. The implementing pull request re-measures with a script that it keeps (Rule 13.3).

- M1. `texSubImage2D` into level 1 of a 3-level `RGBA8` 8×8 texture at origin (1, 1), size 2×2, wrote the bytes `10..17` and `18..25` into the two rows, as WebGPU's `writeTexture` would. The test read the level back through a framebuffer.
- M2. `texSubImage2D` with level 1, `UNPACK_ROW_LENGTH` 4 and a 2×1 region, and `texSubImage3D` with level 1 and a layer, raised no GL error for these 12 formats: `r8unorm`, `rg8unorm`, `rgba8unorm`, `rgba8unorm-srgb`, `rgba8snorm`, `r16float`, `rgba16float`, `r32float`, `rgba32float`, `rgba8uint`, `rgba32uint` and `rgba32sint`. The array texture was made with `texStorage3D`, which WebGL2 has although the runtime does not make one yet (F5). The read-back of those formats was not run, except M1.
- M3. A region past the level (origin 3, 3 and size 2×2 on a 4×4 level) gave `INVALID_VALUE`. A buffer of 4 bytes for a 2×2 `RGBA8` region gave `INVALID_OPERATION`. WebGPU refuses both too (Specification). So the front check of this proposal gives one text on all tiers (Rule 12.6).
- Not measured: `rgb10a2unorm`, `rg11b10ufloat`, `rg8snorm`, the `bgra` formats, `r16uint` and the depth formats.

#### WebGPU (Specification, not measured)

WebGPU was not measured for this revision. Every WebGPU claim is the specification's, and the implementing pull request measures it on Dawn before a test holds it (Rule 11.2, Rule 13.3).

- S1. `GPUQueue.writeTexture(destination, data, dataLayout, size)` copies the source at the call. It needs `COPY_DST` on the texture. `destination` takes `mipLevel` and `origin` (x, y, and z as the layer of a 2D-array texture). It needs no 256-byte alignment of `bytesPerRow`, which only a buffer copy needs. The destination format must be one that allows a copy to it. `depth32float` does not. Depth and stencil formats are written only in an aspect that allows it.
- S2. `TextureImpl` gives every one-sample texture `COPY_DST` and `COPY_SRC` (`#make` in `src/runtime/resources.ts`). A texture that wraps the host's `GPUTexture` has the host's usage (Rule 11.17).

## Why

The ocean measured the need (F10, finding 6). Its upload costs one extra f32 buffer the size of the texture data (terrain 4 MiB, foam 16 MiB, combined map 64 MiB at 2048 × 2048, atlas 16 MiB, its own count), one dispatch per tile, and an f32-to-half conversion in a shader. It is a workaround on one tier. The engine journey harness also forbids an engine module to call WebGPU itself (first text, Why), so a host built on the runtime alone has no upload at all.

Alternatives considered:

- **Leave it to the escape hatch (Rule 11.17).** It works on WebGPU only. WebGL2 and the CPU tier have no host route (F10). OD-15 asks for parity. This does not give it.
- **The ocean's buffer and compute copy.** It works on all tiers today and it is the baseline of the cost above. It needs a TypeShade program per format and layer and an extra buffer. It stays open to every host after this proposal.
- **Take an image source as the first text did (`ImageBitmap`, `HTMLImageElement`, …).** It needs `copyExternalImageToTexture` on WebGPU, `texImage2D` from a DOM source on WebGL2, and no route on the CPU tier, which has no DOM. The call layer already uploads an image source at each call (Rule 8.21). It is out of this slice and recorded as open work (Question 2). A host decodes an image to bytes with a canvas and writes the bytes.
- **Let the compiler or the runtime pick the layout.** The runtime already derives it: `bytesPerRow` and the texel size come from the format (F6). The host states only the region and the bytes.

## Owner's decisions

This proposal rests on these entries of `docs/owner-decisions.md`. It reverses none.

- OD-3. The language gains no name. The host members are the smallest set that the ocean's need and the WebGPU call need.
- OD-9. The runtime may use any code with the same result. `write()` is a copy on WebGPU, a `texSubImage` call on WebGL2 and a byte copy on the CPU tier. Its meaning is one: the bytes of the region.
- OD-11. "WebGL2 has no X" is no reason to drop the tier. A form with no route yet is "not supported yet", with a reason. The layer of a WebGL2 texture is the case (F5).
- OD-13. A form with one meaning is read. A form with none or several is refused with its reason. A length that does not fit the region, a region outside the level and a format that cannot be written are refused.
- OD-14. A new name stays with the owner (Question 1). The words of a refusal are the agent's.
- OD-15. WebGL2 and the CPU tier reach parity with WebGPU before the first release. The open work that this slice leaves is listed in "What it leaves open".
- OD-17. The orchestrating agent decides what no entry leaves with the owner (Decisions applied).
- OD-18. A budget rises inside its ceiling with no approval of its own. A ceiling changes only when a milestone ends, or by the owner's decision (CLAUDE.md, Merging).

### Decisions applied (not questions)

Each line applies an entry, a rule or change 0177. The owner can correct each one.

- **The level option is `mipLevel`, and multi-level rules are 0177's** (0177, Decisions 1 and 6; OD-17). `write()` takes any level of a multi-level texture, because it writes one level of the texture and not a pass target. A level that 0177's `mipLevelCount` does not hold is out of range. A multi-level `Texture` as a pass target or a storage binding is refused, never attached at level 0 as the first text of 0050 did (0177, Decision 6; A2).
- **A format that `read()` refuses on a tier, `write()` refuses on that tier, except a compressed format** (OD-13, by analogy to F7; change 0186, Question 4, Decision of 2026-12-14). On WebGL2 that is `snorm`, because its read-back is refused (F7) and a write that the host cannot read back has no test. The M2 row shows `texSubImage` takes `rgba8snorm`, so the refusal is a cost of the entry and a gap to close with the read-back, not a limit (OD-11).
- **A depth or stencil format is refused on every tier, and a compressed format is written in blocks** (Rule 12.6, S1, F6, OD-11; change 0186, Question 4, Decision of 2026-12-14). `write()` says "cannot" for one format only: `depth32float`, which WebGPU refuses as a copy destination (Specification). It says "not supported yet", with the reason that the format has no `layoutOf` layout, for `depth16unorm`, `stencil8` and every other depth or stencil format. Each of those is open work, not a limit. The refusal names the formats that `write()` takes.
- **A format that a tier cannot make cannot be written there.** It is refused when the texture is made (F4, F5, `framesHold`). `write()` adds no refusal for it.
- **A write is ordered as `read()` is ordered** (surface §69, F8; OD-17). See "The order".
- **`bytesPerRow` and `rowsPerImage` are derived, never taken** (F6; OD-3). The data is tightly packed, as `read()` gives it. A host that holds padded rows repacks them.
- **One `Texture` serves a kernel call and a frame** (change 0174, C6 and D3). So `write()` exists on `TextureImpl`, `GlTextureImpl` and the core `CpuTexture` alike. A kernel-only `CpuTexture` (F2) has one layer. Its levels are those of 0177's M5, which is delivered (A2).
- **No `writeFloats()`.** It is Question 4.
- **Milestones wait on 0177's M1 and M2 where they share a signature** (OD-17, F12). See Interactions.

## Why the compiler cannot do it

Not applicable: this proposal adds no author-facing name, rule sentence of the language, diagnostic code or surface form of a `"use typeshade"` file. It adds host members (`names: []`, `codes: []`). The runtime decides how a write reaches each tier. The host decides which texels, which layer and which level, and the compiler cannot know them.

## Scope: what is in, what is out

| Form                                          | Scope                                                                                                                                                                                                                                     |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2D texture, one layer                         | In. `layer` is 0.                                                                                                                                                                                                                         |
| 2D-array texture                              | In on WebGPU and the CPU backend. On WebGL2 the texture does not exist yet (F5), so `layer` past 0 is out of range there. M2 shows `texSubImage3D` works, so the layered write is a small step once a layered texture exists (Inference). |
| 3D texture (`dimension: '3d'`)                | Out. "Not supported yet", with this reason: `layer` would mean a depth slice, whose count halves with each level, and WebGL2 cannot make the texture (F5). Question 3.                                                                    |
| Cube texture                                  | Out as a form. The runtime has no cube option (`TextureOptions.dimension` is `'2d'` or `'3d'`, coverage row of `texture_cube`). A six-layer 2D texture is a 2D-array texture here, and its layer 3 is written by `layer: 3`. Question 3.  |
| Multisampled texture                          | Out. A multisampled texture is drawn into, and has 1 level (0177). The refusal names it.                                                                                                                                                  |
| An image source (`ImageBitmap`, `ImageData`…) | Out. Question 2.                                                                                                                                                                                                                          |
| A compressed block                            | In (change 0186). No `layoutOf` layout (F6).                                                                                                                                                                                              |
| A copy from one `Texture` to another          | Out. A frame copies through `Frame.encoder` (Rule 11.17).                                                                                                                                                                                 |

## The behaviour on each tier (Proposal)

| Tier                                   | `write()`                                                                                                                                                                                                                             | `read({ layer })`                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| WebGPU (`TextureImpl`)                 | `queue.writeTexture({ texture, mipLevel, origin: [x, y, layer] }, data, { bytesPerRow: width × texel }, [width, height, 1])`. The source is copied at the call (S1).                                                                  | `copyTextureToBuffer` with `origin: [0, 0, layer]` and `mipLevel`, and the size of the level. |
| WebGL2 (`GlTextureImpl`)               | `texSubImage2D(TEXTURE_2D, mipLevel, x, y, width, height, …)` after `pixelState(gl, 1)`. `bgra` formats swap red and blue as F3 says. `layer` is 0. The runtime copies the bytes at the call, because the GL call runs later (below). | `readPixels` of the attached level. `layer` is 0 until a layered texture exists (F5).         |
| CPU backend (`TextureImpl` on the RHI) | Row copies into `bytes` at the offset of `layer`, `mipLevel` (0177 M1 stores levels) and `origin`. The copy is made at the call.                                                                                                      | A slice of `bytes` for `layer` and `mipLevel`.                                                |
| Core `CpuTexture` (kernel-only)        | A row copy into `texels` through a `Uint8Array` view of the same buffer. One layer. The level is that of 0177's M5, which is delivered (A2).                                                                                          | `layer` is 0 (one layer).                                                                     |

The bytes of a texel are the bytes the tier stores for the format (F3, F4). A `bgra8unorm` texel is blue, green, red, alpha on every tier, as `read()` gives it. A half-float format takes the half-float bits. A host that holds `Float32Array` data for an `rgba16float` texture converts it first (Question 4).

### The refusals (Proposal)

Each refusal is a `TypeError` that the runtime throws before it calls the tier. A refused call leaves the texture and the queue as they were. The texts below are the proposal's. The implementing pull request pins each one with a test, and may reword it (OD-14, change 3; Rule 12.5). `${call}` is `write`, `read` or `readFloats`.

| When                                                                                           | Text                                                                                                                                           |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `data` has another length than the region takes                                                | `write(): a ${w} × ${h} region of a ${format} texture takes ${bytes} bytes, ${h} rows of ${row}. Got ${n}.`                                    |
| `data` is not an `ArrayBufferView`                                                             | `write() takes bytes: a typed array or a DataView. Got ${describe(data)}.`                                                                     |
| `layer` is not a whole number from 0 to the last layer                                         | `${call}(): layer ${layer} is not a whole number from 0 to ${n - 1}. This texture has ${n} layers.`                                            |
| `mipLevel` is not a whole number from 0 to the last level                                      | `${call}(): mipLevel ${m} is not a whole number from 0 to ${n - 1}. This texture has ${n} mip levels.`                                         |
| `origin` or `size` is not a pair of whole numbers (`size` of 1 or more, `origin` of 0 or more) | `write(): ${key} takes [x, y] of whole numbers${key === 'size' ? ' of 1 or more' : ''}. Got ${describe(value)}.`                               |
| `origin + size` passes the level                                                               | `write(): the region ${x}, ${y}, ${w} × ${h} is outside level ${m}, which is ${lw} × ${lh}.`                                                   |
| `depth32float`                                                                                 | `write() cannot write a ${format} texture. It writes the uncompressed colour formats.`                                                         |
| Another depth or stencil format (`depth16unorm`, `stencil8`, …)                                | `write(): a ${format} texture is not supported yet, as it has no byte layout here (Rule 11.11). It writes the uncompressed colour formats.`    |
| An `snorm` format on WebGL2                                                                    | `write(): a ${format} texture is not supported yet on the WebGL2 tier, as a target, a read-back or a write (Rule 11.11).`                      |
| A 3D texture                                                                                   | `write(): a 3D texture is not supported yet.` It adds the reason: "A layer of a 3D texture is a depth slice, which this slice does not write." |
| `layer` other than 0 on a 3D texture, in `read()` or `readFloats()`                            | `${call}(): a layer of a 3D texture is not supported yet. A layer of a 3D texture is a depth slice, which this slice does not read.`           |
| A multisampled texture                                                                         | `write(): a multisampled texture is drawn into, not written.`                                                                                  |
| A host texture without `COPY_DST` (WebGPU)                                                     | `write(): the host's texture has no COPY_DST usage. Add GPUTextureUsage.COPY_DST where the host makes it.`                                     |
| The call comes after `destroy()` or `dispose()`                                                | The text of the texture's other members after `destroy()` (change 0174, N1).                                                                   |

`read({ layer })` and `readFloats({ layer })` take the layer and level rows above. A `layer` other than 0 on a 3D texture is refused with the 3D "not supported yet" text above, as Question 3 answers. `readFloats()` keeps its integer-format refusal.

Rule 12.6 asks that a front-end refusal that stands in for a driver error be measured against the real API once, with its valid neighbours (Rule 13.3). M3 measures the length and region refusals on WebGL2. S1 holds for WebGPU and is re-measured on Dawn.

### The order

`write()` is ordered as `read()` is ordered (surface §69, F8), on all three tiers:

- A frame submitted after the call draws what the write put there. A frame recorded before the call and submitted after it also draws the write, because the queue runs a frame at its submit.
- A frame submitted before the call draws what the texture held before.
- A `read()` or `readFloats()` started after the call reads what it wrote. One started before reads what was there before.
- On WebGPU the write is on the queue when `write()` returns. On WebGL2 the call goes through `kernelQueue.run`, as `read()` and a frame's `submit()` do (F8), so it follows every submit and kernel call made before it and precedes every one made after. The runtime copies `data` at the call, so a host may reuse its array when `write()` returns. On the CPU tier the copy is made at the call.
- A failure of the deferred WebGL2 write has no channel today. `GlTextureImpl` returns the promise of `kernelQueue.run` from `read()` and keeps no error. A frame's `submit()` rejects its own promise and stores the error on the handles that it wrote (`src/runtime/gl/frame.ts:50-55`). A recorded kernel call uses `noteFailure` and `throwFailure` (`src/core/submission.ts:124-133`). `write()` returns `void`, so this proposal adds a rule: the texture keeps the error of a failed deferred write, and the next `read()` or `readFloats()` of that texture rejects with it once. The write does not leave an unhandled rejection. The implementing pull request holds the rule with a test that makes the GL call fail.

On WebGL2 this order is an Inference from F8. The implementing pull request holds it with an order test of a submit, a write and a submit, as change 0174 D20 and D21 hold the order of its own GL stretches. A host context's GL state is the host's: the write sets `pixelState` at its start (F3, D21).

## What it leaves open

Each item is open work, not a limit of the design (OD-11, OD-15).

- An image source for `write()` (Question 2): `copyExternalImageToTexture` on WebGPU, `texImage2D` of a DOM source on WebGL2, and no CPU route.
- A write into a 3D texture, and a layered write on WebGL2 (Question 3 and F5).
- `snorm` on WebGL2, as a read-back and as a write (F7).
- A region read (`origin` and `size` on `read()`): Question 5.
- `writeFloats()` (Question 4).

## Questions for the owner

At most five. Each has options with a recommendation first, and each recommendation is checked against `docs/owner-decisions.md`.

1. **The host names.** `write`, and the options `layer`, `origin` and `size`; `mipLevel` is already decided (0177, Decision 1).
   - Option A (recommended): as written. The options type is inline, so no new export. Reason: `origin` and `size` are WebGPU's words, `layer` is the first text's and the ocean's word. Risk: `layer` is not WebGPU's name. It can be undone before a release (OD-6).
   - Option B: take `origin: [x, y, layer]` as WebGPU does and drop `layer`. Reason: one WebGPU spelling. Risk: `read({ layer })` needs `layer` anyway, so the two would differ.
   - Checked against OD-3 (host names only, no language name) and OD-14 (a new name stays with the owner). It reverses no entry.
2. **What `write()` takes.**
   - Option A (recommended): bytes only, an `ArrayBufferView`. An image source is open work. Reason: bytes serve all three tiers, and an image needs a DOM that the CPU tier lacks. Risk: a host with an `ImageBitmap` decodes it through a canvas first. This keeps a gap in the coverage rows `copyExternalImageToTexture`, which stays "gap" on WebGL2. It can be undone: an image form is additive.
   - Option B: bytes and the six image kinds of the first text, with the call layer's flags. Reason: it follows Rule 8.21's image upload. Risk: more bytes in the bundle and a CPU-tier refusal.
   - Checked against OD-11 and OD-15: a gap with a stated route is open work, not a drop of the tier. It reverses no entry.
3. **The dimensions in this slice.**
   - Option A (recommended): 2D and 2D-array in, 3D out (the runtime has no cube option). Reason: WebGL2 cannot make a layered or 3D texture today (F5), and 0177 refuses mips on a 3D texture. Risk: a 3D grid (the ocean's froxel grid) still uses the buffer route. It can be undone: a later proposal adds the depth slice.
   - Option B: add 3D, with `layer` as the depth slice at that level. Reason: one write for each texture. Risk: WebGL2 has no 3D texture to write, so Option B is a WebGPU and CPU-backend feature only until WebGL2 makes one.
   - Checked against OD-11 ("not supported yet", with a reason) and OD-15. It reverses no entry.
4. **`writeFloats()`**, the mirror of `readFloats()`: a `Float32Array` of channel numbers that the runtime encodes to the format.
   - Option A (recommended): not in this slice. A host writes a `Float16Array` (where its JavaScript has one) or its own packed bytes into a half-float texture. Reason: the runtime would own a rounding rule for each format (half float, unorm, sRGB), and OD-3 keeps the surface small. Risk: the ocean's f32 cache needs a conversion on the host (Inference, not measured). It can be undone.
   - Option B: add it, with these rules: half float and `unorm` round to nearest, ties to even for the half float, and an integer format is refused. Reason: it mirrors `readFloats()` and removes the host conversion. Risk: a rounding rule that three tiers must keep, and more bytes.
   - Checked against OD-3 and OD-9. It reverses no entry.
5. **A region on `read()`.**
   - Option A (recommended): `read({ layer, mipLevel })` only. Reason: the ocean asks for the layer, and each added option is a name (OD-3). Risk: a host that wants a tile reads the whole level. It can be undone.
   - Option B: also `origin` and `size`, as `write()` has them. Reason: symmetry. Risk: three read-back paths change (WebGPU copy size, WebGL2 `readPixels` region, CPU slice).
   - Checked against OD-3. It reverses no entry.

### The owner's answers (2026-12-09)

The orchestrating session showed the five questions to the owner on 2026-12-09, each with its recommendation first. The owner answered: "질문도 답변해줘요" (answer the questions too), after "추천대로" on the item before it in the same conversation. The reading of "질문도 답변해줘요" as an instruction to take the recommended option of each question is the orchestrating session's inference. The owner did not name an option. The session records each answer here.

1. Question 1: Option A. The host names are `write`, and the options `layer`, `origin` and `size`, with an inline options type and no new export.
2. Question 2: Option A. `write()` takes bytes only, an `ArrayBufferView`. An image source is open work.
3. Question 3: Option A. 2D and 2D-array textures are in. A 3D texture is refused as "not supported yet", with its reason. The runtime has no cube option.
4. Question 4: Option A. No `writeFloats()` in this slice.
5. Question 5: Option A. `read()` and `readFloats()` take `layer` and `mipLevel` only, and no region.

Each answer reverses no entry of `docs/owner-decisions.md` (the check under each question).

## Interactions

- **Change 0177 (accepted).** Its M1 adds a level to the RHI's `writeTexture` and `readTexture`. This proposal needs a layer, an origin and a size on the same two methods. The RHI signature becomes `writeTexture(texture, data, region)` with `region` holding `mipLevel`, `layer`, `origin` and `size`, and `readTexture(texture, bytesPerTexel, target)` with `target` holding `mipLevel` and `layer`. Whichever pull request lands second extends the signature that the first one left, with the names above. The two proposals share one member list of `read()`; the second text of `Texture.read` is the union.
- **Change 0174 (implemented).** `write()` is a member of the one `Texture` that `device.texture()` returns (D3, C6). Its destroyed-texture and disposed-device refusals apply (N1).
- **Change 0120 (the RHI).** The conformance suite gets a case for a region write, a layer write and a level write on each backend (F3). `linear-minification` and the 36 existing cases do not change.
- **Rule 11.17.** `Texture.texture` stays the escape hatch. A host that writes with its own WebGPU keeps doing so.
- **`resize()`.** It makes a new texture, and what the texture held is gone, as today. A write after it follows the new size.
- **File size.** `src/runtime/resources.ts` has 346 lines and the limit is 400. The write path does not go into it: it goes into a file of its own under `src/runtime/`, and `Texture` only declares the members. Change 0177's M2 also moves one responsibility out of `resources.ts` first. If 0177's M2 has merged, the write path follows its layout.

## What it touches

- Rule 11.11: its sentence on a `Texture` gains `write()`, the `layer` option of the read, the region rules, the order and the refusals. Rule 11.14 and the coverage table: the rows of F10 change status. No rule is added or reversed.
- Surface §15 (textures and samplers) and §69 (running a compiled program): the write bullet beside the read bullet, "An array or a 3D texture gives its first layer or slice" changed to the `layer` option, and the order.
- Exports: `Texture` gains `write()` and the options of `read()` and `readFloats()`. `src/__api__/surface.md` is re-baked.
- Codes: none. A host refusal is a `TypeError`.
- Examples: none. Names: none.
- Coverage sources that cite 0050 (`src/core/coverage/webgpu-objects/`, `webgl2-host/textures.ts`, `webgl2-host/pixel-store-and-samplers.ts`): the rows of `GPUQueue.writeTexture`, `texSubImage2D` and `texSubImage3D` change from "planned (0050)" and "gap" to `typed` on the tiers that M2 ships, each with its test (Rule 11.18).

### The plan: milestones, each one pull request (Proposal)

1. **W1. The RHI.** `writeTexture(texture, data, region)` and `readTexture(texture, bytesPerTexel, target)` with a layer, a level, an origin and a size, on WebGPU, WebGL2 (`texSubImage2D` and `texSubImage3D`, `readPixels` of a level) and the CPU backend. Conformance cases in `src/rhi/rhi-conformance/`. A kept script re-measures M1 to M3 and S1 on Dawn. If 0177's M1 has merged, W1 extends its signatures.
2. **W2. The host members.** `Texture.write()` and the `layer` option on `TextureImpl`, `GlTextureImpl` and the core `CpuTexture`. The refusals and their tests. The write path in its own file. The order test on each tier. Type tests in the style of `src/runtime/device-options-types.test.ts`.
3. **W3. Records.** The coverage rows, `CHANGELOG.md` with each bundle number, the API reference text, surface §15 and §69, Rule 11.11, and the downstream records. A journey in `journeys/` that writes a layer and a region, reads them back, and loads a written texel in a kernel, on the WebGPU and WebGL2 tiers.

W1 and W2 may be one pull request when the diff stays small. W3 follows both. The first text of 0050 is replaced by this one, so no separate amendment pull request is owed.

### Tests, both halves (Proposal)

- The write is a host member, so it has no editor half. Its type is checked with `tsc`: a test shows `write(data, { layers: 1 })` and a misspelled key refused, as `src/runtime/device-options-types.test.ts` does for options.
- Where an author sees the result, a shader reads the written texels. A journey writes bytes and a kernel `textureLoad`s the texel. The kernel is compiled by `compile()`, and the language service reads the same source with `bothTake` (`src/testing/both-halves.ts`), so the shader half and the editor half agree on `textureLoad` of a `texture_2d_array` layer. This is the same test as 0177 uses for `textureLoad` by level.
- A byte-exact round trip on each tier: `write()` then `read()` returns the region's bytes, for each format class of F4 that the tier holds (unorm 8, float 32, half float, uint, `bgra`, sRGB on the tiers that hold it). A write is a copy, so no tolerance applies.
- A recording-device test on the WebGPU RHI: the exact `writeTexture` call for a layer, a level, an origin and a size. A fake-context test on WebGL2: the exact `texSubImage2D` arguments.
- A test for each refusal text, with nothing recorded on the tier, and a host texture without `COPY_DST`.
- An order test per tier: submit, write, submit, read.
- A conformance case for each of: a region write, a layer write, a level write (after 0177's levels exist), and `bgra` byte order.
- A refusal that stands in for a driver error is measured against the driver once, with its valid neighbours (Rule 12.6, Rule 13.3): M3 for length and region, and a second driver check when the implementing pull request runs.

### Draft impact estimate

Known: the files and the three tiers above, and the budget room at the baseline. `scripts/bundle-budget.json` gives `typeshade/runtime` a `bytes` budget of 197666 against the ceiling 202065 in `scripts/bundle-ceiling.json` (room 4399), `split.initial` 64715 against 65292 (room 577) and `split.total` 199918 against 204376 (room 4458). Read on 2026-12-09 in this worktree.

Estimate, with its basis. This proposal adds about 1,000 to 2,000 bytes gzipped to `typeshade/runtime`:

- the shared members and refusal texts in the eager entry (`split.initial`): 600 to 1,200. The twelve texts above are about 1,200 characters. Text compresses about 2 to 1, and the validation code adds about 300.
- the WebGL2 backend (a deferred chunk): 250 to 500.
- the CPU backend and the core `CpuTexture`: 150 to 300.

The first text of 0050 measured a prototype of its whole content at +2,982 bytes on 2026-10-05, of which this slice is a part, and its filter was about 820. Change 0177 estimated 150 to 350 bytes for 0173 and measured +657, so the range is widened. The figure is unknown until a prototype exists.

Milestone W2 alone probably passes the `split.initial` ceiling: its estimate of 600 to 1,200 bytes is more than the room of 577. Change 0177's implementation (its estimate is 3,100 to 5,200 bytes) spends the same room, so the order of the two decides which one meets the ceiling first.

When a number would pass its ceiling, CLAUDE.md (Merging, the bundle budget) applies:

1. The implementing agent stops and reports to the owner.
2. The owner decides, or the change waits for the reset of the ceilings at the end of the milestone.
3. No pull request edits `scripts/bundle-ceiling.json` to fit a budget. This proposal does not raise a ceiling.

A pull request may raise a budget that stays at or under its ceiling (OD-18). Its body and its `CHANGELOG.md` entry give each budget before and after.

Unknown: the WebGPU measurements (S1), the unmeasured WebGL2 formats (M-list), and duration and cost, which are not estimated. The owner answered Questions 1 to 5 on 2026-12-09 ("The owner's answers (2026-12-09)").

### Independent review record

One Opus independent review of head `0328b22e` ran on 2026-12-09. Verdict: fix first. The review read the text against `changes/README.md` (Independent review) and against `docs/owner-decisions.md`. This record lists the findings that the orchestrating session gave to the drafting session. It does not quote the review's own output.

| Finding                                                                                 | Disposition                                                                                                       |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| F3 named one caller of the RHI `writeTexture`. There are three.                         | Applied in this revision: F3 lists `GlTextureImpl[CPU_MEMORY]`, `drawing.ts:22` and `runtime.ts:392`.             |
| `read({ layer })` on a 3D texture had no rule.                                          | Applied: a `layer` other than 0 on a 3D texture is refused with the 3D "not supported yet" text (refusals table). |
| A deferred WebGL2 `write()` returns `void` and had no channel for a later failure.      | Applied: "The order" states the existing channels and adds a rule: the next `read()` or `readFloats()` rejects.   |
| The depth and stencil refusal said "cannot" for formats that only lack a layout.        | Applied: "cannot" stays for `depth32float` and compressed formats. The others are "not supported yet" (OD-11).    |
| The bundle numbers were old and the text said that the pull request raises the ceiling. | Applied: "Draft impact estimate" has the current numbers and the CLAUDE.md (Merging) procedure. No ceiling edit.  |
| F5 did not quote the `GlTextureImpl` refusal.                                           | Applied: F5 quotes both texts.                                                                                    |
| The Question 3 answer named a cube texture. No cube option exists.                      | Applied: the answer names a 3D texture only.                                                                      |
| The text cited Rule 11.18 and the front matter did not list it.                         | Applied: `'11.18'` is in `rules`.                                                                                 |
| The reading of "질문도 답변해줘요" was not labelled.                                    | Applied: "The owner's answers" labels it as the orchestrating session's inference.                                |

Deviation. The owner answered the five questions before the review ran. The order differs from the usual order of review, then decision. Disposition: closed. The review found no finding that changes an answer or reverses an entry of `docs/owner-decisions.md`, so no answer is reopened.

### Approval and plan record

- **Decision.** The owner answered the five questions on 2026-12-09 ("질문도 답변해줘요"). The answers are in "The owner's answers (2026-12-09)". The answer covers the merge once the review and the required checks pass (OD-14, change 4).
- **Pull request.** #2187. The orchestrating session marks it ready and merges it.
- **Approved scope.** The front matter of this revision: rules 11.11, 11.14 and 11.18, surface §15 and §69, and the export `Texture`. No names, no diagnostic codes and no code.
- **Independent review.** One Opus review of head `0328b22e`, verdict fix first. The findings and their dispositions are in "Independent review record".
- **Milestones.** W1 the RHI. W2 the host members. W3 records. W1 and W2 may be one pull request. Each is one pull request otherwise. Responsibilities and dates are not assigned.
- **Estimates.** The bundle estimate and its basis are in "Draft impact estimate". No duration or cost estimate is established.

### Amendments

- **A1 (2026-12-14).** The status stays `accepted`. Change 0186 (Question 4, Option A) amends four places of this proposal. The owner decided it on 2026-12-14: "추천대로 진행해주세요". The reason: `write()` takes blocks for a compressed format, so one member writes each texture, and the "cannot" text stays for `depth32float` only. Lines changed: 164 ("A format that `read()` refuses on a tier, `write()` refuses on that tier" gains the exception of a compressed format), 165 ("cannot" stays for `depth32float` only), 187 (the scope row "A compressed block" becomes "In (change 0186)") and 213 (the refusal row names `depth32float` only). Change 0186 closes its Deviation D1 with this amendment. The rules for the block write are in change 0186.

- **A2 (2026-12-15).** The status stays `accepted`. The owner approved this amendment on 2026-12-15 (the request that opened pull request `claude/0050-amend-0177-names`). It makes the text follow change 0177, which is `implemented` on `main` at `a5503d3`. The checks of A2 are in "Measurement of W3c" and in the pull request body. Places changed:
  1. "Decisions applied" (the `mipLevel` bullet): the option is `mipLevel`, as 0177 Decision 1 names it. The text already spelled it so. A search of this file for `level` as an option name finds none. The bullet now also says that a multi-level `Texture` as a pass target or a storage binding is refused and never attached at level 0 (0177, Decision 6). The first text of 0050 attached level 0.
  2. "Decisions applied" (the core `CpuTexture` bullet) and the tier table (the core `CpuTexture` row): the levels of 0177's M5 are delivered, so "until 0177's M5, one level" and "follows 0177's M5" read as delivered.
  3. F12 gains the sentence that 0177 is `implemented`. The fact itself stays the baseline's.
  4. The deviation rows W2a, W2f, W3c, W3e and W3f carry their dispositions.
  5. "Configuration and validation record" states what still blocks `implemented`.

  The line numbers of the text before this section do not change, because coverage rows cite them (`changes/0050-texture-write.md:64`, `:183`, `:242`, `:243`, `:245` and `:331`).

- **A3 (2026-12-15).** The status becomes `implemented`. The orchestrating session asked for it in the same pull request as A2, after reading the `implemented` row of `changes/README.md`. The five cells that named `planned('0050')` in `src/core/coverage/webgpu-dictionaries/compute-pass-and-external-copy.ts` (colorSpace, premultipliedAlpha, source, origin, flipY), the one in `src/core/coverage/webgpu-objects/query-set-queue-and-bundles.ts` (`GPUQueue.copyExternalImageToTexture()`) and the one in `src/core/coverage/webgl2-host/pixel-store-and-samplers.ts` (colour-space conversion) are now `gap(6, ..., 637)`, because `checkPlanned` refuses a planned cell for an `implemented` proposal. The pixel-store row's WebGPU note says the image source is open work. `bun run bake:capability-coverage` re-baked `docs/capability-coverage.md` and the Appendix C block of `docs/language-design.md`. No rule sentence changed. Document validation of A3 is in the pull request body.

### Deviation record (W2, 2026-12-14)

Milestone W2 (the host members) delivers `Texture.write()` and the `layer` option of `read()` and `readFloats()` on `TextureImpl`, `GlTextureImpl` and the core `CpuTexture`. The shared checks are in `src/core/texture-write.ts`. Each line is a difference between this text and the delivered work.

| ID  | Difference                                                                                                                                                                                                                                                                                                                                                                                                      | Disposition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W2a | A compressed format is refused with the "not supported yet, as it has no byte layout here" text of the formats that `layoutOf` does not hold. Amendment A1 asks for block writes. Change 0186 is accepted and not implemented, so no block layout exists (OD-11).                                                                                                                                               | Closed (A2, 2026-12-15). Change 0186 step C3 (pull request #2303, merge commit `0341263e1`) replaced the refusal with the block write, and the record of #2308 closed this row. Evidence: `bunx vitest run src/runtime/device-texture-compression.test.ts` passed on `a5503d3` (the describe blocks `texture.write() of blocks on WebGPU` and `on WebGL2`). `src/runtime/host-texture-write.test.ts` still pins the `depth32float` text of amendment A1.                                                             |
| W2b | The layer bound of a texture that wraps the host's own object is not known to the runtime (`RhiTexture` has no layer count). `write()` and `read()` check a whole number of 0 or more and the RHI checks the upper bound, with its own text (`writeTexture: layer N is not one of the M layers of this texture.`).                                                                                              | Open. A layer count on `RhiTexture` would give the front check its proposed text. No host has asked.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| W2c | The `COPY_DST` refusal is made in the WebGPU RHI (`src/rhi/webgpu/texture-ops.ts`), from `GPUTexture.usage` when the object has it. The runtime has no usage of a host texture. The text is the proposal's.                                                                                                                                                                                                     | Closed. The RHI is the one place that reaches the native object (`src/runtime/runtime-rhi.test.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                 |
| W2d | The proposal points to a text of "the texture's other members after `destroy()`" (change 0174, N1). N1 gives a text for a call that takes a destroyed texture, and `read()` has none. `TextureImpl.write()` and `GlTextureImpl.write()` refuse with `write(): the texture was destroyed; make a new one with device.texture().`                                                                                 | Closed. The core `CpuTexture` has no destroyed state (its memory is the garbage collector's), so it refuses none.                                                                                                                                                                                                                                                                                                                                                                                                    |
| W2e | The layer and level texts use the singular for one: `This texture has 1 layer.` and `1 mip level.` The proposal's text reads `1 layers`. A zero-width region at the edge (`origin` at the width with `size` omitted) reads `the region 2, 0, 0 × 2 is outside level 0`.                                                                                                                                         | Closed. The proposal lets the implementing pull request reword a text (OD-14, change 3; Rule 12.5). Each text is pinned.                                                                                                                                                                                                                                                                                                                                                                                             |
| W2f | `mipLevel` is accepted, but a texture that `device.texture()` makes has one level until change 0177 M2 gives `Texture` a level count, so `mipLevel` past 0 is refused with the level text on every tier. The CPU RHI, the WebGPU RHI and the WebGL2 RHI take any level (W1).                                                                                                                                    | Closed (A2, 2026-12-15). Change 0177 M2 (pull request #2287, merge commit `41103112`) gave `Texture` its `mipLevelCount`, and a level past 0 is written and read. Evidence: `src/runtime/texture-mips.test.ts` (`writes and reads a level of the texture that it made`, `refuses a level past the count in read(), readFloats() and write()`) passed on `a5503d3`. The conformance cases `mip-chain-read` and `mip-render-level` and the journey `journeys/mip-chain` are 0177's evidence for the RHI and the tiers. |
| W2g | The runtime adds no refusal of an unknown key of the options (`{ layers: 1 }`). The types refuse it (`src/runtime/texture-write-types.test.ts`). The proposal lists no such refusal.                                                                                                                                                                                                                            | Closed. No text is invented outside the refusal table.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| W2h | S1 (the WebGPU copy) was not measured on Dawn. The container has no Chromium and no GPU. The WebGPU tests read the exact `queue.writeTexture` call on a recording device, and the order test reads the recorded calls.                                                                                                                                                                                          | Closed by the run of `journeys/texture-write` in CI on 2026-12-14 ("Verification record of W3"): the WebGPU tier wrote a layer and a region, read them back and loaded a written texel in a kernel, and every value was exact. The device is the one of the `user journeys` job.                                                                                                                                                                                                                                     |
| W2i | The core `CpuTexture` is a different class from the CPU backend's texture. Its shape is the one-layer, one-level `TextureShape` of `src/core/texture-write.ts`.                                                                                                                                                                                                                                                 | Closed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| W2j | The coverage rows, surface §15 and §69, Rule 11.11, the API reference text and the journey are not changed. They belong to W3.                                                                                                                                                                                                                                                                                  | Closed by W3 (deviation record of W3, 2026-12-14).                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| W2k | "On WebGPU the write is on the queue when `write()` returns" and "a call submitted before it sees what the texture held" cannot both hold when a kernel call is still queued in `kernelQueue`. `TextureImpl.write()` and `CpuTexture.write()` wrote at once, so a call made before `write()` and still queued saw the new bytes (probe: `copy(src, dst)`, `src.write()`, `await`, the copy read the new bytes). | Closed. When `kernelQueue.busy()` is true, the two classes copy the bytes at the call and write through `kernelQueue.run`, as `GlTextureImpl` does. When nothing is queued, the write is at once and on the WebGPU queue when `write()` returns. The order guarantee wins when the two statements differ. A failed queued write on `TextureImpl` is kept and the next `read()` or `readFloats()` rejects with it once.                                                                                               |
| W2l | `read()` and `readFloats()` of `TextureImpl` and `CpuTexture` did not wait for a queued kernel call (already so on `main`). A read after a queued write would then read before it.                                                                                                                                                                                                                              | Closed. The same change: with `kernelQueue.busy()`, the copy for a read is taken through `kernelQueue.run`, after the calls queued before it.                                                                                                                                                                                                                                                                                                                                                                        |
| W2m | `CpuTexture.read()` and `readFloats()` threw a refused `layer` or `mipLevel` at once. The other classes reject.                                                                                                                                                                                                                                                                                                 | Closed. They return a rejected promise.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| W2n | A texture that wraps the host's own 3D or multisampled `GPUTexture` was not refused. The runtime has no kind for a wrapped object.                                                                                                                                                                                                                                                                              | Closed. `RhiTexture` has the optional `dimension` and `sampleCount`, which the WebGPU handle (the native object) carries. `TextureImpl` reads them for a wrapped texture and refuses with the 3D and multisampled texts, before the `COPY_DST` refusal.                                                                                                                                                                                                                                                              |
| W2o | The text of a bad `origin` or `size` of two numbers said "Got an array of length 2."                                                                                                                                                                                                                                                                                                                            | Closed. It names the value: `Got [-1, 0].` Other bad values keep the `describe` text.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| W2p | `EAGER_SLACK_BYTES` rose from 6326 to 6328 in W2 with no row.                                                                                                                                                                                                                                                                                                                                                   | Closed. The rise is the measured number, because `core/texture-write.ts` reaches the eager chunk through `core/cpu-texture.ts`. After the order fix it is still 6328.                                                                                                                                                                                                                                                                                                                                                |

Bundle (OD-18). After the order fix, measured on 2026-12-14: `typeshade/runtime` split initial 68373, 112 bytes over its ceiling 68261. Closed by the owner's decision of 2026-12-14 (OD-18, amendment of that date, "네"): after the merge with `main` (0188 D4 among it), this pull request sets each budget to the measured number and re-bakes the ceilings (reference `d38d26c3`). `typeshade/runtime` bytes 205969, split initial 69153, split total 207735 (after the merge with 0188 D5) (ceilings 211389, 71192, 213336). `typeshade/fuse` 130900, 17911 and 131412. `typeshade/algorithms` 71978, 69489 and 71228. `typeshade/random` 53204, 52355 and 52766. `typeshade/emit` is unchanged. `EAGER_SLACK_BYTES` is 6390, the measured number of the merge. No code is trimmed.

### Deviation record (W3, 2026-12-14)

Milestone W3 (records) delivers the coverage rows, `CHANGELOG.md`, the API reference text, surface §15 and §69, Rule 11.11 and the journey `journeys/texture-write`. It changes no behaviour of `src/`. Each line is a difference between this text and the delivered work.

| ID  | Difference                                                                                                                                                                                                                                                                                                                                                             | Disposition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W3a | "What it touches" asks for "the write bullet beside the read bullet" in surface §15 and §69. The read bullet is in §69 only, and §15 has no read bullet. §69 gets the write bullet beside the read bullet. §15 gets one paragraph and two examples: a host writes a layer and a region, and a `textureLoad` reads the texel.                                           | Closed. The form of the §15 text is the delivering agent's choice (OD-3: it adds no name). Reported to the orchestrating session.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| W3b | The journey needs one run of a host on each tier, and no kind of `journeys/_harness.mjs` did that. W3 adds the kind `tiers` to the harness and describes it in its header and in `journeys/README.md`. The proposal names no harness change.                                                                                                                           | Closed. The addition is small, and it is the smallest route to a journey on WebGPU and WebGL2.                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| W3c | The journey loads a written texel from a `texture_2d<u32>` of an `rgba8uint` texture in a compute entry, and not from a layer of a `texture_2d_array`. The WebGL2 tier makes no layered texture (F5). WebGPU writes and reads the layers of a three-layer texture, and no kernel loads a layer of it. WebGL2 holds the refusal of a layered texture and of `layer: 1`. | Closed for WebGPU and open for WebGL2 (A2, 2026-12-15). Measured on `a5503d3`: a compute entry loads a written layer of a `texture_2d_array` on WebGPU, and the WebGL2 tier makes no layered texture. The command, the configuration and the values are in "Measurement of W3c". The WebGL2 part is the open work that "What it leaves open" lists (a layered write on WebGL2, F5, Question 3). It is made part of the approved text by A2 and is not a deviation. The measurement script is not kept in `journeys/texture-write`: a kept journey case is the next action. |
| W3d | The journey did not run. The container has no Chromium with a GPU. The WebGPU copy of S1 is therefore not measured on Dawn, and W2h stays open. The harness change and the host were run on the CPU tier's `write()` and `read()` for the layer and region references only, not through the harness.                                                                   | Closed. `gate:journeys` ran in CI on the head of #2280 and passed ("Verification record of W3").                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| W3e | The rows `GPUTexture.mipLevelCount` and `GPUTextureDescriptor.mipLevelCount` still say "planned (0050)" and cite lines of the first text. Change 0177 owns them (its M6). `texSubImage3D` stays in the row `Textures 3D / array`, since no tier calls it. The image-source rows keep `planned('0050')` with the note that an image source is open work (Question 2).   | Closed (A2, 2026-12-15) for the mip rows and `texSubImage3D`. The rows `GPUTexture.mipLevelCount` and `GPUTextureDescriptor.mipLevelCount` read `typed` in `docs/capability-coverage.md` (change 0177 M6, pull request #2310). `texSubImage3D` stays in the row `Textures 3D / array`. Open for the image-source rows: they keep `planned('0050')`, which `checkPlanned` accepts only for a `draft` or `accepted` proposal. They block `status: implemented` ("Configuration and validation record").                                                                      |
| W3f | The row `GPUTexelCopyTextureInfo.mipLevel` moves from "gap, group 15" to "gap, group 6": `write()` and `read()` take `mipLevel`, a test pins the refusal, and no level past 0 exists on a texture that `device.texture()` makes until 0177 M2 (a wrapped host `GPUTexture` has its own levels).                                                                        | Closed (A2, 2026-12-15). The row `GPUTexelCopyTextureInfo.mipLevel` reads `typed` on both targets (change 0177 M2, `src/runtime/texture-mips.test.ts`, `journeys/mip-chain`).                                                                                                                                                                                                                                                                                                                                                                                              |
| W3g | The downstream records are not changed in `typeshade.github.io` or `vscode-typeshade`. Their pin pull requests record 0050 in `compiler-changes.md` (`changes/README.md`, lifecycle step 5). "What it owes downstream" below gains the status of W3.                                                                                                                   | Open for the pin pull requests. Not searched in the downstream repositories.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| W3h | The status stays `accepted`, and "Configuration and validation record" still says that it does not apply. The journey, `gate:compile` and the WebGPU measurement did not run here, so the evidence that the record needs does not exist.                                                                                                                               | Closed as to the evidence: the gates ran and passed, and "Verification record of W3" holds them. The status stays `accepted` for the reason in "Configuration and validation record".                                                                                                                                                                                                                                                                                                                                                                                      |
| W3i | `src/__api__/surface.md` does not change. It holds the signatures, and W2 baked them. The API reference text is the JSDoc of `Texture` in `src/runtime/resources.ts`. W3 adds the one-layer and one-level refusals and the error of a queued write to it.                                                                                                              | Closed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| W3j | No bundle budget changes. `bun scripts/bundle-boundary.ts` on this head reads `typeshade/runtime` 205969, 69153 and 207735, as W2 set them.                                                                                                                                                                                                                            | Closed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| W3k | The front check does not refuse a `layer` past the layers of a texture that wraps the host's own `GPUTexture` (W2b), or a host texture without `COPY_DST` (W2c). The RHI refuses both. While a kernel call waits in the queue, both reach the texture's failure slot and the next `read()`, not `write()`. Surface §69 and Rule 11.11 say so.                          | Closed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| W3l | Ten WebGL2 coverage cells cited `src/runtime/host-texture-write.test.ts`, which uses a recording RHI and never reaches `writeGlTexture`. They cite `src/rhi/webgl2-texture-region.test.ts`, and the unpack alignment cites `src/rhi/webgl2-formats.test.ts`.                                                                                                           | Closed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### Configuration and validation record

This record applies from A3 (2026-12-15). "Verification record of W3" holds the delivered configuration and the evidence of W2 and W3, and "Measurement of W3c" holds the layer load. The compiler repository's work of this proposal is done, so the front matter says `status: implemented` (`changes/README.md`, The lifecycle, step 4). The `implemented` row of the evidence table lets a deviation stay open with a recorded disposition, and pending work remains pending. Open items after A3:

1. W2b (the layer bound of a wrapped host texture). Disposition: open. The RHI refuses the layer, with its own text. Next action: a layer count on `RhiTexture`, when a host asks.
2. The WebGL2 part of W3c, a layered write on WebGL2 (F5, Question 3). Disposition: open work that "What it leaves open" lists. Next action: a layered texture on the WebGL2 tier, in a later proposal.
3. An image source for `write()` (Question 2). Disposition: open work. The coverage cells that named `planned('0050')` are now `gap` cells of group 6 with issue #637. Next action: a proposal for an image source.
4. The kept layer-load case of W3c in `journeys/texture-write`. Next action: its own pull request.
5. Site and editor delivery and the compiler pins are tracked separately, as the `implemented` row says.

Delivery requires the accepted revision, the implementing commits (each `Change: 0050`), the delivered configuration, the functional validation (the gates of `AGENTS.md#tests` that the change reaches, the RHI conformance on the WebGL2 driver, the journey) and the document validation (`bun run docs:refs`, `bun run docs:impact`, `bun run reqs:sync`), each with date and tested configuration.

Checks run for this draft: see the pull request body.

### Verification record of W3

Delivered configuration. W1 merged as #2257 (merge commit `193ec4348`). W2 merged as #2262 (merge commit `5087433a4c661fe7d9ddce3f132da6fae38ffb6f`). W3 merged as #2280 (merge commit `08ce5f21750dcc80b5b3a09c9a2899114a93c5ae`, 2026-12-14). The head of #2280 that CI tested is `031169aba84f2de273e542781975797c12f8f19d`.

Functional verification. Run 49413043320 of `.github/workflows/ci.yml` on that head, 2026-12-14. Each required check passed: `typecheck + unit` (TypeScript 5.9.3 and 6.0.3), `traceability (Doorstop)`, `compile gate (Tint + WebGL2)` (job 152093574326) and `user journeys (packed tarball, WebGPU)` (job 152093574496).

- The `user journeys` job ran `bun run gate:journeys`: 41 journeys, 197 runs, every check passed.
- The line `ok texture-write#0 ... webgpu, webgl2, every value exact` shows that `journeys/texture-write` ran on both tiers through the `tiers` kind of `journeys/_harness.mjs`. The WebGL2 tier ran 43 compute runs and 127 render runs, with 5 expected refusals and 0 not run.
- The `compile gate` log holds no line for the journey. The journey's kernel is compiled by the `user journeys` job through the packed tarball.

Document verification. `traceability (Doorstop)` passed in the same run. `bun scripts/changes.ts`, `bun run docs:refs` and `bun run docs:impact` ran again in the pull request that holds this record.

### Measurement of W3c (2026-12-15)

Question. Can a compute kernel load a written layer of a `texture_2d_array`, and does the WebGL2 tier support it? Labels: this section is **Measured**.

Configuration. Commit `a5503d344ced504ab9f82ccbd89c184bbf0631cf` (`origin/main`, the merge of #2310) plus this amendment. Bun 1.4.4, Node v22.23.5, Vitest 5.0.5. The browser is `chrome-headless-shell` of Chromium 1243 (`Google Chrome for Testing 158.0.8127.88`) from `/opt/pw-browsers/chromium_headless_shell-1243`, with the software backend of the harness (SwiftShader, no hardware GPU). Executor: a Claude Code session (Sonnet 5.5) that the orchestrating session assigned.

Command.

1. `bun install`
2. `bun run build`
3. `TYPESHADE_CHROMIUM=/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell bun scripts/user-journey.ts` (the command of `bun run gate:journeys`)

Method. A temporary journey `journeys/zz-w3c-probe` used the kind `tiers` of `journeys/_harness.mjs`, on `webgpu` and `webgl2`. Its host called `device.texture({ size: [4, 4, 3], format: 'rgba8uint' })`, `write(bytes(64, 1), { layer: 2 })` and `read({ layer: 2 })`. Its entry declared `texture_2d_array<u32>` and stored `textureLoad(tex, vec2u(i % 4, i / 4), 2, 0)` as four `u32` numbers. A frame dispatched it. The host returned what it saw, and the probe's `expected` function was a mismatch on purpose, so that the harness printed the host's value. The journey is deleted and not kept in the repository.

Result.

- WebGPU: `read({ layer: 2 })` began `[1,2,3,4,5,6,7,8]` and the kernel's `out` began `[1,2,3,4,5,6,7,8]`. The kernel loaded the written layer. The first 8 of 64 values were printed, so the claim is for these 8 values, not for all 64.
- WebGL2: `device.texture({ size: [4, 4, 3], ... })` threw `texture(): the WebGL2 tier makes 2D textures of one layer; an array or a 3D texture is not here yet.` No kernel ran. The unit test `src/runtime/gl-compute-textures.test.ts` (a `texture_2d_array<f32>` binding) agrees: a runtime `Texture` is 2D on WebGL2.

Other results of the same run. The run printed 200 `ok` lines. The only `FAIL` lines were the two of the probe. `ok mip-chain#0` and `ok texture-write#0` read `webgpu, webgl2, every value exact`. The WebGL2 line read `43 compute runs and 127 render runs, 0 with no program, 5 expected refusals, 0 not run`. The run ran twice (the second run printed the values above, the first printed a mismatch with no values), and both runs gave the same two probe failures and no other failure.

Document validation of A2 (2026-12-15, `a5503d3` plus the diff of A2): `bun scripts/changes.ts` (no proposal needed for this diff), `bun run docs:refs` (0 dead references in 4072 files), `bun run docs:impact` (nothing named), `bunx prettier --check changes/0050-texture-write.md` (passed) and `bunx vitest run scripts/changes.test.ts src/core/spec-conformance/capability-coverage.test.ts` (2 files, 131 tests passed). `bun run reqs:sync` and `doorstop` did not run: A2 changes no rule, surface section or `Verifies:` tag, and no Doorstop item was read or cleared.

Unit checks on the same commit (2026-12-15): `bunx vitest run src/runtime/texture-mips.test.ts src/runtime/host-texture-write.test.ts src/runtime/device-texture-compression.test.ts src/runtime/gl-compute-textures.test.ts` gave 4 files and 149 tests passed.

Disposition. W3c is closed for WebGPU by this measurement. The WebGL2 part stays open work (Question 3, F5). Next action for a kept check: add a layer load to `journeys/texture-write` on the WebGPU tier, in its own pull request. The probe is in the session scratchpad only.

## What it owes downstream

- `typeshade.github.io`: the API reference page of `Texture` reads the JSDoc at the pin and shows `write()` and the `layer` option. The pages that quote surface §15 and §69 follow the new text. Not searched. The pin pull request checks them. `compiler-changes.md` records 0050. W3 delivers the JSDoc and the §15 and §69 text that the pin carries. Nothing is changed in that repository here (W3g).
- `vscode-typeshade`: the skill's `references/host.md` gains a bullet on `texture.write()` beside the bullet on reading a texture back. The webview may write its checker texture with `write()`. Not searched. `compiler-changes.md` records 0050. Nothing is changed in that repository here (W3g).
- Hosts that are not in `DOWNSTREAM_REPOS` (the ocean scratch, `radiance`, `typenn`, `typecv`, `typeaudio`): the ocean's `copyHalf`, `copyFull`, `copyPair` and `copyLayer` entries and `exportLayer` can be replaced by `write()` and `read({ layer })`. A host that calls `texture.texture` on WebGPU keeps working. Not searched.
