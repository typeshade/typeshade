# Stage 1 report: streamed virtual texture over HTTP range requests

Scratch work. It is never merged. Configuration: branch `claude/scratch-virtual-texture`,
Poly Haven `sand_01` diffuse 8192 x 8192 (`SOURCES.md`), headless Chromium with WebGPU on
SwiftShader (software Vulkan). **The performance numbers are SwiftShader numbers on a shared CPU.
They are not GPU numbers.** Frame time and fps say nothing about a desktop GPU.

## What was built

| Part | File |
| --- | --- |
| Archive format | `FORMAT.md`, builder `build-archive.mjs` |
| Archive (8K, WebP q85, 5461 tiles, 7 levels, 18.4 MB) | `assets/sand-8k.tsvt` |
| Shaders (TypeShade) | `shaders/terrain.shade.ts` (`vs`, `fsFeedback`, `fsColor`), `shaders/dedup.shade.ts` (`dedup`) |
| Shader build (`compile()` to WGSL) | `build-shaders.ts` |
| Runtime | `runtime/main.ts`, `archive.ts`, `scheduler.ts`, `cache.ts`, `camera.ts` |
| Server with Range, CORS, latency and bandwidth cap | `serve.mjs` |
| Measurement | `measure.cjs`, `run-all.sh`, `run-paths.sh`, `report-tables.mjs` |

The 8K archive is 18.4 MB, under the 25 MB limit, so it is committed. The 8K source is not.

### Method of the runtime

1. A feedback pass draws the ground plane at 1/8 resolution into `rgba16uint` and writes
   `(tile x, tile y, mip, 1)` per pixel (`fsFeedback`). The mip comes from the same anisotropic
   footprint formula as the colour pass.
2. A compute pass (`dedup`) reads that texture. It counts each tile with `atomicAdd` into a
   per-tile `array<atomic<u32>>` and appends the first sighting to a list of at most 1024 keys.
3. The list is copied into a ring of 3 staging buffers. `mapAsync` runs only on a free buffer.
   A frame with no free buffer skips the feedback passes. Nothing waits for the GPU.
4. On the CPU every listed tile and all its ancestors are marked as used (LRU), and the missing
   ones go to the scheduler. Coarse mips go first. Tiles of one level that are contiguous in the
   file merge into one `Range` request (up to 512 KiB). Six requests run at once.
5. A decoded tile (`createImageBitmap`) is copied into a slot of a 2048 x 2048 `rgba8unorm-srgb`
   array texture (15 x 15 slots of 136 px per layer; 2 layers = 450 slots in the main runs). LRU
   evicts a slot that was not used this frame. The mip tail (levels with at most 16 tiles, 21
   tiles) is fetched at start with one range request and is pinned.
6. The page table is a `rgba8uint` texture with one mip per level. Texel = `(slot x, slot y, layer,
   resident)`. `fsColor` walks to the nearest resident coarser mip with `textureLoad`, blends two
   levels, and samples with `textureSampleGrad` using the virtual-UV derivatives scaled to the
   atlas. The sampler has `maxAnisotropy` 8. The 4 px border keeps filtering inside the tile.
7. Scene: an 8 m square ground plane (1024 texels per metre at mip 0), 640 x 360, a camera path of
   30 s from 0.3 m above the ground to 7 m.

Not as the task asked: the colour pass renders into an offscreen texture and is read back as a
PNG, because presenting to a canvas destroys the WebGPU device in this container (see findings).

## Results

**Correction (stage 1b, `REPORT-1b.md` step 1):** the 100 ms rows below measured Chromium's HTTP cache lock
(same-URL range requests are serialized until headers arrive), not the network. The rerun with
`cache: 'no-store'` is in `REPORT-1b.md`.

Path runs: 30 s each, camera driven by wall-clock time. `Hit rate` is the share of the tiles
listed by the feedback pass (without ancestors) that were resident when the list was read.
`Fallback frames` counts rendered frames in which some tile of the newest feedback list was not
resident, so that frame showed a coarser mip. The feedback list is 1 to 3 frames old. `Latency`
is the time from the first feedback list that held a missing tile to the upload of that tile.

