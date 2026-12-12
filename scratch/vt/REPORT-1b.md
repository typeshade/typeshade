# Stage 1b report: measurement validity, latency distributions, archive v2, region ranges, replay, generator

Scratch work. It is never merged. Configuration: branch `claude/scratch-virtual-texture`, draft PR
#2209, Poly Haven `sand_01` diffuse (CC0, `SOURCES.md`), 4096 x 4096 level (one 2 x 2 box average of
the 8K source) for every archive of this report, headless Chromium with WebGPU on SwiftShader
(software Vulkan), Node 22, Bun 1.x, 4 shared CPU cores.

**Every performance number is a SwiftShader number on a shared CPU. It is not a GPU number.**
Frame time and fps say nothing about a desktop GPU. Rows measured back to back in one batch are
comparable as ratios. Absolute values are not. Run-to-run noise is large: the same configuration
(v2, per level, lognormal seed 1 and 2) ran twice, in two batches, and gave P95 of 590 / 692 ms and
720 / 713 ms, and fps of 19.4 / 18.4 and 16.7 / 16.1. A difference smaller than about 20 % between two
rows is not a result. Time to first frame also holds page load and WebGPU start-up, which vary by
about 100 ms between runs.

All results come from one run of the camera path per row unless a row says "mean of N". The
camera path is driven by wall-clock time, so two runs do not see the same frames.

## What was built

| Part | File |
| --- | --- |
| Measurement validity: probe page that replays recorded ranges without a GPU | `runtime/probe.ts`, `probe.html`, `measure-probe.cjs`, `tools/gap.mjs` |
| Latency-distribution server (log-normal, Pareto, seeded; loss; h1 and h2; request log; abort handling) | `serve.mjs`, `tools/make-cert.sh` |
| Standard metrics, tables | `runtime/main.ts` (`firstFrame`, `longestFallbackMs`, `unacceptableFrames`, P99), `report-1b.mjs`, `report-mean.mjs` |
| BC7 encoder wrapper (bc7enc, MIT or public domain, downloaded, not committed) | `tools/fetch-bc7enc.sh`, `tools/bc7tool.c`, `tools/bc7rt.cpp` |
| Archive v2 builder (BC7, Morton, no index, first block) | `build-archive2.py` |
| Archive v3 builder (region blocks) | `build-archive3.py` |
| Formats | `FORMAT.md` (versions 2 and 3) |
| Runtime: v2 and v3 addressing, BC7 upload, first block, `streamRange`, region scheduler | `runtime/archive.ts`, `runtime/cache.ts`, `runtime/main.ts`, `runtime/region.ts` |
| Trace recording and camera variants | `runtime/main.ts` (`trace=1`), `runtime/camera.ts` (`variant=n`) |
| Replay simulator (policies, OPT, CDN model, layout from recorded access) | `replay-sim.mjs` |
| Sand generator (TypeShade), numpy mirror, fit, bake, CPU-GPU check, residual statistics | `gen/sandgen.shade.ts`, `gen/sandgen_np.py`, `gen/fit.py`, `gen/bake-gen.ts`, `gen/gpu-check.mjs`, `gen/residual.py`, `gen/export-rgb.py`, `gen/both.ts` |
| Batch runners | `run-step3.sh`, `run-step4.sh`, `run-step4b.sh`, `run-step7.sh`, `run-step1-rerun.sh` |
| Stills | `stills/v2-bc7-mid.png`, `stills/progressive-region-sequence.png` |

No archive is committed (the BC7 4K archive is 25.25 MB). To rebuild:

1. `tools/fetch-bc7enc.sh` (builds `tools/bin/bc7tool`, `tools/bin/bc7rt`).
2. `node build-archive.mjs --source sand_01_diff_8k.jpg --out out/sand-4k.tsvt --quality 0.85 --skip-levels 1` (v1).
3. `python3 build-archive2.py --source sand_01_diff_8k.jpg --out out/sand-4k.tsvt2 --skip-levels 1` (v2).
4. `python3 build-archive3.py --in out/sand-4k.tsvt2 --out out/sand-4k.tsvt3` (v3).
5. `./build.sh`, then a runner script.

## Step 1: the 100 ms gap is Chromium's HTTP cache lock

**Cause.** Chromium serializes concurrent requests to the same URL until the response headers of
the first one arrive, when the HTTP cache is in use. A range request is the same URL as the next
range request. With a server latency of L ms, N parallel range requests took N x L ms, not L ms.
`fetch(url, { cache: 'no-store' })` removes it. The server does not matter: Node (no HTTP cache)
saw 155 ms for six parallel requests.

