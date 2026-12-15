# Stage 2a report: one scanned surface as a hierarchy of LoD tiles (SwiftShader)

Scratch work. It is never merged. Runs of 2026-12-10 and 2026-12-11 in the agent container, on
SwiftShader. No desktop GPU and no real network were used.

Labels: **Fact** is measured or read from a file. **Inference** is a conclusion that the facts
suggest. **Not run** is stated in its own section.

## Summary

1. **Fact.** A 679,936-triangle scan became a hierarchy of 707 tiles (566 leaves, 7 levels) in 5.44 MB
   (21 chunk URLs of 256 KiB). The source `.bin` is 19.3 MB.
2. **Fact.** The first frame needs one round trip and 65,536 to 262,144 bytes. It appeared 112 to 283 ms
   after the page script started, against 954 and 974 ms and 5.44 MB for a client that downloads the
   whole asset first (two seeds each).
3. **Fact.** With prefetch, 0.1 to 0.4 % of the frames of a 30 s camera path were fallback frames, and the
   longest fallback was 17 to 100 ms. Without prefetch, 9.8 and 10.1 % and 500 and 517 ms.
4. **Fact.** Locking the border of each merged group gives 0 crack pixels in 12 stills at 1, 2 and 4 px.
   The same build without the lock gives 192 to 467 crack pixels, in every pose. Mixed-level cuts of the
   locked build have exactly the 1,228 open edges of the source mesh.
5. **Fact.** At 2 px a frame draws 7.3 to 7.4 % of the full triangle count on average (50 thousand of
   680 thousand), at 1 px 11.6 to 11.7 %, at 4 px 5.1 to 5.3 %.
6. **Fact, and a cost.** The path sweeps the whole 60 m patch, so the client made 17 to 21 requests for the
   21 chunks (4.39 to 5.44 MB), and 2.8 to 3.1 MB of that was never drawn (tiles that share a chunk with
   a needed tile). With 256 KiB chunks streaming saved bytes to the first frame, not bytes of the whole
   run. 64 KiB chunks fetched 3.67 MB.

## Configuration

| Item | Value |
| --- | --- |
| Measured commit | `0ea08ba` for the 18 runs and both stills runs of this report (the code of `scratch/vt/geo/`); the builds of `out/data*` were made at the same tree |
| Machine | Agent container, 4 vCPU, Intel Xeon 2.1 GHz, no GPU |
| Browser | Google Chrome for Testing 158.0.8127.88 (`chrome-headless-shell`), Playwright 1.63.0, WebGPU through SwiftShader, 640 x 360 |
| Tools | Node 22.23.5, Bun 1.4.4, meshoptimizer 0.22.0 (MIT) for simplify, reorder, vertex and index encode and decode |
| Asset | Poly Haven Coast Rocks 01, CC0 (`SOURCES.md`). 348,785 vertices and 679,936 triangles; 340,583 vertices after welding. A coastal ground patch with rocks, 60 x 3.3 x 40 m, not a single boulder. The Poly Haven API lists 1,274,876 polygons for it; the file has 679,936 triangles (I read the file). In the rocks category every model above 500k listed triangles is a coastal surface patch, and the single boulders have at most 204k |
| Hierarchy | Octree over the triangle centroids, leaf at most 4,096 triangles, depth at most 6. A parent is the merge of its children, simplified to `min(4096, 0.5 x merged)` triangles with `LockBorder`. Error of a parent = simplify error + largest child error (absolute, in metres) |
| Tile content | 8 bytes per vertex: `u16 x 3` on one lattice for the whole mesh (step 0.91, 0.05, 0.65 mm) and an octahedral normal in 2 bytes; `u16` indices; `encodeVertexBuffer` and `encodeIndexBuffer`. No texture, no UV |
| Address | `(level, Morton3)`. Availability bits in subtrees of depth 3 (16 bytes each, 288 subtrees), then a table of 32 bytes per tile (offset, length, error, counts, `u16` bounds) in the first block |
| Layout | Tiles do not cross a chunk boundary. The first block holds the header, the subtree bitfields, the table and the coarse tiles (levels 0 to 3 that fit). The other tiles follow in the depth-first Morton order of their level-2 ancestor |
| Client | Own cache, `fetch(..., { cache: 'no-store' })`, 6 requests at once, `AbortController` on a chunk that no tile wants. Decode on the main thread, at most 6 tile uploads a frame, 256 tile slots, LRU eviction of leaf-most tiles |
| Selection | Screen-space error `error x height / (2 x distance x tan(fovY / 2))` with the distance to the tile's box. A tile is replaced by its children only when every child inside the frustum is resident. Otherwise it is drawn and the missing children are wanted |
| Prefetch | The same selection at the pose extrapolated 600 ms ahead (the P99 of 1c). Its missing tiles are queued after the tiles of the current pose |
| Shader | `geo/shaders/rock.shade.ts`, compiled by `compile()` to WGSL. Vertex pulling from two storage buffers; `instance_index` carries the level for a tint |
| Server | `serve.mjs`, log-normal latency median 80 ms sigma 0.6 (seeds 1 and 2), 12.5 MB/s shared, HTTP/1.1. The latency of one URL and range is the same for every variant of one seed |
| Camera | 30 s, scripted, time-based: approach from 120 m to 5 m, one orbit at 5 m, pull back to 110 m. About 1,000 frames per run |

