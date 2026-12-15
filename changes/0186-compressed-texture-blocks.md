---
id: '0186'
title: A host makes a `Texture` of a BC, ETC2 or ASTC format and writes its blocks, on each device that holds the format
status: implemented
rules:
  - '11.11'
  - '11.14'
  - '11.18'
surface:
  - 15
  - 69
exports:
  - Device
  - Texture
  - TextureOptions
exports-removed: []
codes: []
examples: []
names: []
downstream:
  - repo: typeshade.github.io
    what: The API reference pages of `Device`, `Texture` and `TextureOptions`, and the pages that quote surface §15 and §69. Not searched.
  - repo: vscode-typeshade
    what: The skill's references/host.md gains a bullet on a compressed texture. Not searched.
---

<!-- doc-refs: skip-file — a proposal names members and files that it will add -->

**Document control**

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0186`, `status: implemented` (set by step C4, pull request #2308; it was `accepted` from pull request #2243). The front matter is the identity and lifecycle authority. At the baseline, the highest number on `main` is `0183`, and open pull request #2239 holds `0184`.                                                                                                                                                                                                                                                                                                                                                                 |
| Date and attribution          | Written 2026-12-12 (Asia/Seoul) by a Claude Code session at the owner's request. Revised 2026-12-14 to record the owner's answers and two independent reviews. The need comes from the texture streaming experiments of the owner (the virtual texture track of draft pull request #2209, and a phone benchmark page that is not in this repository). This row is attribution, not approval.                                                                                                                                                                                                                                                                |
| Applicability / Effectivity   | `src/runtime/resources.ts`, `src/runtime/gl-draw/texture.ts`, `src/runtime/gl-draw/record-pass.ts`, `src/runtime/device.ts`, `src/runtime/device/` (the device's report, its request and `texture-options.ts`), `src/core/cpu-texture.ts`, `src/runtime/runtime/request-own-device.ts`, `src/rhi/rhi.ts`, `src/rhi/webgpu.ts`, `src/rhi/webgl2.ts`, `src/rhi/webgl2/format.ts`, `src/rhi/webgl2/state.ts`, `src/rhi/cpu/`, surface §15 and §69, Rule 11.11, the coverage rows of group 6 that name compressed formats (#637). Targets: the WebGPU and WebGL2 tiers of `Device`. The CPU tier refuses (Question 2, Decision). No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `35bd524fb316edd20748a11ec64401f2e2ba02a3`. Every "Fact" was read at that commit on 2026-12-12.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Review and revision authority | Pull request #2243 (a draft), branch `claude/proposal-0186-compressed-texture-blocks`. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. Two independent reviews ran on 2026-12-14 (Independent review record). The owner answered the five questions on 2026-12-14 (Approval and plan record).                                                                                                                                                                                                                                                              |

Labels. **Fact** is read in the tree at the baseline. **Measured** is a result of the owner's downstream experiments, with its configuration. Nothing was run for this draft. **Specification** is the WebGPU or WebGL text as issue #637 records it, or as the drafter knows it. It was not re-read. **Inference** is the drafter's reading. **Proposal** is not implemented. **Decision** is the owner's answer.

## What changes

The runtime makes no compressed texture today and uploads none. A host that wants one makes it with its own WebGPU or WebGL2 calls and binds it as it is (Rule 11.17).

After this change, the runtime does three things.

1. `device.textureCompression` lists the families that the device holds: `'bc'`, `'etc2'`, `'astc'`. A host reads it before it chooses which file to fetch.
2. `device.texture()` takes a compressed format of a family that the device holds. The texture is sampled. It is not a target. `Runtime.texture()` takes none (below).
3. `texture.write()` (change 0050) writes whole blocks into a region of one level.

### Before and after

```ts
// Before. The host owns both upload paths and both capability checks.
const gpu = device.native as GPUDevice; // WebGPU only, and only on a device
const t = gpu.createTexture({           // that the host requested with the feature
  size: [2048, 2048], format: 'astc-8x8-unorm', mipLevelCount: 12,
  usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
});
gpu.queue.writeTexture({ texture: t }, blocks, { bytesPerRow: 256 * 16 }, [2048, 2048]);
// On WebGL2: another path with getExtension() and compressedTexSubImage2D().
```

```ts
// After (Proposal). One path on WebGPU and WebGL2.
const family = ['astc', 'bc', 'etc2'].find((f) => device.textureCompression.includes(f));
const format = { astc: 'astc-8x8-unorm', bc: 'bc7-rgba-unorm', etc2: 'etc2-rgb8unorm' }[family];
const t = device.texture({ size: [2048, 2048], format, mipLevelCount: 12 });
t.write(await fetchBlocks(`rock.${family}.0`));          // level 0, whole
t.write(await fetchBlocks(`rock.${family}.3`), { mipLevel: 3 });
t.write(page, { origin: [512, 256], size: [136, 136] }); // one page of blocks
```

### The members (Proposal)

```ts
interface Device {
  /** The families of compressed formats that this device holds. Empty when it holds none. */
  readonly textureCompression: readonly ('bc' | 'etc2' | 'astc')[];
}
```

`TextureOptions.format` and `Texture.write()` keep their types. Their rules change:

- **The format.** A name of WebGPU's BC, ETC2, EAC or ASTC formats, with its `-srgb` form where the format has one. BC4, BC5, BC6H and EAC have `-snorm` or `-float` forms in its place. Issue #637 counts 52 names.
- **The size.** The width and the height of level 0 are multiples of the format's block (Specification).
- **What the texture is.** Sampled and written. `storage`, `sampleCount` above 1 and `dimension: '3d'` are refused. A pass refuses it as a target.
- **Levels.** `mipLevelCount` is change 0177's. The host writes each level. `generateMipmaps()` refuses a compressed format, as change 0177 already says.
- **A write.** `origin` is a multiple of the block. `size` is a multiple of the block, or it reaches the edge of the level. `data` holds whole blocks, row by row: `ceil(width / blockWidth) × ceil(height / blockHeight) × blockBytes` bytes.
- **A read.** `read()` and `readFloats()` keep their refusal of a compressed format.
- **The program runtime.** `Runtime` gains no `textureCompression`. `Runtime.texture()` shares `TextureImpl` with `device.texture()`, and it refuses a compressed format with the "not supported yet" text of the refusals table. The owner's answer to Question 1 names `device.textureCompression` only. A second member is a second new name (OD-14). A compressed texture for a program runtime is open work (OD-11), and the owner can widen this proposal.

The shader does not change. A compressed texture binds where the module declares a filterable float texture.

## Facts at the baseline

Each line is a Fact that was read at commit `35bd524` on 2026-12-12, unless its label says something else. No program was run for this draft.

**The runtime (Fact)**

- **F1.** The runtime makes no compressed texture. The coverage table gives the compressed texture row the status `raw` on both targets: a texture that the host makes is bound as is. The same row says "gap inside: group 6 (#637): no upload path" (`docs/capability-coverage.md:935`).
- **F2.** Each texture of the runtime gets the usages `render` and `sampled`. A texture of 1 sample also gets `copy-src` and `copy-dst`. `storage` is added on request (`src/runtime/resources.ts:229-231`). No option removes `render`.
- **F3.** `layoutOf(format)` gives `undefined` for a compressed format (`src/runtime/resources.ts:159`). `read()` and `readFloats()` then refuse: "cannot copy a ${format} texture back; it copies every uncompressed colour format and depth32float." (`src/runtime/resources.ts:299`).
- **F4.** `device.texture()` calls `kernelOnlyTexture` (`src/runtime/device.ts:208`, `src/runtime/device/texture-options.ts:37-56`) when `framesHold(tier, format)` is false (`texture-options.ts:32-35`). `framesHold` is false on the CPU tier for a format outside `CPU_BACKEND_FORMATS`, and on WebGL2 when `textureKindOf(format)` is `undefined`. It is always true on WebGPU, so a family that the adapter lacks fails inside the browser. For a compressed format, today's texts are: on the CPU tier, "a ${format} texture is not supported yet on the CPU tier (Rule 11.7); the CPU tier holds ..." (`src/core/cpu-texture.ts:76-80`). On WebGL2, "${at}: a ${format} texture is not supported yet on the webgl2 tier (Rule 11.11); a kernel call holds it in CPU memory, which holds ..." (`texture-options.ts:47`). `src/runtime/gl-draw/texture.ts:45` ("texture(): ${format} is not supported yet on WebGL2 (Rule 11.11).") is reached only through `Runtime.texture()`. The format table of the WebGL2 RHI has no compressed format (`src/rhi/webgl2/format.ts`, `specOf`).
- **F5.** The WebGL2 RHI asks for five extensions: `EXT_color_buffer_float`, `EXT_color_buffer_half_float`, `OES_texture_float_linear`, `EXT_polygon_offset_clamp` and `WEBGL_provoking_vertex` (`src/rhi/webgl2/state.ts:19-33`). It asks for no compression extension.
- **F6.** Change 0050 (accepted, not in the baked surface at this baseline) gives `Texture.write(data, { layer, mipLevel, origin, size })`. Its scope table has the row "A compressed block: Out. No `layoutOf` layout (F6)." (`changes/0050-texture-write.md:187`). Its refusal table has the text "write() cannot write a ${format} texture. It writes the uncompressed colour formats." for `depth32float` and for a compressed format (`changes/0050-texture-write.md:213`).
- **F7.** Change 0177 (accepted, not in the baked surface at this baseline) gives `mipLevelCount`. Its `generateMipmaps()` refuses a compressed format by name, because the blit pass cannot draw into it (`changes/0177`, line 315).
- **F8.** A device that the runtime asks for gets only the features that the programs need (`src/runtime/runtime/request-own-device.ts:22-34`). A tier is skipped if its adapter lacks one of them. No program needs a compression feature, because the shader does not name the storage format of a sampled texture.
- **F9.** `createDevice({ features })` is a requirement: a device that lacks a named feature is refused (`src/runtime/device/request.ts:33-60`). The WebGL2 tier refuses each feature name: "a WebGL2 context has no features to request" (`src/runtime/device/host-gl.ts:64-66`). No option says "ask for this feature if the adapter has it".
- **F10.** `DeviceInfo.webgpu` has the feature names of the device. `DeviceInfo.webgl` has the vendor and renderer strings and no extension list (`src/__api__/surface.md`). A host on the WebGL2 tier cannot learn from the runtime which compressed formats the context holds.
- **F11.** Issue #637 (open, 2026-10-13) holds the compressed upload in its texture group. It says that the upload needs a proposal, because change 0050 excludes compressed blocks. No file in `changes/` 0001 to 0183 is that proposal. A search of pull request titles found none. The issue lists six features for this proposal: `texture-compression-bc`, `-bc-sliced-3d`, `-etc2`, `-astc`, `-astc-sliced-3d` and `-unaligned`. Its one comment (2026-10-13) is not about compression. It asks for a read-before-write test of a new `depth32float` texture on both tiers.

**The platform (Specification, from knowledge, not read again for this draft)**

- **S1.** WebGPU has three optional features: `texture-compression-bc`, `texture-compression-etc2` and `texture-compression-astc`. Each one enables a family of format names. Issue #637 counts 52 names.
- **S2.** WebGL2 has the same families as extensions: `WEBGL_compressed_texture_s3tc`, `WEBGL_compressed_texture_s3tc_srgb`, `EXT_texture_compression_rgtc` and `EXT_texture_compression_bptc` for BC, `WEBGL_compressed_texture_etc` for ETC2 and EAC, and `WEBGL_compressed_texture_astc` for ASTC. BC is thus split over four extensions.
- **S3.** A compressed format is not a render target and not a storage texture, and it has 1 sample. On WebGPU, the size of level 0 is a multiple of the block size.
- **S4.** WebGPU writes blocks with `queue.writeTexture`, where `bytesPerRow` is the bytes of one row of blocks. WebGL2 makes the storage with `texStorage2D` and writes blocks with `compressedTexSubImage2D`.
- **S5.** Block sizes. BC1 and BC4: 4 × 4 texels in 8 bytes. BC2, BC3, BC5, BC6H and BC7: 4 × 4 in 16 bytes. ETC2 `rgb8` and `rgb8a1`: 4 × 4 in 8 bytes. ETC2 `rgba8`: 16 bytes. EAC `r11`: 8 bytes. EAC `rg11`: 16 bytes. ASTC: 16 bytes for each block, and the format name gives the block size, from 4 × 4 to 12 × 12.

**The owner's downstream experiments (Measured, outside this repository)**

The page is hand-written WebGPU, not TypeShade. The device is one iPhone. Each number is from a single run of one 8K sand texture, in Chrome and in Safari. The cloud run of the same page could not run the ASTC, ETC2 and EAC paths.

- **M1. Device time for one phone screen of pages (242 to 276 pages).** WebP, one decode and one copy for each page: 362 to 380 ms in Chrome, 469 to 495 ms in Safari. WebP as one atlas image: 76 to 82 ms. ASTC 8x8 blocks in one call: 0.2 ms. ETC2: 0.4 ms. ASTC 4x4: 0.8 ms. EAC R11: 0.4 ms.
- **M2. The inflate of the block bytes** varied from 3 to 13 ms for 64 pages in four runs. Scaled to one screen, that is 13 to 49 ms. The scaling is an Inference and was not measured.
- **M3. Transfer bytes at the same PSNR (39.13 dB).** ASTC 8x8 is 1.17 to 1.39 times the WebP bytes. ETC2 RGB8 is 1.73 to 2.79 times. For one phone screen: WebP 894 KB, ASTC 8x8 1,235 KB, ETC2 2,010 KB, BC7 4,427 KB, ASTC 4x4 4,815 KB. gzip removes 1 to 3% of ASTC bytes.
- **M4. GPU memory for one phone screen.** RGBA8 (what a decoded WebP becomes): 19.5 MB. ASTC 8x8: 1.2 MB. ETC2: 2.4 MB. BC7 and ASTC 4x4: 4.9 MB.
- **M5. What the devices hold.** The iPhone reported ASTC and ETC2 and no BC. The desktop of the mesh experiment (RTX 2080, Chrome 158) is assumed to hold BC and no ASTC. That line is an Inference: the experiment did not record the feature list.

## Why

**The need.** A web page pays for a texture three times: bytes on the link, time on the device before the texture can be sampled, and GPU memory while it is held. An image format (WebP, JPEG, AVIF) is small on the link, but the device decodes it to RGBA8. M1 and M4 show the cost on a phone: about 0.4 s of decode and copy for one screen of pages, and 16 times the memory of ASTC 8x8. A block format moves that cost to the link: 1.2 to 1.4 times the bytes for ASTC 8x8 (M3). Which side is cheaper depends on the device and on the link, so the host makes that choice. The runtime only has to make the choice possible.

**Why the raw route is not enough.** The host can make a `GPUTexture` or a `WebGLTexture` itself and bind it (F1). That route has four costs.

1. The host writes two upload paths, one for each API. This is the work that `typeshade/runtime` removes for each other texture.
2. The device that the runtime asks for does not have the compression features (F8). The host must make its own `GPUDevice` and pass it in. It then also owns the adapter choice and the tier fallback.
3. On the WebGL2 tier, the host cannot learn the held formats from the runtime (F10). It must take the context and call `getExtension` itself.
4. The CPU tier has no route.

**The choice comes before the download.** No single family is on each device (M5): a desktop holds BC, a phone holds ASTC and ETC2. A host that streams texture pages must know the held family before it asks the server for the first page, because the family selects the file. So the report of what the device holds is part of this change, and it must not need a texture or a failed call.

**Prior art (from knowledge).** Other fields solved the same problem in the same way.

- KTX2 with Basis Universal ships one file and transcodes it on the device to the family that the device holds. The transcoder is a library outside the renderer. Its output is a run of blocks, and the renderer still needs the upload path of this proposal.
- Engines with one file set for each family (the usual practice of native game packaging) select the set from a capability report before the first request.
- Web map clients select a tile format (WebP or PNG, vector or raster) from a capability test before they build the tile URL.

All three need the same two things from the renderer: a capability report before the fetch, and a block upload. Those are the two things that this proposal adds.

**Alternatives that this draft does not take.**

| Alternative                                              | Why not                                                                                                                                                                                                                                                          |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep the raw route                                       | The four costs above stay with each host.                                                                                                                                                                                                                        |
| Put a transcoder (Basis Universal) in the runtime        | A transcoder is hundreds of kilobytes of WebAssembly. The bundle has 1,948 bytes of room in `split.initial` (Bundle budget below), and no pull request edits the ceiling (OD-18). A host that wants one loads it as a library and gives its output to `write()`. |
| Decode blocks to RGBA8 on a device that lacks the family | Open work, not a limit (OD-11, Question 2). The memory cost is a cost of the refusal, and it is recorded under Question 2.                                                                                                                                       |
| Write from an image source (`ImageBitmap`)               | This is the path that M1 measures as slow. Change 0050 leaves it open as its Question 2, and it does not remove the need for blocks.                                                                                                                             |

**What the evidence does not show.** M1 to M4 are single runs on one phone with one texture, on a page that is not in this repository. No Android device and no desktop GPU was measured for upload time. The numbers show the direction and not a size that a decision can rest on. Rule 13.3 asks for a measurement on a device before a design is kept, and that measurement is owed in C2, before C3 (Plan).

## Owner's decisions

- **OD-11.** A tier is not dropped. A device that does not hold a family refuses by name with the words "not supported yet", or emulates (Question 2).
- **OD-15.** WebGL2 gets the same surface through its extensions. Where an extension is absent, the divergence is a `target` row.
- **OD-9 and OD-13.** One code has one meaning on each tier: `texture.write(blocks)` either writes the same texels or refuses.
- **OD-14.** `textureCompression` is a new name. The owner approved it on 2026-12-14 (Question 1, Decision). The implementing pull request still shows one example before and after, and waits for "merge".
- **OD-3.** The language does not change. The host states one fact: the format name.
- **OD-18.** No pull request of this change edits `scripts/bundle-ceiling.json`. A budget with no room does not shape the change. The table is written plainly (Bundle budget).

## Why the compiler cannot do it

The blocks arrive at run time, from the network. The family that a device holds is not known at compile time. The shader does not change: a compressed texture is sampled through `Texture2D<f32>` like each other filterable float texture, and the manifest already says all that the compiler knows about the binding. The whole change is on the host side of `typeshade/runtime`.

## The behaviour on each tier (Proposal)

| Tier   | Make                                                                   | Write                                                                                                                    | What the device reports                                                                            |
| ------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| WebGPU | `createTexture` with the usages `TEXTURE_BINDING` and `COPY_DST` only. | `queue.writeTexture({ texture, mipLevel, origin }, data, { bytesPerRow: cols × blockBytes, rowsPerImage: rows }, size)`. | Each family whose feature the device has.                                                          |
| WebGL2 | `texStorage2D` with the compressed internal format of the extension.   | `compressedTexSubImage2D` for the region.                                                                                | `etc2` and `astc` from one extension each. `bc` only when all four BC extensions are present (S2). |
| CPU    | Refused by name (Question 2, Decision).                                | Refused by name.                                                                                                         | An empty list.                                                                                     |

- **The device that the runtime asks for.** It asks for each of the three features `texture-compression-bc`, `-etc2` and `-astc` that the adapter has (Question 3, Decision). It asks for no other compression feature (Scope). `lacks` still runs over the features that the programs need only. `checkCapabilities` (`src/runtime/device/request.ts:57-60`) checks only what the host asked for. A device that the host passes in reports the features that it has. A host device made without them reports `[]`, and the runtime refuses a compressed format on it.
- **The report.** `textureCompression` comes from `rhi.caps.hasFeature` with one mapping from family to feature or extension names. On WebGPU, `hasFeature` is `gpu.features.has` (`src/rhi/webgpu.ts:266`). On WebGL2, it reads `state().extensions` (`src/rhi/webgl2.ts:114`), so `src/rhi/webgl2/state.ts` gains the six extension names (F5). On the CPU tier, `hasFeature` is false (`src/rhi/cpu/device.ts:77`), so the list is empty. Test stubs exist: `src/rhi/recording-rhi.ts:109` reads `options.features`, and `src/rhi/webgl2-fake-gl.ts:104` reads `options.extensions`.
- **Usage.** A compressed texture does not get `render`, `copy-src` or `storage` (F2, S3). It is sampled and written, and nothing else. WebGPU allows `COPY_SRC` on a compressed format. This proposal leaves it out as its own choice, because `read()` refuses the format (F3). WebGPU follows `usage` when it makes the texture. The WebGL2 `createTexture` ignores `usage` (`src/rhi/webgl2.ts:222-245`), so the refusal "a pass names the texture as a target" is added in `src/runtime/gl-draw/record-pass.ts`, where `kind` is read (lines 25 and 53). C2 does this.
- **Row order on WebGL2.** The data of row 0 is texel row 0 on both GPU tiers. An uncompressed write on WebGL2 sets `UNPACK_FLIP_Y_WEBGL` to false (`src/core/gl-default-state.ts:35`, `src/core/gl-image.ts:62`) and uploads rows in memory order (`src/rhi/webgl2.ts:243-272`), as WebGPU `writeTexture` does (Specification). Pixel-store flip and premultiply do not apply to compressed data (Specification). The flip of Rule 8.24 (`docs/language-design.md:1200`) is for a framebuffer output. Inference: the risk equals that of change 0050. The device test stays: C2 writes known BC1 and ASTC blocks on both tiers and compares the sampled texels (Rule 13.3), before C3. The block path resets `UNPACK_ROW_LENGTH` to 0, as the uncompressed path does (`webgl2.ts:272`), and leaves no `PIXEL_UNPACK_BUFFER` bound. If the rows differ, the implementing agent stops and reports to the owner.
- **A context that holds a part of BC.** A WebGL2 context can hold S3TC without BPTC. `textureCompression` has `'bc'` only when all four BC extensions are present, so that the word means the same on both GPU tiers (OD-13). `texture()` checks the extension of each format. BC1 to BC3 work wherever S3TC is present, as OD-15 asks ("uses the extension when the context has it"). Only the family word waits for all four.
- **The edge of a level.** The host gives the logical size of the region. WebGPU checks a copy against the physical size of the level, which is rounded up to the block. The WebGPU RHI therefore rounds the copy size up to the block. A 2 × 2 level of a 4 × 4 format is written as 4 × 4. WebGL2 `compressedTexSubImage2D` takes the logical 2 × 2. The `origin + size` check of change 0050 reads the logical size, so it passes. Tests use levels of 1 × 1 and 2 × 2.

## Refusals (Proposal)

Each refusal is a `TypeError`, in the order of this table. The refusal of the first row comes from the device report. It runs before `framesHold` (`src/runtime/device/texture-options.ts:32-35`), so that it replaces three texts for a compressed format: the `cpuFormatGap` text on the CPU tier, the `kernelOnlyTexture` text on WebGL2 (F4), and the browser's own error on WebGPU. `Runtime.texture()` is in the table too. The checks of change 0050 for `layer`, `mipLevel`, `origin` and `size` stay as they are and come first where they apply.

| Case                                                                      | Text                                                                                                                                                                     |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `texture()`: the device does not hold the family                          | `texture(): ${format} is not supported yet on this device (Rule 11.11). It holds ${held}.` When the list is empty, the last sentence is `It holds no compressed format.` |
| `texture()`: the size of level 0 is not a multiple of the block           | `texture(): a ${format} texture takes a size in multiples of ${bw} × ${bh}. Got ${w} × ${h}.`                                                                            |
| `texture()`: `storage: true`, `sampleCount` above 1, or `dimension: '3d'` | `texture(): a ${format} texture is sampled only. It takes no ${key}.`                                                                                                    |
| A pass names the texture as a colour or depth target                      | `pass(): a ${format} texture is not a target. It is sampled only.`                                                                                                       |
| `write()`: `origin` or `size` cuts a block                                | `write(): a ${format} texture is written in blocks of ${bw} × ${bh}. The region ${x}, ${y}, ${w} × ${h} cuts a block.`                                                   |
| `write()`: the data has a different length                                | `write(): the region takes ${bytes} bytes: ${rows} rows of ${cols} blocks of ${blockBytes} bytes. Got ${n}.`                                                             |
| `Runtime.texture()` of a compressed format                                | `texture(): a ${format} texture is not supported yet on a program runtime (Rule 11.11). device.texture() makes it.`                                                      |
| `read()`, `readFloats()`                                                  | The text of F3 stays.                                                                                                                                                    |
| `generateMipmaps()`                                                       | The refusal of change 0177 stays (F7). The host writes each level.                                                                                                       |

A region whose right or lower edge is the edge of the level is not a cut, also when the level size is not a multiple of the block (a level of 2 × 2 texels in a 4 × 4 format is one block). The host gives the logical size (The edge of a level).

## Scope

| Item                                                     | In or out                                                                                                                                    |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 2D textures, and layers where change 0050 has them       | In.                                                                                                                                          |
| The three families with their sRGB forms                 | In. Question 5 sets the order.                                                                                                               |
| Mip levels                                               | In, through `mipLevelCount` of change 0177. The host writes each level.                                                                      |
| 3D and sliced-3D compressed textures, cube textures      | Out.                                                                                                                                         |
| ASTC HDR                                                 | Out. It is a different feature on WebGPU.                                                                                                    |
| Transcoding (Basis Universal), a KTX2 reader             | Out. A library outside the runtime (see Why).                                                                                                |
| A write from an image source                             | Out. It is Question 2 of change 0050.                                                                                                        |
| Read-back and mip generation                             | Out. F3 and F7 stay.                                                                                                                         |
| `texture-compression-bc-sliced-3d` and `-astc-sliced-3d` | Out. A sliced 3D compressed texture is a 3D texture, and `dimension: '3d'` is refused. The runtime does not request them. Open work (OD-11). |
| `texture-compression-unaligned`                          | Out. This proposal keeps the multiple-of-block rule. The runtime does not request it. Open work (OD-11).                                     |
| A compressed format as a storage texture or as a target  | Out. The platform has none (S3).                                                                                                             |

## Questions for the owner

**Question 1. How does a host learn what the device holds?**

**Decision (2026-12-14).** The owner chose Option A ("추천대로 진행해주세요"): `device.textureCompression`. This approves the name (OD-14).

- **Option A (recommended).** `device.textureCompression`, a list of family names: `'bc'`, `'etc2'`, `'astc'`. It is known when `createDevice()` resolves. A host selects its file set with one line, before the first fetch.
- **Option B.** `device.holds(format)`, a predicate for one format name. It is exact for a context that holds a part of a family, but a host that selects a file set asks one question for each family in any case.
- **Option C.** No new member. `device.info.webgpu.features` already has the names, and `DeviceInfo.webgl` gains an extension list. The host then maps two vocabularies to one, which is the work that Option A removes.

The name is new (OD-14). The owner approved it (Decision).

**Question 2. What does a device do when it does not hold the family? The CPU tier is such a device.**

**Decision (2026-12-14).** The owner chose Option A: refuse by name with "not supported yet". The CPU tier reports an empty list. A decode to `rgba8unorm` is a missing fallback and not a limit of the design (OD-11). It is open work: an issue is opened with the implementing pull request. The memory cost is a cost of the refusal: a host without the family fetches an uncompressed format, which takes 16 times the memory of ASTC 8x8 (M4).

- **Option A (recommended).** It refuses by name with "not supported yet". The host reads `device.textureCompression` and fetches a format that the device holds, or an uncompressed one. The CPU tier reports an empty list. This keeps OD-11: no tier is dropped, and the refusal says what the tier holds.
- **Option B.** The runtime decodes the blocks to `rgba8unorm` at `write()`. One code then runs on each device. The cost: a decoder for each family in the bundle (size not measured; BC7 and ASTC decoders are not small), 16 times the memory of ASTC 8x8 without a word to the host, and a result that can differ from the GPU by a rounding step (the downstream notes say that BC4 decoders round differently).
- **Option C.** Option A on the GPU tiers, and Option B on the CPU tier only, so that the CPU tier stays the reference for tests. The decoders can then stay out of the browser bundle if the CPU tier is split from it. That split was not read.

**Question 3. How does the device that the runtime asks for get the features?**

**Decision (2026-12-14).** The owner chose Option A. The runtime asks for `texture-compression-bc`, `-etc2` and `-astc` when the adapter has them. Cost: no memory or speed cost is known (Specification, from knowledge). `info.webgpu.features` grows by those names. The sentence of Rule 11.11 on the request changes. The other three features of issue #637 are out (Scope).

- **Option A (recommended).** The runtime always asks for each compression feature that the adapter has. A feature that is on costs nothing until a texture uses it (Specification, from knowledge). The text of Rule 11.11 on what the runtime requests changes by one sentence.
- **Option B.** A new option, for example `createDevice({ wants: ['texture-compression-astc'] })`: features that are asked for if present. It is more general, and it is one more name and one more thing for a host to forget.
- **Option C.** Only `features`, as today (F9). A host that names ASTC then gets no device on a desktop. This does not meet the need.

**Question 4. Change 0050 says that `write()` "cannot write" a compressed format (F6). What becomes of that text?**

**Decision (2026-12-14).** The owner chose Option A. `write()` takes blocks for a compressed format, and the "cannot" text stays for `depth32float` only. Deviation D1 against change 0050 below lists the places.

- **Option A (recommended).** This proposal amends the row of 0050: `write()` takes blocks for a compressed format, and the "cannot" text stays for `depth32float` only. One member writes each texture.
- **Option B.** A new member, `texture.writeBlocks(data, options)`. The text of 0050 stays. The host then selects the member from the format, and that is a second name for one act (OD-13).

Change 0050 is accepted and not implemented at this baseline. If its implementation lands first, Option A changes a refusal that tests already hold.

**Deviation D1 against change 0050 (Decision, Option A).** 0050 says that a compressed format is refused. This proposal says that it is written. Four places of 0050 and one row of the coverage table change:

1. `changes/0050-texture-write.md:164`: "A format that `read()` refuses on a tier, `write()` refuses on that tier" gains the exception of a compressed format.
2. `changes/0050-texture-write.md:165`: "cannot" stays for `depth32float` only.
3. `changes/0050-texture-write.md:187`: the scope row "A compressed block" becomes "In (change 0186)".
4. `changes/0050-texture-write.md:213`: the refusal row names `depth32float` only.
5. `docs/capability-coverage.md:935` cites 0050 lines 165 and 187. Its cell follows.

Disposition: closed by pull request #2246 (`Change: none, a proposal`), which amends items 1 to 4 in 0050 as its amendment A1. Item 5 is in a generated file (`scripts/bake-capability-coverage.ts`), so its cell follows when the bake source is changed.

**Question 5. Which families get the status `typed` first?**

**Decision (2026-12-14).** The owner chose Option A. The table has all 52 names. Each family is `typed` when a device test verifies it (Rule 11.18).

- **Option A (recommended).** The format table has all 52 names from the start. The coverage row of a family becomes `typed` only when a test on a device that holds the family verifies it (Rule 11.18). Until then the row says `gap` and names its issue.
- **Option B.** BC only at first, because the CI device is most likely a desktop GPU. The downstream need is on phones (M1), so this order serves the need last.

Which families the CI devices hold was not read.

## Interactions

- **Change 0050 (host texture write).** This proposal needs its W1, the RHI work. `writeTexture` of the RHI has no `mipLevel`, `origin` or layer (`src/rhi/rhi.ts:314-320`, `src/rhi/webgpu.ts:304-312`, `src/rhi/webgl2.ts:243`). The block write is a new case of the same member, not a new path. Deviation D1 amends four places of 0050 (Question 4).
- **Change 0177 (mips).** A compressed texture with levels needs `mipLevelCount`. `RhiTextureDesc` has no `mipLevelCount` (`src/rhi/rhi.ts:76-82`), and the WebGL2 `createTexture` passes one level (`src/rhi/webgl2.ts:238`). C1 waits for the RHI work of 0177. `generateMipmaps()` keeps its refusal.
- **Issue #637.** This proposal closes the compressed upload of its texture group and no other item of the group.
- **Issue #645.** The test stubs that this proposal needs exist: `src/rhi/recording-rhi.ts:109` reads `options.features`, and `src/rhi/webgl2-fake-gl.ts:104` reads `options.extensions`. #645 owes no stub to this proposal.
- **Proposal `0185` (indirect draw, a draft in pull request #2242).** No interaction.

## What it touches

### Draft impact estimate

| Area                                                                                        | Change                                                                                                                                          |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/runtime/resources.ts`                                                                  | The block case of `write()`, and the refusals of the table. The format table is not here (below).                                               |
| `src/rhi/rhi.ts`, `src/rhi/webgpu.ts`                                                       | A texture with the usages sampled and copy-dst only. A block write, with the copy size rounded up to the block.                                 |
| `src/rhi/compressed/` (new)                                                                 | The table of 52 names in one file (block width, block height, block bytes, family, WebGL internal format). One file for the write of each tier. |
| `src/rhi/webgl2/format.ts`, `src/rhi/webgl2/state.ts`                                       | The six extensions and their internal formats. `compressedTexSubImage2D`.                                                                       |
| `src/runtime/gl-draw/texture.ts`, `src/runtime/gl-draw/record-pass.ts`                      | The `Runtime.texture()` refusal. The "not a target" refusal.                                                                                    |
| `src/runtime/device.ts`, `src/runtime/device/texture-options.ts`, `src/core/cpu-texture.ts` | The refusal from the device report runs before `framesHold`. It replaces the two texts of F4.                                                   |
| `src/runtime/runtime/request-own-device.ts`                                                 | The compression features of the adapter (Question 3).                                                                                           |
| `src/runtime/device/`                                                                       | `textureCompression` on the three devices.                                                                                                      |
| `src/rhi/cpu/`                                                                              | The empty report. The refusal.                                                                                                                  |
| `docs/use-typeshade-surface.md` §15 and §69, Rule 11.11                                     | Text.                                                                                                                                           |
| `docs/capability-coverage.md`                                                               | The compressed texture row, the two cells of the `GPUDevice.features` row, the `GPUFeatureName` row.                                            |
| `src/__api__/surface.md`                                                                    | `Device.textureCompression`, and the changed text of `Texture.write()` and `TextureOptions.format`.                                             |