| Run | Frames | fps | Fallback frames | Hit rate | Requests | req/s | MB | KB/s | Tiles | Evictions | Mean fetch ms | Latency p50 / p95 / max ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| path, throttle 0 ms | 734 | 24.5 | 108 (14.7 %) | 96.5 % | 450 | 15.0 | 2.15 | 72 | 549 | 99 | 29 | 94 / 475 / 656 |
| path, 100 ms + 5 MB/s | 725 | 24.2 | 207 (28.6 %) | 78.1 % | 129 | 4.3 | 1.20 | 40 | 248 | 0 | 581 | 1026 / 2895 / 8394 |
| path, 100 ms + 5 MB/s, 1 atlas layer (225 slots) | 664 | 22.1 | 229 (34.5 %) | 76.2 % | 139 | 4.6 | 1.24 | 41 | 257 | 32 | 569 | 1052 / 2923 / 8321 |
| path, 100 ms + 5 MB/s, merge gap 4 KiB | 656 | 21.8 | 201 (30.6 %) | 78.8 % | 128 | 4.3 | 1.32 | 44 | 270 | 0 | 577 | 988 / 2569 / 8459 |

| Still | Frames to settle | Requests | KB | Tiles | Latency p50 / max ms |
| --- | --- | --- | --- | --- | --- |
| close | 20 | 28 | 538 | 118 | 419 / 752 |
| mid | 18 | 15 | 457 | 83 | 212 / 362 |
| far | 15 | 2 | 165 | 21 | 0 / 0 |
| mid, page-table colours | 17 | 15 | 457 | 83 | 200 / 267 |

Reading the numbers:

- Throttle 0 ms: 14.7 % of the frames showed a fallback mip. Tiles were resident 94 ms (median)
  after the first need. The cache of 450 slots evicted 99 tiles, so LRU ran.
- Throttle 100 ms + 5 MB/s: 28.6 % of the frames showed a fallback mip, and the median latency was
  about 1 s. **This is more than the 100 ms added by the server.** The mean `fetch` time seen by the
  page was 581 ms (29 ms at 0 ms). Measured alone with Node, six parallel range requests to the
  same server finished in 155 ms. The cause of the other ~450 ms is **not found**. The suspects
  are timer delay of the server and the browser while SwiftShader uses the CPU, and my pacing code.
  Treat the 100 ms rows as "slow network, size unknown", not as "100 ms".
- Bytes: 1.2 to 2.2 MB over 30 s for the whole path. The path needs about 250 to 550 tiles.
- Merging: with gap 0 there were 129 requests for 248 tiles. A gap of 4 KiB gave 128 requests for
  270 tiles and 48 KB of waste: no gain. Hilbert order made most ranges contiguous already, and the
  run is limited by round trips, not by request count.
- One atlas layer (225 slots) raised the fallback frames from 28.6 % to 34.5 % and caused 32
  evictions.
- The `far` still needs only the 21 pinned tiles plus 2 requests.

## Stills

| Pose | File |
| --- | --- |
| Close-up (0.22 m) | `stills/close.png` |
| Mid (1.4 m) | `stills/mid.png` |
| Far (6.5 m) | `stills/far.png` |
| Mid, page-table colours (hue = resident mip; magenta tint = a coarser mip stands in) | `stills/mid-pagetable.png` |

A still is taken when no tile is missing for 10 frames in a row.

## Compiler findings

Both halves = `compile()` and the language service (`src/testing/both-halves.ts`).
`findings.ts` runs the repros below.

1. **Both shader files compile with no error, and the editor shows no diagnostic for them.**
   Used and accepted by both halves: `textureSampleGrad` on `texture_2d_array<f32>`,
   `textureLoad` on `texture_2d<u32>` with a mip level, `array<atomic<u32>>` plus
   `atomicAdd`, a struct with `atomic<u32>` and `array<u32, 1024>`, a `vec4u` fragment output,
   a loop with `break`, `f32(boolean)`, and `1 << u32(x)`. No workaround was needed in any shader.