## Results

### Build

| Level | Tiles | Triangles | Largest tile | Bytes | Error, smallest to largest (m) | Triangles after / before simplification |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 1 | 4,096 | 4,096 | 22,903 | 0.411 | 0.26 |
| 1 | 4 | 15,996 | 4,096 | 87,358 | 0.081 to 0.242 | 0.43 |
| 2 | 10 | 37,258 | 4,096 | 190,585 | 0.015 to 0.142 | 0.34 |
| 3 | 34 | 108,152 | 4,096 | 516,436 | 0 to 0.082 | 0.35 |
| 4 | 93 | 268,613 | 4,096 | 1,220,912 | 0 to 0.032 | 0.42 |
| 5 | 312 | 485,957 | 4,092 | 2,198,624 | 0 to 0.011 | 0.50 |
| 6 | 253 | 229,307 | 1,957 | 1,064,072 | 0 | no parent |

An error of 0 is a leaf. **Fact.** The 566 leaves hold 3.08 MB and the 141 inner tiles 2.22 MB, so the
hierarchy costs 72 % on top of the full-resolution leaves. The meshopt encoding is 44 % of the raw
vertex and index bytes (5.30 MB of 11.99 MB). **Fact.** The ratio of the last column is the 4,096
triangle cap at levels 0 to 4 and the 0.5 target at level 5. **Not measured:** whether the locked border
ever kept the simplifier above its target.

| Layout | Chunks | File bytes | First-block front matter | Tiles in the first block |
| --- | --- | --- | --- | --- |
| 256 KiB | 21 | 5,435,067 | 27,328 | 15 |
| 128 KiB | 43 | 5,586,360 | 27,328 | 6 |
| 64 KiB | 90 | 5,851,488 | 27,328 | 5 |

**Fact.** A whole-tree availability bitfield of an octree of 7 levels is 37 KB (8^L bits). That was my
first version, and it made a first block of 64 KiB impossible. Subtree bitfields (depth 3) take 4.6 KB.
The table of tiles (22.6 KB) is the rest of the front matter. Padding so that no tile crosses a chunk
(and the slack of the first block) costs 2.0 % at 256 KiB, 4.8 % at 128 KiB and 9.8 % at 64 KiB over the
tile bytes plus the front matter (5.33 MB).

### Cracks and the border lock