**Exports and rules.** The front matter lists `Device` (the new member), `Texture` (the rule of `write()`) and `TextureOptions` (the format names). `Runtime` is out (What changes). The text of Rules 11.14 and 11.18 does not change. Rule 11.14 needs one status for each capability. The compressed texture row and the cells of `GPUDevice.features` get new statuses. Rule 11.18 needs each `typed` row to name its test. Rule 11.11 gains the sentence on the request and a longer list of what a tier refuses.

**Bundle budget.** `typeshade/runtime`, at `35bd524`, `scripts/bundle-budget.json` against `scripts/bundle-ceiling.json` (ceilings reset 2026-12-11, reference `7b2682c8`):

| Number          | Budget | Ceiling | Room |
| --------------- | ------ | ------- | ---- |
| `bytes`         | 199104 | 204830  | 5726 |
| `split.initial` | 64934  | 66882   | 1948 |
| `split.total`   | 201027 | 206846  | 5819 |

The size of the table of 52 names is not measured. The table is written plainly (OD-18). A rise up to the ceiling needs no approval. If a number would pass its ceiling, the implementing agent stops and reports to the owner. No pull request edits `scripts/bundle-ceiling.json`.

### Plan (Proposal)

- **C0.** File moves. `src/rhi/webgl2.ts` (502 lines) and `src/rhi/webgpu.ts` (495 lines) are in `scripts/file-size-baseline.json` and cannot grow. Move one responsibility out of each into its own file, in a commit of its own. `src/runtime/resources.ts` (346) and `src/rhi/rhi.ts` (344) are near the limit of 400, so new code goes to `src/rhi/compressed/`.
- **C1.** The format table (own file in `src/rhi/compressed/`) and the WebGPU RHI: make and block write. C1 comes after change 0050 W1 and the RHI work of change 0177 (Interactions).
- **C2.** The WebGL2 RHI: the six extensions, internal formats, block write, the "not a target" refusal in `record-pass.ts`, and the row-order device test of BC1 and ASTC (Rule 13.3). WebGPU `bc1-rgba-*` maps to `COMPRESSED_RGBA_S3TC_DXT1_EXT` and its sRGB form.
- **C3.** Host members: `textureCompression` (one mapping from `rhi.caps.hasFeature`), the feature request, the refusals before `framesHold`, the `Runtime.texture()` refusal. The documentation pull request that closes D1 merges before C3.
- **C4.** Texts: Rule 11.11, surface §15 and §69, the coverage rows, one journey.

