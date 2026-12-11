# Draft section: what the 42 ms of the draw frame is (step 4a, frame cost)

Draft for `REPORT.md` section 10.3. Raw numbers: `results-realgpu/frame-cost.txt` and `frame-cost.json`. Obstacles: `FINDINGS-4a.md` (F1, F2, F3).

## 1. Configuration

- Repository `typeshade/typeshade`, branch `claude/scratch-ocean-measurement`, base commit `06f3ac3839e5f67e38bfd3355c38151603c29347` plus the commit that adds this file.
- Date 2026-12-09. Windows 11, Bun 1.4.2.
- Browser: `HeadlessChrome/158.0.0.0` (from `navigator.userAgent`; `chrome.exe --version` printed nothing), launched by `run.ts` with `--enable-unsafe-webgpu --ignore-gpu-blocklist --enable-features=Vulkan --disable-gpu-sandbox`. No extra Chrome flag was used.
- Adapter (`device.native.adapterInfo`): `nvidia / turing /` (GeForce RTX 2080; proof of the hardware adapter is REPORT section 10.1). WebGPU tier. `raw` WebGPU was used only for `adapterInfo`.
- Scene: the camera of `bench` (azimuth 2.5, elevation 0.08, radius 20, height 6, target 0,0), sun elevation 0.5, `iterations=10` terrain, water grid 320 x 180 (345 600 vertices, not indexed), terrain mesh 384 x 384 (884 736 vertices). Coverage of that view: terrain 6.9 % of the pixels, water fragments 76.9 %, the rest sky.
- Commands (each one took the lock `.gpu.lock`; each run launches one Chrome and closes it):
  - `REALGPU=1 CHROMIUM='C:\Program Files\Google\Chrome\Application\chrome.exe' bun scratch/ocean/run.ts framecost iterations=10 w=1920 h=1080 pipe=30` and the same with `w=1280 h=720`, `w=640 h=360`, `w=320 h=180`.
  - `... run.ts bench iterations=10 reps=10` (cross-check, same session): `draw.frame` 35.2 ms, `empty.frame` 0.24 ms, `sim.step.all` 3.48 ms.
- Each variant: 3 warm-up frames, then 30 repetitions of `await frame.submit()` (latency: median, min, p90), then 3 rounds of 30 frames submitted without awaiting each, awaited together, divided by 30 (pipelined). The timer resolution of `performance.now()` is 0.1 ms.

## 2. Method: how a part is removed

- `scene.ts` (scratch only): `draw()` now calls a new `frameParts(..., parts)` that can leave out the sky, terrain, blit or water draw and can set a draw count; it also records host laps. `draw()` without parts draws what it drew before. `createScene` takes optional shader modules.
- `src/water-cut.shade.ts` and `src/scene-cut.shade.ts` are scratch copies of `water.shade.ts` and `scene.shade.ts`. A bit mask in `V.debug` (a uniform) cuts one part: water `foamCover` (1), early returns after the slope stage (2), after sky and sparkle (4), after refraction and in-scatter (8), no cascade displacement samples in the vertex shader (16), no `terrainSample` in the vertex shader (32), trivial water fragment (2048), no `aerial` (4096); terrain `sunShadow` (64), `caustic` (128), bump `fbm` (256), trivial terrain fragment (512), flat terrain vertex (1024). The old debug modes 1 to 8 are removed in the copies. A hand change was needed for F1.
- Fact: with `V.debug = 0` the copies draw the same image as the original modules: 0 differing bytes of the readback at 320 x 180, 640 x 360, 1280 x 720 and 1920 x 1080.
- A cut by a uniform branch removes the work of the cut part in the running shader. It does not remove its registers or its code from the pipeline, so a cut is a close estimate, not an exact price.

## 3. Facts

### 3.1 `frame.submit()` waits for the GPU

- Fact (`src/runtime/runtime/frame.ts` `submit()`, `src/rhi/webgpu.ts` `submit()`): `frame.submit()` calls `queue.submit` and then returns a promise that awaits `queue.onSubmittedWorkDone()` and the validation-scope results. Its promise settles after the GPU finished the frame. Without a console read there is no buffer readback in it.
- Fact: `submit()` has a synchronous part of 0.0 to 0.1 ms (host), measured by timing until the call returns.
- Fact: a frame that has two passes and no draw (`empty-passes`) has an `await submit()` median of 3.3 to 3.7 ms at every size. An empty frame without a pass has 0.2 to 0.3 ms. So any frame with a pass has a floor of about 3.5 ms on `await submit()`.
- Inference (not tested): the floor comes from how Chrome and Dawn report completion of submitted work to the page, not from the GPU work. No test separated these.

