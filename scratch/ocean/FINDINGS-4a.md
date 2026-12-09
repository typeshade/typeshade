# Findings of step 4a: obstacles met in TypeShade

Each entry: minimal source, exact diagnostic, what was done instead. Added by the frame-cost measurement (`framecost.ts`).

## F1. `textureSample` after a uniform early return: rejected by Chrome, accepted when the same sample comes first

- Where: `scratch/ocean/src/water-cut.shade.ts`, a scratch copy of `water.shade.ts` for `framecost.ts`. I added early returns on a uniform condition (`if (cut(2)) { return ...; }`, where `cut(bit)` tests `u32(V.debug) & bit`, and `V.debug` is a uniform) before the existing line `const trail = textureSample(surfHist, smp, w.ground / V.terrainSize + 0.5);` of `fs`.
- Minimal source (the shape; not run in isolation):

  ```ts
  @fragment
  export function fs(w: WaterVarying): vec4 {
    if (cut(4)) { return vec4(0, 0, 0, 1); }          // uniform condition
    const straight = textureLoad(sceneColor, vec2i(w.pos.xy), 0).rgb;
    if (V.waterOff > 0 || distance(unproject(...), V.camera) < range) { return vec4(display(straight, V.exposure), 1); }  // non-uniform condition (existing code)
    const trail = textureSample(surfHist, smp, w.ground / V.terrainSize + 0.5);
    ...
  }
  ```

- Diagnostic of Chrome (Dawn/Tint), as printed by the page, when the scratch scene created the pipelines:

  ```
  Error while parsing WGSL: :423:15 error: 'textureSample' must only be called from uniform control flow
    let trail = textureSample(surfHist, smp, ((_licm2 / V.terrainSize) + 0.5));
                ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  :367:3 note: control flow depends on possibly non-uniform value
    if (((V.waterOff > 0.0) || ((straightSky == false) && (distance(straightBed, V.camera) < range)))) {
  :343:34 note: parameter 'w' of 'fs' may be non-uniform
    let range = distance(V.camera, w.world);
  ```

  followed by the page error `The compute pipeline of "surfStep" (water-cut.shade.ts:145) could not be created: [Invalid ShaderModule (unlabeled)] is invalid due to a previous error.`
- Fact: the unchanged `water.shade.ts` has the same early return before the same `textureSample`, and it compiles and runs. The name `_licm2` in the message shows that the emitted WGSL is a transformed form (a loop-invariant-code-motion pass of the compiler); I did not read the emitted WGSL of the original.
- Inference (not verified): the compiler hoists or reorders the `textureSample` of the original so that it stands in uniform control flow, and my extra branches stopped that. The compiler does not report this as its own diagnostic: the author learns of it only as a Tint error at pipeline creation, and no TypeShade diagnostic names the rule.
- What I did instead: moved the `trail` sample by hand to the line after `foamAt` (before every early return) in the scratch copy. The copy then compiled, and its output at `V.debug = 0` is byte-identical to the original (`fidelity.differing = 0` at all four sizes).

## F2. `Frame.submit()` has no way to measure GPU time, and its latency floor hides everything below about 3.5 ms

- Known: issue #542 (no timestamp-query API in the typed runtime).
- Fact (`results-realgpu/frame-cost.txt`): a frame with two passes and no draw calls has `await frame.submit()` median 3.3 to 3.7 ms at every size, while `device.frame().submit()` with no pass at all takes 0.2 to 0.3 ms (`bench`: `empty.frame`). Every pass of the simulation (`evolve`, `fftRows`, `fftColumns`, `resolve`, `foam`) shows the same 3.0 to 3.5 ms by `await submit()`, and 0.22 to 0.24 ms when many are submitted before one await.
- Consequence: a number from `await frame.submit()` below about 4 ms cannot be told from the floor. The bench table of REPORT section 10.3 reads all of the simulation passes at the floor.
- What I did instead: submitted N frames without awaiting each and divided the wait of all by N. This is a pipelined throughput, not a per-pass GPU time. A timestamp query through the raw escape hatch was not tried: the typed runtime builds the passes itself, so a `timestampWrites` entry cannot be added to a pass descriptor from outside without re-writing the draw path (not cheap). Not run.

## F3. Not a TypeShade defect, recorded for the owner: `scene.draw()` spends 30 ms of host JavaScript

- Fact: `view()` of `scene.ts` calls `cascadesFor(ocean)` (20 ms, host median), `shoreFor(ocean)` (6 ms) and, in `draw()`, `opticsFor(chl, ocean)` (6 ms) on every frame. Each of them integrates the spectrum in plain JavaScript (`bandMoments`). This is scratch code, not the compiler or the runtime. It is the main part of the 35 to 42 ms that the bench calls `draw.frame` (see `REPORT-4a-frame-cost.md`).
- What I did instead: nothing in `scene.ts` changed for it; `framecost.ts` times the host part and the GPU part apart.