| Experiment | Page mean fetch ms | Server mean ms (handler time) |
| --- | --- | --- |
| Stage 1 app, 10 s path, 100 ms + 5 MB/s, default cache mode | 549 | 105 |
| Same requests replayed from a page with no rendering and no GPU (timed as recorded; 3 runs: 444, 447, 473) | 473 | 105 |
| 18 parallel range requests, 100 ms, `cache: 'default'` | 980 | 102 |
| same, `cache: 'no-cache'` | 980 | 102 |
| same, `cache: 'no-store'` | 215 | 103 |
| same, `cache: 'reload'` | 210 | 102 |
| same, a different query string per request | 213 | 102 |
| Stage 1 app, 10 s path, 100 ms + 5 MB/s, `cache: 'no-store'` | 119 | 105 |

The server timestamps show where the time went. In the replay, the request reached the server
1, 1, 1, 96, 198, 302, 428, 533 ms after the page issued it (a request waits for the previous one
to get headers), and the response reached the page mostly 1 to 3 ms after the server finished.

Ruled out: the bandwidth cap (about 9 KB per request at 5 MB/s), the server timers (the handler
took 105 ms for a 100 ms latency), CPU contention from SwiftShader (the page without any GPU work
reproduces the delay), and the pacing code. The rendering was not the cause.

**Effect on stage 1.** The 100 ms rows of `REPORT.md` measured the cache lock, not the network.
They are replaced by the rerun below. The 0 ms rows were not affected (latency 0 hides the lock).

**Effect on design.** A deployment that serves tiles as ranges of one URL must not use the
browser's HTTP cache for them: use `cache: 'no-store'`, or serve one URL per block (DESIGN 6.5), or
a different query per range (this loses the shared CDN key). `runtime/archive.ts` uses
`cache: 'no-store'` from this step on.

**Stage 1 rows, rerun** (`run-step1-rerun.sh`: the 8K archive of stage 1, WebP, 100 ms + 5 MB/s, `cache: 'no-store'`,
one 30 s run each, SwiftShader). Stage 1 values are in brackets.

| Run | Frames | Fallback frames | Hit rate | Requests | MB | Mean fetch ms | Latency P50 / P95 / P99 ms | Longest fallback ms | Evictions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| path, 0 ms | 596 | 17.6 % [14.7 %] | 95.8 % [96.5 %] | 450 [450] | 2.15 [2.15] | 30 [29] | 107 / 505 / 604 [94 / 475 / -] | 800 | 98 [99] |
| path, 100 ms + 5 MB/s | 559 | 26.5 % [28.6 %] | 92.7 % [78.1 %] | 396 [129] | 2.10 [1.20] | 119 [581] | 230 / 691 / 848 [1026 / 2895 / -] | 5866 | 80 [0] |
| path, 100 ms + 5 MB/s, 1 atlas layer | 577 | 27.0 % [34.5 %] | 92.9 % [76.2 %] | 405 [139] | 2.15 [1.24] | 120 [569] | 230 / 695 / 829 [1052 / 2923 / -] | 6916 | 317 [32] |
| path, 100 ms + 5 MB/s, merge gap 4 KiB | 567 | 27.3 % [30.6 %] | 93.4 % [78.8 %] | 350 [128] | 2.33 [1.32] | 122 [577] | 201 / 748 / 829 [988 / 2569 / -] | 6283 | 91 [0] |

Reading: the mean fetch time is now 119 ms for a 100 ms server latency. The latency P50 fell from
about 1 s to 230 ms. The fallback fraction fell only by 2 points, because the camera path of
30 s needs more tiles than were fetched before (the stage 1 run had 78 % hits and fetched 248
tiles, the rerun fetched 530). The merge gap of 4 KiB now saves 12 % of the requests (350 against 396) at
197 KB of waste, which stage 1 could not see. The one-layer cache (225 slots) now shows its cost in evictions
(317 against 80) more than in fallback frames. The numbers of these four rows replace the 100 ms rows of
`REPORT.md`. (Frames and fps columns: see the JSON; fps 18.6 to 19.8.)


## Step 2: latency-distribution server and standard metrics

`serve.mjs` options: `--dist const|lognormal|pareto`, `--latency` (constant), `--median` and
`--sigma` (log-normal: `latency = median * exp(sigma * z)`), `--xm` and `--alpha` (Pareto:
`latency = xm / U^(1/alpha)`), `--seed`, `--bandwidth` (bytes per second, shared), `--loss` and
`--rto` (loss), `--protocol h1|h2`. The draw is seeded by (seed, URL, range, occurrence), so the
same range gets the same latency in every run, whatever the order of requests.

Loss emulation (a model, not a network): per response, the number of lost packets is Poisson with
mean (packets x loss). Each lost packet adds `rto` ms (200) at a random point of the body. In h1
this stalls that response only. In h2 it stalls the whole connection, which models head-of-line
blocking of TCP. There is no congestion window, no connection setup and no TLS cost: localhost.

Metrics of every run (`report-1b.mjs`):