### 3.2 The 42 ms is host JavaScript, not the GPU

Bench camera, 640 x 360, median of 30 repetitions of one `scene.draw()`:

| Part | ms |
| --- | --- |
| `view()`: `cascadesFor` 20.6 + `shoreFor` 6.0 (JavaScript spectrum integrals; the other lines of `view()` take 0.0 to 0.1) | 24.5 |
| `opticsFor` (JavaScript, `bandMoments`) | 6.3 |
| `device.frame()` and the five `draw` calls (encoding, uniform packing) | 0.5 |
| host part before `submit()` (`frameParts` in total) | 31.5 |
| `await submit()` (latency; floor 3.5) | 3.5 |
| `frameParts` + `submit()` (one `draw()`; p90 39.5) | 35.1 |
| GPU time of the frame by pipelined throughput | 0.67 |

- Fact: the host part is independent of the resolution (the laps are the same at 320 x 180 and at 1920 x 1080, `frame-cost.json`).
- Fact: `bench` `draw.frame` was 35.2 ms in this session (REPORT 10.3: 42.4 and 35.9 ms on earlier runs). 35.1 ms was measured here as host 31.5 + `submit()` 3.5.
- Verdict, fact: of the 35 to 42 ms, about 31 ms is host JavaScript (`cascadesFor`, `shoreFor`, `opticsFor`, which run on every frame), about 3.5 ms is the latency floor of `await submit()`, and about 0.7 ms is the GPU time of the frame at 640 x 360.

### 3.3 The cost on the GPU, pipelined (ms per frame)

| Resolution | 320x180 | 640x360 | 1280x720 | 1920x1080 |
| --- | --- | --- | --- | --- |
| full frame (mean of two runs) | 0.38 | 0.67 | 1.56 | **2.93** |
| empty passes (two clears, no draw) | 0.21 | 0.17 | 0.17 | 0.25 |
| sky only | 0.27 | 0.22 | 0.29 | 0.33 |
| sky + terrain + blit (no water draw) | 0.32 | 0.30 | 0.60 | 1.01 |
| water-only (blit + water over a cleared scene) | 0.32 | 0.51 | 1.10 | 2.04 |
| **water pass = full minus no-water** | 0.05 | 0.37 | 0.96 | **1.92** |
| water pass by `waterOff=1` (fragment early out, mesh kept; this also removes `under` and `caustic` of the terrain) | 0.07 | 0.31 | 0.88 | 1.66 |
| water fragment shader (full minus trivial fragment) | 0.06 | 0.35 | 0.93 | 1.85 |
| of it `foamCover` (full minus no `foamCover`) | 0.07 | 0.23 | 0.68 | 1.31 |
| of it the whole foam block after stage C | 0.06 | 0.31 | 0.78 | 1.49 |
| of it `aerial` | -0.01 | 0.02 | 0.01 | 0.09 |
| water vertex shader: 345 600 vertices, trivial fragment (minus 6 vertices) | 0.00 | 0.01 | 0.08 | 0.10 |
| water vertex shader: cascade displacement samples cut | 0.06 | 0.01 | 0.03 | 0.07 |
| water vertex shader: `terrainSample` cut | -0.02 | -0.01 | -0.05 | 0.07 |
| terrain draw (sky + terrain minus sky) | 0.03 | 0.09 | 0.25 | 0.63 |
| terrain fragment (base minus trivial fragment) | -0.01 | -0.04 | 0.30 | 0.69 |
| terrain vertex shader (884 736 vertices, trivial fragment minus flat vertex) | 0.02 | 0.02 | -0.07 | 0.00 |
| terrain `sunShadow` (28 taps) | -0.02 | -0.01 | 0.09 | 0.15 |
| terrain `caustic` | 0.01 | 0.01 | 0.03 | 0.05 |
| terrain bump `fbm` | 0.01 | -0.03 | 0.24 | 0.40 |
| sky | 0.01 | -0.01 | 0.01 | 0.08 |

Water fragment stages (cumulative early returns, pipelined, full scene): trivial fragment 0.32 / 0.33 / 0.63 / 1.07; + slopes and foam texture 0.34 / 0.32 / 0.68 / 1.17; + sky and sparkle 0.28 / 0.36 / 0.74 / 1.26; + refraction and in-scatter 0.31 / 0.36 / 0.78 / 1.43; full 0.39 / 0.67 / 1.57 / 2.94.

