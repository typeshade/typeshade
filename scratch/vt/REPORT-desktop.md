# Desktop report: the virtual texture on a real GPU (RTX 2080)

Scratch work. It is never merged. Runs of 2026-12-10 and 2026-12-11.

## Configuration

| Item | Value |
| --- | --- |
| Measured commit | `8b28244b` (1b step 3). `ce91b92a` (steps 4 to 7) arrived during the runs and was not measured |
| GPU, driver | NVIDIA GeForce RTX 2080, 610.88 |
| Browser | Chrome 158.0.8127.108, headless, through Playwright 1.64.1 |
| OS, tools | Windows 11 (26300), Node 24.14.0, Bun 1.4.2, MSVC 14.44, Python 3.14 (NumPy 2.4.6, Pillow 12.2.0) |
| Archives | `sand-4k.tsvt` 6.15 MB (WebP q0.85), `sand-4k.tsvt2` 25.25 MB (BC7); built locally from the 8K source with `--skip-levels 1`, not committed |
| `texture-compression-bc` | Available |
| Scene | 640 x 360, 30 s camera path, 450 atlas slots, 6 requests at once |
| 0 ms | `--latency 0`, no bandwidth cap |
| Log-normal | `--dist lognormal --median 80 --sigma 0.6 --bandwidth 12500000`, seeds 1 and 2 |
| Pareto | `--dist pareto --xm 50 --alpha 2 --bandwidth 12500000`, seed 1, run twice |

The log-normal rows are two seeds, not two repeats of one seed.

## What differs from the committed scripts

No committed file was edited. `results-realgpu/desktop.cjs` is a preload for the committed
scripts.

- It starts the installed Chrome on the real GPU instead of SwiftShader.
- It records one GPU timestamp span per submission (first pass begin to last pass end). It stops
  the run above 10 ms. No run stopped. `writeTexture` and `copyExternalImageToTexture` are outside
  the span.
- It runs a patched copy of `serve.mjs`, because `serve.mjs` does not work on Windows:
  1. `normalize()` gives backslashes, so `/` and `/assets/` do not resolve.
  2. `file.includes('/out/')` is false, so a `.tsvt2` file would get **no latency**.
  3. `setTimeout` ticks at about 15.6 ms (measured: 1.3 ms asked, 14.75 ms taken). By inference
     this would cap the paced bandwidth near 1 MB/s. The copy waits with `setImmediate`.

`bc7tool` needs binary stdin and stdout on Windows (`bc7tool-win.c`, `build-bc7tool.cmd`).
Git Bash needs `MSYS_NO_PATHCONV=1`, or it rewrites `/assets/...` in the query.

## Path runs

First frame, tiles and cost on the CPU:

| Run | First frame ms | KB / requests to first frame | Need-to-resident P50 / P95 / P99 ms | Fallback frames | Unacceptable frames | Longest fallback ms | Requests | MB | CPU decode ms | Upload ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| v1 0 ms, 1 | 836 | 161 / 2 | 9 / 73 / 85 | 2.5 % | 0.2 % | 83 | 226 | 1.42 | 719 | 116 |
| v1 0 ms, 2 | 791 | 161 / 2 | 8 / 64 / 76 | 2.6 % | 0.2 % | 74 | 228 | 1.42 | 629 | 111 |
| v2 0 ms, 1 | 741 | 256 / 1 | 5 / 57 / 61 | 2.0 % | 0.1 % | 58 | 227 | 5.63 | 0 | 6 |
| v2 0 ms, 2 | 758 | 256 / 1 | 8 / 53 / 53 | 2.3 % | 0.1 % | 56 | 225 | 5.63 | 0 | 6 |
| v1 log-normal, seed 1 | 816 | 161 / 2 | 110 / 255 / 363 | 25.4 % | 0.6 % | 669 | 226 | 1.42 | 341 | 40 |
| v1 log-normal, seed 2 | 927 | 161 / 2 | 112 / 272 / 331 | 26.5 % | 0.6 % | 700 | 226 | 1.42 | 316 | 17 |
| v2 log-normal, seed 1 | 726 | 256 / 1 | 119 / 537 / 2090 | 29.5 % | 1.8 % | 1239 | 229 | 5.63 | 0 | 6 |
| v2 log-normal, seed 2 | 878 | 256 / 1 | 114 / 514 / 2121 | 26.9 % | 1.2 % | 924 | 233 | 5.63 | 0 | 7 |
| v1 Pareto, 1 | 861 | 161 / 2 | 93 / 383 / 519 | 25.2 % | 1.3 % | 721 | 226 | 1.42 | 336 | 32 |
| v1 Pareto, 2 | 819 | 161 / 2 | 92 / 381 / 515 | 25.0 % | 1.3 % | 697 | 226 | 1.42 | 319 | 33 |
| v2 Pareto, 1 | 770 | 256 / 1 | 94 / 437 / 2146 | 28.5 % | 0.7 % | 1217 | 227 | 5.63 | 0 | 7 |
| v2 Pareto, 2 | 793 | 256 / 1 | 93 / 424 / 2138 | 28.1 % | 0.7 % | 817 | 228 | 5.63 | 0 | 5 |

Frames and GPU:

