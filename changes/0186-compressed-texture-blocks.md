---
id: '0186'
title: A host makes a `Texture` of a BC, ETC2 or ASTC format and writes its blocks, on each device that holds the format
status: draft
rules:
  - '11.11'
  - '11.14'
  - '11.18'
surface:
  - 15
  - 69
exports:
  - Device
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

| Field                         | Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and status           | Change proposal `0186`, `status: draft`. The front matter is the identity and lifecycle authority. At the baseline, the highest number on `main` is `0183`, and open pull request #2239 holds `0184`.                                                                                                                                                                                                                                                                                                                      |
| Date and attribution          | Written 2026-12-12 (Asia/Seoul) by a Claude Code session at the owner's request. The need comes from the texture streaming experiments of the owner (the virtual texture track of draft pull request #2209, and a phone benchmark page that is not in this repository). This row is attribution, not approval.                                                                                                                                                                                                             |
| Applicability / Effectivity   | `src/runtime/resources.ts`, `src/runtime/gl-draw/texture.ts`, `src/runtime/device/` (the device's report and its request), `src/runtime/runtime/request-own-device.ts`, `src/rhi/rhi.ts`, `src/rhi/webgpu.ts`, `src/rhi/webgl2.ts`, `src/rhi/webgl2/format.ts`, `src/rhi/webgl2/state.ts`, `src/rhi/cpu/`, surface §15 and §69, Rule 11.11, the coverage rows of group 6 that name compressed formats (#637). Targets: the WebGPU and WebGL2 tiers of `Device`. The CPU tier is Question 2. No release is assigned (OD-6). |
| Review baseline               | `origin/main` at `35bd524fb316edd20748a11ec64401f2e2ba02a3`. Every "Fact" was read at that commit on 2026-12-12.                                                                                                                                                                                                                                                                                                                                                                                                           |
| Review and revision authority | Pull request #2243 (a draft), branch `claude/proposal-0186-compressed-texture-blocks`. Git records revisions. PR review and merge records establish decisions. This document does not name the hash of the commit that will contain it. No independent review has run.                                                                                                                                                                                                                                                     |

Labels. **Fact** is read in the tree at the baseline. **Measured** is a result of the owner's downstream experiments, with its configuration. Nothing was run for this draft. **Specification** is the WebGPU or WebGL text as issue #637 records it, or as the drafter knows it. It was not re-read. **Inference** is the drafter's reading. **Proposal** is not implemented. **Decision** is the owner's answer.

## What changes

The runtime makes no compressed texture today and uploads none. A host that wants one makes it with its own WebGPU or WebGL2 calls and binds it as it is (Rule 11.17).

After this change, the runtime does three things.

1. `device.textureCompression` lists the families that the device holds: `'bc'`, `'etc2'`, `'astc'`. A host reads it before it chooses which file to fetch.
2. `device.texture()` takes a compressed format of a family that the device holds. The texture is sampled. It is not a target.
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

- **The format.** A name of WebGPU's BC, ETC2, EAC or ASTC formats, with its `-srgb` form. Issue #637 counts 52 names.
- **The size.** The width and the height of level 0 are multiples of the format's block (Specification).
- **What the texture is.** Sampled and written. `storage`, `sampleCount` above 1 and `dimension: '3d'` are refused. A pass refuses it as a target.
- **Levels.** `mipLevelCount` is change 0177's. The host writes each level. `generateMipmaps()` refuses a compressed format, as change 0177 already says.
- **A write.** `origin` is a multiple of the block. `size` is a multiple of the block, or it reaches the edge of the level. `data` holds whole blocks, row by row: `ceil(width / blockWidth) × ceil(height / blockHeight) × blockBytes` bytes.
- **A read.** `read()` and `readFloats()` keep their refusal of a compressed format.

The shader does not change. A compressed texture binds where the module declares a filterable float texture.

## Facts at the baseline

Each line is a Fact that was read at commit `35bd524` on 2026-12-12, unless its label says something else. No program was run for this draft.

**The runtime (Fact)**

- **F1.** The runtime makes no compressed texture. The coverage table gives the compressed texture row the status `raw` on both targets: a texture that the host makes is bound as is. The same row says "gap inside: group 6 (#637): no upload path" (`docs/capability-coverage.md:935`).
- **F2.** Each texture of the runtime gets the usages `render` and `sampled`. A texture of 1 sample also gets `copy-src` and `copy-dst`. `storage` is added on request (`src/runtime/resources.ts:229-231`). No option removes `render`.
- **F3.** `layoutOf(format)` gives `undefined` for a compressed format (`src/runtime/resources.ts:158`). `read()` and `readFloats()` then refuse: "cannot copy a ${format} texture back; it copies every uncompressed colour format and depth32float." (`src/runtime/resources.ts:299`).
- **F4.** On the WebGL2 tier, `texture()` refuses a format that it does not know: "texture(): ${format} is not supported yet on WebGL2 (Rule 11.11)." (`src/runtime/gl-draw/texture.ts:45`). The format table of the WebGL2 RHI has no compressed format (`src/rhi/webgl2/format.ts`, `specOf`).
- **F5.** The WebGL2 RHI asks for five extensions: `EXT_color_buffer_float`, `EXT_color_buffer_half_float`, `OES_texture_float_linear`, `EXT_polygon_offset_clamp` and `WEBGL_provoking_vertex` (`src/rhi/webgl2/state.ts:19-32`). It asks for no compression extension.
- **F6.** Change 0050 (accepted, not in the baked surface at this baseline) gives `Texture.write(data, { layer, mipLevel, origin, size })`. Its scope table has the row "A compressed block: Out. No `layoutOf` layout (F6)." (`changes/0050-texture-write.md:187`). Its refusal table has the text "write() cannot write a ${format} texture. It writes the uncompressed colour formats." for `depth32float` and for a compressed format (`changes/0050-texture-write.md:213`).
- **F7.** Change 0177 (accepted, not in the baked surface at this baseline) gives `mipLevelCount`. Its `generateMipmaps()` refuses a compressed format by name, because the blit pass cannot draw into it (`changes/0177`, line 315).
- **F8.** A device that the runtime asks for gets only the features that the programs need (`src/runtime/runtime/request-own-device.ts:22-34`). A tier is skipped if its adapter lacks one of them. No program needs a compression feature, because the shader does not name the storage format of a sampled texture.
- **F9.** `createDevice({ features })` is a requirement: a device that lacks a named feature is refused (`src/runtime/device/request.ts:33-60`). The WebGL2 tier refuses each feature name: "a WebGL2 context has no features to request" (`src/runtime/device/host-gl.ts:64-66`). No option says "ask for this feature if the adapter has it".
- **F10.** `DeviceInfo.webgpu` has the feature names of the device. `DeviceInfo.webgl` has the vendor and renderer strings and no extension list (`src/__api__/surface.md`). A host on the WebGL2 tier cannot learn from the runtime which compressed formats the context holds.
- **F11.** Issue #637 (open, 2026-10-13) holds the compressed upload in its texture group. It says that the upload needs a proposal, because change 0050 excludes compressed blocks. No file in `changes/` 0001 to 0183 is that proposal. A search of pull request titles found none. The one comment on the issue was not read.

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

| Alternative                                              | Why not                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep the raw route                                       | The four costs above stay with each host.                                                                                                                                                                                                                                    |
| Put a transcoder (Basis Universal) in the runtime        | A transcoder is hundreds of kilobytes of WebAssembly. The bundle has 577 bytes of room in `split.initial` (read by change 0050 on 2026-12-09), and no pull request edits the ceiling (OD-18). A host that wants one loads it as a library and gives its output to `write()`. |
| Decode blocks to RGBA8 on a device that lacks the family | Question 2. It hides the memory cost that the host wanted to remove.                                                                                                                                                                                                         |
| Write from an image source (`ImageBitmap`)               | This is the path that M1 measures as slow. Change 0050 leaves it open as its Question 2, and it does not remove the need for blocks.                                                                                                                                         |

**What the evidence does not show.** M1 to M4 are single runs on one phone with one texture, on a page that is not in this repository. No Android device and no desktop GPU was measured for upload time. The numbers show the direction and not a size that a decision can rest on. Rule 13.3 asks for a measurement on a device before a design is kept, and that measurement is owed before approval (Open items).

## Owner's decisions

- **OD-11.** A tier is not dropped. A device that does not hold a family refuses by name with the words "not supported yet", or emulates (Question 2).
- **OD-15.** WebGL2 gets the same surface through its extensions. Where an extension is absent, the divergence is a `target` row.
- **OD-9 and OD-13.** One code has one meaning on each tier: `texture.write(blocks)` either writes the same texels or refuses.
- **OD-14.** `textureCompression` is a new name. The name stays with the owner (Question 1).
- **OD-3.** The language does not change. The host states one fact: the format name.
- **OD-18.** No pull request of this change edits `scripts/bundle-ceiling.json`. The format table costs bytes, and the size is not measured yet.

## Why the compiler cannot do it

The blocks arrive at run time, from the network. The family that a device holds is not known at compile time. The shader does not change: a compressed texture is sampled through `Texture2D<f32>` like each other filterable float texture, and the manifest already says all that the compiler knows about the binding. The whole change is on the host side of `typeshade/runtime`.

## The behaviour on each tier (Proposal)

| Tier   | Make                                                                   | Write                                                                                                                    | What the device reports                                                                            |
| ------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| WebGPU | `createTexture` with the usages `TEXTURE_BINDING` and `COPY_DST` only. | `queue.writeTexture({ texture, mipLevel, origin }, data, { bytesPerRow: cols × blockBytes, rowsPerImage: rows }, size)`. | Each family whose feature the device has.                                                          |
| WebGL2 | `texStorage2D` with the compressed internal format of the extension.   | `compressedTexSubImage2D` for the region.                                                                                | `etc2` and `astc` from one extension each. `bc` only when all four BC extensions are present (S2). |
| CPU    | Question 2.                                                            | Question 2.                                                                                                              | Nothing, if Question 2 is Option A.                                                                |

- **The device that the runtime asks for.** It asks for each compression feature that the adapter has (Question 3). A device that the host passes in reports the features that it has.
- **Usage.** A compressed texture does not get `render`, `copy-src` or `storage` (F2, S3). It is sampled and written, and nothing else.
- **Row order on WebGL2 (not verified).** A block cannot be flipped without a new encode, so the runtime cannot correct the order of rows after the upload. The implementing pull request must measure that the same bytes give the same texels at the same UV on both GPU tiers (Rule 13.3). If they do not, WebGL2 needs a `target` row or a correction in the sampler path, and this proposal returns to the owner.
- **A context that holds a part of BC.** A WebGL2 context can hold S3TC without BPTC. This draft reports `bc` only when BC1 to BC7 are all held, so that the word means the same on both GPU tiers (OD-13). The cost: such a context holds BC1 to BC3, and the runtime refuses them. This is an Inference about rare devices and was not measured.

## Refusals (Proposal)

Each refusal is a `TypeError`, in the order of this table. The checks of change 0050 for `layer`, `mipLevel`, `origin` and `size` stay as they are and come first where they apply.

| Case                                                                      | Text                                                                                                                                                                     |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `texture()`: the device does not hold the family                          | `texture(): ${format} is not supported yet on this device (Rule 11.11). It holds ${held}.` When the list is empty, the last sentence is `It holds no compressed format.` |
| `texture()`: the size of level 0 is not a multiple of the block           | `texture(): a ${format} texture takes a size in multiples of ${bw} × ${bh}. Got ${w} × ${h}.`                                                                            |
| `texture()`: `storage: true`, `sampleCount` above 1, or `dimension: '3d'` | `texture(): a ${format} texture is sampled only. It takes no ${key}.`                                                                                                    |
| A pass names the texture as a colour or depth target                      | `pass(): a ${format} texture is not a target. It is sampled only.`                                                                                                       |
| `write()`: `origin` or `size` cuts a block                                | `write(): a ${format} texture is written in blocks of ${bw} × ${bh}. The region ${x}, ${y}, ${w} × ${h} cuts a block.`                                                   |
| `write()`: the data has a different length                                | `write(): the region takes ${bytes} bytes: ${rows} rows of ${cols} blocks of ${blockBytes} bytes. Got ${n}.`                                                             |
| `read()`, `readFloats()`                                                  | The text of F3 stays.                                                                                                                                                    |
| `generateMipmaps()`                                                       | The refusal of change 0177 stays (F7). The host writes each level.                                                                                                       |

A region whose right or lower edge is the edge of the level is not a cut, also when the level size is not a multiple of the block (a level of 2 × 2 texels in a 4 × 4 format is one block).

## Scope

| Item                                                    | In or out                                                               |
| ------------------------------------------------------- | ----------------------------------------------------------------------- |
| 2D textures, and layers where change 0050 has them      | In.                                                                     |
| The three families with their sRGB forms                | In. Question 5 sets the order.                                          |
| Mip levels                                              | In, through `mipLevelCount` of change 0177. The host writes each level. |
| 3D and sliced-3D compressed textures, cube textures     | Out.                                                                    |
| ASTC HDR                                                | Out. It is a different feature on WebGPU.                               |
| Transcoding (Basis Universal), a KTX2 reader            | Out. A library outside the runtime (see Why).                           |
| A write from an image source                            | Out. It is Question 2 of change 0050.                                   |
| Read-back and mip generation                            | Out. F3 and F7 stay.                                                    |
| A compressed format as a storage texture or as a target | Out. The platform has none (S3).                                        |

## Questions for the owner

**Question 1. How does a host learn what the device holds?**

- **Option A (recommended).** `device.textureCompression`, a list of family names: `'bc'`, `'etc2'`, `'astc'`. It is known when `createDevice()` resolves. A host selects its file set with one line, before the first fetch.
- **Option B.** `device.holds(format)`, a predicate for one format name. It is exact for a context that holds a part of a family, but a host that selects a file set asks one question for each family in any case.
- **Option C.** No new member. `device.info.webgpu.features` already has the names, and `DeviceInfo.webgl` gains an extension list. The host then maps two vocabularies to one, which is the work that Option A removes.

The name is new, so it stays with the owner (OD-14).

**Question 2. What does a device do when it does not hold the family? The CPU tier is such a device.**

- **Option A (recommended).** It refuses by name with "not supported yet". The host reads `device.textureCompression` and fetches a format that the device holds, or an uncompressed one. The CPU tier reports an empty list. This keeps OD-11: no tier is dropped, and the refusal says what the tier holds.
- **Option B.** The runtime decodes the blocks to `rgba8unorm` at `write()`. One code then runs on each device. The cost: a decoder for each family in the bundle (size not measured; BC7 and ASTC decoders are not small), 16 times the memory of ASTC 8x8 without a word to the host, and a result that can differ from the GPU by a rounding step (the downstream notes say that BC4 decoders round differently).
- **Option C.** Option A on the GPU tiers, and Option B on the CPU tier only, so that the CPU tier stays the reference for tests. The decoders can then stay out of the browser bundle if the CPU tier is split from it. That split was not read.

**Question 3. How does the device that the runtime asks for get the features?**

- **Option A (recommended).** The runtime always asks for each compression feature that the adapter has. A feature that is on costs nothing until a texture uses it (Specification, from knowledge). The text of Rule 11.11 on what the runtime requests changes by one sentence.
- **Option B.** A new option, for example `createDevice({ wants: ['texture-compression-astc'] })`: features that are asked for if present. It is more general, and it is one more name and one more thing for a host to forget.
- **Option C.** Only `features`, as today (F9). A host that names ASTC then gets no device on a desktop. This does not meet the need.

**Question 4. Change 0050 says that `write()` "cannot write" a compressed format (F6). What becomes of that text?**

- **Option A (recommended).** This proposal amends the row of 0050: `write()` takes blocks for a compressed format, and the "cannot" text stays for `depth32float` only. One member writes each texture.
- **Option B.** A new member, `texture.writeBlocks(data, options)`. The text of 0050 stays. The host then selects the member from the format, and that is a second name for one act (OD-13).

Change 0050 is accepted and not implemented at this baseline. If its implementation lands first, Option A changes a refusal that tests already hold.

**Question 5. Which families get the status `typed` first?**

- **Option A (recommended).** The format table has all 52 names from the start. The coverage row of a family becomes `typed` only when a test on a device that holds the family verifies it (Rule 11.18). Until then the row says `gap` and names its issue.
- **Option B.** BC only at first, because the CI device is most likely a desktop GPU. The downstream need is on phones (M1), so this order serves the need last.

Which families the CI devices hold was not read.

## Interactions

- **Change 0050 (host texture write).** This proposal needs its two milestones (W1: RHI, W2: host members). The block write is a new case of the same member, not a new path.
- **Change 0177 (mips).** A compressed texture with levels needs `mipLevelCount`. `generateMipmaps()` keeps its refusal.
- **Issue #637.** This proposal closes the compressed upload of its texture group and no other item of the group.
- **Issue #645.** No test stubs the adapter features today. The device report of this proposal needs such a stub, and that is a part of #645.
- **Proposal `0185` (indirect draw, a draft in pull request #2242).** No interaction.

## What it touches

### Draft impact estimate

| Area                                                    | Change                                                                                                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/runtime/resources.ts`                              | A format table (block width, block height, block bytes, family). `#make` without `render` for a compressed format. `write()` with the block case. |
| `src/rhi/rhi.ts`, `src/rhi/webgpu.ts`                   | A texture with the usages sampled and copy-dst only. A block write.                                                                               |
| `src/rhi/webgl2/format.ts`, `src/rhi/webgl2/state.ts`   | The six extensions and their internal formats. `compressedTexSubImage2D`.                                                                         |
| `src/runtime/gl-draw/texture.ts`                        | The refusal of F4 gives way to the new texts for a compressed format.                                                                             |
| `src/runtime/runtime/request-own-device.ts`             | The compression features of the adapter (Question 3).                                                                                             |
| `src/runtime/device/`                                   | `textureCompression` on the three devices.                                                                                                        |
| `src/rhi/cpu/`                                          | A refusal, or decoders (Question 2).                                                                                                              |
| `docs/use-typeshade-surface.md` §15 and §69, Rule 11.11 | Text.                                                                                                                                             |
| `docs/capability-coverage.md`                           | The compressed texture row, the two cells of the `GPUDevice.features` row, the `GPUFeatureName` row.                                              |
| `src/__api__/surface.md`                                | `Device.textureCompression`.                                                                                                                      |

Bundle size: not measured. The table of 52 names is the largest part. The room in `split.initial` was 577 bytes on 2026-12-09 (change 0050), so the table probably needs a lazy part or a compact encoding. That is an Inference.

### Plan (Proposal)

- **C1.** The format table and the WebGPU RHI: make and block write.
- **C2.** The WebGL2 RHI: extensions, internal formats, block write, and the row order measurement.
- **C3.** Host members: the device report, the feature request, the refusals.
- **C4.** Texts: Rule 11.11, surface §15 and §69, the coverage rows, one journey.

### Tests (Proposal)

- For each family on a device that holds it: write known blocks, sample the texture into an `rgba8unorm` target, read the target, and compare with a reference decode inside a tolerance for the format.
- On the recording device and on the fake WebGL2 context: the exact calls and their arguments (`bytesPerRow`, internal format, region).
- Each refusal with its valid neighbour (Rule 13.3): a size of one block less, a region one texel off a block edge, a data length one byte off.
- The device report on a fake adapter and on a fake context with each set of extensions, also the set with a part of BC.

### Independent review record

No independent review has run.

### Approval and plan record

This record does not yet apply. Acceptance will require the owner's answers to Questions 1 to 5, an independent review by a reviewer who did not write this text, and a proposal-only pull request.

### Configuration and validation record

This record does not yet apply. Nothing is implemented and nothing was run.

## Open items

1. The row order of compressed uploads on WebGL2 against WebGPU: not verified.
2. No upload was measured through `typeshade/runtime`, because the path does not exist. The downstream numbers are from a hand-written page, one iPhone, single runs. An Android device and a desktop GPU are not measured.
3. The platform lines S1 to S5 are from knowledge. The implementing author reads the WebGPU and WebGL extension texts again, above all the size rule of level 0 and the rule for a region at the edge of a small level.
4. How a `features` name of `createDevice()` reaches the adapter was not read to its end.
5. Whether the binding check of the runtime compares the texture format with the sampled type of the shader was not read. A compressed format must pass as filterable float.
6. The bundle cost of the format table and, for Question 2 Option B or C, of the decoders.
7. The one comment on issue #637 was not read.

## What it owes downstream

- **typeshade.github.io.** The API reference pages of `Device`, `Texture` and `TextureOptions`, and each page that quotes surface §15 or §69. Not searched.
- **vscode-typeshade.** A bullet in the host reference of the skill. Not searched.
- **The virtual texture scratch track (draft pull request #2209).** It can move its lower mip levels to blocks when this change is implemented. That is its own decision and not a part of this proposal.
