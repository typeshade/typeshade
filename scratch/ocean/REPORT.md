# Scratch ocean: report

Scratch measurement. Nothing outside `scratch/ocean/` changed. The pull request stays a draft and is not for merge.
Configuration: `main` at 77143843 plus this branch; Chromium of `/opt/pw-browsers/chromium`; adapter `google / swiftshader`; WebGPU tier; 2026-12-08.
Part 1 is the first session (layers 1 to 8). Part 2 is this session: generated terrain, physically based ocean, validation, foam.

## 1. What runs (part 2)

All shader code is typed TypeShade. No `raw` WebGPU is used anywhere.

| Item | Status | Where |
| --- | --- | --- |
| A1 heightfield in compute passes: ridged multifractal and fBm, virtual-pipes hydraulic erosion, thermal erosion | runs; 512 x 512, cell 4 m, 1200 iterations, 100 to 107 s | `src/terragen.shade.ts`, `terragen.ts` |
| A2 coast: jump-flood distance to the sea-level contour, Dean profile below the waterline, foreshore and berm above | runs | `coast`, `shoreSeed`, `shoreJump` |
| A3 normals from the heightfield, sun shadow marched over it, sand / rock / grass / soil, damp sand and a water film that follow the run-up | runs | `src/scene.shade.ts`, `src/shore.shade.ts` (`wetStep`) |
| A4 baked terrain texture (height, sand weight, signed shore distance, flow) read by the ocean; the analytic terrain is gone | runs | `bake`, `src/terrain.shade.ts` |
| B1 JONSWAP with Donelan-Banner spreading, omega^2 = g k tanh(k h), TMA depth factor, shoaling and a breaking limit near the shore | runs, validated (C1 to C3) | `src/sim.shade.ts`, `physics.ts` (`shoalTables`) |
| B2 exact Fresnel (n = 1.33), Snell refraction, Beer-Lambert with Kd of Morel and Maritorena 2001, single scattering with a phase function | runs, validated (C4, C5) | `src/optics.shade.ts`, `src/water.shade.ts` |
| B3 Rayleigh and Mie single scattering baked in a compute pass; sun and sky irradiance from the same model; linear HDR, ACES fit, sRGB curve | runs | `src/sky.shade.ts`, `scene.ts` (`lightFor`) |
| B4 foam from the Jacobian of the summed displacement, persistence 3.53 s, cellular pattern at five scales, diffuse shading | runs; still stylised (section 6) | `foam` of `src/sim.shade.ts`, `foamCover` of `src/water.shade.ts` |
| B5 caustics from the refracted sun rays of the simulated surface | runs | `caustic` of `src/scene.shade.ts` |
| B6 moire and swirls | moire fixed, cause confirmed; swirls not isolated (section 5) | `keep` and the `seen` weight of `src/water.shade.ts` |
| C1 to C5 | numbers in section 4 | `validate.ts`, `results/validate.txt` |

Pictures (1920 x 1080 pixels, deviceScaleFactor 2): `shot-open-sea.png`, `shot-shallow.png` (bed and caustics), `shot-beach.png` (breaking front, lace, damp sand), `shot-terrain.png` (terrain alone), `shot-foam-wide.png` and `shot-foam-close.png` (U10 = 16 m/s), `shot-jacobian-mask.png` (red and white: J under the threshold; green: 1 - J; blue: residual foam), `terrain-map.png` (height map and masks), `evidence-moire-before.png` (fades off).

Run: `bun scratch/ocean/run.ts render t=10 wind=12 beach=1 shot=x.png`, `bun scratch/ocean/run.ts validate`, `bun scratch/ocean/run.ts foamscan wind=12 th=0.607`, `bun scratch/ocean/run.ts terrain shot=x.png`, `bun scratch/ocean/run.ts bench iterations=10`.

## 2. Models, constants and their sources

`sources/terrain.md`, `sources/waves.md` and `sources/optics.md` hold each citation, the page that was read and the status of each value. "Read" below means a sub-agent saw the value in the text of a fetched page on 2026-12-08. No constant was taken from memory.