2. **An integer suffix is refused with TypeScript's own words** (`1u`). Repro:
   `export function f(x: u32): u32 { return x + 1u; }`.
   `compile()` gives `TS8030: An identifier or keyword cannot immediately follow a numeric literal.`
   The editor gives two diagnostics: `typescript 1351` (same text) and `typescript 2304: Cannot
   find name 'u'.` The halves disagree in count, and neither says what to write (a bare `1`, by
   OD-7). I wrote `1u` first because WGSL does. The fix needs no proposal if it follows OD-7 and
   Rule 12.5, but that is the maintainer's call. This is a message gap, not a language gap.
3. **Two `@fragment` entries in one file give a `compile()` warning** `TS8015` ("the fragment stage has
   2 entries ... name the one to emit with emitGlslStages's fragmentEntry option"). WGSL is fine.
   The editor shows nothing. Not an error. It is noise for a file that never targets GLSL (the
   compute file cannot target GLSL at all, and says nothing).
4. The optimizer renamed values (`_cse0`, `_licm0`, `_flow2_shared`) and moved
   `g.atlas.w` out of a loop. The emitted WGSL ran under Tint/Dawn with no validation error.
5. **Not a compiler finding, but it cost time:** presenting a WebGPU canvas destroys the device in
   this container's headless Chromium (`Device was destroyed`, even for a clear-only pass). Offscreen
   rendering and `copyTextureToBuffer` work.

Not exercised: TypeShade's own host runtime (`typeshade/runtime`, `@compute` host calls). The host
is hand-written WebGPU around the WGSL that `compile()` emits. So pipeline creation, bind groups
and dispatch from TypeShade were not tested. The WebGL2 tier was not tried (storage buffers and
atomics would use the Rule 11.8 fallback; not measured).

## Related designs (the owner's remarks, 2026-12-10)

- Unreal Engine's streaming virtual texture is the same structure: feedback buffer, page table,
  physical cache, mip tail. The difference here is the source: a network with latency and
  bandwidth, not an SSD. That moves the cost from read throughput to round trips, so range merging
  and coarse-first order matter more, and a tile must be useful for longer once fetched.
- Cesium 3D Tiles does the same for geometry and textures with a screen-space-error test per tile
  in a hierarchy. A virtual texture is the special case where the "tile tree" is a quadtree of one
  image. Per mesh this is the same pattern, as the owner said. The pieces that would carry over
  to meshes are the request scheduler and the cache; the feedback pass would have to become a
  traversal with a screen-space-error test.

## Optimization candidates to discuss

1. Fetch a tile's children by predicted camera motion, not only by feedback (prefetch).
2. Feedback every other frame, or only the tiles that changed; the readback was not the limit here.
3. Put several tiles of one level in one file range by tile size 256 and sub-tiles, to cut round
   trips (the real limit with latency).
4. HTTP/2 or HTTP/3 multiplexing instead of 6 connections; measure on a real server.
5. A GPU codec (KTX2 / Basis, BC7) instead of WebP: no CPU decode and no `copyExternalImageToTexture`
   (stage 3). Smaller upload cost, larger files.
6. Blend a new tile in over a few frames so a swap from a coarse mip does not pop.
7. Drop stale requests when the camera has moved (the scheduler rebuilds its list each readback but
   cannot cancel a request in flight; `AbortController` could).
8. Evict by distance and mip, not only by last use.

## What is not done

- No desktop GPU run (planned for a later stage). No real network. No HTTP/2.
- The 100 ms rows are unexplained (see above); `fps` is SwiftShader's.
- No KTX2/Basis, no normal or roughness maps, no rocks (cluster LoD), no trees (impostors).
- A tile border wraps at the image edge, so the plane must not repeat the texture. The scene uses
  one copy of the 8K image.
- Mips are box filters on sRGB values, not linear values.
- Fallback frames are computed from the CPU's view of the feedback list, not counted per pixel on
  the GPU.
- Stills and numbers come from one run each; no repeat was made, so no variance is given.