Each milestone is one pull request. The implementing pull request of C3 adds a host member, so it shows one example before and after to the owner and waits for "merge" (OD-14).

### Tests (Proposal)

- For each family on a device that holds it: write known blocks, sample the texture into an `rgba8unorm` target, read the target, and compare with a reference decode inside a tolerance for the format.
- On the recording device and on the fake WebGL2 context: the exact calls and their arguments (`bytesPerRow`, internal format, region).
- Each refusal with its valid neighbour (Rule 13.3): a size of one block less, a region one texel off a block edge, a data length one byte off. A level of 1 × 1 and of 2 × 2 in a 4 × 4 format.
- The device report on a fake adapter and on a fake context with each set of extensions, also the set with a part of BC, and a host device made without the features (`[]`).
- The three texts that a compressed format gets on the CPU tier, on WebGL2 and on `Runtime.texture()`.

### Independent review record

Two independent reviews ran on 2026-12-14, at branch head `167b8fcc` against `origin/main` at `35bd524`. Reviewer A was a Claude Opus sub-agent. Reviewer B was a Claude Sonnet sub-agent. Neither wrote this proposal. The reviews read the text as it stands with the owner's answers 1A to 5A. Facts F1 to F11 were right, except F3 (line number) and F4 (incomplete). Each blocking finding is fixed in this revision.