12 poses on the camera path (`u = (i + 0.5) / 12`), 640 x 360, background `#ff00ff`. A crack pixel is
a background pixel of the LoD render where the full-resolution render has a surface pixel and every
pixel within 3 px of it is a surface pixel too. Pixels nearer to the silhouette are counted as
silhouette shrink (the LoD render lacks the pixel) or growth (it has an extra pixel).

| Build | Threshold px | Mean triangles (% of the full-resolution render) | Crack pixels, total of 12 | Largest in one pose | Poses with a crack | Silhouette shrink / growth px |
| --- | --- | --- | --- | --- | --- | --- |
| locked | 1 | 96,178 (23.9 %) | 0 | 0 | 0 | 245 / 128 |
| locked | 2 | 61,173 (15.2 %) | 0 | 0 | 0 | 451 / 232 |
| locked | 4 | 41,272 (10.3 %) | 0 | 0 | 0 | 663 / 381 |
| unlocked | 1 | 94,436 (23.5 %) | 192 | 43 | 12 | 315 / 176 |
| unlocked | 2 | 56,887 (14.1 %) | 324 | 65 | 12 | 668 / 325 |
| unlocked | 4 | 40,840 (10.2 %) | 467 | 86 | 12 | 884 / 522 |

**Fact.** The unlocked build is the control: it shows that the metric sees cracks. Exact check at
build time (`open edges`: edges used by one triangle), 20 random mixed-level cuts:

| Build | Open edges of the source mesh | Open edges of the 20 random cuts |
| --- | --- | --- |
| locked | 1,228 | 1,228 in all 20 |
| unlocked | 1,228 | 820 to 4,126 |

**Inference.** Every tile keeps the boundary edges of its region at full resolution, so a tile of any
level shares its border vertices (the same lattice values) with its neighbours of any other level. That
gives a cut with no T-junction and no crack. The cost is in the simplifier's target (above).

The stills are in `stills/geo/` (`pose-3.png` and `pose-4.png`: the full-resolution and the 2 px render
of the same pose; `pose-2.png`, `pose-5.png`, `pose-8.png`: level tints of the 2 px cut).

### Streaming, 30 s path, 2 seeds

"Fallback frame": a frame in which some tile inside the frustum is drawn at a coarser level than its
screen-space error asks, because a child is not resident. "Need-to-resident" is counted only while a
tile is needed (lesson 5 of DESIGN §8) and includes the tiles that were already in a fetched chunk (0 ms).
"Never used" is bytes fetched less the front matter and less the tiles that were drawn in some frame.
Triangles are those of the drawn cut; the full mesh has 679,936.

| Run | First frame ms (bytes) | Fallback frames | Longest fallback ms | Need-to-resident P50 / P95 / P99 ms (n) | Requests (aborted) | MB fetched | MB never used | Triangles per frame mean / P95 / max (mean % of full) | Frame ms mean / P95 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| thr 1, s1 | 192 (262,144) | 0.1 % (1 of 939) | 59 | 2 / 2 / 2 (4) | 21 (0) | 5.44 | 2.98 | 79,742 / 152,638 / 171,597 (11.7 %) | 25.0 / 45.7 |
| thr 1, s2 | 170 (262,144) | 0.1 % (1 of 913) | 50 | 1 / 2 / 2 (4) | 21 (0) | 5.44 | 3.01 | 78,594 / 151,567 / 171,463 (11.6 %) | 25.4 / 47.3 |
| thr 2, s1 | 187 (262,144) | 0.4 % (4 of 1112) | 100 | 0 / 0 / 0 (1) | 20 (2) | 4.86 | 3.04 | 50,105 / 95,644 / 120,655 (7.4 %) | 17.1 / 31.6 |
| thr 2, s2 | 160 (262,144) | 0.3 % (3 of 1077) | 100 | - (0) | 20 (2) | 4.65 | 2.83 | 49,687 / 97,036 / 120,187 (7.3 %) | 18.3 / 34.5 |
| thr 4, s1 | 170 (262,144) | 0.1 % (2 of 1371) | 17 | 0 / 0 / 0 (3) | 17 (0) | 4.39 | 2.98 | 35,724 / 69,703 / 81,000 (5.3 %) | 13.1 / 23.7 |
| thr 4, s2 | 172 (262,144) | 0.2 % (2 of 1260) | 33 | 1 / 1 / 1 (2) | 17 (0) | 4.39 | 2.98 | 34,855 / 70,126 / 81,000 (5.1 %) | 14.1 / 26.3 |
| thr 2, no prefetch, s1 | 187 (262,144) | 10.1 % (113 of 1121) | 517 | 0 / 167 / 267 (153) | 19 (1) | 4.88 | 3.08 | 50,034 / 99,740 / 118,976 (7.4 %) | 16.8 / 30.0 |
| thr 2, no prefetch, s2 | 167 (262,144) | 9.8 % (106 of 1080) | 500 | 0 / 151 / 300 (152) | 19 (1) | 4.65 | 2.85 | 49,086 / 96,249 / 118,976 (7.2 %) | 18.5 / 33.8 |