| Metric | Definition |
| --- | --- |
| Time to first frame (TTFF) | `performance.now()` when the GPU finished the first rendered frame (after the first block is resident). It holds page load. |
| Bytes / requests to first frame | `Archive` counters at the first frame |
| Need-to-resident P50 / P95 / P99 | time from the first feedback list that holds a missing tile to the upload of that tile |
| Fallback frames | share of rendered frames in which some tile of the newest feedback list was not resident |
| Unacceptable frames | share of frames in which some needed tile and its parent were both missing (more than one level coarser) |
| Longest fallback | longest run of consecutive fallback frames, in ms |
| Wasted | bytes received and not used (range gaps, tiles no longer needed, aborted partial tiles) |
| CPU decode ms | time awaiting `createImageBitmap` (WebP only). v2 has none. |

Distributions used below: log-normal median 80 ms, sigma 0.6 (P50 80, P95 215, P99 325 ms,
mean 96 ms), Pareto xm 50 ms, alpha 2 (P50 71, P95 224, P99 500 ms, mean 100 ms), bandwidth 12.5 MB/s
(100 Mbit/s) shared. Six requests at once, HTTP/1.1, unless a row says otherwise.

## Step 3: archive v2 against v1

**Fact (BC7 on SwiftShader).** WebGPU feature `texture-compression-bc` is available. The atlas is
`bc7-rgba-unorm-srgb` and the tile goes in with `queue.writeTexture` (no decode).

| | v1 | v2 |
| --- | --- | --- |
| Codec | WebP q85 (variable size) | BC7, bc7enc uber 0, fixed 18496 B (34 x 34 blocks) |
| Order and address | Hilbert + index (8 B per tile) | Morton, `levelBase + morton * tileBytes`, no index |
| 4K archive | 6.15 MB (mean tile 4.4 KB) | 25.25 MB (4.1 times) |
| Quality (PSNR of the original, 64 sample tiles) | not measured | 48.5 dB |
| Requests before the first frame | 2 (head 64 KiB with the index, then the mip tail range) | 1 (first block, 256 KiB fixed) |
| Bytes to first frame | 161 KB | 256 KB |
| CPU decode in a 30 s path | 1.6 s (awaiting `createImageBitmap`, off the main thread) | 0 |
| Upload call time in a 30 s path | 38 ms (`copyExternalImageToTexture`) | 8 ms (`writeTexture`) |
| Request length, mean / P50 / P95 / max | 6.4 KB / 4.4 KB / 11.6 KB / 99 KB (the mip tail) | 27.2 KB / 18.5 KB (one tile) / 37 KB / 262 KB (the first block) |

Path runs, 30 s, log-normal and Pareto latency, 12.5 MB/s, per level scheduler (the same scheduler):

| Variant (mean of runs) | Runs | TTFF ms | Need-to-resident P50 / P95 / P99 ms | Fallback frames | Longest fallback ms | Requests | MB | CPU decode ms | fps |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| v1, log-normal (seeds 1, 2) | 2 | 554 | 177 / 500 / 583 | 21.3 % | 1825 | 222 | 1.42 | 1627 | 20.3 |
| v2, log-normal (seeds 1, 2) | 2 | 439 | 183 / 641 / 762 | 19.0 % | 1967 | 204 | 5.64 | 0 | 18.9 |
| v1, Pareto (seed 1) | 1 | 387 | 172 / 503 / 604 | 19.2 % | 1267 | 221 | 1.42 | 1586 | 21.0 |
| v2, Pareto (seed 1) | 1 | 245 | 179 / 612 / 679 | 19.4 % | 2917 | 202 | 5.61 | 0 | 17.5 |

Reading:

- TTFF: v2 is lower in all three pairs (204 against 358, 673 against 751, 245 against 387 ms),
  by 80 to 140 ms. One round trip (the median is 80 ms) fewer fits. The noise of TTFF is the same
  size, so this is a weak result.
- Tail: v2's need-to-resident P95 and P99 are 140 to 180 ms higher. The bytes are 4 times larger,
  and a request of 4 tiles takes 74 KB, or 6 ms, more at 12.5 MB/s. The 12.5 MB/s share is also
  contended. With a faster link v2's tail would move toward v1's. This was not run.
- Fallback frames are the same: the number of requests is the same (about 200), because the
  limit is the round trip of each level.
- v2 removes 1.6 s of decode and the index request. It costs 4 times the bytes (25 MB for 4K).
- Morton against Hilbert: the merged range length is shorter in v2 only because v2's unit is a
  larger tile. Requests per tile are the same (about 0.7 per tile). With fixed-size tiles Morton
  needs no index, and that is the gain.

First block (pose "far", log-normal seed 1, one run each):

| First block | TTFF ms | Bytes / requests to first frame | Requests after the first frame to settle | Tiles pinned | MB at settle |
| --- | --- | --- | --- | --- | --- |
| 64 KiB | 247 | 64 KB / 1 | 2 | 3 | 0.40 |
| 256 KiB | 226 | 256 KB / 1 | 1 | 14 | 0.39 |
| 1024 KiB | 259 | 1024 KB / 1 | 0 | 56 | 1.05 |