| Finding                                                                                              | Disposition                                                                                              |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| B1 (blocking), A5. The 577-byte figure is stale. The text said that the table needs a lazy part.     | Fixed: Bundle budget has the table of `35bd524`. The sentence is deleted (OD-18).                        |
| A1, B2 (blocking). `device.texture()` never reaches `gl-draw/texture.ts:45` for a compressed format. | Fixed: F4, Refusals, Applicability and the touches table.                                                |
| B3. C1 depends on 0050 W1 and 0177.                                                                  | Fixed: Interactions and Plan.                                                                            |
| B4. `webgl2.ts` and `webgpu.ts` cannot grow.                                                         | Fixed: C0, and the table in its own directory.                                                           |
| B5. `textureCompression` source and stubs. #645 line wrong.                                          | Fixed: The report, Interactions.                                                                         |
| B6. Front matter exports. Rules 11.14 and 11.18.                                                     | Fixed: `Texture` and `TextureOptions` added. `Runtime` is out, with the reason. The rules are explained. |
| B7, A7. Question 3 details.                                                                          | Fixed: the behaviour section, Question 3 and Scope. Open item 4 closed.                                  |
| A2. Region at the edge of a small level.                                                             | Fixed: The edge of a level, Tests.                                                                       |
| A3 (OD-15). Partial BC on WebGL2.                                                                    | Fixed: A context that holds a part of BC.                                                                |
| A4 (OD-11). The memory cost closed the design.                                                       | Fixed: Alternatives and Question 2.                                                                      |
| A6, B10. Question 4 names no lines.                                                                  | Fixed: Deviation D1.                                                                                     |
| A8. Row order.                                                                                       | Fixed: Row order on WebGL2. Open item 1 closed. The device test stays.                                   |
| A9, B8. Format against sampled type.                                                                 | Closed: no check at run time (Closed items).                                                             |
| B9. WebGL2 `createTexture` ignores `usage`.                                                          | Fixed: Usage, C2.                                                                                        |
| A10 (nit). `COPY_SRC`. `-srgb` forms.                                                                | Fixed: Usage and The members.                                                                            |
| A11 (nit, OD-14).                                                                                    | Fixed: Owner's decisions and Plan.                                                                       |
| Open items 5 and 7.                                                                                  | Closed with evidence.                                                                                    |