| Model or constant | Value | Source | Status |
| --- | --- | --- | --- |
| Hydraulic erosion equations | water, flux, velocity, capacity C = Kc sin(alpha) v, semi-Lagrangian transport, evaporation | Jako and Toth 2011 (an improved Mei, Decaudin, Hu 2007); scale-down factor K as Stava et al. 2008 print it | read; the Mei 2007 paper itself was not reachable |
| Kc, Ks, Kd, Ke | 0.15, 0.5, 0.5, 0.02 | inside the ranges of Jako and Toth, Table 2 | read (ranges); the values are tuned |
| dt, pipe area, rain | 0.2 s, 8 m^2, 0.004 m/s | none | tuned: the cell is 4 m, and the run compresses geological time |
| Lower bound of sin(alpha), erosion depth limit | 0.05, 10 m | Jako and Toth state the bound, give no number; Kdmax 10 is their value | tuned / read |
| Ridged multifractal | H 0.9, offset 1, gain 2, lacunarity 2 | Musgrave, `fractal.c` and course notes | read |
| Talus | tan 40 deg rock, tan 34 deg sand | lecture notes (35 to 40 deg); Wikipedia table (dry sand 34 deg) | read, secondary |
| Dean profile h = A x^(2/3) | A = 0.125 m^(1/3) for D50 = 0.3 mm | Coastal Engineering Manual, Table III-3-3 | read |
| Depth of closure | 7 m (2.28 He - 68.5 He^2/(g Te^2), He 3.5 m, Te 9 s) | Hallermeier, as the CEM prints it | read, secondary |
| Foreshore slope | 1:25 | Hong Kong CEDD table, D50 0.3 mm: 1:25 to 1:50 | read, secondary |
| Setup and swash | 0.35 beta sqrt(H0 L0); sqrt(H0 L0 (0.563 beta^2 + 0.004)) | Stockdon et al. 2006 | read on a secondary page |
| Bore travel time over the Dean profile | 1.5 x^(2/3) / sqrt(g A) | derived here from c = sqrt(g h) | derived |
| JONSWAP | alpha = 0.076 x^-0.22, f_m = 3.5 (g/U10) x^-0.33, gamma 3.3, sigma 0.07 / 0.09 | Hasselmann et al. 1973 | read (0.07 from secondary texts) |
| Spreading | sech^2(beta theta), beta of Donelan et al. 1985 and Banner 1990 | Arc Blanc, arXiv:2503.03326 | read, secondary only |
| Dispersion and group speed | omega^2 = g k tanh(k h) | Wikipedia | read |
| TMA depth factor | tanh^2(kh) / (1 + 2kh / sinh 2kh) | Kitaigorodskii et al. 1975, Bouws et al. 1985 | seen in the code of `wavespectra` only |
| Shoaling | Ks = sqrt(cg0 / cg) at the peak | derived from energy flux | derived |
| Breaking limit | Hs = sqrt(2) 0.42 h | Thornton and Guza 1983 | gamma 0.42 read as a model parameter; the saturated form was not read |
| Horizontal orbit | a / tanh(kh) | linear theory | not checked on the web |
| Cox-Munk slopes | 0.003 + 0.00512 W, upwind 0.00316 W, crosswind 0.003 + 0.00192 W, W at 12.5 m | Cox and Munk 1954 | read in the original |
| Whitecap coverage | W = 3.84e-6 U10^3.41; 4.82e-4 (U10 + 1.98)^3 percent | Monahan and O'Muircheartaigh 1980; Callaghan et al. 2008, both in Albert et al. 2016 | read, secondary |
| Foam persistence | 3.53 s | Monahan and O'Muircheartaigh 1980, in Albert et al. 2016 | read, secondary |
| Foam reflectance | 0.55 | Whitlock et al. 1982 not read; Moore et al. 1998 report 50% to 100% in earlier work | inside the read range |
| Refractive index | 1.33 | the brief; the Ocean Optics Web Book fit gives 1.334 at 550 nm | read |
| Attenuation | Kd = Kw + chi Chl^e at 680, 550, 440 nm; Chl 0.2 mg/m^3 gives 0.482, 0.0719, 0.0460 1/m | Morel and Maritorena 2001, Table 2 | read |
| Scattering | pure sea water 0.00288 (500/lambda)^4.32; particles 0.416 Chl^0.766 (lambda/550)^nu | Morel 1974 in IOCCG Report 3; Morel et al. 2002 in the Web Book | read |
| Phase function | Henyey-Greenstein g 0.924, backscatter fraction 0.0183; molecular 3/(16 pi)(1 + cos^2) | Mobley, Sundman, Boss 2002; Web Book | read |
| Diffuse reflectance of deep water | R = 0.33 bb / a | Morel and Maritorena 2001, Eq. 7 | read |
| Atmosphere | Rayleigh 5.8e-6, 1.36e-5, 3.31e-5 1/m, 8 km; Mie 4.0e-6 scattering, 4.44e-6 extinction, 1.2 km, g 0.8; ozone; radii 6360 and 6420 km; sun radius 4.675 mrad | Bruneton 2017, `demo.cc` | read |
| Solar irradiance | 1.474, 1.8504, 1.91198 W m^-2 nm^-1 | ASTM G173 ETR as binned in `demo.cc` | read there; the NREL table was blocked |
| Tone map | x(2.51x + 0.03) / (x(2.43x + 0.59) + 0.14), then the sRGB curve | Narkowicz 2016; IEC 61966-2-1 through Wikipedia | read |