The pose "far" needs the 21 coarse tiles. A larger first block takes them in the first request.
The TTFF differences are inside the noise. At 12.5 MB/s 1 MiB takes 80 ms, which is as large as one
round trip, so on this link 256 KiB is the middle. The right size follows the P99 of the link.

## Step 4: progressive region ranges

Archive v3 (`FORMAT.md`) groups the same BC7 tiles into region blocks of 21 tiles (a tile, its 4
children and 16 grandchildren), coarse to fine, 388,416 B. A region is read as a `ReadableStream`:
each tile is uploaded when it is complete, and a request is aborted (`AbortController`) when no
remaining tile is relevant to the newest feedback list. The "level" rows use v2 and the scheduler of
stage 1 (one range per level run). Two region modes:

- **need**: one request per region, from the first missing needed tile to the last. Tiles in the range that
  are not needed are waste. One request at a time per region.
- **full**: one request per region, from the first missing needed tile to the end of the region
  block. A tile is uploaded when it is needed or its parent is needed (the next finer level). The request is
  aborted when no remaining tile is needed or has a needed parent.

The `first` block is 256 KiB for all rows (an early run of the region rows with a 64 KiB first block
by mistake is not used).

| Variant (mean of 3 log-normal seeds) | TTFF ms | Need-to-resident P50 / P95 / P99 ms | Fallback frames | Unacceptable frames | Longest fallback ms | Requests | MB | Wasted MB | fps |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| v2, per level | 400 | 198 / 741 / 780 | 19.4 % | 0.9 % | 2322 | 200 | 5.62 | 0.00 | 16.4 |
| v3, region, need | 303 | 176 / 541 / 1776 | 19.9 % | 1.0 % | 1850 | 191 | 7.31 | 1.70 | 19.4 |
| v3, region, full | 297 | 273 / 1335 / 1601 | 11.5 % | 2.2 % | 2000 | 73 | 22.88 | 12.68 | 19.1 |

Pareto (seed 1): per level 196 / 683 / 816 ms, 19.6 % fallback, 198 requests; need 178 / 523 / 2306 ms,
23.9 %, 186 requests; full 307 / 1557 / 1774 ms, 11.1 %, 73 requests. Median 160 ms log-normal (one run, per level only): P50 / P95 / P99 321 / 1199 / 2399 ms, 23.3 % fallback,
longest fallback 4267 ms. The region rows at 160 ms were run with the wrong first block and are not used.

Reading:

- Round trips: **full** needs 2.7 times fewer requests (73 against 200). **need** does not reduce them
  (191): a region request covers few needed tiles, because the camera needs tiles one level at a time.
- Fallback fraction: **full** gives 11.5 % against 19.4 %: tiles arrive before they are needed. The longest
  fallback is the same (about 2 s). It costs 4 times the bytes (22.9 MB against 5.6 MB for 30 s,
  12.7 MB of them waste) and the share of "unacceptable" frames (needed tile and parent both
  missing) rises from 0.9 % to 2.2 %: a large request occupies a connection, and the coarse tile that
  a new view needs waits for it.
- Tail: the P95 of **full** is 1.8 times the per-level P95. The 388 KB blocks take 31 ms each at
  12.5 MB/s, six at once share the link, and the lognormal tail of a block request is the tail of a
  larger transfer.
- **need** has a worse P99 (1.8 s against 0.8 s). The reason is in the scheduler: a region has one
  request at a time, so a tile needed later waits for the whole earlier request of its region.
  This is a defect of this scheduler, not of the idea. Several requests per region, or a
  limit on the length, would be the next try.
- The deadline part of DESIGN 7.2 ("draw what has arrived at the deadline") is already how this renderer
  works (it never waits for a tile). So a "deadline" changes nothing here. The real choice is what to
  fetch ahead, and that costs bytes. Bytes are not free: 13 MB of waste for 30 s is 3.4 Mbit/s.
- Aborts: 4 to 13 requests of 190 (need) and 13 to 25 of 73 (full). The abort frees the connection and
  the link; the bytes received before the abort are counted as waste.
- Wasted bytes of "need": 1.7 MB, almost all range gaps and tiles that became unneeded.

Stills: `stills/progressive-region-sequence.png` shows the close pose at 300, 700, 1100, 1600, 2600 and
4500 ms, 120 ms median latency and 3 MB/s, **full** mode. The ground sharpens in place, with no hole.
`stills/v2-bc7-mid.png` is the v2 (BC7) mid pose.

## Step 5: replay simulator

