# Design of web streaming for textures and geometry

Scratch work. It is never merged. This document records the design direction of the scratch
track `scratch/vt/` (draft pull request #2209). Stage 1 results are in `REPORT.md`. The track is
separate from the scratch ocean (#2146).

Labels: **Principle** is the owner's statement from the conversation of 2026-12-10. **Fact** is
measured or documented. **Proposal** is a design to measure. Each proposal names its measurement.

## 0. Summary

**Proposal: visibility-driven streaming.** The client first fetches the scene hierarchy, the
bounds hierarchy of each asset and the coarse roots. Rays decide what is visible now and what
will be visible soon. The client then streams only the triangle pages and texture tiles of the
needed level of detail, plus the prefetch margin that the network's P99 requires. The owner
summarized the direction on 2026-12-10 and answered "네" to recording it here.

- Coarse geometry and textures come in the first block, with the bounds. A box alone draws
  nothing (principle 1).
- One ray hit gives both requests: `(asset UUID, cluster node)` for triangles, and
  `(material, texture tile, mip)` from the UV and the ray-cone width at the hit.
- Sparse rays decide requests and prefetch. Raster of the resident clusters (a visibility buffer)
  draws the primary image. Rays also give secondary effects (5.4).

## 1. Principles

The owner gave these principles on 2026-12-10. Each later chapter rests on them.

1. **No install, so progressive loading.** A web page has no install step. The page shows
   something at once and refines it. It never waits for a complete asset.
2. **Spatial partition.** Every asset is split in space (a quadtree of tiles, a hierarchy of
   clusters). The client fetches only the parts that the view needs.
3. **Fast network IO and caching.** The network is the bottleneck. Requests are few, ordered and
   cancellable. A fetched part stays in a cache for as long as it is useful.
4. **The network is a very slow HDD.** A round trip is a seek. A merged range is a sequential
   read. Data that is read together is stored together, also when that duplicates it (the
   "duplicate placement" of console games on optical and hard disks).
5. **HTTP/2 helps.** Multiplexing removes the limit of six connections and makes a small request
   cheap.
6. **The device's GPU does part of the work.** Bytes on the network can be traded for GPU
   compute: decode, transcode, synthesis of detail.
7. **Choose by tail latency.** A design is chosen by the network's assumed P95 and P99, not by
   its mean.
8. **Zero-copy serialized layouts.** If a range request returns in about 10 ms, many requests are
   acceptable, provided each response goes to the GPU without a decode or a repack.
9. **Tile order.** A quadtree with Hilbert or zig-zag (Morton, Z-order) order keeps the tiles
   that a view needs close together in the file.

## 2. The cache hierarchy

| Level                  | Holds                         | Latency (order of magnitude) |
| ---------------------- | ----------------------------- | ---------------------------- |
| GPU atlas or page pool | Resident tiles and clusters   | 0 (same frame)               |
| Memory (Worker)        | Decoded or raw responses      | < 1 ms                       |
| OPFS or Cache API      | Every response fetched before | 1–10 ms                      |
| CDN edge               | The archive                   | 10–50 ms                     |
| Origin                 | The archive                   | 50–300 ms                    |

**Proposal.** OPFS is the web's "install": it fills in the background, and a second visit starts
from disk. The GPU budget adapts to the device. The client catches
`pushErrorScope('out-of-memory')` and shrinks the pool.

## 3. Textures (stage 1 and next)

### 3.1 Method of stage 1 (fact, `REPORT.md`)

Feedback pass at 1/8 resolution, deduplication with atomics, a ring of 3 staging buffers, an LRU
cache, coarse mips first, range merging, a 2D-array atlas with a 4 px border, an `rgba8uint`
page table, `textureSampleGrad`. WebP tiles decoded by `createImageBitmap`.

### 3.2 Index-free addressing with fixed-size block-compressed tiles

**Proposal.** Store each tile as BC7 (or ASTC/ETC2 per platform). A block-compressed tile has a
fixed size: a 136 x 136 tile is 34 x 34 blocks of 16 bytes, 18,496 bytes. Order the tiles of a
level by Morton code. Then:

```
offset(level, x, y) = levelBase[level] + morton(x, y) * tileBytes
```

The client computes a range without an index. The round trip to fetch the index before the first
frame goes away. `queue.writeTexture` takes the bytes as they are (no 256-byte row rule; that rule
is for `copyBufferToTexture`). The browser still makes about one memory copy.

Costs: a sparse pyramid (empty tiles skipped) or a variable-size codec (WebP, PNG, Basis) needs an
index again. One archive per GPU format triples storage. Basis Universal with a GPU transcode is
the alternative (3.4).

### 3.3 Morton and Hilbert

| Property      | Morton (zig-zag)                                      | Hilbert                                            |
| ------------- | ----------------------------------------------------- | -------------------------------------------------- |
| Code          | Interleave the bits of x and y                        | Rotations and reflections per level                |
| Quadtree      | Two bits per level; the four children are consecutive | Also consecutive, in a rotated order               |
| Locality      | Jumps at quadrant boundaries                          | Neighbours in order are always neighbours in space |
| Range merging | Somewhat more ranges                                  | Fewer ranges                                       |

A row-by-row snake order (boustrophedon) is simplest but places vertical neighbours far apart.

**Fact (stage 1).** With Hilbert order a merge gap of 4 KiB gave no gain: most ranges were already
contiguous, and the run was limited by round trips. **Proposal.** Morton with index-free
addressing is the default candidate. Compare it with Hilbert plus an index on: requests, merged
range length, time to first frame.

### 3.4 PBR sets

**Proposal.** One tile holds every map of the material: albedo (BC7), normal (BC5), and
occlusion, roughness and metalness packed as ORM (BC7 or BC4 per channel). One range returns the
whole set. Roughness mips use Toksvig or LEAN so that a far surface keeps its gloss right.

### 3.5 GPU work in place of bytes

**Proposal.** The page fill order is: synthesize, then decode from cache, then fetch.

- Detail synthesis: sand detail below the finest stored mip by tiling and blending
  (Heitz–Neyret histogram-preserving blending).
- GPU transcode of Basis/UASTC in compute.
- Displacement from a height tile, tessellated in compute.
- Later: neural texture compression (a small network per material, evaluated in the shader).

## 4. Network

### 4.1 Protocol

**Proposal.** Measure HTTP/1.1, HTTP/2 and HTTP/3 on the same archive at 100 ms latency and 1 %
loss. HTTP/2 multiplexes and compresses headers, and `fetch(..., { priority })` with RFC 9218
priorities orders the streams. HTTP/2 still has TCP head-of-line blocking under loss; HTTP/3 does
not. Multipart byte ranges are unreliable across servers and CDNs, so one range per request. Server
Push is removed from browsers and is not used.

**Fact (stage 1b, `REPORT-1b.md` step 7).** With no loss, HTTP/1.1 and HTTP/2 were equal within noise.
With 1 % modelled loss, HTTP/2 was worse (need-to-resident P50 433 ms against 218 ms): one stalled TCP
connection holds every stream. **Inference.** HTTP/2 alone is not the answer on a lossy link. HTTP/3 is
the protocol to measure next (10).

### 4.2 Scheduling

**Proposal.** A priority queue: coarse before fine, on screen before predicted, near before far.
Each request has an `AbortController`. A request whose tile is no longer needed is cancelled
(stage 1 could not cancel; `REPORT.md`, candidate 7).

**Fact (stage 1c, `REPORT-1c.md`).** Priority, a reserved slot and preemption alone gave no measured
gain in the tail. Prefetch gave the gain: fallback frames fell from 26-30 % to 4-7 % at the same bytes.

### 4.3 Tail latency

**Proposal.**

- Prefetch radius = camera speed x P99 latency + a margin.
- Time a request out at P99, and issue a hedged duplicate at P95 ("The Tail at Scale", Dean and
  Barroso).
- Choose the tile size from P99: a larger tile costs bytes but fewer round trips.
- Estimate the quantiles online from the observed requests.
- Test server: inject latency from a log-normal or Pareto distribution, not a constant.
- Report P50, P95 and P99 of need-to-resident time, the fraction of fallback frames and the
  longest fallback.

**Fact (stage 1).** With a constant 100 ms added by the server, the page saw a mean fetch time of
581 ms. Node alone saw 155 ms for six parallel requests. **Fact (stage 1b, `REPORT-1b.md` step 1).** The cause
is Chromium's HTTP cache lock, which serializes same-URL range requests until headers arrive;
`cache: 'no-store'` gives 119 ms. Stage 2 measures on a desktop GPU before it trusts latency numbers.

**Fact (stage 1c, `REPORT-1c.md`, RTX 2080).** The tail is the number of round trips, not the size of a
request. The mean request was 24 KB, and bytes moved during 2.5 % of the time a connection was held. The
variant with the largest requests (256 KiB chunks) had the shortest tail. The 2.1 s P99 of the desktop
run was a metric effect: counted only while a tile is needed, P99 is 435-559 ms.

## 5. Geometry

### 5.1 Stage 2a: hierarchical LoD per asset

**Proposal.** One rock, in the manner of Cesium 3D Tiles: a hierarchy of tiles per asset, each
with a geometric error; the client refines a tile when its screen-space error passes a threshold.
Implicit tiling with subtree availability works like a page table. The parts that carry over from
textures: the scheduler, the cache, the archive layout.

### 5.2 Stage 2b: a cluster DAG with GPU selection

**Proposal**, in the manner of Unreal Engine's Nanite:

1. Split the mesh into clusters of about 128 triangles (meshoptimizer). Group neighbours,
   simplify the group with its outer boundary locked, split it into clusters again. Repeat to a
   DAG. Locked boundaries mean that clusters of different LoD meet without cracks.
2. Select clusters on the GPU by screen-space error. Cull on the GPU.
3. Draw with compute culling, vertex pulling and indirect draw. WebGPU has no mesh shader.
4. A visibility buffer, then one shading pass per material.
5. Small triangles: a software rasterizer in compute, added last.
6. Stream cluster pages of fixed size, ordered by Morton or implicit tiling, so that a node index
   is a page address (3.2). Encode vertices with meshoptimizer; decode in a Worker or on the GPU.
   Store vertex records in std430 layout (`reflect()` gives `StructLayout`) and upload them with
   `writeBuffer`.

WebGPU limits and their workarounds:

| Nanite uses                                      | WebGPU                        | Workaround                                                                                                                |
| ------------------------------------------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 64-bit atomics (depth and id in one `atomicMax`) | Not in core                   | Two passes: `atomicMax` of a `u32` depth, then the id where the depth is equal; or reduced depth and id packed in 32 bits |
| Persistent threads with a work queue             | No forward-progress guarantee | One pass per DAG level, with indirect dispatch                                                                            |
| Mesh shaders                                     | None                          | Compute culling, vertex pulling, indirect draw                                                                            |
| Bindless, multi-draw-indirect                    | None or optional              | Buckets per material, texture arrays, the atlas of chapter 3                                                              |

The hard part on the web is the network, not the compute: geometry costs more bytes than texture
(Nanite stores about 14 bytes per triangle on disk). Chapters 1 to 4 apply unchanged.

### 5.3 Ray-guided geometry streaming

The owner proposed on 2026-12-10 to apply ray tracing to the network side of geometry streaming,
and answered "네" to recording it here with its measurement.

Ray-guided streaming exists for volumes (fact): GigaVoxels (Crassin et al.) and the petascale
microscopy viewer of Hadwiger et al. (2012) fetch only the bricks that rays reach. Its use for
mesh geometry is rare.

**Proposal.**

1. Fetch the bounds hierarchy (BVH) first. It holds boxes only and is small.
2. Cast sparse rays from the screen (for example at 1/16 resolution, jittered from frame to
   frame). Rays traverse the BVH in compute.
3. A node that a ray reaches is a page that the view needs. The width of the ray cone gives the
   LoD, as a footprint gives a mip.
4. Request a page that is missing. Draw its parent (a coarser LoD) meanwhile. The DAG itself is
   the fallback path.

Why rays and not only raster feedback:

- **Rays are not tied to the frame.** Rays cast from a predicted viewpoint (camera speed x P99
  ahead) prefetch what the view will need. This joins the tail-latency rule of 4.3.
- **Rays find what is off screen.** Reflection, shadow and refraction rays find geometry that
  raster feedback misses. The ocean's reflection is a direct use.
- **Rays stop at the first hit**, so occluded geometry is never requested.
- **The ray count per node is its screen contribution**, which orders the request queue.

One hierarchy serves four uses: the cluster DAG's bounds are the BVH, and with Morton or implicit
tiling order a node index is a page address (3.2). LoD selection, culling, ray traversal and the
network address share it: ray hits node N, needs LoD L, offset computed, range requested.

Risks and their treatment:

- WebGPU has no hardware ray tracing (fact). BVH traversal runs in compute. Sparse rays should
  cost little; this is to be measured.
- A box is larger than its geometry, so a box must not occlude. A ray that reaches a box requests
  the page and continues. Only resident triangles stop a ray.
- Sparse rays can miss a small object. Jitter fills the gaps over frames. A node whose projected
  box is large is requested without a ray.

Division of work between the GPU and the CPU. The owner asked on 2026-12-10 whether the BVH must
run separately on the CPU and the GPU for the network IO, and answered "네" to recording this.

**Proposal.** One BVH, on the GPU only. A network request needs a list of node indices, not a
tree.

| Where        | Holds                                                       | Does                                                                                  |
| ------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| GPU          | The whole BVH: bounds and a resident flag per node          | Traverses rays. Appends each missing node index once (atomics). Counts rays per node. |
| CPU (Worker) | One flat array: node index to resident flag, LRU time, slot | Reads the list, orders it, fetches, uploads, chooses what to evict.                   |

1. The GPU traverses rays and writes the missing node indices to a list.
2. The list comes back through a ring of staging buffers, as in stage 1. Nothing waits for the
   GPU.
3. The Worker turns a node index into a range offset by arithmetic (Morton or implicit tiling,
   3.2). It traverses no tree.
4. The Worker fetches the page, uploads it with `writeBuffer` and sets the resident flag.

The readback costs 1 to 3 frames (about 16 to 50 ms). The network's P99 is hundreds of
milliseconds, so this is small. Stage 1 never waited on its ring of 3 buffers (fact).

The page bytes are stored in std430 layout and go to the GPU as they are. If the CPU needs bounds,
it reads the same `ArrayBuffer`. No second BVH is built.

Exceptions where the CPU decides:

- First frame: the GPU knows nothing yet. Fetch and pin the top levels (the root subtree), as
  stage 1 pins the mip tail.
- WebGL2 tier: no compute (Rule 11.8 fallback). The CPU tests the top few hundred nodes against
  the view frustum. It needs no full BVH.

Order of a slot reuse. WebGPU's queue runs writes in submission order (fact). A ray must never read
a half-written slot, so in one queue:

1. Clear the resident flag of the old node.
2. Write the new data.
3. Set the resident flag of the new node.

**Measurement.** One scene, one latency distribution:

| Variant | Method                                                            |
| ------- | ----------------------------------------------------------------- |
| A       | Raster feedback (two-pass occlusion with a hierarchical Z buffer) |
| B       | Ray-guided requests                                               |
| C       | B plus rays from predicted viewpoints                             |

Metrics: bytes fetched, fraction of pixels drawn from a parent LoD, prefetch hit rate, P99 of
need-to-resident time, GPU time of the ray traversal.

### 5.4 Lighting on the same hierarchy

The owner remarked on 2026-12-10 that ray-guided streaming already holds the BVH that ray
tracing needs, so the same structure could compute light. In discussion; no stage is assigned.

**Proposal.**

- The bounds hierarchy is static: the build makes it once, and streaming changes only a resident
  flag per node. A ray descends to the finest resident node. So no BVH is rebuilt or refitted per
  frame when the LoD cut changes. (The cluster DAG is not a tree; the traversal uses the tree of
  bounds over cluster groups, as Nanite does.)
- Triangle-level hits need a small BVH inside each cluster page (about 128 triangles). It is
  built offline and stored in the page, in std430 layout.
- Secondary rays (shadow, ambient occlusion, one bounce of diffuse light, reflection) may hit a
  coarser LoD: a ray cone that is wide at the hit accepts a coarse node. This is cheaper and
  needs fewer pages.
- The same secondary rays report the pages they reach, so lighting drives streaming (5.3).
- Budget: 0.25 to 1 ray per pixel in compute, with temporal accumulation and reuse
  (ReSTIR-style) and a denoiser.

Risks: WebGPU has no hardware ray tracing, so traversal in compute costs more than on RT cores.
A shadow cast by a coarse LoD onto a fine one can self-shadow or leak light; it needs a bias by
LoD error. A page that arrives changes the lighting and can pop; blend over frames.

**Measurement.** GPU time per ray for shadow and AO rays at each ray budget, and the image error
against a reference that uses the finest LoD.

## 6. Selection, queues, caches and layout

The owner raised each point of this chapter on 2026-12-10 and answered "네" to recording it.

### 6.1 Selection by geometric error and the asynchronous queue

**Proposal.** Selection and priority are separate, as in 3D Tiles renderers (CesiumJS,
3DTilesRendererJS: a download queue, a parse queue, an LRU cache).

- Each node stores a geometric error in object units. The error is monotonic: a parent's error is
  at least each child's. A node is drawn when its own projected error is at or under the target and
  its parent's is over it. Monotonic errors give a consistent, crack-free cut of the DAG, as in
  Nanite.
- Projected error (screen-space error):
  `sse = geometricError * viewportHeight / (2 * distance * tan(fovY / 2))`. A ray-cone width at
  the hit and a texture footprint express the same test: refine while the node's error is larger
  than the footprint.
- The GPU makes the selection. The asynchronous queue on the CPU orders only the missing nodes.
  Priority, highest first: coarse levels whose absence leaves a hole; the excess of the drawn
  fallback's error over the target; ray count (screen coverage); deadline.
- Deadline: the time until a node is needed, from the predicted camera. A node whose deadline is
  under the P99 latency is requested now (prefetch). A fine node whose deadline has passed waits
  behind its coarser parent.
- Three queues with bounded concurrency: download (in-flight limit per protocol), decode (Worker),
  upload (a byte and time budget per frame, inside the 8 ms frame target). Each readback rebuilds
  the priorities. A request no longer needed is aborted (`AbortController`).

### 6.2 Replacement policy per cache level

| Level           | Policy                                                                                                                                  |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| GPU pool        | CLOCK (approximate LRU) with the hierarchy constraint and a spatial score: last-used frame, distance to the predicted camera, ray count |
| Memory (Worker) | SLRU: a probation and a protected segment, against the scan of a camera that flies through. Compare with W-TinyLFU later                |
| OPFS            | LRU by region: a spatial block (one subtree) is the unit of insert and evict; the quota comes from `navigator.storage.estimate()`       |

- Hierarchy constraint: a parent is not evicted while a child is resident (it is the fallback).
  Only leaves are evicted. The top levels are pinned.
- Hysteresis: a node that leaves the view stays while it is inside the ring of the prefetch radius.
- Miss costs differ (memory 1 ms, network hundreds of ms). A size- and cost-aware policy
  (GDSF-like) is a candidate.

**Measurement.** Record, per camera path, which node each frame needed. Replay the record in an
offline simulator, with no GPU and no network: LRU, SLRU, W-TinyLFU and the spatial score, against
Belady's OPT as the upper bound. Metrics: hit rate, bytes fetched again, fallback frames.

### 6.3 Search replaced by sort and compaction

**Principle derived from 3D Gaussian Splatting** (fact: Kerbl et al., 2023). Its speed comes from
explicit fixed-size records, work per primitive hoisted out of the pixel loop, one global radix sort
in place of per-pixel sorting (one key holds tile and depth), shared-memory tiles, and early
termination.

**Proposal.** Turn irregular work into bulk GPU operations: sort by a key (Morton, priority),
compact, prefix-sum. Do not walk trees per item where a sorted list does the job. Sort upload copies
by destination and shading by material and tile.

### 6.4 GPU-driven, minimum GPU-CPU traffic

**Proposal.** The GPU decides; the CPU handles the network only, because `fetch` is a CPU API.

- Bytes are small (stage 1: about 72 KB/s on average, fact). The cost is synchronization: waits,
  readback round trips, submissions.
- Up: the GPU deduplicates, sorts by priority and sends the top K new requests only, as
  `(node, slot)`: at most 4 to 8 KB per readback, never awaited.
- The GPU keeps the LRU stamps and ray counts and chooses the slot to evict (a free list on the
  GPU). The CPU writes given bytes to a given slot and keeps no statistics.
- Down: compressed bytes only (BC7; meshoptimizer-encoded vertices decoded in compute). One staging
  buffer and one submission per frame. The resident flag is set in the same submission after the
  copy.
- WebGPU fact: `MAP_READ` combines only with `COPY_DST`, `MAP_WRITE` only with `COPY_SRC`, so a
  copy always happens; reduce its count and size.
- State that the GPU writes (deformation, simulation, edits) stays on the GPU. To persist it, the
  GPU builds a dirty-tile bitmask, and only dirty tiles come back, every few seconds, to OPFS as a
  diff.

### 6.5 Locality of cache hits

**Proposal.** Near in space = near in the file = one cache unit. In Morton or Hilbert order a
subtree is one contiguous range, so an aligned file block is a spatial region.

- Align requests to fixed block boundaries (for example 256 KiB) so that all clients share CDN
  cache keys. Browser caching of 206 responses and CDN range caching are unreliable (fact), so the
  alternative is one chunk file per block (one URL per block), cheap under HTTP/2.
- A whole block brings the neighbours (spatial prefetch). The block size follows P99.
- OPFS, memory and eviction use the same block unit.
- Requests go out in file-offset order.
- GPU placement in the same order: neighbouring tiles in neighbouring atlas slots of one layer;
  vertices reordered by meshoptimizer; clusters in Morton order in their buffers.

**Measurement.** Add a CDN model to the replay simulator: shared-cache hit rate by block size over
several users' paths. GPU cache: slot placement random against Morton, by GPU time.

### 6.6 The first block, as in COG and PMTiles

Fact: a COG puts every directory (IFD) first and writes overviews from the coarsest; readers often
read the first 16 KB before they parse anything. PMTiles keeps a 127-byte header and the root
directory in the first 16 KB, splits large directories into leaves, and orders tile IDs on a
Hilbert curve.

**Proposal.**

1. The first block holds the header, the level table and the coarse levels (mip tail, root subtree).
2. The client requests a fixed length (for example `bytes=0-262143`) before it knows the header.
   First frame = one round trip.
3. With index-free Morton addressing (3.2) the front needs no tile index. Stage 1's index of
   8 B x 5,461 = about 43 KB (fact) becomes data.
4. The first block is the hottest one, so its CDN hit rate is the highest.
5. A hierarchy too large for one front block puts the index and availability bits of each subtree
   at the start of that subtree's block (PMTiles leaf directories, 3D Tiles implicit subtrees).
6. Option to measure: duplicate the coarse ancestors at the front of each region block
   (principle 4).

**Measurement.** Time and bytes to first frame for front blocks of 64, 256 and 1024 KiB.

### 6.7 Several assets: a two-level address

**Proposal.** The address is `(asset UUID, node)`, which matches the TLAS/BLAS of ray tracing.

| Level | Holds                                                      | Ray tracing |
| ----- | ---------------------------------------------------------- | ----------- |
| Scene | Instances (UUID, transform, bounds) in a spatial hierarchy | TLAS        |
| Asset | Per UUID, a static cluster hierarchy and its page archive  | BLAS        |

- Instancing: a rock used 1000 times has one key per node. The GPU deduplicates by key, and one
  fetch serves every instance. The nearest instance sets the needed LoD (`atomicMax` per node).
- Global address on the GPU: `global node = asset slot base + node`. An asset table maps a slot to
  UUID, URL and level bases. One page pool, one cache and one queue serve every asset.
- One file per asset, named by content hash: immutable, cached by CDN and browser for good, shared
  across scenes.
- The scene's front block duplicates the root block of each asset in the scene (principle 4): one
  round trip shows the whole scene, coarse.
- Small assets used together in one region may share an archive, since ranges of different files
  cannot merge. HTTP/2 makes this less needed.
- Unique, non-instanced geometry (terrain, buildings, scans) is baked into world-space tiles, as
  3D Tiles city data. A real scene mixes world tiles and instances under one scene hierarchy.

**Measurement.** By instance count: bytes fetched (deduplication), time to first frame with and
without the scene front block, requests with one file per asset against shared archives.

Instancing, measured against unique copies (owner's remark of 2026-12-10). **Proposal.**

- Instancing cuts data costs: network bytes, page-pool use, BVH count (one BLAS, built offline),
  and time to first frame. It does not cut raster work: each visible instance still rasterizes
  its clusters.
- The nearest instance needs the fine pages; far instances use the resident ancestors.
- SSE uses `error x the instance's largest scale factor`. A non-uniform scale needs the
  inverse-transpose for normals.
- Repetition shows. Vary rotation, scale, tint and material parameters; blend moss, wetness and
  dust in world space in the shader (principle 6); bury part of a rock; mix 5 to 10 variants.
- Many small far instances cost per instance. A scene-level HLOD replaces a group of far instances
  with one merged proxy; farther away, impostors.
- Per-instance unique detail baked into textures breaks sharing; blend it in the shader instead.

**Measurement.** N unique rocks against 1 to 5 rocks with N instances: bytes, time to first frame,
pool use, GPU frame time, far cost with and without the scene HLOD.

## 7. Further ideas

The owner raised these on 2026-12-10 and answered "네" to recording them.

### 7.1 Signed distance fields mixed with meshes (stage 2c)

**Proposal.** Mix; do not replace.

| Role                            | Method                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Near primary detail             | Cluster meshes, rasterized (chapter 5)                                                                  |
| Seams between rocks and terrain | In shading, look up the distance to the nearest surface in an SDF and blend material, normal and colour |
| Far field                       | March a coarse global SDF (a clipmap) in place of thousands of small instances                          |
| Shadow, AO, GI                  | March the global SDF (in place of the rays of 5.4)                                                      |

- SDF strengths (fact): smooth union, repetition without memory, crack-free LoD by step size and
  cone marching, cheap soft shadows and AO (Lumen uses mesh and global distance fields), easy edits.
- SDF weaknesses: sharp detail needs high-resolution 3D data; cost is pixels x steps (about 1.3e8
  3D fetches at 1080p and 64 steps); no UV, so triplanar mapping.
- Sparse SDF bricks (for example 8^3) fit the same system: a 3D atlas, a page table, Morton order,
  the first block, the same queue and cache.
- A coarse SDF is a tighter proxy than boxes for the ray decisions of 5.3. It is not exact, so it
  decides requests only, with a margin.

**Measurement.** Rocks and terrain. A: meshes only. B: meshes plus SDF seam blending. C: far-field
SDF marching. Metrics: seam quality (stills), GPU frame time, bytes, requests saved by the SDF proxy
against boxes.

### 7.2 Progressive ranges cut at a deadline

**Proposal.** One request per region, not one per level. Inside a region block, bytes go from
coarse to fine: `[coarse geometry and texture][refinement 1][refinement 2]...` (the COG overview
order, per region). The client reads the response as a `ReadableStream` and uploads each chunk as
it arrives. At the deadline (the P99 budget) it draws what has arrived; the rest continues or is
aborted.

- Stage 1 found round trips to be the limit (fact). This turns one round trip per level into one
  per region.
- A request caught in the tail shows a coarser image, not a hole: tail latency becomes a loss of
  quality, not a stall.
- LoD becomes continuous: each byte improves the image.
- Cost: refinements of parts of the region that the view does not need. The region size sets it.

**Measurement.** Per-level requests against progressive region streams, one latency distribution:
round trips, time to acceptable quality, P99 fallback fraction, wasted bytes. Textures alone are
enough (the mips of a region, coarse first, in one block).

### 7.3 File layout from recorded access

**Proposal.** Order the file by recorded use, not only by Morton order. The replay simulator of
6.2 knows which pages were needed together. Put them in one block; duplicate pages that several
groups use (a graph partition). Console games order discs from play-through logs (principle 4); on
the web every user's path is a record.

**Measurement.** Morton layout against recorded layout, on paths not used to build it: round trips,
CDN hit rate.

### 7.4 A generator plus residuals

**Proposal.** The build server and the client share one deterministic generator.

1. The build stores `residual = actual - generator output`.
2. The client draws the generator's output first: a first frame from zero bytes.
3. Residuals stream from coarse to fine (7.2).

- Residuals are small where the generator matches shape and statistics, so they compress well.
- Residuals are sparse: a tile whose residual is about zero has availability bit 0 and is never
  requested. Only the places where reality departs from the generator are fetched.
- The ray decision of 5.3 requests a residual page only where a ray reaches it, a residual exists,
  and the error passes the target.

Risk: determinism. Residuals assume that the server and the client produce the same generator
output. GPUs differ in floating point (FMA, fast math, transcendental functions) (fact). The error
stays local (no prediction from earlier frames), but its bound must hold. Use integer hash noise
(PCG family), avoid transcendental functions, and keep the error under the residual's quantization
step.

TypeShade's part: one TypeShade source for the generator. The build runs it on the CPU oracle
(Node) to bake residuals; the client compiles the same source to WGSL or GLSL. One source, explicit
precision rules (f32, f64, the flavor of the emulated double), and a way to measure CPU-GPU
agreement (as the ocean's dot defect was measured in f32 and f64).

A wilder form: send only a seed and statistics (inverse procedural modelling of scanned rocks) and
generate thousands of far rocks; fetch real scans only for the few seen up close. Research, after
stage 2b.

**Fact (stage 1b, `REPORT-1b.md` step 6).** A fitted statistical generator does not predict a scanned
sand. Its residual was larger than that of a constant mean, and no tile had a zero residual. The parent
mip was the only predictor that worked: about 13 % fewer bytes than BC7 at equal PSNR, at the cost of a CPU
entropy decoder and an index. **Inference.** This section holds only where the generator is the source
(a procedural material, or a base shape fitted per instance). The zero-byte first frame and the
determinism report of `compile()` stay useful.

**Measurement.** Stage 1b: one sand texture. Fit a noise generator, bake residuals, compare bytes
with BC7 of the original and the fraction of zero tiles. Measure the CPU-oracle against GPU
difference: maximum error against the quantization step. Later: a generated base shape for a rock
plus displacement residuals.

## 8. Lessons of stages 1 to 1c

Each line is a default for the next stage, with its source.

1. **The client owns the cache.** Range requests use `cache: 'no-store'`. Chromium's HTTP cache lock
   serializes range requests on one URL (`REPORT-1b.md` step 1). The cache of 2 (memory, OPFS) holds
   the bytes.
2. **Count round trips first.** The tail comes from the number of round trips (`REPORT-1c.md`). A
   change that adds requests needs a measurement of fallback frames.
3. **Prefetch plus 256 KiB chunk URLs is the default.** Fallback 1.6-3.2 %, 41-45 requests, 10.75 MB
   (`REPORT-1c.md`). The cost is about 5.1 MB of bytes never needed. 64 KiB chunks were worse.
4. **Compare fallback frames and the longest fallback before percentiles.** Percentiles cover misses
   only, and prefetch removes the easy misses (`REPORT-1c.md`, Reading the percentiles).
5. **Measure a tile's wait only while it is needed.** The 1b metric did not, and it showed a false 2.1 s
   P99.
6. **The generator route needs a generator that is the source** (7.4). A fitted statistical generator
   failed on scanned sand.
7. **HTTP/2 is worse than HTTP/1.1 under loss** (4.1). HTTP/3 is not measured yet.
8. **BC7 direct upload removes the decode**, at about 4x the bytes of WebP (`REPORT-desktop.md`). The
   GPU cost per frame was about 0.03 ms on an RTX 2080.

Not measured yet: HTTP/3 on a real CDN, Basis/UASTC with GPU transcode, a jerky camera, a real network
with connection setup cost.

## 9. Trees (later)

**Proposal.** Impostors (octahedral) for far trees, instancing for near ones, the same scheduler
and cache. Not designed yet.

## 10. Plan

| Stage | Content                                                                                                                                                                                                                                                                                                              | Status                                                                    |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1     | One sand texture by range requests (WebP, Hilbert, index)                                                                                                                                                                                                                                                            | Done, `REPORT.md` (SwiftShader only)                                      |
| 1b    | Desktop GPU run; latency distribution server; HTTP/1.1, /2, /3; BC7 direct upload vs WebP vs Basis + GPU transcode; Morton index-free vs Hilbert + index; front block of 6.6; replay simulator of 6.2 and 6.5; progressive region ranges of 7.2; sand generator plus residuals of 7.4; time and bytes to first frame | Done on SwiftShader, `REPORT-1b.md`. Not run: desktop GPU, HTTP/3, Basis. |
| 1c    | Scheduler v2 (6.1), chunk URLs (6.5), cause of the 1b tail; desktop GPU                                                                                                                                                                                                                                              | Done, `REPORT-1c.md`                                                      |
| 2a    | One rock, 3D-Tiles-style HLOD                                                                                                                                                                                                                                                                                        | Done on SwiftShader, `REPORT-2a.md`. Not run: desktop GPU, real network.  |
| 2a-gpu | K copies (1 to 64) of a scanned mesh, full against lod, on the RTX 2080 in Chrome; coast_rocks_01 and coast_rocks_05 | Done on the desktop GPU, `mesh-gpu/REPORT.md`. Not run: real network, other devices, Worker decode. |
| 2b    | Cluster DAG, GPU selection, two-pass visibility buffer; then the A/B/C measurement of 5.3; software raster last                                                                                                                                                                                                      | Not started                                                               |
| 2c    | SDF mixed with meshes (7.1)                                                                                                                                                                                                                                                                                          | Not started                                                               |
| 3     | PBR sets, synthesis of detail, trees                                                                                                                                                                                                                                                                                 | Not started                                                               |

The first-priority metrics of every stage are time to first frame and bytes to first frame. The
weekly usage limit of the account sets the pace: stage 1b and later start after the reset of about
2026-12-14.