- Fact: noise. The three rounds of `full` at 1920 x 1080 were 2.94, 2.97, 2.45 ms (first run) and 2.92, 2.69, 2.92 ms (repeat). At 1280 x 720 they agree to 0.02 ms. Differences below 0.1 ms in the table are noise (negative values are the same noise). At 320 x 180 and 640 x 360 the frame is close to the pipelined floor of one `submit()` call (0.17 to 0.25 ms for an empty frame), so those columns bound the GPU time from above only.
- Fact: the frame cost on the GPU grows with the pixel count: 0.67 ms at 0.23 Mpixel (640 x 360), 1.56 ms at 0.92 Mpixel, 2.93 ms at 2.07 Mpixel. From 1280 x 720 to 1920 x 1080 the slope is 1.2 ms per Mpixel; the fixed part is about 0.45 ms (including the 0.2 to 0.25 ms of one empty frame). The vertex work (water mesh, terrain mesh) is 0.1 ms or less at 1920 x 1080: it is not where the time goes.
- Fact, at 1920 x 1080 and this camera: the draw takes 2.93 ms on the GPU. The water pass alone takes 1.92 ms (full minus no-water), and 1.31 ms of it is `foamCover` (five `cellular` calls of nine taps each plus the gradient noise). Refraction, in-scatter, sky lookup and sparkle together take 0.4 ms; `aerial` and the vertex shader about 0.1 ms each. The terrain takes 0.63 ms (0.40 of it bump `fbm`, 0.15 `sunShadow`); the sky 0.08 ms.
- Fact (negative result for the question's candidates): the 28-tap `sunShadow` and the 4 x 3 cascade samples of `caustic` are cheap here (0.15 and 0.05 ms at 1920 x 1080). In this view the terrain is 6.9 % of the pixels, and `caustic` runs only where the bed is under water.

## 4. Inferences (not tested)

- Inference: a view with more terrain (the beach stills) would raise the terrain terms; the terrain pixels were 6.9 % here, so the terrain numbers do not carry over. Not run: a beach camera.
- Inference: the pipelined time of a frame is its GPU time when it is well above the 0.2 ms of one submit. This holds for 1280 x 720 and 1920 x 1080; at 640 x 360 and below it is an upper bound.
- Inference: the 3.5 ms floor of `await frame.submit()` also lies in the simulation numbers of REPORT 10.3 (`evolve` 3.84 ms, `fftRows` 3.6 ms and so on). Measured here: each simulation pass takes 0.22 to 0.24 ms per call when submitted in a batch, and the whole step (`sim.step.all`, with `paramsFor`) 0.47 ms per call, against 3.1 ms by `await submit()` (the passes of this run: `evolve` 0.233, `fftRows` 0.220, `fftColumns` 0.233, `resolve` 0.232, `foam` 0.238 ms; these are also close to the single-call floor, so they are upper bounds).

## 5. What could not be separated, and what the runtime lacks

- `await frame.submit()` cannot separate the parts: its floor (3.5 ms) is larger than every part of the GPU frame except the water pass and the full frame at 1920 x 1080 (and at that size it showed 3.8 to 5.2 ms with large scatter). Only the pipelined measure separates them.
- The pipelined measure gives a throughput of the whole queue, not the time of one pass or one draw inside a frame. The parts are therefore taken as differences of removed variants, and those carry the noise given above (about 0.1 ms; 0.3 to 0.5 ms at 1920 x 1080 for some rounds).
- The typed runtime has no timestamp query (#542). A `timestamp-query` cross-check through `device.native` was not run: it needs `timestampWrites` in the pass descriptors, which the typed `Frame.pass` builds and does not expose, and it may need `--enable-dawn-features=allow_unsafe_apis` in the Chrome flags. Not run, so no number here comes from a GPU timer.
- What a typed runtime would need for this question: a GPU duration of a frame or of a pass (the information that #542 asks for), and a `submit()` whose result does not wait for completion detection (a floor of 3.5 ms hides everything below it).

## 6. Files changed (all in `scratch/ocean/`)

- New: `framecost.ts`, `src/water-cut.shade.ts`, `src/scene-cut.shade.ts`, `FINDINGS-4a.md`, this file, `results-realgpu/frame-cost.txt`, `results-realgpu/frame-cost.json`.
- Edited: `main.ts` (one import and one `framecost` branch), `scene.ts` (`frameParts`, optional modules, `readSceneDepth`, host laps).
- Not done: the pixel check (`pixels`), a beach camera, a second adapter, the unit suite, lint, format, a full build.