| Run | fps | Frame ms median / p95 / p99 | GPU submission ms median / p95 / max | Hit rate |
| --- | --- | --- | --- | --- |
| v1 0 ms, 1 | 237.6 | 4.2 / 4.3 / 4.3 | 0.028 / 0.033 / 0.035 | 99.7 % |
| v1 0 ms, 2 | 176.5 | 5.5 / 6.1 / 6.5 | 0.028 / 0.033 / 0.036 | 99.7 % |
| v2 0 ms, 1 | 232.1 | 4.2 / 5.5 / 6.1 | 0.027 / 0.031 / 0.038 | 99.7 % |
| v2 0 ms, 2 | 176.3 | 5.5 / 6.1 / 6.5 | 0.027 / 0.031 / 0.037 | 99.7 % |
| v1 log-normal (2 runs) | 176 | 5.5 / 6.1 / 6.6 | 0.028 / 0.033 / 0.037 | 97.8 to 97.9 % |
| v2 log-normal (2 runs) | 176 | 5.5 / 6.1 / 6.5 | 0.027 / 0.031 / 0.039 | 96.9 to 97.1 % |
| v1 Pareto (2 runs) | 176 | 5.5 / 6.1 / 6.5 | 0.028 / 0.033 / 0.036 | 97.7 % |
| v2 Pareto (2 runs) | 176 | 5.5 / 6.1 / 6.6 | 0.027 / 0.031 / 0.038 | 97.4 to 97.5 % |

- All 12 path runs: 304 tiles uploaded, 0 evictions, 0 wasted bytes, 0 page errors.
- `fps` is the headless frame clock, not the GPU's limit. The GPU worked under 0.04 ms per frame.
  Why the clock was 4.2 ms in the first two runs and 5.5 ms later is not known.
- The 10 s trial took 2258 ms to the first frame; later runs took 700 to 930 ms. A cold shader
  cache is the likely cause (not checked).
- CPU decode is the sum of the `createImageBitmap` waits, not CPU time of one thread.
- Full records without the request logs: `results-realgpu/runs.json`.

## Against the SwiftShader runs

**Limit of this comparison:** the SwiftShader numbers of 1b step 3 are not committed at
`8b28244b` or `ce91b92a`. Only the stage 1 table (`REPORT.md`) is. Stage 1 used the 8K v1
archive, other server settings and the HTTP cache lock that step 1 removed. So no number below
is a SwiftShader-against-GPU ratio.

| Statement | On the RTX 2080 |
| --- | --- |
| Round trips are the limit, not bandwidth or request count (stage 1) | **Holds.** Fallback frames go from 2 to 3 % at 0 ms to 25 to 30 % with latency. The P50 need-to-resident time is 92 to 119 ms against a drawn median latency of 68 to 88 ms. v2 used about 0.19 MB/s of the 12.5 MB/s cap |
| The HTTP cache lock caused the extra latency (step 1) | **Consistent.** With `cache: 'no-store'` the median fetch time is within about 8 ms of the median drawn latency |
| `fps` and frame time (stage 1: about 24 fps) | **Does not carry over.** That was SwiftShader. Here the frame clock is the limit |
| GPU cost of feedback, dedup and colour passes | New: about 0.028 ms median, 0.039 ms maximum at 640 x 360 |

### v1 against v2 on this machine

- **v2 is better at 0 ms.** Fallback frames 2.0 to 2.3 % against 2.5 to 2.6 %. P95 53 to 57 ms
  against 64 to 73 ms. The sample is two runs each.
- **v2 is not better with latency.** Fallback frames 26.9 to 29.5 % against 25.0 to 26.5 %. P50 is
  about equal. P95 is higher (424 to 537 ms against 255 to 383 ms).
- **v2 has a long tail.** P99 is 2.1 s in all four latency runs, against 0.33 to 0.52 s for v1.
  The cause is **not found**. The longest single fetch was 1.07 s or less, so by inference part of
  the time is spent before the request (the queue, or a tile that left the view and came back).
- **v2 costs 4 times the bytes** (5.63 MB against 1.42 MB for the same 304 tiles).
- **v2 removes the decode** (0 ms against 316 to 719 ms over a run) and most of the upload time.
- **First frame:** v2 needs one request of 256 KB, v1 two of 161 KB together. The times overlap
  (726 to 878 ms against 791 to 927 ms), because device and pipeline setup dominate.

## Stills (v2, 0 ms)

| Pose | File | Frames drawn | Requests | KB |
| --- | --- | --- | --- | --- |
| close | `results-realgpu/still-v2-close.png` | 22 | 28 | 1502 |
| mid | `results-realgpu/still-v2-mid.png` | 20 | 16 | 1502 |
| far | `results-realgpu/still-v2-far.png` | 15 | 2 | 382 |

The mid still looks the same as the committed `stills/b-sand-4k.tsvt2-mid.png` by eye. No pixel
comparison was made.

## Not run

- Steps 4 to 7 of 1b (`ce91b92a`): region ranges, replay simulator, sand generator, h2.
- The first-block size runs of `run-step3.sh`, merge gap, one atlas layer, the 8K archives.
- A visible window, a real network, a second machine.
- No test suite and no lint (desktop rule).

## Reproduce

From `scratch/vt/`, in Git Bash, after `sh build.sh` and the two archive builds:

1. Run `sh tools/fetch-bc7enc.sh` (its `cc` step fails on Windows).
2. Run `results-realgpu/build-bc7tool.cmd`.
3. Run `python build-archive2.py --source <8k.jpg> --out out/sand-4k.tsvt2 --skip-levels 1`.
4. Run `node -r ./results-realgpu/desktop.cjs build-archive.mjs --source <8k.jpg> --out out/sand-4k.tsvt --quality 0.85 --skip-levels 1`.
5. Run `sh results-realgpu/run-one.sh <v1|v2> <0ms|lognormal|pareto> <seed> <repeat>` for each run.
6. Run `node results-realgpu/summarize.mjs`.