Answers to the five review questions.

1. **What an author learns.** One member, `device.textureCompression`, and the new format names that `format` takes. No language change.
2. **Can the compiler do it.** No. The blocks arrive at run time and the family is known only on the device (Why the compiler cannot do it).
3. **Conflicts.** OD-11 (decode to RGBA8): kept as open work. OD-15 (partial BC): the extension of each format is checked. OD-18 (bundle): the table is written plainly. No rule conflict is left.
4. **Before and after.** See Before and after.
5. **What it removes.** Two upload paths and two capability checks of each host, the "cannot" text for compressed formats in change 0050, and the gap in the coverage row of F1.

### Approval and plan record

- **Decision.** The owner answered the five questions on 2026-12-14 in the words "추천대로 진행해주세요" (English: "proceed as recommended"). The answers are 1A, 2A, 3A, 4A and 5A, recorded under each question. 1A approves the name `textureCompression` (OD-14). The answer covers the merge once the reviews and the required checks pass (OD-14, change 4).
- **Pull request.** #2243.
- **Approved scope.** The front matter of this revision: rules 11.11, 11.14 and 11.18, surface §15 and §69, and the exports `Device`, `Texture` and `TextureOptions`. One new name, `textureCompression`. No diagnostic codes.
- **Independent review.** Two reviews of head `167b8fcc`. The dispositions are in the Independent review record.
- **Milestones.** C0 to C4 (Plan). Responsibilities and dates are not assigned.
- **Estimates.** The bundle room is in Bundle budget. No duration or cost estimate is established.