A longer note on three facts of this table:

1. **Fact.** The thresholds change the triangle count by 2.2 times (11.7 % to 5.2 %) and the bytes by
   1.0 MB, but not the fallback. Draws per frame: 27.9 at 1 px, 15.5 at 2 px, 10.4 at 4 px (seed 1).
   Tiles ever drawn: 226, 153, 107.
2. **Fact.** Prefetch cuts the fallback frames from about 10 % to 0.3 % and the longest fallback from
   about 510 ms to 100 ms, at the same bytes. This is the 1c result again (1c: 26 to 30 % to 4 to 7 %).
3. **Inference.** The need-to-resident numbers say little here. With prefetch only 0 to 4 tiles per run
   waited at all (n), because a 256 KiB chunk brings about 35 tiles and prefetch asks for the chunk
   before the tile is needed. P99 of n = 1 to 4 is a maximum. The longest fallback and the fraction of
   fallback frames are the numbers to read (1c, lesson 4).

### Time and bytes to the first frame (the first-priority metric)

"After the latency" is the first frame time less the latency that the server drew for the first request.
The latency of a URL and range is the same for every run of one seed (seed 1: 101 ms for `c0.bin`,
seed 2: 84 ms), so runs of the same range can be compared. A range has its own draw.

| First request | Bytes | Seed 1: first frame ms (latency, after the latency) | Seed 2: first frame ms (latency, after the latency) |
| --- | --- | --- | --- |
| Range 0 to 64 KiB of a 256 KiB chunk | 65,536 | 112 (48, 64) | 132 (70, 62) |
| Range 0 to 128 KiB of a 256 KiB chunk | 131,072 | 283 (197, 86) | 125 (60, 65) |
| Whole 256 KiB chunk | 262,144 | 187 (101, 86) | 160 (84, 76) |
| Whole 128 KiB chunk | 131,072 | 128 (57, 71) | 212 (140, 72) |
| Whole 64 KiB chunk | 65,536 | 192 (136, 56) | 206 (134, 72) |
| No LoD: all 21 chunks, then every leaf | 5,435,067 | 954 | 974 |

1. **Fact.** The first frame costs one round trip plus 56 to 91 ms of transfer, decode, upload and
   draw. The eight runs that fetch the whole 256 KiB chunk give 69 to 91 ms after the latency in seed 1 and
   76 to 88 ms in seed 2 (thr 1, 2, 4 and no prefetch), so the spread inside one configuration is about
   as large as the difference between configurations.
2. **Inference.** The 64 KiB and 128 KiB rows are about 15 to 25 ms below the 256 KiB rows after the
   latency. The transfer time at 12.5 MB/s is 5, 10 and 21 ms. Two seeds, each with one latency draw per
   range, are too few to say more.
3. **Fact.** The 64 KiB range holds the front matter (27 KB) and the root tile (23 KB) and ends inside
   the second tile. The rest of the first chunk was then fetched with a range request on demand.
