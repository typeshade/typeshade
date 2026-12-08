## 1. What works

Scratch measurement. No change to `src/`, `docs/`, `scripts/` or any baseline. Not for merge.
Target: WebGPU on headless Chromium, SwiftShader (`google / swiftshader`). Typed TypeShade code only: no `raw` access anywhere.

| Layer | Status | Where |
| --- | --- | --- |
| 1. JONSWAP spectrum, per-frame evolve, radix-2 FFT 256x256, 3 cascades (400 m, 100 m, 15 m) | works, verified | `src/sim.shade.ts` |
| 2. Jacobian of the displacement, foam accumulated and faded in a ping-pong texture | works | `src/sim.shade.ts` (`resolve`, `foam`) |
| 3. Projected-grid mesh, vertex stage samples the displacement, normals from FFT slopes | works | `src/water.shade.ts` (`vs`, `fs`) |
| 4. Analytic sky with sun disc, Fresnel, GGX sun specular, depth colour, crest scattering | works | `src/sky.shade.ts`, `src/water.shade.ts` |
| 6. Seabed and see-through water: scene pass into colour and depth, screen-space refraction with fallback, thickness, per-channel absorption, in-scatter, Fresnel, soft edge | works (visual check only) | `src/terrain.shade.ts`, `src/scene.shade.ts`, `src/water.shade.ts` |
| 7. Caustics on the bed from the surface slopes, faded with depth | works (visual check only) | `causticAt` |
| 8. Shore: FFT waves attenuated by water depth, waterline foam, a wave train that runs up the beach | works (visual check only); wet sand is a static darkening by height, not a record of where the water was | `waveScale`, `swashLevel`, `fs` |
| 5. Orbit camera, wind and sun controls | written (`index.html`, `main.ts` `interactive`), NOT run: canvas presentation is unusable in this Chromium (see finding 1) | `main.ts` |

Screenshots (deviceScaleFactor 2, 1920x1080): open sea `shot-calm.png`, `shot-sunglint.png`, `shot-foam.png`; through shallow water at the bed `shot-shallow.png`; along the beach `shot-beach.png`. `shots.sh` holds the commands.
Run: `bun scratch/ocean/run.ts render t=6 wind=16 az=6.0 sun=0.22 shot=x.png`, `bun scratch/ocean/run.ts bench`, `bun scratch/ocean/verify.ts`.

## 2. Findings, most painful first