`replay-sim.mjs` replays recorded feedback lists (8 camera paths: the stage 1 path and 7 variants with
seeded changes of position, height and target, about 20 fps, 403 to 569 frames each, recorded at 0 ms
latency with `trace=1`). Per frame the needed tiles are the listed tiles and all their ancestors,
coarse first. Without latency or network. A hit is a tile that is resident when the frame lists it.
"Miss frames" are frames with at least one listed miss (with no latency model a miss is a fallback frame
or later). Each trace holds 237 to 348 distinct tiles besides the 14 pinned tiles of the first block. The
number of tiles in one frame is about 100 (listed and ancestors), so a capacity of 48 is below the
working set of one frame. Hierarchy = a tile is not evicted while a child is resident. Spatial score
= `age in frames + lambda * distance in metres to the camera predicted 10 frames ahead`, the largest
evicted. Belady's OPT is the offline optimum for hits (with bypass).

| Capacity | Policy | Hit rate | Miss frames | Tiles fetched | Fetched again | MB fetched again |
| --- | --- | --- | --- | --- | --- | --- |
| 450 | all policies (LRU, SLRU, W-TinyLFU, spatial, OPT) | 98.6 % | 17.8 % | 293 | 0 | 0.00 |
| 192 | LRU, LRU + hierarchy, SLRU, spatial lambda 3 | 98.5 % | 19.5 to 19.6 % | 305 to 306 | 12 | 0.22 |
| 192 | W-TinyLFU | 97.4 % | 22.1 % | 526 | 233 | 4.31 |
| 192 | Spatial (lambda 30) + hierarchy | 94.8 % | 31.0 % | 1055 | 762 | 14.09 |
| 192 | Belady OPT | 98.6 % | 17.8 % | 293 | 0 | 0.00 |
| 96 | LRU | 97.1 % | 22.9 % | 613 | 320 | 5.92 |
| 96 | LRU + hierarchy | 97.2 % | 23.0 % | 550 | 257 | 4.75 |
| 96 | SLRU | 82.3 % | 33.4 % | 3683 | 3390 | 62.70 |
| 96 | W-TinyLFU | 92.7 % | 27.8 % | 1461 | 1167 | 21.59 |
| 96 | Spatial (lambda 3) + hierarchy | 95.9 % | 25.5 % | 826 | 533 | 9.86 |
| 96 | Spatial (lambda 30) + hierarchy | 81.5 % | 43.7 % | 3732 | 3439 | 63.61 |
| 96 | Belady OPT | 98.4 % | 20.9 % | 326 | 32 | 0.60 |
| 48 | LRU | 30.2 % | 49.0 % | 15310 | 15016 | 277.74 |
| 48 | LRU + hierarchy | 34.5 % | 49.0 % | 13468 | 13175 | 243.68 |
| 48 | SLRU | 27.3 % | 57.9 % | 15927 | 15634 | 289.16 |
| 48 | W-TinyLFU | 71.4 % | 52.0 % | 5852 | 5559 | 102.82 |
| 48 | Spatial (lambda 3) + hierarchy | 69.4 % | 50.8 % | 6181 | 5888 | 108.90 |
| 48 | Spatial (lambda 30) + hierarchy | 58.3 % | 63.3 % | 8504 | 8211 | 151.87 |
| 48 | Belady OPT | 75.0 % | 48.9 % | 4932 | 4638 | 85.79 |

Reading:

- With a capacity above the working set of the whole path (450 and 192 slots against 237 to 348
  tiles), every policy is the same: the misses are the first touch of each tile (cold misses).
  So the cache policy does not matter for a single sand texture at this size. It matters only when the cache is
  smaller than the path's working set. The 8K archive and several textures would raise the working
  set. The real runs: 450 slots, 0 evictions in 30 s.
