# Design of web streaming for textures and geometry

Scratch work. It is never merged. This document records the design direction of the scratch
track `scratch/vt/` (draft pull request #2209). Stage 1 results are in `REPORT.md`. The track is
separate from the scratch ocean (#2146).

Labels: **Principle** is the owner's statement from the conversation of 2026-12-10. **Fact** is
measured or documented. **Proposal** is a design to measure. Each proposal names its measurement.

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

### 4.2 Scheduling

**Proposal.** A priority queue: coarse before fine, on screen before predicted, near before far.
Each request has an `AbortController`. A request whose tile is no longer needed is cancelled
(stage 1 could not cancel; `REPORT.md`, candidate 7).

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
581 ms. Node alone saw 155 ms for six parallel requests. The cause of the difference is not
found (`REPORT.md`). Stage 2 measures on a desktop GPU before it trusts latency numbers.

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

## 6. Trees (later)

**Proposal.** Impostors (octahedral) for far trees, instancing for near ones, the same scheduler
and cache. Not designed yet.

## 7. Plan

| Stage | Content                                                                                                                                                                                 | Status                               |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 1     | One sand texture by range requests (WebP, Hilbert, index)                                                                                                                               | Done, `REPORT.md` (SwiftShader only) |
| 1b    | Desktop GPU run; latency distribution server; HTTP/1.1, /2, /3; BC7 direct upload vs WebP vs Basis + GPU transcode; Morton index-free vs Hilbert + index; time and bytes to first frame | Not started                          |
| 2a    | One rock, 3D-Tiles-style HLOD                                                                                                                                                           | Not started                          |
| 2b    | Cluster DAG, GPU selection, two-pass visibility buffer; then the A/B/C measurement of 5.3; software raster last                                                                         | Not started                          |
| 3     | PBR sets, synthesis of detail, trees                                                                                                                                                    | Not started                          |

The first-priority metrics of every stage are time to first frame and bytes to first frame. The
weekly usage limit of the account sets the pace: stage 1b and later start after the reset of about
2026-12-14.