1. **Canvas presentation could not be tested** (environment, not decided as a TypeShade fault). A raw WebGPU clear into a canvas ("raw" mode of `main.ts`) also loses the device in this headless Chromium (`Instance dropped in popErrorScope`). A runtime frame with a canvas target and a validation error showed the same, so the message of the error (a pipeline with no depth state in a pass with a depth attachment) was lost; with a texture target the runtime gave a full message. The screenshots read a texture back. Kind: ergonomics, undetermined. Interactive mode is unverified.
2. **No GPU time in the program runtime.** `frame.dispatch` and `pass.draw` accept no timestamp writes. Per-pass numbers below are wall time of one `await frame.submit()` each. Kind: gap already registered (gap register group 4, #542).
3. **No mip chain.** `rt.texture` has no mip level count and no mip generation. Distant waves shimmer; the workaround is a distance fade of the small cascades and of their slopes. Kind: gap already registered (group 6, #637, `GPUTextureDescriptor.mipLevelCount`).
4. **The CPU oracle is far too slow for a barrier entry, and has no texture memory.** One 256x256, 4-field FFT row pass plus column pass: 148 s in `compileModule` and 148 s in `compileModuleJs`; barrier-free entries take 0.2 to 18 s. `resolve` and `foam` write textures, which the oracle drops, so they have no oracle check (documented in surface section 33). Kind: gap already registered for the texture part (surface section 33); the speed of barrier entries on the CPU is a gap not registered.
5. **A host file cannot load a `.shade.ts` without the Vite plugin, and the repository has no package self-link.** `bun` and `node` fail on `export function` inside the shader, so constants shared with a plain-TypeScript reference had to move to `settings.ts`. In a checkout, `typeshade/runtime` needs an alias in `vite.config.mjs`; a prefix alias also captured `typeshade/runtime/internal` (`ENOTDIR`) and needed a regex alias. Kind: documentation hole.
6. **`rt.sampler({ addressMode: 'repeat' })` is accepted and ignored** (the option is `address`). The sampler clamps, and the first image was garbage. `RenderState` refuses WebGPU-spelled keys; `SamplerOptions` does not (`src/runtime/resources.ts` reads only `filter`, `address`, `compare`). Kind: bug (inconsistent with the key check of `RenderState`).
7. **`vec ** scalar` and `1 << s` for a `u32` are refused** (TS8003, both halves agree, texts are clear): `v ** vec3(2)`, `u32(1) << s`. `pow` is removed (TS8004, says `a ** b`). Cost: about ten edits in `sim.shade.ts`. Kind: ergonomics (the rules are deliberate; the cost is recorded).
8. **TS8015 warning for a WebGPU-only module with two vertex entries** (`vs` and the full-screen triangle entry): the GLSL emit cannot pick one `main()`. `compile()` warns; the editor is silent. Kind: ergonomics.
9. **Oracle bindings are shaped differently from GPU buffers**: an `array<vec4>` binding takes an array of tuples on the oracle and a flat scalar `Buffer` on the GPU. A flat zero array gave NaN with no message. Kind: documentation hole (surface section 64 / Rule 8.21).
10. **Repository checks on a new directory**: `eslint scratch` fails with `Decorators are not valid here` on `@vertex` in `*.shade.ts`; `prettier --check scratch` flags 15 files. `docs:refs` passes (0 dead references). The checks were not edited. Kind: ergonomics (a shader outside `examples/` needs lint and format rules).
11. **No complex type.** The FFT carries `vec2` and a hand-written `cmul`. Cost: small. Kind: ergonomics.
12. **A plain read of a depth texture is refused** (`textureLoad` on `texture_depth_2d`, TS8099, both halves; the editor adds a TypeScript 2769). Layer 6 needs the scene depth in the water fragment. Workaround, typed: the scene pass has a second colour target, `r32float`, and each scene fragment returns `{ color, depth: pos.z }`; the water reads it with `textureLoad` on a `texture_2d<f32>`. Cost: one more target, and every pipeline of the scene pass must declare both targets. Kind: gap already registered (`docs/capability-coverage.md` line 614, `textureLoad`, group 9, #133).
13. **TS8052 on a texture sample under a branch on a varying** (the caustics call inside `if (depth > 0)`). The text is clear and names the fix; the workaround is to sample first and multiply by a `select`. Kind: ergonomics (the WGSL rule).
14. **`void x;` is refused** (TS8099, both halves). Kind: ergonomics, trivial.
15. **An import needs `readDocument` in `compile()`** (TS8072 says so). With a relative file name the editor half of `bothHalves` reported TypeScript 2307 for `./terrain.shade.ts` while `compile()` took it; with an absolute name both took it. Not investigated further. Kind: documentation hole, or a difference of the two halves.
16. The host casts its draw bindings (`as never`) where it spreads textures, so the typed bindings of the manifest were not exercised in `scene.ts`. This is the host's choice, not a fault.
17. The editor and the compiler agreed on every other program in this work (`check.ts`, `probe.ts`; `results/probe.txt`).

Row numbers: findings 2 and 3 are in `docs/capability-coverage.md` (groups 4 and 6). Findings 1, 4 (speed), 5, 6, 7, 8, 9, 10, 11 are not listed there.

## 3. Layers by kind

- Typed code, no `raw`: layers 1 to 4 and 6 to 8 completely. Layers 6 to 8 add a shader module import (`terrain.shade.ts`, used by a vertex and two fragment entries), two colour targets in one pass, a second pass that reads both as textures, and `textureLoad` by pixel. Layers 1 to 4 use (compute with workgroup memory, `texture_storage_2d_array`, `textureSampleLevel` in the vertex stage, vertex-less grid from `vertex_index`, uniform with an array of structs, render pipelines, depth).
- Needed `raw`: none.
- Refused: a plain read of a depth texture (finding 12), worked around with typed code.
- Not done as asked: the shore depth is the analytic terrain function, evaluated in the shader; no depth field was baked. Wet sand does not follow the water.
- Blocked: layer 5 could not be verified (finding 1); GPU timing (finding 2); mip filtering (finding 3); WebGL2 was not tried.
- What WebGL2 would lack (from the documents, not measured): `texture_storage_2d_array` and workgroup barriers in compute run as pass programs; the runtime refuses a 2D-array storage texture on that tier, so the cascade array would need one texture per cascade.

## 4. Measured numbers

Configuration: `main` at 77143843 plus this branch; Chromium from `/opt/pw-browsers/chromium`; adapter `google / swiftshader`; WebGPU tier; 640x360, grid 320x180 (345,600 vertices), 3 cascades of 256x256; mean of 5 runs after a warm-up; every figure is wall time of `await frame.submit()` for one frame, so each includes submit overhead (`empty.frame` 0.3 to 2 ms). The numbers compare passes with each other only.

| Pass | ms |
| --- | --- |
| evolve (3 cascades) | 7 |
| fftRows | 304 |
| fftColumns | 313 |
| resolve | 8 |
| foam | 7 |
| whole sim step | 639 |
| draw frame, open sea only (before layers 6 to 8) | 166 |
| draw frame, two passes with terrain, caustics and refraction | 358 |

Correctness (`results/verify.txt`, cascade 0, time 1.7 s): GPU h0 vs f64 TypeScript reference, relRMS 2.9e-4; GPU FFT of four fields vs reference, relRMS 6.0e-4; CPU oracle FFT vs reference, relRMS 7.0e-7; oracle vs GPU, 6.0e-4. Realised height RMS 0.528 m against the analytic 0.534 m from the integral of the spectrum (1 percent). One bug was found this way: the first amplitude formula had a factor of 2 too large in the standard deviation; the check found it and the formula was fixed in `sim.shade.ts` and `reference.ts`.

Layers 6 to 8 have no numeric check: the result was compared by eye in the screenshots.

## 5. Judgement

Three changes that would have saved the most time:
1. Timestamp queries in the program runtime (#542): without them, no per-pass GPU time.
2. A fast CPU oracle for barrier entries, with texture memory: it took 5 minutes per check and left two passes unchecked.
3. A host story outside `examples/`: a Vite plugin entry that resolves `typeshade/runtime` in a checkout, and lint and format rules for `*.shade.ts` in any directory.