4. **Fact.** The client that downloads every chunk first draws its first frame at 954 and 974 ms, 5 to 8
   times later, and with 20 to 83 times the bytes.
5. **Fact.** Decode (meshopt, on the main thread) costs 0.1 ms per tile: 15 to 20 ms for 112 to 230 tiles.
   The frame time (17 ms mean at 2 px) is SwiftShader's raster time, not decode.

### Chunk size, 2 px

| Chunks | Fallback frames | Longest fallback ms | Requests (aborted) | MB fetched | MB never used | First frame ms |
| --- | --- | --- | --- | --- | --- | --- |
| 256 KiB, s1 / s2 | 0.4 % / 0.3 % | 100 / 100 | 20 (2) / 20 (2) | 4.86 / 4.65 | 3.04 / 2.83 | 187 / 160 |
| 128 KiB, s1 / s2 | 0.2 % / 0.1 % | 33 / 34 | 34 (0) / 34 (0) | 4.41 / 4.41 | 2.56 / 2.57 | 128 / 212 |
| 64 KiB, s1 / s2 | 0.4 % / 0.4 % | 100 / 100 | 57 (1) / 57 (1) | 3.67 / 3.67 | 1.85 / 1.85 | 192 / 206 |

**Fact.** Smaller chunks fetch fewer bytes (3.67 against 4.86 MB) and more requests (57 against 20), and
the fallback stays under 0.5 %. **Inference.** With 21 chunks the asset is too small for a chunk of
256 KiB to separate regions; 1c's 256 KiB default came from a 25 MB texture. The best chunk size depends
on the size of the asset and on the fraction that a path touches. The file with 64 KiB chunks is 7.7 %
larger than the one with 256 KiB chunks, because of padding.

## Compiler findings

1. **Fact.** `shaders/rock.shade.ts` (vertex pulling from `declare const vertexWords: storage<array<u32>>`
   and `indexWords`, octahedral decode in a function, `builtin<"instance_index">`) compiled at the first
   try with no diagnostic and no warning. `bun check-editor.ts` (`bothHalves` of `src/testing/both-halves.ts`)
   gave no editor diagnostic. The hover of `indexWords` reads `const indexWords: array<u32>` and
   `read storage resource at @group(0) @binding(2)`.
2. **Fact.** Inference of the access mode worked: both buffers are `var<storage, read>`, and a vertex
   entry may read them (a `read_write` one would be `TS8099`, which I did not need to test).
3. **Observation, not a defect.** There is no per-draw uniform or push constant in the surface, so the
   per-tile value (the level, for the tint) travels in `instance_index` and the index offset in
   `first_vertex` (the shader reads `indexWords[vertex_index]`). It works because a direct draw with
   `firstInstance` is core WebGPU. A host that wants this without a trick needs a dynamic offset.
4. No diagnostic was confusing or wrong, so none is quoted. I did not look for any by hostile input.

## Environment findings (not the compiler)

1. **Fact.** In this container a render pass into `context.getCurrentTexture()` (a canvas texture)
   destroys the Dawn instance. The next `await device.queue.onSubmittedWorkDone()` or `mapAsync` fails
   with `OperationError: A valid external Instance reference no longer exists.` and the device is lost
   with reason `destroyed`. A minimal page (`clear` pass, no canvas) works. Stage 2a therefore renders
   into an offscreen texture only and never presents. Reproduction: a clear pass to the canvas texture,
   then `await device.queue.onSubmittedWorkDone()`, with Playwright 1.63.0 and the flags of `measure.cjs`.
2. **Fact.** `bun install` of the repo puts Playwright 1.64.1 in `node_modules`, and it expects
   `chromium_headless_shell-1248`, which is not in `/opt/pw-browsers` (1243). `geo/measure.cjs` loads the
   global 1.63.0 (`PLAYWRIGHT_PATH`).

## Deviations from the brief