- At 96 slots (near one frame's working set of about 100) LRU is close to OPT (97.1 against 98.4 %).
  SLRU is much worse (82 %): a camera that moves through tiles once is a scan, and the protected
  segment holds old tiles. This is the opposite of the expectation in DESIGN 6.2: SLRU did not help here.
- At 48 slots (below one frame's working set) LRU thrashes (30 %). W-TinyLFU (71 %) and the spatial
  score with lambda 3 (69 %) are near OPT (75 %). This is a capacity under the working set of one frame.
  A real system would grow the cache rather than live there. The hierarchy constraint helps LRU a
  little (34.5 against 30.2 %).
- Spatial lambda 30 is worse than lambda 3 at every capacity. The weight of distance against age is
  a parameter that needs tuning per scene. Nothing was tuned: two values were tried.
- W-TinyLFU at 192 slots fetched 233 tiles again (against 12 for LRU): its admission test rejected
  tiles that were needed soon. My sketch is simple (4 rows, 4096 counters, aging every 10 x capacity
  accesses). A tuned implementation may differ.

CDN model: users = the 8 traces, each with LRU 450 + hierarchy; a user fetch is a tile miss. The CDN
cache is infinite and keyed by an aligned block. Origin MB counts the first request of a block over all
users.

| Block | CDN hit rate | Origin MB (8 users) | Block requests per user | MB per user (client reads whole blocks) | Range requests per user (tile ranges, merged per frame) | MB per user (tile ranges) |
| --- | --- | --- | --- | --- | --- | --- |
| 16 KiB | 87.0 % | 10.9 | 376 | 6.2 | 224 | 5.4 |
| 64 KiB | 93.8 % | 12.4 | 115 | 7.5 | 224 | 5.4 |
| 256 KiB | 97.8 % | 14.4 | 38 | 9.9 | 224 | 5.4 |
| 1024 KiB | 99.3 % | 17.8 | 12 | 12.6 | 224 | 5.4 |
| 4096 KiB | 99.8 % | 21.0 | 3 | 14.2 | 224 | 5.4 |

Reading: when the client reads whole 256 KiB blocks it makes 38 requests instead of 224 (5.9 times
fewer round trips) and reads 9.9 MB instead of 5.4 MB (1.8 times the bytes). The CDN hit rate is high because
the 8 paths are variants of one path and cover the same area. A hit rate of 98 % does not predict
real users. The numbers show the direction: larger blocks raise the CDN hit rate and reduce the
round trips, and raise the bytes. The origin reads (14 MB for 256 KiB) are less than 8 users times
5.4 MB each (43 MB).

Layout from recorded access (first-touch order of traces 0 to 3 for the 4 test traces, tiles never
seen in training placed after in Morton order):

| Layout | Block | CDN hit rate (test users) | Block requests per user | MB per user (whole blocks) | Range requests per user |
| --- | --- | --- | --- | --- | --- |
| Morton by level | 64 KiB | 88.1 % | 113 | 7.4 | 229 |
| First-touch order | 64 KiB | 88.5 % | 115 | 7.6 | 233 |
| Morton by level | 256 KiB | 95.6 % | 38 | 9.9 | 229 |
| First-touch order | 256 KiB | 95.7 % | 38 | 9.8 | 233 |
| Morton by level | 1024 KiB | 98.6 % | 12 | 12.8 | 229 |
| First-touch order | 1024 KiB | 98.6 % | 12 | 12.3 | 233 |

Reading: **the recorded layout gives no gain over Morton** on these paths. The paths are variants
of one family, so tiles that are used together are already adjacent in Morton order within a level,
and the coarse-first fetch order does not benefit from a mix of levels in one block. A
co-access graph partition was not tried. A fair test needs different path families (several
users who go to different places), which this scene cannot give.

## Step 6: generator plus residuals

Source: `gen/sandgen.shade.ts` (TypeShade, pure math, no texture builtins). Integer hash noise: a PCG
hash of the lattice cell and the octave, 8 octaves of value noise with lattice spacing 4 to 512 px
(power-of-two scales, so the position scaling is exact in f32), smoothstep interpolation with
`mix`, an amplitude per octave, and `colour = MEAN + TINT * sum(amplitude * noise)`. There are no
transcendental functions (`exp2` was in the first draft, and the `determinism` report of `compile()`
flagged it: "3 + 2 * |x| ULP"; it was replaced by a constant scale). Only `mix` stays in the report
("inherited from x * (1 - z) + y * z").

**Fit** (`gen/fit.py`, 7 s): the power spectrum of the 4K luma is split into 8 octave rings, the power of each noise octave
in the same rings is measured on the NumPy mirror, and a non-negative least squares gives the
amplitudes. Result: amplitudes 0.097, 0, 0.067, 0, 0.059, 0.007, 0.070, 0 (every other octave is
zero: the rings overlap, so the fit is ill-conditioned and picks one of two neighbours); mean RGB
(0.6305, 0.5586, 0.4742); tint (1.020, 1.015, 0.870). Generator luma standard deviation 0.061 against
0.070 for the image (the rest is above 1/4 cycle per pixel and below 1/1024).

**CPU oracle against NumPy** (4 sample texels): the oracle (`compileModuleJs`) and an independent
NumPy float32 mirror agree to 1e-8.

**CPU oracle against GPU** (`gen/gpu-check.mjs`, WebGPU on SwiftShader, 3 patches of 1024 x 1024 texels, 9.4 M
values; the oracle value is rounded to f32 first, because the oracle returns an f64):

| Measure | Value |
| --- | --- |
| Values that differ (f32) | 29.7 % |
| Largest difference | 8.9e-8, which is 2.3e-5 of one 8-bit level (1/255) |
| Quantization steps of the residual | 2, 4, 8, 16 levels of 8 bit |
| Largest difference / smallest step | 1.1e-5 |
| 8-bit values that round differently (round(255 x g)) | 25 of 9.4 M (2.6e-6) |

The error bound `Q/2 + 255 x max difference` holds with a margin of about 4 x 10^4 on this GPU. This is
SwiftShader only. A desktop GPU with fused multiply-add and fast-math differences can differ by more
than 1 ulp, and a mobile GPU more. The bound must be measured on each target. The source has only
`mix` and plain multiply-add. Texels at a rounding boundary (25 of 9.4 M here) are the real risk if the
decoder rounds to 8 bit before it adds the residual.

**Baking.** The CPU oracle evaluates 16.8 M texels in 90 s (0.19 M per second) in Bun.

**Residual** (`gen/residual.py`, 4K level, 1024 tiles of 128 x 128, size = zlib level 6 of the int8
residual of 256 sample tiles; "entropy" is the order-0 entropy per channel):

| Predictor | Residual std | Q | PSNR dB | Zero tiles | zlib bytes per tile | entropy bytes per tile |
| --- | --- | --- | --- | --- | --- | --- |
| BC7 of the original (reference) | | | 48.5 | | 16384 (fixed, 8 bpp) | |
| none (mid grey) | 28.7 | 4 | 46.4 | 0 % | 18392 | 22930 |
| constant image mean | 19.0 | 4 | 46.8 | 0 % | 18201 | 23202 |
| **generator** | 24.6 | 4 | 46.9 | 0 % | 20249 | 26727 |
| parent mip, bilinear (Laplacian) | 5.4 | 4 | 46.9 | 0 % | 12729 | 14720 |
| parent mip + generator detail | 5.9 | 4 | 46.9 | 0 % | 13160 | 15683 |
| generator | 24.6 | 8 | 40.9 | 0 % | 13987 | 20638 |
| parent mip, bilinear | 5.4 | 8 | 41.0 | 0 % | 7963 | 9103 |
| parent mip + generator detail | 5.9 | 8 | 40.9 | 0 % | 8484 | 10058 |

(Q = 2 and 16 are in `out/residual.txt`: parent mip at Q=2 gives 52.9 dB and 18395 B per tile.)

Reading: **a statistical generator does not predict the sand**. Its residual (std 24.6) is larger than
that of a constant mean (19.0), because the generator's noise is independent of the photograph's
and adds variance. Its residual costs 11 % more zlib bytes than the constant mean (20249 against 18201
at Q=4), and more than the BC7 original. No tile has a zero residual (0 % at every Q, for every predictor
including the parent mip): sand has detail everywhere. The sparse-zero-tile idea of DESIGN 7.4 does not
apply to a scanned sand. The only predictor that works is the **parent mip** (a pyramid residual, or a
Laplacian): at Q=4 it costs 12.7 KB per tile at 46.9 dB against 16.4 KB at 48.5 dB for BC7. These are not
equal quality; interpolating between Q=2 (18.4 KB at 52.9 dB) and Q=4, equal PSNR to BC7 is about 15.5 KB:
**about 13 % less than BC7** (14.2 KB by linear interpolation in PSNR; one interpolation, no Q between 2 and 4 was run), and it needs an entropy decoder on the CPU and a variable size (an index
again). Adding the generator's detail to the parent mip raises the size by 3.4 % (13160 against 12729): its
noise does not match the image's.

DESIGN 7.4's route remains open for a generator that **is** the source (a procedural material, or a
generator fitted per instance, such as a rock's base shape plus displacement), where residuals are
small by construction. The experiment here tested only a fitted statistical generator. What it gives
that stays useful: a first frame from zero bytes (a plausible sand colour with the right mean and tint,
not the right pixels), the determinism measurement, and the build path (one TypeShade source on the CPU
oracle and on the GPU).

## Step 7: HTTP/1.1 against HTTP/2

Node `http2` with a self-signed certificate (`--ignore-certificate-errors`), v2 archive, per level
requests, log-normal median 80 ms sigma 0.6 seed 1, 12.5 MB/s, one run each. Loss = the model of step 2.

| Run | TTFF ms | Need-to-resident P50 / P95 / P99 ms | Fallback frames | Longest fallback ms | Requests | MB | Mean fetch ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| h1, 6 requests, no loss | 197 | 190 / 570 / 704 | 20.6 % | 2200 | 201 | 5.66 | 119 |
| h2, 6 requests, no loss | 231 | 188 / 603 / 719 | 18.5 % | 2550 | 200 | 5.64 | 119 |
| h2, 24 requests, no loss | 235 | 197 / 509 / 643 | 19.1 % | 2083 | 196 | 5.61 | 124 |
| h1, 6 requests, 1 % loss | 400 | 218 / 971 / 2371 | 21.7 % | 3750 | 214 | 5.92 | 151 |
| h2, 6 requests, 1 % loss | 426 | 433 / 1998 / 2851 | 22.9 % | 4883 | 192 | 5.53 | 237 |
| h2, 24 requests, 1 % loss | 397 | 352 / 1851 / 1969 | 23.3 % | 4300 | 200 | 5.61 | 299 |

Reading:

- With no loss h1 and h2 are the same within noise. The server draws latency per request, and
  localhost has no connection setup cost, so h2's gain (one connection, no new TLS and TCP
  handshakes) cannot show. h2 with 24 requests at once did not raise the throughput: the latency is per
  request and the link is shared.
- With 1 % loss h2 is **worse** (P50 433 against 218 ms, mean fetch 237 against 151 ms), as the
  theory says: one stalled connection holds all streams (head-of-line blocking of TCP), and h1's six connections
  isolate a stall to one request. This is a model: 37 of about 200 responses had a loss event.
- Not run: HTTP/3 (Node has no QUIC server, and no permissive QUIC server was installed). HTTP/3 is the
  one that this loss result asks for. Also not run: real network, connection setup cost, congestion
  control, multi-user load.

## What was not run, and why

- A desktop GPU run: none in this container.
- Basis Universal and GPU transcode: no permissive encoder was set up (the task priority was BC7 against WebP).
  BC7 and WebP are compared; ASTC and ETC2 per platform are not.
- PSNR of WebP q85 against BC7 at equal size: BC7 PSNR was measured (48.5 dB), WebP's was not. v1 against v2
  compares size, requests and CPU, not image quality.
- HTTP/3 (see step 7), a real CDN, real packet loss.
- 8K archives for v2 and v3 (a 8K BC7 archive is 101 MB). All of stage 1b uses the 4K level.
- Several seeds for steps 3, 4 and 7 are partial (2 or 3 seeds, 1 for h2). No confidence intervals.
- Co-access graph partition (step 5): only the first-touch order.
- Replay with a latency model (fallback frames are miss frames).
- WebGL2 tier, TypeShade's own host runtime (the host is still hand-written WebGPU).

## Compiler findings

Both halves = `compile()` and the language service (`src/testing/both-halves.ts`, run by `gen/both.ts`).

1. **An integer literal above the range of i32 turns into a float, and the message does not say so.**
   Repro: `export function f(v: i32): i32 { return v + 2891336453; }`.
   `compile()`: `TS8003: Type mismatch: cannot + i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).`
   Language service: the same `typeshade TS8003` text. The two halves agree. The author wrote an
   integer literal and no float. The same literal with a `u32` operand is accepted by both
   (`v * 747796405 + 2891336453` in `pcg`, both halves clean, and the WGSL has `2891336453u`).
   A message that says "the literal 2891336453 does not fit i32" would name the cause (OD-7, Rule 12.5).
2. **`compile()` returns a `determinism` report**: it flagged `exp2` (`ULP`, "3 + 2 * |x| ULP") and `mix`
   ("inherited") for the generator. It was useful: it found the transcendental call. The editor
   shows nothing for it (there is no diagnostic), so an author sees it only if they read the result of
   `compile()`. Not an error.
3. **Accepted by both halves with no workaround:** `u32` multiplication that wraps (PCG), `u32(x)` of a negative `i32`,
   `declare const x: uniform<vec4u>`, `storage<array<f32>, "read_write">`, a `@compute([256, 1, 1])` entry,
   and an identifier `patch` (WGSL reserved: emitted as `patch_`). The oracle agrees with NumPy to 1e-8.
4. **The CPU oracle returns f64 values** for `f32` results (`Math.fround` of the result matches the GPU
   to 1 ulp; the raw value differs in 100 % of values). A baker that mixes the raw value with GPU data
   must `fround` first. Not a defect if documented. The oracle's f32 flavour is `compileModuleJs`'s
   `precision` option (not tried here).
5. The oracle evaluates 0.19 M texels per second (`sand`, 8 octaves, 4 lattice hashes each): 90 s for the 4K
   level. A bake of an 8K level would take about 6 min, and a larger asset needs the GPU path.

Findings of stage 1 are unchanged (`REPORT.md`).

## Next candidates

1. Run steps 3, 4 and 7 on a desktop GPU with a real link (a CDN with HTTP/3). Everything here is SwiftShader and a model.
2. Region request scheduler: several requests per region, a cap on the length, and a prefetch rule by
   camera speed (DESIGN 4.3) instead of "every finer level of a needed tile". Measure P99 of "full" at
   half the bytes.
3. Blocks as separate URLs (one chunk file per aligned block, DESIGN 6.5): no HTTP cache lock, CDN
   keys that are shared, and the client reads whole blocks (5.9 times fewer requests in the replay).
4. Pyramid residual coding (parent mip + quantized residual) against BC7: about 13 % smaller at equal PSNR
   by interpolation (zlib bytes), with an index again and a CPU decode. A GPU decode path (compute) would remove the CPU part.
5. Basis Universal or UASTC with GPU transcode (DESIGN 3.4) for storage: BC7 4K is 4 times WebP.
6. A generator that is the source (procedural material, or a rock's shape and displacement residual) for
   DESIGN 7.4, since a statistical generator does not pay on a scanned texture.
7. A different path family (several users who go to different places) for the recorded layout of
   DESIGN 7.3 and for the replay.
8. A tuned W-TinyLFU and a spatial score fitted on training paths. The replay says the policy matters
   only below the working set of one frame.