### Configuration and validation record

This record applies from step C4 (pull request #2308, 2026-12-15). It records the delivered configuration. The checks of C4 are in the pull request. Each earlier step has its own verification in its pull request body.

| Step | Pull request | Merge commit on `main`    | Content                                                                                                                          |
| ---- | ------------ | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| C1   | #2290        | `730d70947`               | The format table (`src/rhi/compressed/formats.ts`), the WebGPU RHI make and block write, the usages of a compressed texture.     |
| C2   | #2298        | `a4753eec`                | The six WebGL2 extensions, the internal formats, the block write, the "not a target" refusal, `scripts/compressed-row-order.ts`. |
| C3   | #2303        | `0341263e`                | `device.textureCompression`, the feature request, the host refusals before `framesHold`, `Runtime.texture()` refuses.            |
| C4   | #2308        | the merge commit of #2308 | Rule 11.11, surface sections 15 and 69, the coverage rows, `journeys/compressed-texture`, `gate:compressed-rows`, this record.   |

C0 (file moves) has no pull request of its own. Where a file of the baseline needed room, the step moved a responsibility out first (Deviations of step C3, item 7).

The amendment of change 0050 (Deviation D1) is pull request #2246, merged 2026-12-14.

Each commit says `Change: 0186`. The functional verification that ran, with its date and configuration, is in the bodies of #2290, #2298, #2303 and #2308. The summary of what ran on a device:

- `bun scripts/compressed-row-order.ts` (2026-12-15, Chromium 1243 headless shell, SwiftShader, Bun 1.4.4): 8 of 8 cases ran and passed on the head of C4. Known BC1 and ASTC 4x4 blocks, written block by block and in one write, read back through WebGL2 and WebGPU. Not run on a hardware GPU.
- `journeys/compressed-texture` host (2026-12-15, same browser, run against the source of `typeshade/runtime` and not through the packed tarball): the WebGPU and WebGL2 devices of SwiftShader hold `bc`, `etc2` and `astc`, and every family read back as written within 8 in 255 on both tiers. The packed gate `bun run gate:journeys` was not run in the container (Deviations of step C4, item 3).
- The document validation of C4: `bun run docs:refs`, `bun run docs:impact`, `bun run reqs:sync`, `python3 scripts/doorstop-check.py -C -e -F`, `bun run bake:capability-coverage` and the capability coverage test, each with its result in the body of #2308.

The delivered text of the Refusals table is the code's text with the articles of the format name (Deviations of step C3, item 11). Bundle cost: `typeshade/runtime` `bytes` went from 205969 (before C1) to 210819 (after C3), measured by each step against `scripts/bundle-budget.json`. C4 changes no file of `src/` beyond coverage rows, so it changes no number.

### Deviations of step C1 (pull request #2290)

Items 1 to 4: closed by step C3, which writes the host-level texts before the RHI (Deviations of step C3, item 1). Item 5: closed (the usage part was done in C1).

1. The refusal texts start with `createTexture:` and `writeTexture:` (the RHI style), not `texture():` and `write():`.
2. Added refusal: a usage of `render`, `copy-src` or `storage` on a compressed texture. The table has refusals for host options only.
3. Added refusal: a `bytesPerRow` that is not the row of blocks. WebGPU itself would accept a larger value.
4. The dimension refusal says "It takes no dimension.".
5. Commit `c8b624be5` changed `src/runtime/resources.ts`: a texture of a compressed format takes the usages `sampled` and `copy-dst` only. This is the usage part of C3, done in C1 because the RHI check needs it. It adds no host member.

### Deviations of step C2 (pull request #2298)

1. Host texts. The refusals of a missing extension, of a read-back (`readTexture:`), of a pass target (`beginRenderPass:`) and the size, usage, cut-block, data-length and bytesPerRow texts are in the RHI style. Disposition: closed by C3 (Deviations of step C3, item 1).
2. The `pass()` refusal of `src/runtime/gl-draw/record-pass.ts` is not reachable from a host yet: `textureKindOf` still gives `undefined` for a compressed name, so `device.texture()` gives today's WebGL2 text. The test uses a stand-in made with `Object.create(GlTextureImpl.prototype)`. The RHI pass refuses a compressed colour or depth attachment, and that refusal is tested on the fake context. Disposition: closed by C3: `textureKindOf` gives `'float'` for a compressed name, and `device-texture-compression.test.ts` refuses a pass target of a real texture on WebGL2 and on WebGPU.
3. The WebGL2 RHI refuses a read-back of a compressed texture (`readTexture:`). The WebGPU RHI has no such check: the host `read()` refuses (F3). Disposition: closed by C3: the host `read()` and `readFloats()` refuse first with the text of F3 on both tiers.
4. WebGL2 has one layer. No 2D-array upload call exists, and a layered compressed texture gets the generic text "A 3D or layered texture is not supported yet on the WebGL2 tier." Disposition: closed (Scope: layers only where change 0050 has them; the order of refusals is pinned by a test).
5. No CI job runs the device test of row order (`scripts/compressed-row-order.ts`, the software backend, WebGL2 and WebGPU). Disposition: closed by C4. `package.json` has the script `gate:compressed-rows`, and the `compile gate (Tint + WebGL2)` job of `.github/workflows/ci.yml` runs it as a step after `gate:differential`. No job is renamed. It was run in the container with SwiftShader: 8 of 8 cases ran and passed; it was not run on a hardware GPU. The ASTC blocks are void-extent, so they prove the order of blocks and not the rows inside a block.
6. The upload-time measurement (Open item 1) was not made in C2. Disposition: open, carried through C3 item 8 to Open item 1.
7. `bun run gate:compile` in the container reported 312 example failures (shader compilation of `bare uniforms: matrixNxN`, unbuilt kernel pipelines) with the RHI conformance at 0 failures. It was not compared with an unchanged `main` here. Disposition: closed by the CI verdict. #2290, #2298 and #2303 merged with the required check `compile gate (Tint + WebGL2)` green, and no run of C4 on an unchanged `main` was made in the container.
8. Bundle budgets of `typeshade/runtime` were set to the measured numbers (`bytes` +1135, `split.initial` +636, `split.total` +826, against `main` after change 0177 M5) and `EAGER_SLACK_BYTES` 6404 to 6410. All are under the ceilings of `scripts/bundle-ceiling.json`. Disposition: closed.

### Deviations of step C3 (pull request #2303)

1. The host texts. `device.texture()`, `texture.write()`, `Runtime.texture()` and the WebGPU frame `pass()` refuse in the words of the Refusals table, with the articles of the format name ("an astc-8x8-unorm texture"). They run before `framesHold` and before the RHI, so a host never reads an RHI text (`createTexture:`, `writeTexture:`, `readTexture:`, `beginRenderPass:`). The RHI texts stay as the second line of defence for a caller of the RHI. This closes deviations 1 to 4 of C1 and deviations 1 and 3 of C2 for the host. Disposition: closed.
2. `${held}` of the first row. The table gives no form. The agent chose it under OD-14, change 3: the held families in the order `bc`, `etc2`, `astc`, joined as "bc", "bc and astc", "bc, etc2 and astc". Disposition: closed (a test pins each form).
3. A WebGL2 context that holds a part of BC (S3TC only) makes the BC formats of its extensions (OD-15) and reports no `'bc'`. The sentence names what it holds, not "It holds no compressed format.": `It holds part of bc (bc1-rgba-unorm, bc2-rgba-unorm, bc3-rgba-unorm).`, and with a family, `It holds etc2 and part of bc (...).` Chosen under OD-14, change 3; pinned with its valid neighbour. Disposition: closed.
4. `Device.textureCompression` is read from the first runtime of the device (`rhi.caps.hasFeature`), made on the first read or the first `texture()`, not in `createDevice()` (a minimal fake context of the tests has no framebuffer). A host reads the same list at any time before `dispose()`. After `dispose()`, a list that was never read is empty. Disposition: closed.
5. The WebGPU frame `pass()` now refuses a compressed target at the call with the table's `pass():` text. C1 left that to the browser at submit. Added in `src/runtime/runtime/frame.ts`. Disposition: closed.
6. The feature request is in `src/core/host-entry/request-device.ts` (the device that `createDevice()` and `configure()` request, beside `timestamp-query` and `subgroups`) and in `src/runtime/runtime/request-own-device.ts` (the device of `createRuntime()`). `lacks` still runs over the features of the programs only. Disposition: closed.
7. `src/runtime/device.ts` is in the file-size baseline. The chunked plan of `fuse()` moved out first (commit `b99ffa3a6`, `Change: none`), so the baseline falls from 619 to 618 lines after the new member.
8. Upload time (Open item 1) was not measured in C3. The container has a software backend only, and its numbers say nothing of a device (Rule 13.3). Disposition: open (Open item 1). Next action: a measurement on a phone and a desktop GPU by the owner or a later step.
9. A kernel call that takes a compressed `Texture` (`CPU_MEMORY` of `GlTextureImpl`, a CPU-memory copy) is not tested. The proposal does not say what it does, and a compressed texture has no byte layout here. Disposition: open (Open item 8).
10. The test double `fakeDevice()` (`src/runtime/testing/fake-device.ts`) records `queue.writeTexture` calls (`textureWrites`) and gives its textures `mipLevelCount`.

11. The article. The code writes "a" or "an" from the format name, where the Refusals table writes a fixed "a ${format}". Five rows are affected: the size row ("an astc-8x8-unorm texture takes a size in multiples of ..."), the `storage`/`sampleCount`/`dimension` row, the `pass()` row, the `write()` cut-block row and the `Runtime.texture()` row. The first row and the data-length row have no article. C1 review 2 asked for this form. Disposition: closed (the agent chose the words, OD-14 change 3).

12. Reviews of pull request #2303 (2026-12-15): Opus approved after two fixes, Sonnet after small fixes. Fixed: the eager rise came from `request-own-device.ts` importing the call layer (it now imports `COMPRESSION_FEATURES` from `src/rhi/compressed/formats.ts`, and a test holds the call layer's copy equal); the partial-BC sentence (item 3); the `textureCompression` JSDoc (read lazily); the JSDoc line widths. Disposition: closed.

### Deviations of step C4 (pull request #2308)

1. The proposal's Tests ask for a compared decode inside a tolerance for each family on a device that holds it. The journey holds the BC1, ETC2 (`etc2-rgb8unorm`) and ASTC (`astc-4x4-unorm`) families, one format for each, and not all 52 names. The blocks are solid colours: BC1 endpoints, ETC2 individual mode with index 0 and table 0 (the reference adds the modifier +2 and clamps), and ASTC void-extent. The tolerance is 8 in 255 on each channel. Question 5 asks that a family is `typed` when a device test verifies it; the journey verifies a family and not each of its names, and `src/rhi/compressed/formats.test.ts` holds the table of the 52 names. Disposition: open as a gap of the row (Open item 9): the BC4, BC5, BC6H and BC7 decoders and the EAC and ASTC block modes are not compared with a reference decode.
2. The journey harness gains a `skipped` and an `info` key of a tiers host (`journeys/_harness.mjs`, `journeys/README.md`), so that a device that holds no family is a printed skip and not a pass. The proposal names the skip and does not name the harness. Disposition: closed (a change of the harness and no change of a rule).
3. `bun run gate:journeys` was not run in the container: it packs and installs the tarball, and the container holds the shared `node_modules` only. The host of the journey ran against the source of `typeshade/runtime` in the same Chromium, with the program from `compile()` and `packModule()`. Disposition: open until the `user journeys (packed tarball, WebGPU)` check of #2308 is green.
4. The row of group 6 for compressed textures is `typed` on both targets, with the journey as its test, and the gap that remains names issue #637 (the 3D and sliced-3D calls, `texture-compression-unaligned`, ETC1 and PVRTC). The other rows that said "no upload path" (the format rows of the texture descriptor, the colour target, the depth-stencil state and the two enums) lost that sentence. The `GPUFeatureName` row lists `texture-compression-bc`, `-etc2` and `-astc` as no longer a sub-gap. Disposition: closed.
5. Rule 11.11 gains two sentences of the request and one paragraph of the compressed texture, and its Enforced-by line names the files and tests. Rules 11.14 and 11.18 have no new text (The members). Surface section 15 gains one paragraph and one example, and section 69 gains the bullet of the compressed texture. Disposition: closed.
6. The proposal says "an issue is opened with the implementing pull request" (Open item 4). Issue #2309 is that issue. Disposition: closed.
7. The status of this proposal is `implemented`, set by this pull request (`changes/README.md`, lifecycle step 4). Open items 1, 2, 4, 5, 6, 8 and 9 stay open as work that this proposal does not declare. Downstream records of `typeshade.github.io` and `vscode-typeshade` are made by their pin pull requests.
8. The record of change 0050 (W2a) said that the compressed refusal stays open until change 0186 is implemented. The row is closed in that file by this pull request, since the block write exists.

## Open items

1. No upload was measured through `typeshade/runtime`. The path exists since C3, but the container has a software backend only (Deviations of step C3, item 8). The downstream numbers are from a hand-written page, one iPhone, single runs. An Android device and a desktop GPU are not measured. Status: open. Next action: a measurement on a device by the owner.
2. The platform lines S1 to S5 are from knowledge. The size rule of level 0 and the edge rule of a small level are held by the tests of C1 and C2 and by the device runs, which ran on SwiftShader only. The WebGPU and WebGL extension texts were not read again for C4. Status: open, low risk. Next action: a reviewer reads the extension texts.
3. The bundle cost of the table. Closed: each step set the budgets to the measured numbers (Configuration and validation record).
4. Decode to `rgba8unorm` on a device that lacks the family is open work (OD-11). Issue #2309.
5. A compressed texture for a program runtime (`Runtime.texture()`) is open work (OD-11). Status: open. Next action: a proposal that widens this one with a `Runtime` member, decided by the owner (OD-14).
6. Sliced 3D compressed textures and `texture-compression-unaligned` are open work (Scope). Status: open. Next action: a proposal when a host needs them.
7. Deviation D1 against change 0050. Closed: pull request #2246 merged on 2026-12-14.
8. A kernel call that takes a compressed `Texture` is not tested and the proposal does not say what it does (Deviations of step C3, item 9). Status: open. Next action: a decision of what the call does, with a test of each tier.
9. The journey holds one format of each family (Deviations of step C4, item 1). Status: open. Next action: write a reference decode for BC4, BC5, BC6H, BC7, EAC and the other ASTC block sizes, or hold them by a published conformance sample.

## Closed items

1. Row order of compressed uploads on WebGL2. The risk equals that of change 0050. The device test stays (Row order on WebGL2).
2. How a `features` name of `createDevice()` reaches the adapter. `createDevice({ features })` reaches `request.features`, merged at `src/runtime/device/request.ts:9-17`.
3. Whether the runtime compares the texture format with the sampled type. It does not. The WebGPU bind-group layout takes `float` or `unfilterable-float` from the manifest (`src/runtime/program.ts:1215-1234`, `src/core/reflect/module.ts:98-109`). A compressed format is filterable float, so both fit. A mismatch is a WebGPU validation error. On WebGL2, each compressed entry needs the `GlTextureKind` `'float'` (`src/runtime/gl-draw/texture.ts:43`, `:86`) and a `GlFormat` with no type or format. The paths that read `kind` or `layoutOf` are `gl-draw/texture.ts:128` and `resources.ts:173`. `readFloats` refuses before `layoutOf`.
4. The one comment on issue #637. It is not about compression (F11).

## What it owes downstream

- **typeshade.github.io.** The API reference pages of `Device`, `Texture` and `TextureOptions`, and each page that quotes surface §15 or §69. Not searched.
- **vscode-typeshade.** A bullet in the host reference of the skill. Not searched.
- **The virtual texture scratch track (draft pull request #2209).** It can move its lower mip levels to blocks when this change is implemented. That is its own decision and not a part of this proposal.