Artistic approximations, each chosen by eye and not sourced:
- the base shape of the island, the rain field, the split of each broadband albedo into three bands (sand 0.46 / 0.40 / 0.30 from the table value 0.40; grass and rock);
- the wave shape of the swash oscillation and its alongshore phase; the drying rates of sand (no published time scale was found);
- the foam pattern: Voronoi cells at 0.03, 0.11, 0.42, 1.7 and 6.5 m, the warp, the elongation along the wind, the time scale 0.6 s of the dense stage;
- the Jacobian threshold 0.607 (calibrated, section 4), the surf-zone foam on the front face of a crest, the foam line at the swash tip;
- the fade of caustic contrast with depth and with distance; the clamp of the focus factor to 5;
- the effective Fresnel angle for unresolved slopes; the display of three spectral bands as the three sRGB primaries, normalised by the solar irradiance.

Not modelled: refraction and diffraction of waves around the island, sheltering, the shortening of wavelength in shallow water, plunging breakers, wave-wave interaction, capillary waves (k above 44 rad/m), multiple scattering in the sky and in the water, polarisation, bubbles under the surface, underwater views, shadows of the terrain on the water. The wave field has one depth; the shore only scales its amplitude.

## 3. Findings about TypeShade, most painful first

1. **No host call fills a texture with data.** I wrote a 100 s terrain bake and could not keep its result between page loads; every picture with terrain eroded again. Both halves are not involved: this is the runtime. Registered: `docs/capability-coverage.md` line 145, `GPUQueue.writeTexture()`, planned (change 0050).
2. **No mip chain** (#637, registered, `GPUTextureDescriptor.mipLevelCount`). Cost in part 2: a per-cascade fade by pixel footprint with the lost slope variance moved into a roughness term, a fade of the vertex displacement by grid spacing, and footprint tests in the foam pattern at five scales. A hand-made chain of box-filtered textures would need one binding for each level.
3. **`Texture.read()` and `readFloats()` give layer 0 of an array texture only.** The validation of cascades 1 and 2 reads the `spec` storage buffer in place of the displacement texture. Registered in part: `GPUTextureViewDescriptor.baseArrayLayer`, #637; the doc comment of `Texture.read` states the limit.
4. **The two halves differ on a binding declared twice.** I wrote `export declare const V: uniform<View>` in one module and `declare const V: uniform<View>` again in the importer. `compile()` refuses it (TS8023: "Binding "V" is declared in both ... rename one"). The editor reports nothing. Not found in `docs/capability-coverage.md`.
5. **A draw refuses a binding that its entry does not reach.** I passed one object of shared bindings to each draw. The runtime threw `"skyFs" (scene.shade.ts:45) reaches no binding "O"; it binds "V", "A", "skyTex", "skySmp"`. The text is clear. The host must keep an exact list for each pipeline, and the list changes when a shader function starts to read one more binding. The host wrote `as never`, so the type check did not help. Not found as a row; the behaviour has tests (`src/runtime/gl-draw.test.ts`).
6. **TS8015 for two vertex entries in one module** stays (part 1, finding 8): `scene.shade.ts` and `water.shade.ts` both warn; the editor is silent.
7. **Repository hooks read `scratch/`.** `docs:impact` matched `scratch/ocean/run.ts` to `src/cli/run.ts` and `terrain.shade.ts` to an example in `docs/use-typeshade-surface.md` by base name. Four commit attempts failed until the report named no removed file and the message carried a `Docs-Impact:` trailer. A hook also ran on a command that only wrote a script holding the words `git commit`. This is the repository's check, not TypeShade.
8. **No GPU time** (#542) and **the slow CPU oracle** (part 1, findings 2 and 4) still hold. Part 2 validated with f64 TypeScript on read-backs and did not run the oracle.
9. **Positive: shared modules work.** `export declare const` of a binding, `export class` of a uniform struct, exported functions that read bindings, and `import` of all three compiled in both halves at the first try (`frame`, `terrain`, `shore`, `noise`, `optics`, `sky`). A pipeline binds only what its entry reaches.
10. **Positive: `array<f32, 32>` inside a uniform class** compiled and ran, and the host passed a plain number array. WGSL alone would need a wrapped element.
11. **Positive: first-try compiles.** `terragen.shade.ts` (11 entries), `sky.shade.ts`, `optics.shade.ts` and the rewritten water shader compiled in both halves at the first run. They use `tanh`, `sinh`, `cosh`, `refract`, `dpdx`, `textureDimensions`, `f32(bool)`, `u32(i32)`, vector `select`, and loops with negative counters. Part 2 met no new TS8xxx refusal.

Part 1's findings 1 to 17 are in the history of this file (commit 3ea460e). Those that still cost time in part 2 are named above.

## 4. Numbers

Validation (`results/validate.txt`; fetch 100 km, depth 200 m, wave direction 0.6 rad; mean of four times):

| U10 (m/s) | Hs measured (m) | 4 sqrt(m0) of the spectrum (m) | difference | mss measured | mss of the band (k up to 44 rad/m) | Cox-Munk total | measured / Cox-Munk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8 | 1.650 | 1.755 | -6.0% | 0.02544 | 0.02613 | 0.04480 | 57% |
| 12 | 2.663 | 2.514 | +5.9% | 0.03263 | 0.03271 | 0.06569 | 50% |
| 18 | 3.674 | 3.601 | +2.0% | 0.04040 | 0.04085 | 0.09704 | 42% |

- C1. The height agrees with the spectrum inside 6%. One realisation holds about six spectral bins at the peak, so this scatter is expected. Pierson-Moskowitz (0.22 U10^2 / g) gives 1.44, 3.23 and 7.27 m: the sea of this fetch is young at 12 and 18 m/s.
- C2. The slope variance agrees with the integral of the modelled band inside 3%. It is 42% to 57% of Cox-Munk, because the band ends at a wavelength of 14 cm. The shader gives the rest to the glitter term (`subgridSlope`). Upwind to crosswind ratio at 12 m/s: 1.32 measured, 1.46 Cox-Munk.
- C3. Phase speed of one component, wavelength 49.6 m: deep (kh 25.3) 8.80241 m/s measured, 8.80227 expected; shallow (h 2 m, kh 0.253) 4.38311 measured, 4.38305 expected. Relative error 1.6e-5 and 1.4e-5.
- C4. Fresnel reflectance, n 1.33, GPU against f64: 0 deg 0.0200593 / 0.0200593; 45 deg 0.0275214 / 0.0275214; 80 deg 0.3469161 / 0.3469161. Schlick gives 0.02006, 0.02217 and 0.39765: 19% low at 45 deg and 15% high at 80 deg.
- C5. Transmittance (680, 550, 440 nm), Chl 0.2, GPU against f64: 1 m 0.6176, 0.9306, 0.9550; 5 m 0.0898, 0.6980, 0.7944; 20 m 0.000065, 0.2373, 0.3982. The GPU values equal the f64 values to six digits. Pure water alone gives 0.3169 and 0.8378 at 20 m for 550 and 440 nm. The check covers the coefficients and the exponential. It does not measure a rendered pixel.

Foam coverage (`results/foam-coverage.txt`, 20 s of simulation, mean of the residual field): the threshold was set at 12 m/s; 18 m/s is a prediction.

| U10 (m/s) | simulated | Monahan and O'Muircheartaigh 1980 | Callaghan et al. 2008 |
| --- | --- | --- | --- |
| 12 | 0.0182 | 0.0184 | 0.0132 |
| 18 | 0.0437 | 0.0733 | 0.0384 |

The linear surface never folds: the lowest Jacobian is 0.38 at 12 m/s and 0.31 at 18 m/s. The threshold 0.607 is therefore a calibrated proxy for breaking, not the folding criterion J < 0.

Sky at sun elevation 0.7 rad: sun transmittance 0.924, 0.839, 0.659; direct normal irradiance 1.361, 1.552, 1.260 W m^-2 nm^-1; sky irradiance on the horizontal 0.035, 0.082, 0.145.

Timing, wall time of `await frame.submit()`, 640 x 360, SwiftShader (`results/bench.txt`): evolve 6 ms, fftRows 249, fftColumns 298, resolve 12, foam (1024 x 1024) 239, whole step 759, draw frame 632 (it was 358 before the terrain mesh, the shadow march, the caustics and the foam pattern). Terrain bake 100 to 107 s. No GPU time exists (#542).

## 5. The two defects of the first build

- Moire toward the horizon. Cause confirmed. With the fades off the moire is back (`evidence-moire-before.png`); with each cascade's slope faded where its texel falls under 0.6 to 1.6 pixel footprints it is gone (`shot-open-sea.png`). The lost variance goes to the roughness term, so the far sea keeps its glitter.
- Swirls in the middle distance. Not isolated. The displacement of a cascade now fades between half its shortest and half its dominant wavelength of grid spacing, and the patch lengths are 397, 97 and 17 m. No swirl shows in the new pictures with the fades on or off, so the change of the patch lengths alone may have removed it. The inferred cause is plausible, and this work does not prove it.

## 6. What typed code carried, and what remains

- Typed code carried everything: 22 compute entries and 4 render pipelines in 11 shader modules.
- `raw` was needed nowhere.
- Blocked or worked around: texture upload (finding 1), mips (finding 2), array-layer read (finding 3), canvas presentation and GPU timing (part 1).
- Remaining against the brief:
  - The foam is better placed and structured, and it is still stylised: the lace reads as drawn lines at close range, and `shot-foam-close.png` shows only small whitecaps.
  - The surf-zone foam has no history: it follows the crest and does not trail it. The open-sea foam does trail, because the field is stored at particle labels.
  - C5 has no check of a rendered pixel.
  - The interactive mode was not run (part 1, finding 1) and its host code was not kept up with the new scene.
  - WebGL2 was not tried.

## 7. Judgement: three changes that would have saved the most time

1. `Texture.write` (change 0050): a baked terrain and sky could be cached, and each picture would cost 20 s in place of 150 s.
2. Mip levels and their generation (#637): the three footprint fades and the roughness transfer exist only because a texture has one level.
3. One answer for shared bindings in both halves and in the runtime: the editor should refuse what `compile()` refuses (TS8023), and a draw should be able to take a superset of bindings or the host should get a typed list per pipeline that survives `as never`-free code.