1. **Not an isolated rock.** The model is a ground patch with rocks (60 m wide). The camera path is
   scaled to it. No Poly Haven model with at least 500k triangles is one stone.
2. **No subtree-of-subtrees.** The availability is one level of subtrees (depth 3) with a flat
   subtree list. 3D Tiles links subtrees to child subtrees. A tree of 7 levels does not need that.
3. **No albedo.** The brief allowed it "only if needed for a readable picture". The picture is readable
   with normals and a height tint, so no UV is stored and no texture is streamed.
4. **Reuse of 1c.** Only the server (`serve.mjs`), the latency model, the measuring harness and the lessons
   are reused. `ChunkLoader` is new (about 100 lines). The 1c scheduler is bound to tile keys and atlas
   slots, and priorities, preemption and the region modes of 1c were not needed (they gave no gain).
5. **Decode on the main thread**, not in a Worker. The cost is 0.1 ms per tile.
6. **Time to first frame** starts when the page script runs (`performance.now()` at its first line), not at
   navigation. The absolute time since navigation is `absMs` in the result files (190 to 510 ms, it
   includes the load of `app.js`).

## Not run

- A desktop GPU. All numbers are SwiftShader: frame times (17 ms mean) say nothing about a GPU.
- HTTP/2, HTTP/3, packet loss, a real network, a CDN.
- A jerky camera. The path is smooth, so linear extrapolation suits it (1c, same caveat).
- Eviction. The pool had 256 slots and the path never needed more (0 evictions in all runs), so the
  LRU policy is untested.
- A Worker for decode, the cluster DAG, GPU-side selection, ray-guided requests (stage 2b).
- Three runs or more of one configuration. Each has two seeds. The tails (P99 of 1 to 4 samples) are not
  estimates.
- A comparison with 3D Tiles tools or with other simplifiers.

## Open questions

1. A chunk size or a layout that follows the camera's regions: with 21 chunks every run fetched nearly
   all of them. A bigger asset (or a smaller patch visited) is needed to show the byte saving of
   streaming that the first-frame numbers do show.
2. The hierarchy costs 72 % bytes over the leaves, mostly because 141 inner tiles are full tiles. A
   larger leaf (8,192) would give fewer tiles and a flatter tree; it was not measured.
3. Whether the locked borders hold the simplifier above its target was not measured. On a mesh with
   thinner tiles the boundary share grows and the cap may not be reached. The Nanite remedy (regroup
   so the locked borders move between levels) was not tried.
4. Whether `instance_index` as a per-draw value should become a documented pattern, or the surface should
   get a per-draw uniform.
5. **Open item of the session.** A stray remote branch `claude/scratchpad-x` exists at `0ea08ba`
   (the same commit as `claude/scratch-virtual-texture`). I pushed it by mistake and the proxy refused
   to delete it (`git push --delete` disconnected; the REST call returned 403). The owner can delete it.

## Files

`geo/build-tiles.mjs` (hierarchy and archive), `geo/runtime/` (client), `geo/shaders/rock.shade.ts`,
`geo/build-shaders.ts`, `geo/build.sh`, `geo/measure.cjs`, `geo/run-all.sh`, `geo/report-tables.mjs`,
`geo/check-editor.ts`, `geo/results/*.json` (every run, the build statistics, the stills; the JSON of
a run holds its timeline, request log and server log), `stills/geo/*.png`.

Rebuild:

```
cd scratch/vt/geo && npm install
node build-tiles.mjs --gltf <path>/coast_rocks_01_2k.gltf --out out/data
node build-tiles.mjs --gltf <path>/coast_rocks_01_2k.gltf --out out/data-nolock --no-lock
node build-tiles.mjs --gltf <path>/coast_rocks_01_2k.gltf --out out/data-64k --chunk 65536
node build-tiles.mjs --gltf <path>/coast_rocks_01_2k.gltf --out out/data-128k --chunk 131072
./build.sh && ./run-all.sh && node report-tables.mjs
```
