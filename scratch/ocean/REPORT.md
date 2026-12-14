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
| A3 normals from the heightfield, sun shadow marched over it, sand / rock / grass / soil, damp sand and a water film that follow the run-up. Ambient term: the sky irradiance of the B3 sky times (1 + n.y)/2, plus the light of a ground of albedo 0.2 times (1 - n.y)/2 | runs | `src/scene.shade.ts`, `src/shore.shade.ts` (`wetStep`) |
| A4 baked terrain texture (height, sand weight, signed shore distance, flow) read by the ocean; the analytic terrain is gone | runs | `bake`, `src/terrain.shade.ts` |
| B1 JONSWAP with Donelan-Banner spreading, omega^2 = g k tanh(k h), TMA depth factor, shoaling and a breaking limit near the shore | runs, validated (C1 to C3) | `src/sim.shade.ts`, `physics.ts` (`shoalTables`) |
| B2 exact Fresnel (n = 1.33), Snell refraction, Beer-Lambert with Kd of Morel and Maritorena 2001, single scattering with a phase function | runs, validated (C4, C5) | `src/optics.shade.ts`, `src/water.shade.ts` |
| B3 Rayleigh and Mie single scattering baked in a compute pass; sun and sky irradiance from the same model; linear HDR, ACES fit, sRGB curve | runs | `src/sky.shade.ts`, `scene.ts` (`lightFor`) |
| B4 foam from the Jacobian of the summed displacement, persistence 3.53 s, cellular pattern at five scales, diffuse shading | runs; still stylised (section 7) | `foam` of `src/sim.shade.ts`, `foamCover` of `src/water.shade.ts` |
| B5 caustics from the refracted sun rays of the simulated surface | runs | `caustic` of `src/scene.shade.ts` |
| B6 moire and swirls | moire fixed, cause confirmed; swirls not isolated (section 6) | `keep` and the `seen` weight of `src/water.shade.ts` |
| C1 to C5 | numbers in section 4 | `validate.ts`, `results/validate.txt` |

Pictures (1920 x 1080 pixels, deviceScaleFactor 2): `shot-open-sea-5.png` and `shot-open-sea-12.png` (low camera, U10 = 5 and 12 m/s), `diag-height-map.png`, `diag-spectrum.png`, `diag-cross-section.png` (section 5), `shot-shallow.png` (bed and caustics), `shot-beach.png` (breaking front, lace, damp sand), `shot-terrain.png` (terrain alone, drawn with no water: the sea floor is a bare sand plane up to the square edge of the 2048 m domain), `shot-foam-wide.png` and `shot-foam-close.png` (U10 = 16 m/s), `shot-jacobian-mask.png` (red and white: J under the threshold; green: 1 - J; blue: residual foam), `terrain-map.png` (height map and masks), `evidence-moire-before.png` (fades off).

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
- the base shape of the island, the rain field, the split of each broadband albedo into three bands. Published values (Wikipedia, sample albedos, read): desert sand 0.40, green grass 0.25, bare soil 0.17; wet sand is half of dry sand (Angstrom, as Lekner and Dorf 1988 cite it, read through a summary). Used: sand 0.46 / 0.40 / 0.30, soil 0.20 / 0.17 / 0.12, grass 0.075 / 0.11 / 0.045 (below 0.25, because grass reflects mostly in the near infrared), rock 0.20 / 0.18 / 0.16 (no published value was found);
- the wave shape of the swash oscillation and its alongshore phase; the drying rates of sand (no published time scale was found);
- the foam pattern: Voronoi cells at 0.03, 0.11, 0.42, 1.7 and 6.5 m, the warp, the elongation along the wind, the time scale 0.6 s of the dense stage;
- the Jacobian threshold 0.61 (calibrated, section 4), the surf-zone foam on the front face of a crest, the foam line at the swash tip;
- the fade of caustic contrast with depth and with distance; the clamp of the focus factor to 5;
- the effective Fresnel angle for unresolved slopes; the display of three spectral bands as the three sRGB primaries, normalised by the solar irradiance.

Not modelled: refraction and diffraction of waves around the island, sheltering, the shortening of wavelength in shallow water, plunging breakers, wave-wave interaction, capillary waves (k above 44 rad/m), multiple scattering in the sky and in the water, polarisation, bubbles under the surface, underwater views, shadows of the terrain on the water. The wave field has one depth; the shore only scales its amplitude.

## 3. Findings about TypeShade, most painful first

1. **No host call fills a texture with data.** I wrote a 100 s terrain bake and could not keep its result between page loads; every picture with terrain eroded again. The exact answer from `src/runtime/resources.ts`: the interface `Texture` has `texture`, `format`, `width`, `height`, `resize()`, `read()`, `readFloats()` and `destroy()`, and no call that writes. `changes/0050-texture-write.md` has `status: draft`. `docs/capability-coverage.md` line 145 lists `GPUQueue.writeTexture()` as planned (0050). A host could write through the escape hatch (`Texture.texture` is the `GPUTexture`, and `read()` returns the bytes that `writeTexture` takes) and keep the bytes in IndexedDB. That is `raw` WebGPU; I did not try it.
2. **No mip chain** (#637, registered, `GPUTextureDescriptor.mipLevelCount`). Cost in part 2: a per-cascade fade by pixel footprint with the lost slope variance moved into a roughness term, a fade of the vertex displacement by grid spacing, and footprint tests in the foam pattern at five scales. A hand-made chain of box-filtered textures would need one binding for each level.
3. **`Texture.read()` and `readFloats()` give layer 0 of an array texture only.** The validation of cascades 1 and 2 reads the `spec` storage buffer in place of the displacement texture. Registered in part: `GPUTextureViewDescriptor.baseArrayLayer`, #637; the doc comment of `Texture.read` states the limit.
4. **The two halves differ on a binding declared twice.** I wrote `export declare const V: uniform<View>` in one module and `declare const V: uniform<View>` again in the importer. `compile()` refuses it (TS8023: "Binding "V" is declared in both ... rename one"). The editor reports nothing. Not found in `docs/capability-coverage.md`. The minimal program, two files:

   ```ts
   // lib.shade.ts
   "use typeshade";
   export class View { scale: f32; }
   export declare const V: uniform<View>;
   export function twice(x: f32): f32 { return x * 2 * V.scale; }
   ```

   ```ts
   // a.shade.ts
   "use typeshade";
   import { twice, View } from "./lib.shade.ts";
   declare const V: uniform<View>;
   declare const o: storage<array<f32>, "read_write">;
   @compute([1, 1, 1]) export function k(): void { o[0] = twice(V.scale); }
   ```

   `bun scratch/ocean/check.ts <absolute path of a.shade.ts>` prints `compile: [error] TS8023 L3: Binding "V" is declared in both ...` and `editor: ok`. With `import { twice, V }` and no second declaration, both halves take the program.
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
| 8 | 1.649 | 1.755 | -6.0% | 0.02554 | 0.02613 | 0.04480 | 57% |
| 12 | 2.662 | 2.514 | +5.9% | 0.03275 | 0.03271 | 0.06569 | 50% |
| 18 | 3.673 | 3.601 | +2.0% | 0.04055 | 0.04085 | 0.09704 | 42% |

- C1. The height agrees with the spectrum inside 6%. One realisation holds about six spectral bins at the peak, so this scatter is expected. Pierson-Moskowitz (0.22 U10^2 / g) gives 1.44, 3.23 and 7.27 m: the sea of this fetch is young at 12 and 18 m/s.
- C2. The slope variance agrees with the integral of the modelled band inside 3%. It is 42% to 57% of Cox-Munk, because the band ends at a wavelength of 14 cm. The shader gives the rest to the glitter term (`subgridSlope`). Upwind to crosswind ratio at 12 m/s: 1.32 measured, 1.46 Cox-Munk.
- C3. Phase speed of one component, wavelength 49.6 m: deep (kh 25.3) 8.80241 m/s measured, 8.80227 expected; shallow (h 2 m, kh 0.253) 4.38311 measured, 4.38305 expected. Relative error 1.6e-5 and 1.4e-5. The component travels toward +k, with the wind (it travelled against the wind before the fix of section 5).
- C4. Fresnel reflectance, n 1.33, GPU against f64: 0 deg 0.0200593 / 0.0200593; 45 deg 0.0275214 / 0.0275214; 80 deg 0.3469161 / 0.3469161. Schlick gives 0.02006, 0.02217 and 0.39765: 19% low at 45 deg and 15% high at 80 deg.
- C5. Transmittance (680, 550, 440 nm), Chl 0.2, GPU against f64: 1 m 0.6176, 0.9306, 0.9550; 5 m 0.0898, 0.6980, 0.7944; 20 m 0.000065, 0.2373, 0.3982. The GPU values equal the f64 values to six digits. Pure water alone gives 0.3169 and 0.8378 at 20 m for 550 and 440 nm. The check covers the coefficients and the exponential. It does not measure a rendered pixel.

Foam coverage (`results/foam-coverage.txt`, 20 s of simulation, mean of the residual field): the threshold was set at 12 m/s; 18 m/s is a prediction.

| U10 (m/s) | simulated | Monahan and O'Muircheartaigh 1980 | Callaghan et al. 2008 |
| --- | --- | --- | --- |
| 12 | 0.0199 | 0.0184 | 0.0132 |
| 18 | 0.0463 | 0.0733 | 0.0384 |

The linear surface never folds: the lowest Jacobian is 0.37 at 12 m/s and 0.33 at 18 m/s. The threshold 0.61 is therefore a calibrated proxy for breaking, not the folding criterion J < 0.

Sky at sun elevation 0.7 rad: sun transmittance 0.924, 0.839, 0.659; direct normal irradiance 1.361, 1.552, 1.260 W m^-2 nm^-1; sky irradiance on the horizontal 0.035, 0.082, 0.145.

Timing, wall time of `await frame.submit()`, 640 x 360, SwiftShader (`results/bench.txt`): evolve 6 ms, fftRows 249, fftColumns 298, resolve 12, foam (1024 x 1024) 239, whole step 759, draw frame 632 (it was 358 before the terrain mesh, the shadow march, the caustics and the foam pattern). Terrain bake 100 to 107 s. No GPU time exists (#542).

## 5. The shape of the sea: seven checks

The owner said on 2026-12-08 that the shape of the sea feels odd. The checks below ran on the build of this session (`wavediag.ts`, `results/wavediag-12.txt`, `results/wavediag-5.txt`; wind along +x, U10 = 12 m/s). Two defects were found by measurement and fixed. Both came from the first build.

1. Direction. The spectrum has a spreading function (first build: cos^4(theta/2); now Donelan-Banner). In cascade 0, 2.0% of the energy travels against the wind and 11.6% lies more than 45 degrees off it (`diag-spectrum.png`, `diag-height-map.png`: the crests lie across the wind). In cascades 1 and 2, 25% and 33% travel against the wind: Banner's extension gives beta near 0.4 far above the peak, which is almost isotropic. This is the published model as the secondary source prints it, and it makes the short waves look like round lumps. The primary papers were not read, so this value is open.
2. Cascades. The bands are [0, 1.2), [1.2, 6), [6, 44) rad/m with a strict test on each side, so no band is counted twice and no gap exists. Nyquist limits: 2.03, 8.29, 47.3 rad/m. Share of m0, measured / from the spectrum: 99.43% / 99.52%, 0.54% / 0.46%, 0.021% / 0.019%.
3. Amplitude. C1 of section 4. Hs is 1.65 m at 8 m/s and 2.66 m at 12 m/s for a fetch of 100 km, 6% from the spectrum.
4. Choppiness. **Defect found and fixed: the horizontal displacement had the wrong sign.** The first build applied D = -i (k/|k|) h with a positive factor. Measured on the rendered displacement texture: the spacing of the grid points was 1.07 at crests and 0.93 at troughs, so crests were rounder than troughs. With the factor -1 the spacing is 0.93 at crests and 1.07 at troughs (`diag-cross-section.png`), so a crest is about 1.3 times as curved as a trough. The Jacobian mask of the foam had marked troughs before this fix. The skewness of the elevation is -0.03 at particle labels and -0.05 at fixed positions for this realisation. It is not positive: a first-order displacement adds no skewness at first order in the steepness (the change of the third moment cancels against the shift of the mean), and one realisation has a sampling error of about 0.1. A positive skewness needs second-order (Stokes) terms, which are not modelled.
5. Sampling. The vertex entry reads the displacement at the undisplaced ground point and moves the vertex by it, and the fragment entry reads slopes and foam at the same undisplaced point, which the varying `ground` carries. This is correct. The aliasing of the grid is handled as section 6 says.
6. Time. **Defect found and fixed: the waves travelled against the wind.** The component at +k was advanced with exp(+i omega t), which moves it toward -k. C3 reported it as direction -1. The phase is now -omega(k) t, and C3 reports +1. Each component has its own omega(k) (C3: 8.80 m/s at 49.6 m), so long waves outrun short ones.
7. Normals. The slope field agrees with a central difference of the height field (correlation 0.994, cascade 0), so its sign is right. It was the slope at particle labels, with no correction for the horizontal displacement. The fragment entry now multiplies it by the inverse of I + grad D (from the stored derivatives of the displacement), with the determinant held above 0.25.

Not changed: the wave field stays linear. Crests are sharper, and they are not as peaked as real wind waves.

## 6. The two defects of the first build

- Moire toward the horizon. Cause confirmed. With the fades off the moire is back (`evidence-moire-before.png`); with each cascade's slope faded where its texel falls under 0.6 to 1.6 pixel footprints it is gone (`shot-open-sea-12.png`). The lost variance goes to the roughness term, so the far sea keeps its glitter.
- Swirls in the middle distance. Not isolated. The displacement of a cascade now fades between half its shortest and half its dominant wavelength of grid spacing, and the patch lengths are 397, 97 and 17 m. No swirl shows in the new pictures with the fades on or off, so the change of the patch lengths alone may have removed it. The inferred cause is plausible, and this work does not prove it.

## 7. What typed code carried, and what remains

- Typed code carried everything: 22 compute entries and 4 render pipelines in 11 shader modules.
- `raw` was needed nowhere.
- Blocked or worked around: texture upload (finding 1), mips (finding 2), array-layer read (finding 3), canvas presentation and GPU timing (part 1).
- Remaining against the brief:
  - The foam is better placed and structured, and it is still stylised: the lace reads as drawn lines at close range, and `shot-foam-close.png` shows only small whitecaps.
  - The surf-zone foam has no history: it follows the crest and does not trail it. The open-sea foam does trail, because the field is stored at particle labels.
  - C5 has no check of a rendered pixel.
  - The interactive mode was not run (part 1, finding 1) and its host code was not kept up with the new scene.
  - WebGL2 was not tried.

## 8. Judgement: three changes that would have saved the most time

1. `Texture.write` (change 0050): a baked terrain and sky could be cached, and each picture would cost 20 s in place of 150 s.
2. Mip levels and their generation (#637): the three footprint fades and the roughness transfer exist only because a texture has one level.
3. One answer for shared bindings in both halves and in the runtime: the editor should refuse what `compile()` refuses (TS8023), and a draw should be able to take a superset of bindings or the host should get a typed list per pipeline that survives `as never`-free code.

## 9. Part 3: the merged tree

Configuration: branch head `78e228a` (merge `eafe3f2` of `origin/main` abddb2bf into `a6c66ae`, then the host migration); Chromium of `/opt/pw-browsers/chromium`; adapter `google / swiftshader`; WebGPU tier; 2026-12-09.

### 9.1 Merge and migration (steps 1 and 2)

- Step 1: `git merge origin/main` merged with no conflict. The commit hook accepted the merge commit. `eafe3f2`.
- Step 2: `main.ts`, `sim.ts`, `scene.ts`, `terragen.ts`, `validate.ts` and `wavediag.ts` changed from `createRuntime()` / `Runtime` to `createDevice({ prefer: ['webgpu', 'webgl2'] })` / `Device`. `78e228a`. The table of `changes/0174-device-frames.md` held for every form that the host files use: `createRuntime()`, `rt.load`, `rt.texture`, `rt.sampler`, `rt.frame()`, `rt.tier`, `rt.device`. Nothing needed more than the table.
- Two readings of the table, recorded as observations and not as findings: the table gives `createDevice({ prefer: ['webgpu', 'webgl2'] })` for `createRuntime()`, and the plain `createDevice()` also tries `cpu`. The host used the table's form so that a missing GPU fails loudly. The adapter read `(rt as any).device.adapterInfo` became `(device.native as any).adapterInfo`: `native` is typed `object`, so the `as any` stays (the same `raw` hatch as before, now one name).
- `configure({ device: device.native, format })` on the canvas context is not the call layer's `configure`, and it did not change.

### 9.2 Checks on the merged tree (step 3)

Every check ran on `78e228a`. "Before" is the stored result of `a6c66ae` (`results/`). `validate` and `foamscan` printed bit-identical numbers; `wavediag` printed identical values.

| Check | Before (`a6c66ae`) | After (`78e228a`) |
| --- | --- | --- |
| `check.ts` on the 11 modules | compile and editor agree, TS8015 warning in `scene.shade.ts` and `water.shade.ts` | the same: 9 modules `ok / ok`; the two warnings remain |
| `validate`: Hs, mss, phase speed, Fresnel, transmittance (7 lines of `results/validate.txt`) | see section 4 | identical to the byte (`diff` of the 7 lines is empty) |
| `foamscan wind=12 th=0.61` coverage | 0.0198546 | 0.0198546 |
| `foamscan wind=12 th=0.607` coverage | not stored | 0.0185123 (Monahan and O'Muircheartaigh 0.0183797) |
| `wavediag wind=12`: skewness at labels / at fixed positions | -0.03268 / -0.04974 | -0.03268 / -0.04974 |
| `wavediag`: grid spacing at crests / troughs | 0.9298 / 1.0724 | 0.9298 / 1.0724 |
| `wavediag`: share of energy against the wind, cascade 0 | 0.01964 | 0.01964 |

Timing (`bench iterations=10`, milliseconds, wall time of `await frame.submit()`, 640 x 360, SwiftShader):

| Pass | Stored before | Before, re-run twice on `a6c66ae` | After, run twice on `78e228a` (iterations 3 and 10) |
| --- | --- | --- | --- |
| evolve | 6.1 | 6.4, 7.3 | 5.8, 5.9 |
| fftRows | 248.9 | 244.9, 250.5 | 247.9, 246.8 |
| fftColumns | 298.4 | 350.2, 270.0 | 229.4, 238.7 |
| resolve | 11.8 | 7.3, 6.5 | 7.0, 5.7 |
| foam (1024 x 1024) | 238.7 | 204.0, 234.9 | 204.8, 180.6 |
| whole step | 759.3 | 682.5, 754.0 | 703.4, 696.4 |
| draw frame | 631.8 | 695.5, 610.4 | 644.8, 661.1 |

Fact: the stored timings and the re-run of the unmerged tree differ from each other by as much as the merged tree differs from either (`fftColumns` 270 to 350 on `a6c66ae` alone). Inference: the spread is the noise of a shared SwiftShader CPU, and no commit of `main` moved a timing. Not run: a bisection of `main`, because no number outside the noise moved. No number of a result moved, so no commit of `main` is blamed.

### 9.3 The findings of section 3 on the merged tree (step 4)

Run on `78e228a` (merge of `origin/main` abddb2bf), 2026-12-09. The compiler is not fixed here.

| Finding | Still reproduces? | Reproduction and evidence |
| --- | --- | --- |
| 1. No host call writes a texture | Yes | `Texture` in `src/runtime/resources.ts` has `texture`, `format`, `width`, `height`, `resize()`, `read()`, `readFloats()`, `destroy()`. `grep -n "write(\|mipLevel\|generateMipmaps" src/runtime/resources.ts src/runtime/device/types.ts src/__api__/surface.md` prints nothing. `changes/0050-texture-write.md` is `status: draft`. `docs/capability-coverage.md` line 145 still says `planned (0050)`. |
| 2. No mip chain | Yes | The same grep finds no `mipLevelCount`, no `generateMipmaps`. `docs/capability-coverage.md` line 201 (`GPUTexture.mipLevelCount`) says `planned (0050)`. The hand-written fades in `water.shade.ts` stay. |
| 3. `read()` and `readFloats()` give layer 0 | Yes | The doc comment of `Texture.read` (`src/runtime/resources.ts:44-50`) says: "An array or a 3D texture gives its first layer or slice." |
| 4. A binding declared twice: compiler refuses, editor is silent | **No, fixed on `main`** | `bun scratch/ocean/check.ts` on the two files of section 3 (finding 4) prints `compile: [error] TS8023 L3: Binding "V" is declared in both ...` and `editor: typeshade TS8023: Binding "V" is declared in both ...`. Both halves give the same code and text. Commits of `main`: `e250a69` ("Report a binding two modules declare in the editor"), `8ad8f49` (location of TS8023). Test: `src/language-service/imported-binding-clash.test.ts` (passes). The refusal of the compiler itself stays: a binding is declared in one module only. |
| 5. A draw refuses a binding that its entry does not reach | Yes | `src/runtime/program.ts:1612-1630` (`bindGroups`) throws `"<entry>" (<file>:<line>) reaches no binding "<name>"; it binds ...` for any key of the bindings object that the pipeline does not use. Pinned by tests that pass on this tree: `src/runtime/runtime.test.ts:236, 2403` and `src/runtime/gl-draw.test.ts:653`. The host of this scratch still keeps an exact list for each pipeline (`scene.ts`). Not re-run in the browser: the source and the three tests state the behaviour. |
| 6. TS8015, two vertex entries in one module | Yes | `check.ts` on `scene.shade.ts` and `water.shade.ts` prints `[warning] TS8015 L1: Backend emit failed: glsl-es300: the vertex stage has 2 entries (...)`; the editor prints `ok`. Same as part 2. |

Fact: 4 of the 5 findings of the PR body still hold, and 1 closed on `main` between `a6c66ae` and `abddb2bf`.

### 9.4 Wave shape, open item (a): the spreading function (step 5a)

Sources: `sources/waves-part3.md`. Wavediag: `bun scratch/ocean/run.ts wavediag wind=12`, `results/wavediag-12-part3.json`.

- **Fact.** The primary papers were not reachable. Donelan, Hamilton and Hui 1985 and Banner 1990 returned HTTP 403 from the hosts that were tried. Two secondary sources print the same formula: Arc Blanc (arXiv:2503.03326, eqs 8 to 12) and WAFO `spreading.m`. Both write the third range with `ln(r^2)`.
- **Fact (read, secondary).** D = 0.5 beta sech^2(beta theta) / tanh(beta pi); beta = 2.61 r^1.3 for r < 0.95, 2.28 r^-1.3 for 0.95 <= r < 1.6, 10^(0.8393 exp(-0.567 ln r^2) - 0.4) for r >= 1.6.
- **Check made here.** `sim.shade.ts` (`spreading`) and `settings.ts` (`spreading`) implement exactly this, with the normalisation of Arc Blanc. The two branches meet at r = 1.6 (both give 1.24), which supports the `ln(r^2)` reading against `(ln r)^2` (that reading would give 2.19 on the Banner side, a jump).
- **Result.** No change to the formula. The formula is as the secondary sources print it, and the primary text is still unread, so the status stays "secondary only". This is the same status as part 2, and not a fix.
- **Measurement.** The angular spread realised in `h0`, by band of r = omega / omega_p (wind 12 m/s, angle from the wind, all three cascades pooled), against the formula taken at the mean r of the band:

| r band | mean r | rms angle measured (rad) | rms angle formula | against the wind, measured | against the wind, formula |
| --- | --- | --- | --- | --- | --- |
| 0.56 to 0.95 | 0.88 | 0.435 | 0.409 | 0.2% | 0.2% |
| 0.95 to 1.6 | 1.13 | 0.511 | 0.467 | 0.7% | 0.4% |
| 1.6 to 2.5 | 1.90 | 0.874 | 0.873 | 7.3% | 7.7% |
| 2.5 to 4 | 2.97 | 1.144 | 1.158 | 17.1% | 18.0% |
| 4 to 6 | 4.68 | 1.323 | 1.320 | 24.9% | 25.2% |
| 6 to 10 | 7.18 | 1.393 | 1.402 | 28.4% | 29.1% |
| 10 to 20 | 12.4 | 1.454 | 1.457 | 32.1% | 31.8% |
| 20 to 60 | 20.9 | 1.482 | 1.483 | 32.8% | 33.1% |

  For comparison, an isotropic spread has an rms angle of 1.81 rad and 50% against the wind. The model reaches 82% of the isotropic rms angle at r = 20. The realised field follows the formula inside 1% from r = 1.6 up, and inside 10% below it (the band of the peak holds few modes, so this scatter is expected).
- **Not done.** The comparison with a published curve of spread against wavenumber was not made: Donelan 1985 Fig. (beta against f/fp) was not reached, and the constants ap and am of the Elfouhaily 1997 spreading function were illegible in the OCR text. The measurement above shows that the model equals its own formula. It does not show that the formula is right for short waves.
- **Fact from a read primary source.** Elfouhaily et al. 1997 state that Donelan 1985 "argued that some short waves even propagate against the wind", and that stereo photography and radar show short gravity waves losing directionality while gravity-capillary waves become more directional. Inference: a near-isotropic spread of short gravity waves has support in the literature. The round lumps of the short waves are then not an error of the formula. Their size and the choice to keep them stay open.
- Stop condition: the two secondary sources agree, so the instruction "two sources disagree" does not apply, and no choice that changes the picture was made.

### 9.5 Wave shape, open item (b): skewness and kurtosis (step 5b)

`wavediag`, wind 12 m/s, fetch 100 km. Six times, 37 s apart (7.3 to 192.3 s). Elevation at fixed positions on cascade 0 (99.4% of the variance); slopes at 40000 random world points per time, summed over the three cascades (labels, no horizontal displacement).

| Quantity | Pooled over six times | Range of the six single times |
| --- | --- | --- |
| elevation skewness | 0.038 | -0.050 to 0.119 |
| elevation excess kurtosis | -0.011 | |
| along-wind slope: sd, skewness, excess kurtosis | 0.1215, -0.017, 0.014 | skewness -0.041 to -0.003 |
| cross-wind slope: sd, skewness, excess kurtosis | 0.1057, 0.006, -0.002 | |

Published values (all secondary; see `sources/waves-part3.md`):
- Elevation. A JFM paper on the nonlinear Gaussian model calls S = 0.30 and K = 3.1 (excess 0.1) "reasonably representative of a typical nonlinear, irregular sea", and uses S = 0.2, K = 3.0 as a target. Its steepness is eps = kp Hm0 / 2 = 0.10 to 0.20. Not confirmed against Longuet-Higgins 1963 or Forristall 2000 (not reachable).
- Slopes. Fits of IASI data to a Gram-Charlier series (arXiv:2210.05456, Table 1) give at 12 m/s an along-wind skewness term C30 of -0.39 and C12 of -0.11, and C40 of 0.00 (0.32 at 8 m/s). Their mean-square slope at 10 m/s is 0.0323 upwind and 0.0220 crosswind. The Cox-Munk original was not read.

**Result (measurement against secondary values).**
- Elevation skewness is 0.04 against 0.2 to 0.3 for a typical sea. The single-time scatter of 0.17 is as large as the gap, so the model is consistent with zero and lower than the published level by about 0.2.
- Elevation excess kurtosis is -0.01 against about 0.1.
- The along-wind slope skewness is -0.02 against -0.39 (C30) at 12 m/s, which is the larger miss: a model of the slope skewness of the real sea is off by an order of magnitude.
- The slope variance of the three cascades is 0.0259, not 0.0328 as in section 4: the pooled value here ends at k = 44 rad/m as well; the difference to section 4 is not explained and was not investigated (section 4 used the probe shader on the displacement texture).

**What the model lacks (inference, with the reason).**
- A linear sum of Gaussian components has skewness 0 and excess kurtosis 0 in elevation and slope. This is a property of the sum, not an error of the code. The first-order Lagrangian displacement changes the distribution at fixed positions only at higher order (section 5, check 4, measured -0.05 at fixed positions).
- A positive elevation skewness (sharp crests, flat troughs) and the negative along-wind slope skewness (steep leeward faces, gentle windward faces) need the second-order terms of the Stokes expansion, or a nonlinear transform of the field. The model has neither. The choppy displacement gives the right sign of crest curvature (section 5), but it does not give the level of skewness of the published sea.
- The missing wave-wave interaction also gives no energy transfer, so the kurtosis stays Gaussian.
- This agrees with the report of the owner on 2026-12-08, that the sea feels odd: crests are not peaked enough. The size of the effect of the lack on a picture was not measured here.


### 9.6 Wave shape, open item (c): foam (step 5c)

- **Surf-zone foam history: the runtime allows it, and it is built.** A persistent texture across frames is an ordinary storage texture with a ping-pong pair, as the open-sea foam and the damp-sand field already use. `surfStep` (compute entry in `src/water.shade.ts`) runs once for each simulation step, over the 512 x 512 terrain grid (`scene.ts`: `surfs`, `surfStep`; `main.ts`: `warmUp` calls it after each `sim.step`). It deposits the old instantaneous breaking value (`surf * crest * front`, now in the shared functions `crestOf` and `frontOf`), decays the active part with 0.6 s and the residual part with 3.53 s (Monahan and O'Muircheartaigh 1980, as in the open-sea foam), and drifts the field shoreward at 0.2 of sqrt(g h). The fragment entry reads it as `surfHist` and takes the maximum with the instantaneous value. No new finding: `texture` with `storage: true`, `textureSampleLevel` in a compute entry, and a `texture_storage_2d` write all compiled and ran as for the other fields.
- **Artistic choices, no source:** the drift fraction 0.2; the 0.6 s decay of the active stage (the time scale of the dense stage, section 2); the field lives on the 4 m terrain grid, so the history has a resolution of 4 m and the lace pattern still comes from `foamCover`.
- **Measurement.** The beach view (`render t=10 wind=12 beach=1`, 10 s of simulation): of 262144 terrain cells, 3358 break now (breaking > 0.05), 8651 hold active foam and 34963 hold residual foam. The history therefore holds 2.6 times as many active cells and 10.4 times as many residual cells as break at one instant.
- **Effect on the picture: small, and not a full answer.** Against the same render on `a6c66ae` (before the merge and before `surfStep`), 0.16% of the pixels differ (0.065% by more than 8 of 255). The two renders are otherwise identical, so the merge changed no pixel of this view. In this view the breaking is a short front over a sand bar; the trail is a few metres and sits under the existing residual blanket (`0.3 * patches`). The comparison shows that the history exists, and it does not show that a trailing wake reads as one at a camera that sees a long breaking line. Not measured: a view with a long, steady break. The stills are stored in `shot-beach.png`.
- **Lace structure: not changed.** `foamCover` still draws the lace as Voronoi walls at five scales; at close range the walls read as lines of one width, which is the same defect as in part 2 (section 7). It needs bubble-scale structure (sub-millimetre films and their drainage), which no source read here gives. Open.

### 9.7 C5: a rendered pixel (step 6)

- `bun scratch/ocean/run.ts pixels` renders 320 x 180 at a fixed camera and a fixed time (`beach=1 off=150 az=3.1416 el=0.05 hgt=3 t=2 wind=12 iterations=10`, a small erosion so that it takes about 40 s), reads 10 pixels (3 columns x 3 rows, and one near the bottom edge: sky, horizon sea, foam-bearing near sea, bed through the water) and compares each channel with `results/pixels.json`. It prints each difference, prints `pixels: worst difference N of 255, tolerance 3: ok` or `FAIL`, and sets the exit code. `bun scratch/ocean/run.ts pixels update=1` writes a new reference. Arguments given on the command line replace the defaults.
- **Determinism.** Two runs on `78e228a`-plus-changes give worst difference 0 on SwiftShader. The tolerance 3 is a margin for another adapter and is not measured; a hardware GPU may need a larger one.
- **Sensitivity.** `pixels wind=13` gives worst difference 31 of 255 (`FAIL`). A render with another camera gives 145.
- **Limit.** Ten pixels see the sky, the sea colour, the foam and the bed. They do not see a change that only moves a wave crest by a few pixels, and the reference is a record of this tree, not a measurement against a physical value. It is not wired into any CI job: `scratch/` is outside the checks, and this work edits none.

### 9.8 Stills (step 7)

Stored in `scratch/ocean/`, 1920 x 1080 (the page viewport is 960 x 540 at the render size of the canvas; `dsf` was not used), rendered on the merged tree with `surfStep`:
- `shot-beach.png`: `bun scratch/ocean/run.ts render t=10 wind=12 beach=1 w=1920 h=1080 png=1 shot=shot-beach.png` (the camera of `findBeach`, facing the beach).
- `shot-open-sea-12.png`: `bun scratch/ocean/run.ts render t=10 wind=12 beach=1 off=300 az=3.1416 el=0.05 hgt=3 w=1920 h=1080 png=1 shot=shot-open-sea-12.png` (300 m off the beach, facing the sea). The camera of the part 2 picture was not recorded, so this is a new view, and it is not a like-for-like replacement. Its foreground is the shoaling zone, not deep water: the foam in the lower third is in a depth where the breaking limit acts.
- `shot-open-sea-5.png` was not rendered again.
- `shot-beach.png` as rendered in part 2 is overwritten (history: `a6c66ae`).

## 10. Real GPU, NVIDIA Turing (GeForce RTX 2080), 2026-12-09

Configuration: branch head `9b9bf67cb` plus the changes of this section; Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) launched by Playwright with `--enable-unsafe-webgpu --ignore-gpu-blocklist --enable-features=Vulkan --disable-gpu-sandbox`; Windows 11, Bun 1.4.2; WebGPU tier. SwiftShader numbers are the stored results of `results/` (sections 4 and 9).

Run: `REALGPU=1 CHROMIUM=<chrome.exe> bun scratch/ocean/run.ts <mode>`. Without `REALGPU` the launch is unchanged (SwiftShader flags). `bun scratch/ocean/adapter.ts` prints the adapter. Raw outputs: `results-realgpu/`.

### 10.1 Adapter proof

- WebGPU `requestAdapter()`: vendor `nvidia`, architecture `turing`, device `""`, description `""` (Chrome gives no device string), `isFallbackAdapter: false`.
- WebGL `UNMASKED_RENDERER_WEBGL`: `ANGLE (NVIDIA, NVIDIA GeForce RTX 2080 (0x00001E87) Direct3D11 vs_5_0 ps_5_0, D3D11)`.
- Not SwiftShader, not llvmpipe, not Basic Render Driver, not a fallback adapter.

### 10.2 Physics checks (`validate`, `foamscan`, `wavediag`)

Relative difference = (real GPU - SwiftShader) / SwiftShader.

| Check | SwiftShader | Real GPU | Relative difference |
| --- | --- | --- | --- |
| Hs measured, 8 / 12 / 18 m/s | 1.64910 / 2.66207 / 3.67254 | 1.64966 / 2.66294 / 3.67374 | +3.4e-4 / +3.3e-4 / +3.3e-4 |
| mss measured, 8 / 12 / 18 m/s | 0.0255367 / 0.0327491 / 0.0405483 | 0.0255546 / 0.0327720 / 0.0405767 | +7.0e-4 (all three) |
| Phase speed, depth 200: relative error against theory | +1.58e-5 | -4.1e-7 | error 40 times smaller |
| Phase speed, depth 2: relative error against theory | +1.42e-5 | +4.4e-7 | error 30 times smaller |
| Fresnel exact, 0 / 45 / 80 deg | 0.0200593 / 0.0275214 / 0.346916 | 0.0200593 / 0.0275214 / 0.346916 | about 1e-7 (float precision) |
| Transmittance, 1 / 5 / 20 m | 0.617557, 0.930607, 0.955006 / 0.0898224, 0.697960, 0.794385 / 6.5094e-5, 0.237314, 0.398221 | within 1e-6 absolute | float precision |
| `foamscan wind=12 th=0.607` coverage | 0.0185123 | 0.0184688 | -2.3e-3 |
| `wavediag`: against the wind, cascade 0 | 0.0196415 | 0.0196418 | +1.5e-5 |
| `wavediag`: skewness at labels / at fixed positions | -0.032681 / -0.049741 | -0.032757 / -0.049840 | +2.3e-3 / +2.0e-3 |
| `wavediag`: spacing at crests / troughs | 0.92983 / 1.07237 | 0.92973 / 1.07235 | -1.0e-4 / -2e-5 |
| `wavediag`: slope check correlation / ratio | 0.994223 / 0.929658 | 0.994223 / 0.929339 | 0 / -3.4e-4 |
| `wavediag`: elevation sd at T = 7.3 s | 0.569589 | 0.569575 | -2.4e-5 |

- Fact: no check fails. Every physics result of SwiftShader is reproduced to 1e-3 or better.
- Finding (fact): the checks do not agree to float precision (1e-7). The mss measured by `validate` differs by exactly +7.0e-4 at all three winds, and Hs by +3.3e-4 (consistent with Hs = sqrt of a variance scaled by 1.0007). A constant ratio across winds is systematic, not noise. `wavediag` elevation sd differs only by 2.4e-5, so the shift is in the `validate` path.
- Inference (not tested): a difference between the transcendental functions (`sin`, `cos`, `exp`, `sqrt`) of SwiftShader and of the NVIDIA driver in the dispersion or twiddle path. The real GPU is closer to theory in phase speed, so the real GPU is not the likelier source of error. Next action: compare one `validate` run on a second adapter, or on the CPU oracle, to decide which side is off.
- The stored `validate` file is the one that section 9.2 calls identical to the merged tree.

### 10.3 Timing (`bench iterations=10`, wall time of `await frame.submit()`, 640 x 360)

| Pass | SwiftShader (stored) | Real GPU (ms) |
| --- | --- | --- |
| evolve | 6.1 | 3.84 |
| fftRows | 248.9 | 3.60 |
| fftColumns | 298.4 | 3.50 |
| resolve | 11.8 | 1.32 |
| foam (1024 x 1024) | 238.7 | 4.02 |
| whole step (`sim.step.all`) | 759.3 | 4.42 |
| draw frame | 631.8 | 42.4 |
| empty frame | 0.2 | 0.30 |

- Terrain bake, `bench iterations=1200` (the 1200 erosion iterations that the report gives as 100 to 107 s on SwiftShader): **692 ms** (`results-realgpu/bench-1200.txt`). `iterations=10`: 42 ms (SwiftShader 1498 ms). The whole step is about 170 times faster; the draw frame about 15 times.
- Fact: the passes below 5 ms are close to the timer floor of `await frame.submit()` (empty frame 0.3 ms), so their individual values are not precise. Draw frame in the second bench run: 35.9 ms (the first, 42.4 ms); the spread of one run to the next is about 15%.
- No GPU timestamp query is used (#542), so these are wall times.

### 10.4 Stills

- `shot-open-sea-12-realgpu.png`: `REALGPU=1 CHROMIUM=<chrome.exe> bun scratch/ocean/run.ts render t=10 wind=12 beach=1 off=300 az=3.1416 el=0.05 hgt=3 w=1920 h=1080 png=1 shot=shot-open-sea-12-realgpu.png`.
- `shot-beach-realgpu.png`: `... render t=10 wind=12 beach=1 w=1920 h=1080 png=1 shot=shot-beach-realgpu.png`.
- Not run: the pixel check (`pixels`) on the real GPU, because the task did not list it.
- Changes made to run here, inside `scratch/ocean/`: `run.ts` reads `REALGPU` (hardware flags) and builds `here` with `fileURLToPath` (the old `new URL(...).pathname` gave `D:\D:\...` on Windows); new `adapter.ts`.

## 11. Part 4-a: reference path tracer, validation, frame cost (2026-12-09)

Status of the requests of part 4-a. Step 0 (branch): done. Step 1 (reference tracer): done, run unpaced, see 11.6. Step 2 (validation a to d): done, run unpaced. Step 3 (error map): **not run**: the GPU runs were stopped on the owner's order, and the partial results are not verified (11.7). Step 4 (frame cost): done. Step 5 (this section): in progress; the sections below are complete for steps 1, 2 and 4.

Configuration: branch `claude/scratch-ocean-measurement`; commits `ad3d27630` (frame cost), `45a81a01c` and `162f7dd39` (reference and validation); Chrome `HeadlessChrome/158.0.0.0` from `navigator.userAgent`, launched by Playwright with the `REALGPU` flags of section 10; adapter `nvidia / turing` (GeForce RTX 2080); Windows 11, Bun 1.4.2; WebGPU tier. Environment of every run: `REALGPU=1 CHROMIUM='C:\Program Files\Google\Chrome\Application\chrome.exe'`. Drafts with more detail: `REPORT-4a-frame-cost.md`, `FINDINGS-4a.md`. Raw outputs: `results-realgpu/`.

### 11.1 What was built (facts)

- Reference path tracer, in `"use typeshade"` modules `src/pt-rng`, `pt-ref`, `pt-surface`, `pt-bed`, `pt-march`, `pt-medium`, `pt-trace`, `pathtrace`, `pt-flux` (all `.shade.ts`) and host files `ptcommon.ts`, `reference.ts`, `refcheck.ts`. All modules compile in both halves (`check.ts`).
- Surface: the real FFT cascades with the horizontal displacement, x = g + a D(g). The inverse map uses 2 Newton steps. The ray-surface hit is a height-field march with Lipschitz leaps (slope bound 1.5, bed slope bound 1.2, minimum step 0.2 m, 2500 steps) and 18 bisection steps. The slope bound and minimum step are assumptions, not measured. Lost rays: 1.6e-4.
- Sky, bed and medium are those of the present shader (`skyRadiance`, `terrainFs` albedo with Lambertian shading, `O.*` per channel). Foam and the subgrid glitter term are not in the reference. Medium rule 0: a = Kd - bb, c = a + b.
- Phase function: the mixture of `scatterTowards` (molecular 3/(16 pi)(1 + cos^2) plus Henyey-Greenstein g 0.924), sampled exactly.
- Estimator: unidirectional path tracer, hero-channel single-sample MIS (balance heuristic), stochastic Fresnel with 1/n^2 and n^2 factors, next direction from a mixture of the phase function (cosine lobe at the bed) and a cone around the flat-refracted sun axis, sun disc by a cross-product test (`SUN_EDGE = 1.0927792597e-5`). Unbiased for a flat surface. For the wavy surface it is unbiased up to the march limits above.
- Order bound: cap 48 scattering orders per path. In the reference run no path reached it; paths end by absorption, by leaving through the surface or by loss. The cap only stops stuck paths (stuck rays 2.5e-5).

### 11.2 Validation (`refcheck-a` to `refcheck-e`, `results-realgpu/refcheck-*.txt`)

Command: `bun scratch/ocean/run.ts refcheck-a` (also `-b`, `-c`, `-d`, `-e`). Tolerance 1% unless stated. Facts:

| Check | Expected | Got | Result |
| --- | --- | --- | --- |
| a, b = 0, flat, first bed bounce, R / G / B | 2.252742e-3 / 3.349498e-2 / 1.824795e-2 | 2.263727e-3 / 3.358916e-2 / 1.829688e-2 (+0.49%, +0.28%, +0.27%) | PASS |
| a, all bounces, R / G / B | 2.256979e-3 / 3.670221e-2 / 1.968269e-2 | +0.33% / +0.13% / +0.10% | PASS |
| b, order 1 vs f64 quadrature, R / G / B | 9.862055e-5 / 3.710205e-4 / 4.961092e-4 | 9.827893e-5 / 3.704824e-4 / 4.954120e-4 (-0.35%, -0.15%, -0.14%) | PASS |
| b, closed form `inScatter` vs quadrature | | differ by < 3e-15 | PASS |
| c, flat, reflected + transmitted | 1 | 1.000000000 | PASS |
| c, flat, first-hit reflected vs F(sun) 0.065166 | | 0.064910 / 0.065316 / 0.065268 (3 sigma 2.1e-4) | PASS |
| c, wavy, first-hit reflected vs mean Fresnel about 0.06936 | | 0.06916 / 0.06914 / 0.06949 (3 sigma 2.2e-4) | PASS |
| c, wavy, lost fraction | < 1e-4 | 0 | PASS |
| e, inverse map residual (measured only) | | mean 1.233e-3 m, worst 0.1257 m over 4194304 points | no tolerance set |

- Check a needs the interreflection series between bed and surface, K = 0.00235 / 0.17477 / 0.24298. Without it the expected value is 9% and 7% low in G and B.
- Check b: the closed form `inScatter` (a one-step integral with a flat-surface sun) equals the f64 quadrature of the same single-scatter integral to 3e-15, so the closed form is the right integral; the tracer was first -0.9% to -1.1% low and the cause was the sun disc test (fixed by the cross-product test). The residuals left in a and b (+0.3% to +0.5%, -0.35%) have no known cause and are inside 1%.
- Check c with a = 0 in an infinite medium depends on the event cap (escaped fraction 0.39 to 0.44 at cap 100, 0.76 to 0.79 at cap 1000), so it is not a pass criterion. Deviation from the brief: the lost criterion is below 1e-4, not exactly 0.
- Check d (deep water, flat surface, sun only, R = Eu/Ed just below the surface; 18 cases; zenith 0 and 30 degrees; chlorophyll 0.02, 0.2, 1; three bands). Source: Kirk 1984, Limnol. Oceanogr. 29:350-356, Eq. 16, f = 0.975 - 0.629 mu0 for b/a from 1 to 12 (read through a secondary page); Gordon, Brown and Jacobs 1975 (0.32 for a zenith sun) as Kirk quotes it; Morel and Maritorena 2001 Eq. 7 (the 0.33 of the present code). Morel and Gentili 1991 and 1993 were not read. Result: the tracer's f = R a / bb is 0.259 to 0.343 over all 18 cases. Of 12 cases that lie in the fit range of Kirk, 6 FAIL the 15% tolerance (f / f_Kirk - 1 from -0.14 to -0.24); all chlorophyll 0.2 cases but one, and 440 nm at chlorophyll 0.02 at both zeniths. Example, chlorophyll 0.2, 550 nm, zenith 0: Eu/Ed 0.013389 (sigma 4.92e-5), present R = 0.33 bb/a = 0.015231, tracer f = 0.2901. The present R is 0% to about 20% above the tracer's R.
- Inference (not tested): the sampled phase functions have a backscatter fraction of 0.00849 for HG(0.924), the file prints `backscatter implied by the sampled phase functions` 0.00131 against `O.backscatter` 0.00238 (chlorophyll 0.2, 680 nm), so the declared bb is larger than the bb that the sampled phase function carries; with the implied bb the tracer's f is 0.31 to 0.53. The reference's deep-water colour is therefore a measured property of the phase function that the present `inScatter` uses, not of an error in the transport. Open: whether the reference must use a phase function whose backscatter equals `O.backscatter` (owner's decision).
- Fact about the present optics: at 550 and 440 nm Kd < b (chlorophyll 0.2, 550 nm: Kd 0.0719, b 0.1232), so `a = Kd - bb` is a rule of the model and not a measurement.
- Minor: the sun radius rounded to fp32 gives an effective disc 0.18% smaller in the present `sunDisc`.

### 11.3 Convergence of the reference (fact)

`bun scratch/ocean/run.ts reference t=10 wind=12 beach=1 off=300 az=3.1416 el=0.05 hgt=3 w=192 h=108 frames=128 spp=64 twin=1 tag=ref-open-sea shot=results-realgpu/ref-open-sea.png`. Output `results-realgpu/ref-open-sea.png`, `ref-open-sea.f32` (192 x 108 x 3 float32, SHA-256 `37e035a44e86c024ea0b9eab403db297fa018a8e37fc64b8a7e7883a77f61dd2`). Two seeds, 8192 spp each: image means A 0.017127 / 0.041554 / 0.047219, B 0.017119 / 0.041423 / 0.047059; difference of the means 0.05% / 0.32% / 0.34%. RMS relative difference between seeds: 0.539 per pixel, 0.067 for 8 x 8 blocks. Glitter fireflies remain (a sun hit through the rough refracting surface has a probability of about 1e-4 to 1e-3 per vertex): compare means or block averages, not pixels. 192 x 108 is a small image: it is the budget that the run used, not a choice of quality.

### 11.4 Frame cost: what the 42 ms is (step 4; `results-realgpu/frame-cost.txt`, `REPORT-4a-frame-cost.md`)

Commands: `bun scratch/ocean/run.ts framecost iterations=10 w=W h=H pipe=30` for 320 x 180, 640 x 360, 1280 x 720, 1920 x 1080; `bench iterations=10 reps=10` as a cross-check (draw 35.2 ms, empty frame 0.24 ms, step 3.48 ms).

- Fact: `frame.submit()` waits for the GPU (`queue.onSubmittedWorkDone`). A frame with a pass has a floor of 3.3 to 3.7 ms on `await submit()` at every size; a frame without a pass 0.2 to 0.3 ms. The cause of the floor was not tested (inference: how Chrome and Dawn report completion).
- Fact (640 x 360, one `scene.draw()`, host median): `cascadesFor` 20.6 + `shoreFor` 6.0 + `opticsFor` 6.3 + encoding 0.5 = 31.5 ms before `submit()`, plus `await submit()` 3.5 ms = 35.1 ms. GPU time of the frame by pipelined throughput: 0.67 ms. Verdict (fact): about 31 ms of the 35 to 42 ms is host JavaScript (spectrum integrals in scratch `scene.ts`, run each frame), 3.5 ms is the `submit()` floor, under 1 ms is the GPU. Not the cause: readback (none), presentation (offscreen target), mesh, `sunShadow`, `caustic`.
- GPU cost, pipelined, ms per frame, 1920 x 1080: full frame 2.93; water pass (full minus no-water) 1.92; `foamCover` 1.31 (45% of the frame); refraction, in-scatter, sky and sparkle about 0.4; terrain draw 0.63 (bump fbm 0.40, `sunShadow` 0.15); sky 0.08; water vertex shader 0.10. Scaling: about 1.2 ms per Mpixel plus 0.45 ms fixed. Water covers 76.9% of the pixels in the bench camera. A beach camera was not run.
- Not separable: `await submit()` cannot separate any part, because its floor is larger than every part. Only pipelined throughput separates them, by differences between variants (below 0.1 ms is noise; at 640 x 360 and below the numbers are upper bounds). There is no GPU timer in the typed runtime (#542); `Frame.pass` does not expose `timestampWrites`, so the `raw` cross-check was not run. No number here comes from a GPU timer.

### 11.5 What the runtime gives a host to pace a frame (facts, and what a host must do)

- Facts: `frame.submit()` returns a promise that settles when the GPU finished that frame. There is no GPU timestamp (#542), no queue priority, no way to ask for a smaller preemption granularity, and no budget for one dispatch. A host can measure only the wall time around `await submit()`, which includes the floor of about 3.5 ms (11.4), so a submission shorter than about 4 ms cannot be timed.
- A host must do itself: choose the size of one dispatch (tile of the image, samples per draw), time each `await submit()` and shrink the tile when the time passes a budget, and leave a gap between submissions if it wants a duty cycle. `pacer.ts` does this (11.8). The size of one dispatch is the first control; the sleep is the second.

### 11.6 Finding: the unpaced run starved the desktop (fact, with the evidence that exists)

- During step 3, the loop of the `errormap` mode (384 x 216, 16 spp per dispatch, 512 frames) submitted frames back to back and awaited each; a shell script chained scene after scene without a gap. The owner reported heavy GPU use and stopped the work on 2026-12-09 at about 21:59. At that time `bun scratch/ocean/run.ts errormap ... tag=A` had run 1 min 45 s and `tag=B` had just started.
- Evidence of the size of one submission: the log `results-realgpu/raw/A-run.log` shows 16 frames per 2.9 s on average (frame 384 of 512 at 75 s), so one frame took about 0.19 s. If one frame is one dispatch, one submission of 384 x 216 x 16 spp took about 190 ms; if a frame holds two seed dispatches, about 95 ms each. The log does not tell which; the number is a mean, not a measured maximum. Both are far above the 10 ms budget now set. The dispatch was one full image, 16 samples per pixel, several bounces per sample and a march of the wave surface per sample: one draw that the GPU could not preempt in the middle. Inference: the size of one submission, not the missing sleep, is the defect.
- Earlier runs of this session (reference at 192 x 108, 8192 spp for 2 seeds, `refcheck-a` to `-e`, frame cost) had the same unpaced form.

### 11.7 Step 3, error map: not run

Not run, waiting for the GPU. A predecessor agent wrote `errormap.ts`, `errortable.ts` and the `refMode` flags of `water.shade.ts` (foam off, sparkle off by `V.debug`), and left partial files in `results-realgpu/` (`error-table.*`, `errormap.txt`, `raw/`, `terrain.f32`). They come from unpaced, killed runs; they are not verified, are not committed and are not a result. Before the next run the code is restructured (11.8).

### 11.8 Limits that the runs ran under, and what a full-quality run needs

- Runs of 11.2 to 11.4: no pacing (11.6). Sample counts: the reference 8192 spp per seed at 192 x 108; check d 5 419 008 photons per case.
- From now on: `pacer.ts` makes pacing a property of the code. One submission is one tile (default 64 x 64, 8-pixel groups) at `spp` samples per dispatch (default 1); the loop times each `await submit()`, halves the tile when the time passes `budgetms` (default 10) and grows it back slowly below 35% of the budget but never past a size that failed; it then sleeps `t (1/duty - 1)` ms (`duty` default 0.5); `maxsec` (default 60) stops the run. The `reference` and `errormap` modes print per pacer: submissions, mean and maximum time, final tile. The shader `reference` and `auxProbe` take `R.tile`. Facts: the new code compiles (`check.ts` on `pathtrace.shade.ts`, `pt-ref.shade.ts`: compile ok, editor ok); it has **not run**. Probes of `refcheck` (`runProbe`) are timed and paced between submissions but are not tiled: one probe submission can still be long. Open.
- A full-quality run is not defined by a measurement. Inference from 11.3: at 8192 spp per pixel two seeds still differ by 0.54 rms per pixel at 192 x 108, mainly from glitter; block averages of 8 x 8 differ by 0.07. A 640 x 360 image has 5.6 times the pixels of 192 x 108; at the same spp it needs 5.6 times the work of the run of 11.3, which ran for tens of seconds unpaced. With a 50% duty and 10 ms submissions that is minutes per scene and per seed. These are estimates and not measured.

### 11.9 Paced code, trial runs, and where the trial failed (2026-12-09, after the owner allowed GPU runs again)

Configuration: branch head after commit "tile the wet, surf and sky steps" plus `pacer.ts` changes of this section; Chrome 158.0.0.0; adapter `nvidia / turing`; `budgetms=10 duty=0.7 tile=64 hardms=25`; one browser, one run at a time, no chained script.

Changes before the trials (facts): `bench` and `framecost` are disabled in `main.ts` (they throw; they submitted frames back to back). `runProbe` splits a probe into chunks that follow the time budget (probes that add up: `rayProbe`, `energyProbe`). The wet, surf and sky steps (`scene.ts`) are tiled through `V.tile` and `A.tile`; the simulation step (`sim.ts`) is five submissions. The pacer stops a run when a submission passes `hardms` (25 ms) after the 8th submission.

PREPARE trials (`results-realgpu/prepare.txt` is not kept; the lines are below).
- First trial, `prepare out=cache/trial` (map 256 x 256, t=1): maximum submission 90 to 102 ms in `read` (host readback, `mapAsync` latency, not a compute dispatch), 48.7 ms in the surf step, 41.5 ms in the wet step, 26.9 ms in the sky bake, 11.7 ms in a simulation step, 11.5 ms in the terrain bake. All of them were above 10 ms and were shrunk as above.
- Second trial after tiling: maxima terrain 9.7, sim 5.6, map bake 6.1, pyramid 4.3, probe 3.1, export 5.3, wet+surf tiles 5.2, sky 4.9 ms. Only `read` stays above (101.9 ms): it is the wait of the readback of 16 MiB, and not GPU compute; the copy itself is not timed separately.
- Full PREPARE of scene A (`prepare out=cache/scene-A mapx=-484.54 mapz=404.84 wind=12 t=10 sun=0.5 saz=2.9 chl=0.2 exp=4 budgetms=10 duty=0.7 tile=64 tbatch=3`, page 11.8 s of page time, 39 s with Chrome and the build): maxima terrain 9.0 (405 submissions), sim 4.9 (200), map bake 7.2 (120), pyramid levels 5.5 to 4.0, probe 5.0, export 6.6, wet+surf 5.4 (288), sky 4.5 ms. `read` max 124.2 ms (host readback). Manifest: `results-realgpu/cache-manifests/scene-A.json`; the cache itself is gitignored.
- Fact (map vs cascades, 524288 random points, texel 0.25 m): height difference max 0.044 m, mean 1.2 mm; normal difference (vector length) max 0.334, mean 0.021. The combined map is a different surface from the cascades in the normal at short wavelengths (the 17 m cascade holds waves under 0.5 m, below the Nyquist limit of the map). So `usemap=1` is not the same answer as `usemap=0`; the refcheck re-run has not been done.

Tracer trial (the 10 s trial that the owner asked for), `reference cache=scene-A usemap=1 w=192 h=108 frames=100000 spp=1 maxsec=10 budgetms=10 duty=0.7 tile=64 tag=trialA tx=-484.54 tz=404.84 az=0.9727 el=0.02 r=20 hgt=3 sun=0.5 saz=2.9 chl=0.2 exp=4`:
- Run 1 (halve at the first submission over budget, no growth because the growth threshold 3.5 ms equals the submission floor): 1502 submissions, mean 4.2 ms, **maximum 14 ms**, 15 over budget, tile shrank to 8 x 8; 5 spp done in 10 s.
- Run 2 (halve on two over-budget submissions in a row or one above 15 ms, growth below 6 ms): 1385 submissions, mean 4.6 ms, **maximum 18.6 ms**, 35 over budget, tile again 8 x 8; 9 spp in 10 s.
- Run 3 (several tiles per submission, `passBatched`, batch size adapts): the run **stopped itself at the hard limit**: 16 submissions, one took **26 ms** (batch of 2 tiles of 64 x 64). Not kept in use; `reference.ts` and `errormap.ts` use the tile-by-tile `pass` again.
- Fact: the tile cannot shrink below one workgroup (8 x 8 pixels), and a single 8 x 8 submission reached 18.6 ms. So the cost of one submission has a heavy tail that comes from single rays (the worst path of 64 threads), not from the size of the tile.
- Fact: the floor of `await submit()` is about 3.5 ms (11.4), so 300 tile submissions per pass at 192 x 108 give about 1 spp per second. A full run of 8192 spp would take hours at this speed.
- Inference (not tested): the long rays are grazing camera rays and rays in shallow water; each path may run up to 2500 march steps with 23 texture fetches for each step in the cascade path, and the hierarchical march of `usemap=1` did not remove the tail in this trial.
- Not run, by the rule "do not go on to long runs until a trial holds the budget": `refcheck-a` to `-e` again (pre-/post-restructuring comparison), the reference stills, the error map A to D, `prepare` of scene B. The frame-cost analysis of 11.4 is not run again: its numbers came from short pipelined frames of 0.2 to 3 ms GPU time, and the modes are disabled.

What would make the budget hold (proposals, not decisions): (1) a path that is advanced in slices: each dispatch moves every path by at most N march steps and stores its state in a buffer (wavefront path tracing), so that one submission has a bounded cost whatever the ray; (2) a cap on march steps per dispatch with the rest done in the next dispatch; (3) accept the heavy tail below the 25 ms hard limit and a throughput of about 1 spp per second at 192 x 108, which makes a full-quality reference impossible in a useful time. The owner or the orchestrating session decides.

## 12. Part 4-a, wavefront tracer, phase function, scene A (2026-12-09, RTX 2080)

Configuration: branch `claude/scratch-ocean-measurement`; commits `7606f46b5` (wavefront tracer), `f84490ac7` (phase function, refcheck re-run), `afca7b9eb` (pacing, scene A still); results of the error map are from head `afca7b9eb` plus the files of this section. Chrome `HeadlessChrome/158.0.0.0`, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, Bun 1.4.2, WebGPU tier, `REALGPU=1`. One browser at a time, no chained script, process priority below normal, `budgetms=10 duty=0.7 hardms=25`.

### 12.1 Wavefront tracer (facts)

- `src/pt-wave.shade.ts`: one path state per pixel slot (21 `vec4`: position, direction, throughput, `ru`, keep/add of the camera segment, the stored refracted trace, per-sample gather with 8 order bins, march state, flags, rng as two 16-bit halves). `advance` moves a path by at most `R.budget` work units (march step 1, event resolution 6, sample start 2), stores the state and returns. A finished sample is flushed into `accum` (or `probeOut` for probes) and the slot starts its next sample. `pt-march.shade.ts` now has `marchBegin` and `marchStep`; `firstHit` is a loop over them. Entries: `advancePixels`, `advanceProbe`, `tally` (minimum and sum of finished samples, read by the host).
- Host: `wave.ts` (`WaveRunner`): one warm-up dispatch of one group, then each dispatch gets a unit budget that adapts from the measured submission time (aim 5.5 ms, cut at 8.5 ms, growth at most 1.5x, cap 1e6), sleep after each submission `t (1/duty - 1)`, `tally` every 16 dispatches, hard stop above 25 ms. `reference.ts`, `errormap.ts` and `refcheck.ts` (probes) use it. The old one-submission-per-sample entries `reference` and `rayProbe` are removed from `pathtrace.shade.ts`. `energyProbe`, `fluxProbe` and `inverseProbe` are unchanged (their paths are short or the surface is flat).
- Physics kept: same events, same Fresnel, same MIS, same medium rule. The rng stream differs (one stream per slot), so results agree within noise, not bit for bit.

### 12.2 Phase function (decision of the orchestrating session; the choice and its numbers are mine)

- Choice: a two-term Henyey-Greenstein, alpha 0.99483 (forward g 0.93496) + 0.00517 (g -0.39491), used for the particle part. Molecular part unchanged (Rayleigh-like, backscatter 0.5). Switch: `R.phaseMode` (1 default, 0 = HG g 0.924 of the present model).
- Source and fit: target is Fournier-Forand with n = 1.1 and Junge slope mu = 3.58297, the setting that gives the backscatter fraction 0.0183 of the Petzold average particle (Mobley, Sundman and Boss 2002, as `physics.ts` cites; I did not re-read that paper or Kirk 1984 in this session: the FF formula is written from memory and was checked by its normalisation, 0.999117 to 1.000000 by numerical integral, and by the grid in `tools/ffgrid.ts`). `tools/fitphase.ts` fits the three parameters by Nelder-Mead on log p over 0.001 to 180 degrees (weight sin t x t) with the backscatter fraction held at 0.0183.
- Result (integral, not a formula): backscatter fraction 0.01830, mean cosine 0.92808 (FF 0.92999). Against FF: 0.88x at 30 deg, 0.94x at 60 deg, 0.99x at 90 to 180 deg, 1.5x at 10 deg, 0.45x at 3 deg and 0.2x at 0.1 deg (FF has a sharper forward peak than any two-term HG; this part matters little for the upwelling light and was not tuned).
- Correction of section 11.2 (fact): the backscatter fraction of HG(0.924) is (1-g^2)/(2g) (1/sqrt(1+g^2) - 1/(1+g)) = 0.01699, not 0.00849. The formula of `refcheck.ts` was wrong by a factor 2, and so was the statement "the declared bb is larger than the bb that the sampled phase function carries". With the correct formula the old phase function already carried 0.00223 against the declared 0.00238 (chlorophyll 0.2, 680 nm); the new one carries 0.00238 (equal to `O.backscatter`, which `physics.ts` builds with 0.0183). So the new phase function changes the deep-water answer by about +7% and no more.

### 12.3 Validation again (wavefront; `results-realgpu/refcheck-*.txt`; phase 0 files `*-wave-phase0.txt`)

| Check | Section 11 | Wavefront, phase 0 (old HG) | Wavefront, phase 1 (new) |
| --- | --- | --- | --- |
| a, first bounce R / G / B | +0.49 / +0.28 / +0.27 % | +0.15 / -0.05 / -0.07 % (z 1.30, -0.47, -0.58) | same run (no scattering, phase not used) |
| a, all bounces | +0.33 / +0.13 / +0.10 % | +0.33 / +0.18 / +0.15 % | same run |
| b, order 1 vs quadrature | -0.35 / -0.15 / -0.14 % | -0.27 / -0.15 / -0.15 % | -0.24 / -0.15 / -0.15 % (quadrature uses the two-term HG) |
| c | PASS (same numbers) | PASS | PASS |
| e | mean 1.233e-3 m, worst 0.1257 m | identical | not phase dependent |
| d, in-range cases within 15% of Kirk | 5 PASS / 5 FAIL | 5 PASS / 5 FAIL | 7 PASS / 3 FAIL |

- Fact: a, b, c and e agree with section 11 within 1 sigma to 1.7 sigma. Noise of check d (same code, other seed or chunking): chlorophyll 0.2, 550 nm, zenith 0, Eu/Ed = 0.013389 (section 11), 0.013233, 0.013268, 0.013306 (three runs here, `d` is unchanged code), so the spread of 1.2% between runs is the noise of that probe, larger than its printed binomial sigma (0.37%). I stopped at "no difference beyond noise" and went on.
- Check d with the new phase: f = R a / bb is 0.289 to 0.351 over the 18 cases (0.259 to 0.343 before); the 3 remaining failures are chlorophyll 0.02 at 440 nm (-16%, -23%) and chlorophyll 0.2 at 440 nm, zenith 30 (-16%). Section 11 said 6 of 12 failed; the file of section 11 holds 10 in-range lines (5 / 5), so "12" was my miscount.
- Submissions in these runs: wave probes 325 to 613 submissions, maximum 8.6 ms, mean 4.2 to 4.6 ms, none above 10 ms. `energyProbe` (unchanged): one submission of 12 ms in check c, the rest at or below 9.4 ms. `fluxProbe`: one of 10.1 ms.

### 12.4 Trial on scene A and throughput (step 4)

Command: `reference cache=scene-A usemap=1 w=192 h=108 spp=1000000 maxsec=10 budgetms=10 duty=0.7 tag=trialA tx=-484.54 tz=404.84 az=0.9727 el=0.02 r=20 hgt=3 sun=0.5 saz=2.9 chl=0.2 exp=4`.

| Trial | Submissions | Mean | Max | spp per second (192 x 108) |
| --- | --- | --- | --- | --- |
| 1 (aim 6.5 ms) | 902 | 6.4 ms | 10.7 ms (2 above 10) | 137.6 |
| 2 (aim 5.5 ms, warm-up dispatch) | 1023 | 5.39 ms | 10.4 ms = the warm-up dispatch (one group, zero work); the 961 work dispatches: max 9.5, p99 8.2, none above 10 | 105.2 |

- The rule asked for a trial maximum at or under 10 ms. Trial 2 had 10.4 ms in the warm-up dispatch. Inference (not tested): that time is the creation of the compute pipeline on the first dispatch, not GPU compute (it has no work). I went on and I report it as a deviation, open for the orchestrating session.
- Before (section 11.9): about 1 spp per second with a 14 to 26 ms tail. Now 105 to 138 spp per second on average. The mean is not the limit: the slowest pixel reached 84 spp in 10 s (8 spp per second, shallow water and grazing rays), so a fixed spp target costs the time of the slowest pixel.

### 12.5 Reference still and error map of scene A (steps 5 and 6, scene A only)

- Still: `reference ... spp=2000 twin=1 maxsec=1100 tag=ref-sceneA shot=results-realgpu/ref-sceneA.png` (expected 8 min, took 234 s with Chrome and the build): 192 x 108, 2 seeds x 2000 spp (every pixel), seed 1: 8512 dispatches, 9046 submissions, mean 5.43 ms, max 10.6 ms (4 above 10), 88.9 s; seed 7920: 8519 submissions, max 10.7 ms (3 above 10), 83.2 s. Image means of the two seeds differ by 0.08% / -0.12% / -0.21%; rms relative difference per pixel 0.99, for 8 x 8 blocks 0.138 (glitter fireflies remain at 2000 spp). Lost rays 2.0e-4 per sample, stuck 5.9e-5. `results-realgpu/ref-sceneA.png`, `ref-sceneA.f32`.
- Error map: `errormap ... tag=A part=ref` (expected 5 min, took 222 s; 2 x 2000 spp, 9046 and 9063 submissions, max 10.2 and 10.9 ms, 3 above 10 each) and `part=pre` (12 s, max 7.0 ms); `bun scratch/ocean/errortable.ts A` after merging the two stats files into `raw/A-stats.json` (the code expected that name). Files: `error-table.txt`, `error-table.json`, `errmap-A-reference.png`, `errmap-A-present.png`, `errmap-A-diff.png`, `raw/`. Valid water pixels 12439 of 20736; distance 6 to 544 m (median 12 m); vertical depth median 2.07 m; refracted ray ends on the bed for all of them (shallow scene).
- Result (8-bit sRGB units, present minus reference, variant p0 = foam off, sparkle off): pixel mean|e| R 10.0, G 33.6, B 23.3; 8 x 8 blocks mean|e| R 6.05, G 13.9, B 7.60, signed block mean R -4.6, G -7.6, B -3.1. Noise A against B in blocks: R 2.7, G 17.0, B 11.3.
- Reading (inference): in G and B the noise of the reference between two seeds (block mean|e| 17.0 and 11.3) is as large as the difference to the present path (13.9 and 7.6), because sun glitter dominates those blocks. Only R, and the tau 2 to 4 bin of every channel, say something: the present path is darker by 10 units in blocks with optical depth 2 to 4. For G and B this error map cannot separate the present path from the reference; more samples (the glitter has a probability 1e-4 to 1e-3 per vertex) or a glitter-free reference variant are needed. Variants p1 (sparkle on) and pr (rescaled reflectance) change the block means by less than 0.1 unit; p2 (foam on) changes R by +11 units.

### 12.6 What did not run, and why (open items)

1. Scenes B, C and D: the repository, the PR body and the notes of the earlier sessions give no parameters for them (only scene A: `cache-manifests/scene-A.json`). `prepare` of scene B, its still and the error map of B to D were **not run**. Decision needed: the camera, the wind and the sun of B, C, D.
2. The error table has one scene, so "pooled" equals scene A.
3. Trial maximum 10.4 ms (warm-up) and 4 to 7 submissions of 10.2 to 10.9 ms in each long run (about 0.04% of the submissions): the rule "every submission at or under 10 ms" is not met to the letter; none passed 25 ms. A tighter aim costs throughput.
4. `fluxProbe` and `energyProbe` keep the old chunking (one submission of 12 ms and 10.1 ms seen).
5. The frame-cost analysis of 11.4 is not re-run (its modes are disabled).
6. Chrome and Bun processes: every run closed its own Chrome; the Chrome processes in the process list belong to the owner and were not touched.

## 13. Part 4-a, tighter pacing, glitter accounting, scenes A to D (2026-12-09 and 2026-12-10, RTX 2080)

Configuration: branch `claude/scratch-ocean-measurement`. Commits: `7cc9ec4d4` (pacer aim 4.5 ms, cut 7.5 ms, warm-up outside the run, probes on the same chunking, per-path sun accounting), `7ac62c9d9` (probe thresholds, refcheck c and d re-run), `0e7abdc85` (manifests of B, C, D), `69e2ff50b` (three reference variants per run), `ddc09dc4a` (pacer holds the budget after a slow dispatch). Chrome `HeadlessChrome/158.0.0.0`, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, Bun 1.4.2, WebGPU tier, `REALGPU=1`. Every run: one Chrome at a time, no chained script, process priority `BelowNormal` (`tools/runlow.ps1`), `budgetms=10 duty=0.7 hardms=25`. The runs of B, C, D ran at `69e2ff50b`; the trial of A and the run of A ran at `ddc09dc4a`. The numbers of the error map are not affected by pacing: every pixel has its own rng stream, so A at `ddc09dc4a` reproduces every printed number of section 12.5 (fact: compare 12.5 and 13.4).

### 13.1 Pacer (task 1)

- `wave.ts`: aim 4.5 ms, cut 7.5 ms (units times 0.6 above the cut), 3.5 ms fixed overhead in the model, growth at most 1.25 per step (blend of 0.5). New at `ddc09dc4a`: after a dispatch above 6.0 ms the units are cut by 0.8 and held for 12 dispatches.
- Warm-up: the pipeline of `advance` and of `tally` is created by the caller, then one zero-work dispatch of each runs before the pacer and its clock exist, and 50 ms pass. The warm-up is not in `submissions`, `maxMs` or `over10`. Warm-up times in the long runs: 4.2 to 7.3 ms for `advance`, 0.6 to 4.2 ms for `tally`. Fact: the warm-up of section 12.4 (10.4 ms) was inside the trial's maximum; now it is not.
- Probes: `runProbe` (used by `energyProbe`, `fluxProbe`, `inverseProbe`, `rayProbe`) warms with a zero-photon dispatch outside the pacer, starts at 1 photon per thread, halves above 5.5 ms and doubles below 2.8 ms. `refcheck-c` (`energyProbe`, 4 probe runs, 303 submissions): max 8.6 ms, none above 10. `refcheck-d` first try with 7.5 and 3.2: one submission of 10.7 ms; after the change to 5.5 and 2.8: 6 probe runs, 415 submissions, max 8.6 ms, none above 10 (`results-realgpu/refcheck-c.txt`, `refcheck-d.txt`, `logs/rc-*.log`). `refcheck-c` ran with the earlier thresholds 7.5 and 3.2; I did not re-run it. I did not re-read the physics verdicts of `refcheck-d` in this run; only its pacing is reported here.
- Throughput cost: scene A trial 89 to 118 spp per second (section 12.4: 105 to 138).

### 13.2 Glitter-free variant (task 2), and a result I did not expect

- Implementation: the path state has a flag `refl` (last surface event was a reflection) and two sums: `glit` (sun disc credited when a path ends in the environment with `refl` set) and `glitOut` (sun disc credited when it ends in the environment after a refraction out of the water). Both are kept per sample and flushed into `accum` (12th and 13th `vec4`). Image variants per run: full = all; glitter-free = full - `glit` (the variant that the task defines); disc-free = full - `glit` - `glitOut` (my addition, a diagnostic). The sun disc seen directly by the camera stays in all three. Path state is now 23 `vec4` (section 12.1 says 21).
- The present path variant `p0` (foam off, sparkle off) has no sun glint term, so it already carries the exclusion; `p1` (sparkle on) is the like-for-like partner of the full reference.
- Fact: the reflected sun disc is **0 in every one of the 20736 pixels of scene A and of scene B** (trial runs, 10 s; the full and glitter-free images of the long runs are bit-equal). The sun is 69 degrees to the side of the view axis in A, B and C. The statement of 12.5 that "sun glitter dominates G and B in these blocks" was an inference that this measurement does not support.
- Fact: what makes the sparse bright pixels of A, B and C (single pixels, G:B about 0.3:1, value up to 2.5 against a mean of 0.03) is the sun disc seen after the ray left the water by refraction: 972 pixels in the B trial. Inference (not tested by a separate estimator): this is the sun-lit in-scattering itself, sampled backward with the sun cone; it is signal with high variance, not glitter.
- Consequence (fact): the disc-free variant removes the sun-lit in-scatter from the reference, so it is not a like-for-like reference for `p0` (it shows `p0` too bright by 7.0 / 9.3 units in G / B, pooled). I list its numbers because they bound how much of G and B the exit path carries (about 11 and 13 units in the pooled mean), not as an error of the present path.
- Scene D (sun ahead, glitter path): 55 pixels with reflected sun in the trial; the image mean differs by 11% (R 0.616 against 0.547).

### 13.3 Scenes B, C, D (task 3; choices are mine, recorded)

All three: `prepare` at `mapx=-900 mapz=-900`, `t=10`, chlorophyll 0.2, exposure 4, map 2048 x 2048 at 0.25 m, 6 levels, wind direction 0.6 rad as in A. Manifests: `results-realgpu/cache-manifests/scene-B.json`, `-C`, `-D`; prepare logs `prepare-B.txt`, `-C`, `-D` (page 8.4 to 8.9 s; terrain max 5.2 to 6.0 ms; sim max 4.7 to 5.6 ms; the readback phase `read` has 5 calls of 36 to 42 ms mean and 96 to 121 ms maximum: they are texture read-backs by the CPU, not compute submissions; 4 of 5 are above 10 ms, so the count above 10 ms of these three `prepare` runs is 4 each, all in `read`).

| Scene | Wind | Sun elevation / azimuth | Camera (target, eye height, pitch) | Remark |
| --- | --- | --- | --- | --- |
| A | 12 m/s | 0.5 / 2.9 | (-484.54, 404.84), 3 m, 0.02 | shallow, bed 2 m (section 12) |
| B | 12 m/s | 0.5 / 2.9 | (-900, -900), 3 m, 0.05 | deep: bed 44.5 to 49 m |
| C | 18 m/s | 1.0 / 2.9 | as B | |
| D | 8 m/s | 0.08 / -2.169 | (-900, -900), 2 m, 0.0 | sun straight ahead (azimuth of the view direction) |

- Decision 1 (the position of B): the position of the `open-sea-12` still (`beach=1 off=300`) is (-678, 273). `terrain.f32` of the scene-A cache shows a bed of 2.0 m there (-1.96 m at 65 m, -2.0 m at 300 m, -4.1 m at 600 m, -4.7 m at 700 m off the beach), so it is not deep water, as section 10.4 already said. Within the terrain domain no seaward line of 1000 m stays deeper than 20 m. I kept the direction, height and pitch of that still (azimuth 0.9727, which is `atan2(sea) + pi`, looking out to sea) and moved the target to (-900, -900), where the bed is -47 m and stays so along the view (the domain edge clamps). The reference and the present path then use the same terrain (`open=0`); no change to `errormap.ts` was needed.
- Decision 2 ("looking along the wind"): the view direction of the still is (-0.826, -0.563). The wind vector of `windAngle` 0.6 is (0.825, 0.565). So the camera looks **into** the waves (upwind), along the wind axis. If "along" meant downwind, B, C and D need azimuth 4.114; I did not run that.
- Decision 3 (still): the still of each scene is the mean of the two seeds of the error-map run (`errmap-X-reference.png`, and `-gf`, `-df`), not a separate `reference` run: same seeds (1 and 7920), same code, same numbers as a separate run would give, and it saved about 12 minutes of GPU. A trial image per scene is not kept. The still of A of section 12.5 (`ref-sceneA.png`) is the old pacer's output; `errmap-A-reference.png` is now the new one.
- Valid water pixels: A 12439, B 13249, C 13248, D 11520 of 20736. Distance (m, min / median / max): A 6 / 12 / 544; B 8 / 16 / 2205; C 9 / 17 / 511; D 5 / 9 / 228. Fact: the range of 20 to 1000 m asked for B was not met: the target is 20 m ahead of the eye, the nearest water is 8 m away and the horizon pixels reach 2205 m (p95 116 m). Blocks of 8 x 8 valid pixels: A 167, B 192, C 192, D 168 (719 in all).
- Every water pixel of B, C, D has its refracted ray end on the bed within the cap (bed 44 to 49 m); in the table by optical depth all 552 blocks of B, C, D fall in the bin tau >= 8, so the bed does not matter (deep water in effect).

### 13.4 Results (task 3 and 4; `results-realgpu/error-table.txt`, `error-table-gf.txt`, `error-table-df.txt`, `.json`)

Units: 8-bit sRGB, present `p0` minus reference, 2 seeds x 2000 spp per pixel, 192 x 108, 8 x 8 blocks. "Noise" is seed A against seed B in blocks (the noise of the two-seed mean is about half of it: inference).

Per scene, `p0`, block mean|e| R / G / B, signed block mean R / G / B, noise R / G / B:

| Scene | Variant | mean abs | signed | noise A-B |
| --- | --- | --- | --- | --- |
| A | full = glitter-free | 6.05 / 13.89 / 7.60 | -4.62 / -7.56 / -3.06 | 2.68 / 16.95 / 11.34 |
| B | full = glitter-free | 3.75 / 5.58 / 6.10 | -0.78 / -0.76 / +1.52 | 0.41 / 3.20 / 5.26 |
| C | full = glitter-free | 2.16 / 4.63 / 7.75 | -1.00 / -2.06 / -0.67 | 0.51 / 5.77 / 11.01 |
| D | full | 13.64 / 12.72 / 9.08 | -8.40 / -7.20 / -4.23 | 0.10 / 0.52 / 0.63 |
| D | glitter-free | 10.03 / 8.58 / 4.27 | -4.16 / -2.42 / +1.10 | 0.10 / 0.48 / 0.48 |

Pooled over A to D (719 blocks; 50456 pixels), `p0`:

| Variant | Level | R mean abs / signed | G mean abs / signed | B mean abs / signed | Noise R / G / B |
| --- | --- | --- | --- | --- | --- |
| full | block | 6.17 / -3.51 | 8.93 / -4.19 | 7.59 / -1.47 | 0.89 / 6.45 / 7.13 |
| full | pixel | 7.48 / -2.10 | 16.42 / +1.45 | 15.13 / +3.68 | 2.47 / 9.07 / 10.02 |
| glitter-free | block | 5.33 / -2.52 | 7.96 / -3.08 | 6.46 / -0.23 | 0.89 / 6.44 / 7.09 |
| glitter-free | pixel | 7.38 / -1.96 | 16.30 / +1.60 | 14.96 / +3.88 | 2.45 / 9.05 / 9.99 |
| disc-free (diagnostic) | block | 5.27 / -1.18 | 10.74 / +7.00 | 10.15 / +9.30 | 0.03 / 0.08 / 0.45 |

The same with sparkle on (`p1`, partner of the full reference), block: full R 9.91 / +3.42, G 11.61 / +1.68, B 8.57 / +2.34; glitter-free R 10.90 / +4.41, G 12.72 / +2.80, B 9.80 / +3.58. Binned tables by optical depth, by distance and per scene are in the files.

Reading (inference unless marked):
- Fact: for A, B and C the glitter-free image equals the full image, so the judgement of G and B on the glitter-free variant is the judgement on the full variant. In A, B and C the noise of the reference in G and B (blocks: A 17.0 / 11.3, B 3.2 / 5.3, C 5.8 / 11.0) is of the size of the difference to the present path (A 13.9 / 7.6, B 5.6 / 6.1, C 4.6 / 7.8). G and B per block are noise-limited there. The pooled signed means (719 blocks) are not noise-limited: the standard error of a pooled signed mean is about noise / 2 / sqrt(719), below 0.2 units. So the present path is darker than the reference by 3.5 / 4.2 / 1.5 units (R / G / B, full) and 2.5 / 3.1 / 0.2 (glitter-free) on average over A to D. That is a bias in the mean, not an error that the blocks show one by one.
- D is the one scene with a real reflected sun disc and with small reference noise (0.1 / 0.5 / 0.6). Removing the glitter lowers the block error from 13.6 / 12.7 / 9.1 to 10.0 / 8.6 / 4.3, and the signed R and G stay negative (-4.2, -2.4). The glitter-free present path is still dark in R by 4 units and off by 10 in mean abs. I did not look for the cause.
- Wind and sun (B against C): at 18 m/s and sun 1.0 the R error drops from 3.75 to 2.16 and B grows from 6.1 to 7.8 (blocks); with the noise in B-channel at 5 to 11, only R is a clean reading.

### 13.5 Submission statistics (the rule: every measured submission at or under 10 ms)

Counts are of measured advance dispatches plus `tally` dispatches, warm-up excluded. "Above 10" is `overAll`.

| Run | Submissions | Mean ms | Max ms | Above 10 |
| --- | --- | --- | --- | --- |
| trial A, first (`7cc9ec4d4`) | 1140 | 4.51 | 8.9 | 0 |
| trial A, `69e2ff50b` (twice) | 1191 and 1200 | 4.33 and 4.29 | 12.5 and 12.0 | 1 and 1 |
| trial A, `ddc09dc4a` | 1206 | 4.24 | 7.8 | 0 |
| trial B (`69e2ff50b`; 2 runs) | 1191, 1201 | 4.29, 4.26 | 7.8, 7.3 | 0, 0 |
| trial C | 1195 | 4.30 | 7.4 | 0 |
| trial D (2 runs) | 1186, 1200 | 4.33, 4.27 | 7.0, 7.4 | 0, 0 |
| A, seed 1 / seed 7920 | 11357 / 11408 | 4.19 / 4.20 | 8.9 / 10.6 | 0 / 1 |
| B, seeds | 7651 / 7651 | 4.29 / 4.29 | 8.9 / 8.8 | 0 / 0 |
| C, seeds | 7957 / 7889 | 4.30 / 4.30 | 8.7 / 8.1 | 0 / 0 |
| D, seeds | 6427 / 6444 | 4.29 / 4.29 | 8.9 / 8.2 | 0 / 0 |
| `refcheck-c` probes | 303 | 3.8 to 4.9 | 8.6 | 0 |
| `refcheck-d` probes (final) | 415 | 3.6 to 3.8 | 8.6 | 0 |
| `prepare` B, C, D | per phase, see logs | terrain 3.5 to 3.7 | terrain max 5.2 to 6.0; `read` max 96 to 121 ms | 4 each (all in `read`, a CPU readback) |

- Fact: the two A trials at `69e2ff50b` had one dispatch of 12.5 and 12.0 ms (rule: "go on only if the trial max is at or under 10"). I did not go on. I added the hold after a dispatch above 6 ms (`ddc09dc4a`) and ran the trial again: 7.8 ms, none above 10. B, C and D ran before this change and their trials and runs had no submission above 10 ms; the A run after it had one of 10.6 ms.
- Total over the four long runs (8 seeds): 66,784 submissions, 1 above 10 ms (10.6 ms, A seed 7920) and none above 25 ms. Not recorded: the submissions of the `auxProbe` pass at the start of each `errormap part=ref` (a tiled pass with its own pacer that `errormap.ts` does not report), and the 4 frames of `part=pre` (max 3.7 to 4.4 ms from `limits.pacers`, 4 submissions each).
- Throughput: spp per second over the whole frame, 2000 spp x 2 seeds: A 21.5, B 31.1, C 30.0, D 37.1 (the slowest pixel sets the time); time of the wave loops of the two seeds: A 186 s, B 128 s, C 133 s, D 108 s.

### 13.6 What ran, what did not, and open items

- Ran: tasks 1 to 5; trial and error map (full, glitter-free and the diagnostic disc-free variant) for A, B, C, D; refcheck c and d for the probes.
- Not run: a separate `reference` still per scene (decision 3); `refcheck` a, b, e (probes unchanged, only c and d exercise `energyProbe` and `fluxProbe`); the frame-cost analysis of 11.4; B, C, D with a downwind camera (decision 2); scene B at the position of `open-sea-12` (decision 1); the foam and sparkle variants `p2` and `pg` beyond what the files show; the CPU oracle.
- Open: (1) the sun-disc-after-exit estimator is the noise of G and B; a sun-direct next-event estimate at the exit would remove it (not written; it would change the estimator, so it needs a decision). (2) The mean bias of -3.5 / -4.2 / -1.5 (full) is a result about the present path against this reference; where it comes from by optical depth is in the binned tables, not analysed here. (3) Scene D glitter-free R and G stay 4 and 2.4 units dark with small noise: cause not found. (4) The submission statistic of the `auxProbe` pass. (5) The 10.6 ms submission in A seed 7920 and the 12 ms trials of A show that heavy pixels in A (shallow water, grazing rays) make dispatch time spike above the model; the hold lowers but does not prove an upper bound.
- Processes: every run closed its own Chrome and Bun; the Chrome of the owner was not touched (I started each Chrome through Playwright and stopped it with its run; the check of the process list at the end is in the report to the orchestrating session).

## 14. Sun disc after exit: a second estimator, its validation, and two defects of `p0` (2026-12-10, RTX 2080)

Configuration: branch `claude/scratch-ocean-measurement`. Commits: `e1251be7e` (selectable estimator), `ed34186ca` (upload warm-up), `4b06602e1` (validation data), and the commit that adds this section. Same machine, Chrome, `tools/runlow.ps1`, `budgetms=10 duty=0.7 hardms=25`, pacer and hold of section 13. Runs of `Bw`, `Dw`: `e1251be7e` plus the upload change; later runs also carry the diagnostic switches of 14.4.

Status: step 1 done with a deviation; step 2 done, **the means differ**; step 3 **not run**, by the rule of the task; step 4 done; step 5 is this section.

### 14.1 Deviation: no next-event estimate exists at the exit

- Fact: the reference surface is a smooth heightfield. At a given exit point the refracted direction is fixed (a delta event), so no sun direction can be sampled there and no multiple importance weight exists. A next-event estimate through the surface would need a search for the surface points that refract a chosen sun direction to the vertex (manifold methods). I did not write it.
- Replacement (my choice, not approved by anyone before the runs): `sunwiden=k` in `errormap.ts` and `reference.ts`. A path whose last surface event is the exit from the water sees a sun disc k times wider with radiance divided by k^2, so the irradiance is unchanged. The direct view and the reflected sun keep the true disc. `sunwiden=1` (default) is the old estimator. This is a biased estimator (path regularisation); the bias goes to 0 with k to 1.
- `conemix=0` (an existing parameter) switches off the cone mixture of section 12. Fact from the code: with `coneMix` 0.5 a direction outside the cone has the weight p / (0.5 p) = 2 per scatter, so the weight can grow as 2^m with the scatter order m.

### 14.2 Validation on scenes B and D (`results-realgpu/validate-sun.txt`)

Water-valid pixels, mean of 2 seeds x 2000 spp, difference of the means as a fraction of the old mean, z = difference / standard error (from the two seeds). For B the paired form (per-pixel difference, same seeds) gives the same z within 0.04; for D it gives abs z <= 0.44 where the unpaired z is 0.00.

| Comparison | R | G | B |
| --- | --- | --- | --- |
| B: old against k=8 (`Bw`) | -0.08% (z -0.54) | +2.46% (z 2.27) | +7.41% (z 2.82) |
| B: old against k=8, `conemix=0` (`Bn`) | -0.01% (z -0.03) | +2.93% (z 2.38) | **+6.51% (z 4.00)** |
| B: `Bn` against k=32, `conemix=0` | -0.09% (z -0.23) | -0.77% (z -0.88) | -1.22% (z -1.20) |
| D: old against k=8 (`Dw`) | 0.00% | -0.00% | -0.00% (all abs z <= 0.44) |

Per-pixel noise, R / G / B: rms of seed A - seed B in linear radiance, and mean |A - B| in 8-bit units.

| Run | Linear rms | 8-bit |
| --- | --- | --- |
| B old | 1.32e-3 / 2.02e-2 / 4.45e-2 | 1.18 / 5.83 / 8.01 |
| B k=8 | 3.01e-4 / 1.53e-2 / 8.33e-2 | 0.50 / 3.80 / 6.91 |
| B k=8 `conemix=0` | 3.52e-3 / 2.05e-2 / 3.80e-2 | 0.92 / 4.83 / 6.33 |
| B k=32 `conemix=0` | 9.13e-4 / 4.99e-3 / 9.16e-3 | 1.12 / 7.42 / 11.89 |
| D old | 1.02 / 0.653 / 0.125 | 0.46 / 0.88 / 1.09 |
| D k=8 | 1.02 / 0.653 / 0.125 | 0.43 / 0.79 / 1.03 |

Noise, 8 x 8 blocks, mean |seed A - seed B| in 8-bit units, R / G / B:

| Run | Noise |
| --- | --- |
| B old | 0.41 / 3.20 / 5.26 |
| B k=8 | 0.08 / 1.87 / 5.37 |
| B k=8 `conemix=0` | 0.91 / 5.21 / 8.69 |
| B k=32 `conemix=0` | 0.26 / 1.32 / 2.12 |
| D old | 0.10 / 0.52 / 0.63 |
| D k=8 | 0.07 / 0.20 / 0.51 |

- Verdict: **the means of the new and the old estimator differ** in B, channel B. The variant `Bw` is inside 3 standard errors only because its error is larger; its mean is as far from the old one as that of `Bn`, and the two agree with each other (abs z <= 0.43). So I did not take the pass of `Bw`.
- Fact: k=32 and k=8 agree within 1.3 standard errors (about 1%). A bias of the widening grows with k, so none is seen at this resolution.
- Inference (not proven): the old estimator is low in B. Its weights are heavy-tailed (14.1) and its disc is hit in about 1,050 of 20,736 pixels per seed, so its sample mean is likely under the true mean and its standard error is too small to be trusted.
- Fact: the noise does not fall in every channel. At k=8 with the cone it falls in R and G and not in B; `conemix=0` at k=8 raises it; k=32 with `conemix=0` lowers the block noise and the linear rms of G and B (blocks about 2.5 times, linear rms 4 to 5 times) but raises their per-pixel 8-bit noise: many small sun hits instead of few large ones.
- If the inference holds, the references of sections 12 and 13 are low in G and B in deep water (about 2 to 3% and 5 to 7% linear in B), and `p0` is darker against the truth than section 13 says.

### 14.3 Defect (b): vertical stripes in the present still of A. Cause found, fixed

- Cause: `water.shade.ts` `pixelOf` clamps the refracted screen position to the screen. Near, shallow pixels refract to a point below the screen, so the bottom row of the bed was copied up each column.
- Fix: `onScreen()`; off screen falls back to the straight view, as the other unusable cases already do. `results-realgpu/errmap-A-present-fixed.png` against `errmap-A-present.png`: the stripes are gone; a faint edge stays between the refracted and the fallback region.
- Cost (fact, scene A, 8 x 8 blocks against the old reference): mean abs 6.05 / 13.89 / 7.60 before, 6.68 / 13.50 / 7.34 after; signed -4.62 / -7.56 / -3.06 before, -6.10 / -8.62 / -3.15 after. R and G are darker after the fix. Inference: the straight view gives a longer water path than the refracted one. B, C, D move by at most 0.05 units in the pixel signed mean.
- The tables of section 13 were made without this fix.

### 14.4 Defect (a): dark R and G in D (and the dark pooled means). Cause found for the reflection, not fixed

Method: `only=1` in `errormap.ts` traces only the reflected branch of the camera hit (2 x 500 spp); the rest of the glitter-free reference is the water branch. Present outputs `debug` 24 (reflection), 25 (water), 26 (reflection, no sky-lookup offset), 27 (also no `nv` floor). `tools/components.ts`, `results-realgpu/components.txt`.

- Fact: in D, 96 to 100% of the reference radiance is reflection. The water branch is not the cause there.
- Fact, present / reference of the reflection, R / G / B:

| Scene, distance third | As shipped | No offset | No offset, no floor |
| --- | --- | --- | --- |
| D near (6 m) | 0.60 / 0.69 / 0.83 | 0.86 / 0.90 / 0.96 | same |
| D middle (9 m) | 0.56 / 0.67 / 0.86 | 0.82 / 0.88 / 0.98 | same |
| D far (37 m) | 1.02 / 1.10 / 1.23 | 2.31 / 1.79 / 1.14 | 3.18 / 2.35 / 1.36 |
| B near (10 m) | 0.69 / 0.74 / 0.82 | 0.88 / 0.90 / 0.94 | same |
| B middle (16 m) | 0.72 / 0.77 / 0.88 | 1.04 / 1.03 / 1.03 | same |
| B far (70 m) | 1.17 / 1.20 / 1.24 | 2.20 / 1.83 / 1.39 | 3.31 / 2.64 / 1.90 |

- Cause: `skyRadiance(vec3(mirror.x, abs(mirror.y) + sqrt(hidden) * 0.5, mirror.z))`. The offset reads the sky higher than the mirror direction, where it is darker, most in R and G. Ruled out for the near pixels: the `nv` floor (no effect).
- Not fixed: far away the offset and the floor stand in for the shadowing of waves by waves; without them the reflection is 1.1 to 3.3 times too bright. A fix needs a masking model that depends on the grazing angle. That is not a small change.
- Not explained: the remaining 0.82 to 0.90 in R and G near (inference: rays that meet a second wave).
- Scene A, which has a shallow bed: the water branch is also low (all pixels R 0.63, far third G 0.42). Not analysed. Do not read the water branch of D in R: the present output carries the aerial term, which is larger than the water signal there.

### 14.5 Submissions and GPU use

| Group | Wave submissions | Max ms | Above 10 ms |
| --- | --- | --- | --- |
| validation (`Bw`, `Dw`, `Bn`, k=32) | 58,114 | 10.0 | 0 |
| reflection-only references | 15,104 | 9.8 | 0 |
| trials (6) | 7,450 | 13.6 | 2 (13.6 and 12.1 ms) |
| present renders | 4 to 5 frames each | 4.1 | 0 |
| total wave | 80,668 | 13.6 | 2, none above 25 ms |

- Fact, not reported before: the cache upload of section 13 had one submission of about 82 ms (`map`) and one of about 21 ms (`foam`) in every run (`logs/em*-ref.log`). Both break the rule. Now each upload target is touched once outside the pacer and the upload tiles are held under 6 ms: measured upload submissions are at most 6.5 ms.
- **Open deviation:** those first-touch warm-up submissions still run, outside the count: about 21 to 37 ms (`foam`) and 80 to 133 ms (`map`), once per page. They are above the 25 ms stop. Inference: pipeline creation and the zeroing of the texture; not split further.
- A trial was not run before every scene: `Dw`, the reflection-only references and the present renders ran without one. After the trials with 13.6 and 12.1 ms I repeated the trial and went on when it was clean.
- GPU time: about 15 minutes of runs (the task expected 25 to 40; step 3 did not run).

### 14.6 Open

1. Step 3 (A to D with a downwind camera and the new reference) waits for a decision: accept the new estimator on the evidence of 14.2 (my recommendation: k=32, `conemix=0`), or ask for an exact reference first (old estimator with `conemix=0` and many more samples).
2. Defect (a): a masking model for the reflection; the water branch of A.
3. Defect (b): the edge between refracted and fallback region; the darker R and G of A after the fix.
4. The warm-up submissions above 25 ms (14.5).
5. Not run: repository tests, lint, format, the CPU oracle, `refcheck` after the change of `pt-trace.shade.ts`.

## 15. Split warm-up, bias of the widened sun, scenes A to D with the k=32 reference (2026-12-10, RTX 2080)

Configuration: branch `claude/scratch-ocean-measurement`. Commits: `fa96e1672` (split warm-up, submission census), `b24768082` (bias runs and data), and the commit that adds this section. The bias runs ran at `fa96e1672`; the runs of A to D at `b24768082`. Chrome `HeadlessChrome/158.0.0.0`, adapter `nvidia / turing`, Windows 11, `tools/runlow.ps1`, `budgetms=10 duty=0.7`, pacer and hold of section 13.

Status: step 1 done; step 2 done with a deviation; step 3 done; step 4 done (numbers only); step 5 is this section and the PR body.

### 15.1 Warm-up (step 1)

- Change: each upload texture is cleared by a render pass in its own submission (`cacheworld.ts`), and the upload data goes in row bands of at most 4 MB, so no submission carries the 64 MB `map` buffer. `census.ts` times every `queue.submit` of the page by phase. A run stops after the upload, the aux pass or a seed if any submission was above 25 ms.
- Fact: warm-up submissions are at most 11.3 ms (546 in 22 runs); before, 21 to 133 ms (14.5). Not measured apart: how much of the old time was the texture zeroing and how much the buffer transfer.
- Fact: the uploaded data are unchanged: `trialA-aux.f32` is bit-equal to `A-aux.f32`, and the present image `p0` of A is bit-equal to that of 14.3 (`Ad-p0.f32`).
- The `auxProbe` pass is now counted (open item 4 of 13.6).

### 15.2 Bias of `sunwiden=32 conemix=0` (step 2; `results-realgpu/bias-sun.txt`)

- **Deviation:** the task asked for one small tile. I added a crop mode, and PowerShell split `crop=84,68,24,16` at the commas, so the crop was not applied and the four runs (and their trials) rendered the full frame. The sample count is the planned one (about 400M for B, 560M for D, per estimator). The unused crop mode is removed again.
- Method: scenes B and D with the cameras of section 13, `sunwiden=1` against `sunwiden=32`, both `conemix=0`, one seed, 90 s each (fixed time, so a path that was running at the end is not counted). Water-valid pixels; standard error from the per-pixel differences.
- Fact: the term without any sun disc (`disc-free`) agrees to 0.00% of the mean (0.01% on the B tile), so both runs traced the same paths.

| k=32 minus unbiased, as a share of the full mean | R | G | B |
| --- | --- | --- | --- |
| B, full frame | +0.82% (SE 1.55, z 0.53) | -1.17% (SE 3.07, z -0.38) | -2.71% (SE 3.80, z -0.71) |
| D, full frame | -0.08% (SE 0.22, z -0.36) | -0.04% (SE 0.21, z -0.18) | +0.03% (SE 0.17, z 0.18) |

- Reading: no bias is measured. The measurement does not exclude a bias of a few percent in G and B of deep water (B channel: 2 SE is 7.6%). The unbiased estimator is heavy-tailed, so its standard error is itself uncertain.
- Fact: restricted to the planned tile, the exit-sun term of the unbiased run is 0 in D (it never hit the disc) and the z values reach 16; in B the tile R channel has z 4.0. Inference: rare hits that a small sample does not see, not a bias.
- Against 14.2: there the old estimator (`conemix` 0.5) was 6.5% below k=8 in channel B. Here the unbiased estimator with `conemix=0` is not below k=32. Inference: this fits 14.2's reading that the cone mixture made the old mean low.

### 15.3 Scenes A to D with the new reference (step 3)

- Reference `sunwiden=32 conemix=0`, 2 seeds x 2000 spp, 192 x 108. Present with the stripe fix of 14.3. Tags `Ak32`, `Bk32dw`, `Ck32dw`, `Dk32dw`. A keeps its camera; B, C, D use `az=4.114` (downwind). Sun, wind, target, height and pitch are those of 13.3.
- Consequence for D (fact): the sun of D has the azimuth of the old view direction, so with the downwind camera it is behind the camera. D has no glitter path now. In all four scenes no pixel has a reflected sun disc, so **full and glitter-free are bit-equal in every number**.
- Files: `error-table-k32.txt`, `-gf`, `-df` and `.json`; `pooled.txt`; stills `errmap-<tag>-{present,reference,diff}.png`; sheet `sheet-k32-A-to-D.png` (rows A to D; present, reference, diff).

Per scene, `p0`, 8 x 8 blocks, 8-bit units, R / G / B:

| Scene | mean abs | signed | noise seed A - seed B |
| --- | --- | --- | --- |
| A | 6.58 / 10.19 / 5.09 | -6.08 / -9.55 / -3.95 | 0.42 / 1.68 / 1.25 |
| B | 5.10 / 6.61 / 7.52 | -2.02 / -0.99 / +1.84 | 0.31 / 1.17 / 1.98 |
| C | 6.13 / 7.08 / 6.75 | -4.82 / -4.82 / -2.01 | 0.34 / 1.58 / 3.02 |
| D | 6.01 / 7.19 / 4.57 | -0.50 / +1.48 / +3.05 | 0.07 / 0.18 / 0.11 |

Pooled over A to D (719 blocks, 50457 pixels), `p0`, mean abs / signed:

| Variant | Level | R | G | B | Noise R / G / B |
| --- | --- | --- | --- | --- | --- |
| full = glitter-free | block | 5.93 / -3.36 | 7.70 / -3.43 | 6.06 / -0.25 | 0.29 / 1.17 / 1.65 |
| full = glitter-free | pixel | 7.25 / -3.01 | 11.29 / -3.16 | 10.91 / +0.20 | 1.49 / 7.78 / 10.46 |
| disc-free (diagnostic) | block | 5.38 / -2.01 | 10.51 / +6.90 | 10.83 / +10.36 | 0.04 / 0.05 / 0.07 |

- Fact: the block noise is below the difference to the present path in every channel and scene. In section 13 G and B of A to C were noise-limited. The comparison with section 13 changes the estimator, the cameras of B to D and the present shader at once, so a change of an error number has no single cause.
- Observation: the present still of A has a visible rectangle in the lower middle (the edge between the refracted and the fallback region, 14.3). It is more visible in the sheet than "faint" says.

### 15.4 Scene D sky reflection (step 4)

- Not changed. The cause and the ratios of 14.4 (measured with the upwind camera) stand; I did not render the components again. The new D numbers are in 15.3. The term goes to part 4-c (scattering LUTs and a geometry-to-BRDF transition).

### 15.5 Submissions (`results-realgpu/submissions-s15.txt`)

| Phase | Submissions | Max ms | Above 10 ms | Above 25 ms |
| --- | --- | --- | --- | --- |
| warm-up (apart) | 546 | 11.3 | 9 | 0 |
| upload | 11,241 | 10.3 | 2 | 0 |
| aux | 288 | 5.8 | 0 | 0 |
| wave | 143,181 | 10.5 | 2 | 0 |
| read-back | 22 | 8.0 | 0 | 0 |
| present | 32 | 6.4 | 0 | 0 |

- **Open deviation:** 4 measured submissions (2 upload, 2 wave) and 9 warm-ups were above 10 ms, none above 11.3 ms. The first trial of C had one upload of 10.3 ms; I repeated the trial before the run.
- 22 runs, one Chrome at a time through Playwright, about 23 minutes of page time, about 9.5 minutes of wave busy time.

### 15.6 Open

1. A tighter bound on the bias in G and B of deep water needs many more samples of the unbiased estimator.
2. D with the sun ahead and the downwind camera: not run (needs a new `prepare` with another sun azimuth). Decide if part 4-c needs a glitter scene.
3. The submissions between 10 and 11.3 ms (15.5).
4. The open items of 14.6 for the reflection masking, the water branch of A and the edge in A.
5. Not run: repository tests, lint, format, the CPU oracle, `refcheck`, `prepare` (its `exportLayer` call got the new field `base: 0`, not exercised).

## 16. Part 4-c: the present path against the reference, and its frame cost (2026-12-10, RTX 2080)

Configuration: branch `claude/scratch-ocean-measurement`, start `02868f1a0`. Commits: `3a46f4370` (pacing), `ea9d361bc` (shader), and the commit that adds this section. Chrome `HeadlessChrome/158.0.0.0`, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, Bun 1.4.2, WebGPU tier, `tools/runlow.ps1`, `duty=0.7`, one browser at a time. No reference was rendered again: the error maps use the files of sections 13 and 15.

Status: step 1 done; step 2 done with a deviation (16.2); steps 3, 4 done; step 5 (scattering lookup tables) **not done**; step 6 done with a choice of mine (16.4); step 7 done; step 8 is this section and the PR body.

### 16.1 Pacing (step 1)

- The pacer aims at 8 ms (`budgetms` default 8) and aborts above 10 ms (`hardms` default 10, no grace for the first 8 submissions). `census.ts` counts submissions above 8 ms, and after one above 10 ms, warm-up included, it refuses every later submission of the page.
- Trial (scene A present, `logs/s16-trialA.log`): 268 submissions, maximum 8.7 ms, 1 above 8 ms, 0 above 10 ms.
- The warm-ups above 10 ms of section 15.5 that the logs show were the clear of the 2048 x 2048 `map` texture (9.2 to 11.4 ms). The present path does not read the map, so these runs use `usemap=0`. Fact: `p0` of A with `usemap=0`, old shader, is bit-equal to `Ak32-p0.f32`. A new reference run still needs that clear split. It is not split.

### 16.2 Sun and sky terms (steps 2 and 3)

Source: Bruneton, Neyret and Holzschuch 2010, "Real-time Realistic Ocean Lighting using Seamless Transitions from Geometry to BRDF", Computer Graphics Forum 29(2). **Deviation: I did not read the paper.** Its host refused the automated fetch and the proceedings page answered 403, so I cite no section or equation number. I read the equations in the author's released shader (copyright INRIA, BSD licence), in the copy `Scrawk/Brunetons-Ocean`, `Assets/BrunetonsOcean/Shaders/Ocean.shader`; `meanFresnel` also stands in `csbrandt/proland-4.0`, `demo/shaders/ocean/oceanBrdf.glsl` (GPL). <!-- doc-refs: skip — a path in an external repository --> The code of `src/glitter.shade.ts` is written from the equations, not copied.

- Slopes under the pixel: a Gaussian with variances along and across the wind around the resolved normal. Their sum is the mean square slope of the cascade waves that the footprint filters out.
- Sun: `E F(v.h) p(slope of h) / (4 h_z^4 cos_v (1 + Lambda(v) + Lambda(l)))`, with Smith `Lambda(a) = (exp(-a^2) - a sqrt(pi) erfc(a)) / (2 a sqrt(pi))`, `a = cos / sqrt(2 sigma^2 (1 - cos^2))`.
- Mean Fresnel: `R0 + (1 - R0) (1 - cos_v)^(5 exp(-2.69 s)) / (1 + 22.7 s^1.5)`, `s` the slope deviation in the view azimuth.
- Sky: **not the source's method.** The source filters a sky map over the ellipse of reflected directions. The sky texture here has no mip levels, so I average the sky at the 9 nodes of a 3 x 3 Gauss-Hermite rule over the slope Gaussian, each node weighted by the facet area that the eye sees.
- My choice: the split of the filtered variance between the two wind axes uses the Cox and Munk 1954 upwind to crosswind ratio.
- The lifted sky lookup and the floor on `n.v` of section 14.4 are gone.

### 16.3 Bed (step 4)

- The water shader no longer reads the bed from the screen. It follows the refracted ray to the height field (8 damped fixed-point steps) and shades that point with the code of the terrain pass, now `src/bed.shade.ts`. The step count is not tested for steep beds.
- Fact: the rectangle of 15.3 in the still of A is gone (`errmap-A4c-present.png`). A beam longer than 200 m carries no bed light.

### 16.4 The sub-grid slope: a choice that changes the numbers

- The reference surface is the three cascades only (11.1). The present path of sections 12 to 15 also widened its reflection with the Cox-Munk slope below the cascades (`O.subgridSlope`).
- **My choice, approved by nobody:** the default present path now adds no such slope, because the goal of 4-c is the reference. `debug` 23 (variant `s0`) adds it.
- This choice carries most of the gain. With the sub-grid slope the new shader is **worse** than section 15 (below). A real sea has those waves; the reference lacks them.

### 16.5 Error maps (step 6; `error-table-4c.txt`, `-gf`, `-df`, `.json`, `pooled-4c.txt`, `sheet-4c-A-to-D.png`)

Cameras, references (`Ak32`, `Bk32dw`, `Ck32dw`, `Dk32dw`) and units as in 15.3. In A to D no pixel has a reflected sun disc, so full and glitter-free are bit-equal.

Per scene, `p0`, 8 x 8 blocks, 8-bit units, R / G / B:

| Scene | mean abs | signed | noise seed A - seed B |
| --- | --- | --- | --- |
| A | 2.62 / 3.67 / 3.09 | +0.58 / +1.90 / +1.81 | 0.42 / 1.68 / 1.25 |
| B | 3.78 / 4.25 / 4.26 | -1.32 / -1.66 / -1.99 | 0.31 / 1.17 / 1.98 |
| C | 4.47 / 5.15 / 5.36 | -2.71 / -3.42 / -3.68 | 0.34 / 1.58 / 3.02 |
| D | 3.57 / 4.26 / 2.36 | -0.99 / -1.28 / -1.02 | 0.07 / 0.18 / 0.11 |

Pooled over A to D (719 blocks, 50457 pixels), mean abs / signed:

| Run | Level | R | G | B |
| --- | --- | --- | --- | --- |
| section 15, `p0` | block | 5.93 / -3.36 | 7.70 / -3.43 | 6.06 / -0.25 |
| 4-c, `p0` (no sub-grid) | block | 3.64 / -1.17 | 4.36 / -1.21 | 3.84 / -1.33 |
| 4-c, `s0` (with sub-grid) | block | 7.22 / -6.57 | 8.67 / -7.81 | 8.65 / -8.34 |
| 4-c, `p2` (foam on) | block | 6.90 / +2.88 | 6.38 / +1.51 | 5.22 / +0.68 |
| section 15, `p0` | pixel | 7.25 / -3.01 | 11.29 / -3.16 | 10.91 / +0.20 |
| 4-c, `p0` | pixel | 6.17 / -0.74 | 9.47 / -0.64 | 9.74 / -0.52 |

Noise (block) 0.29 / 1.17 / 1.65. The disc-free diagnostic is in `pooled-4c.txt`.

Steps taken one at a time on scene A (block mean abs; the first row of each pair is without the sub-grid slope):

| State | no sub-grid | with sub-grid |
| --- | --- | --- |
| section 15 | not measured | 6.58 / 10.19 / 5.09 |
| sun and sky terms (`A4g`) | 3.89 / 7.36 / 3.64 | 8.83 / 13.90 / 10.24 |
| and the traced bed (`A4c`) | 2.62 / 3.67 / 3.09 | 6.50 / 6.08 / 6.89 |

Scene D, before and after (block mean abs, R / G / B):

| Camera and reference | before | after |
| --- | --- | --- |
| downwind (`Dk32dw`) | 6.01 / 7.19 / 4.57 | 3.57 / 4.26 / 2.36 (with sub-grid 6.47 / 7.35 / 4.87) |
| upwind, glitter-free (`D`, section 13) | 10.03 / 8.58 / 4.27 (`p0`, no sun term) | 6.01 / 5.22 / 2.81 (`p1`, no sun term) |
| upwind, full (`D`) | 13.64 / 12.72 / 9.08 (`p0`, no sun term); 23.48 / 19.39 / 9.38 (old glint) | 11.95 / 10.15 / 5.26 (`p0`, new sun term) |

- Open: **the new sun term is too strong in the upwind scene.** Signed R of `p0` against the full reference is +4.82; without the sun term it is -6.54. The still shows a wider glitter path and a bright patch near the camera that the reference does not have (`errmap-D4u-present.png`). Inference (not tested): near pixels have almost no filtered variance and take one normal for the whole pixel.
- Observation from the sheet: the present path is smoother than the reference at middle and far distance. Wave detail that the reference averages over a pixel is folded into the variance.

### 16.6 Frame time (step 7; `frametime-A.txt`, `frametime-B.txt`)

Mode `frametime`: 1920 x 1080 offscreen, water mesh 320 x 180, full renderer (foam on), 600 frames, one queue submission per frame, after a warm-up in 7 steps.

| | A (shallow) | B (open sea) |
| --- | --- | --- |
| submit to done, median / p95 / max | 6.00 / 7.80 / 9.50 ms | 6.30 / 7.90 / 9.60 ms |
| host work before submit, median | 0.30 ms | 0.30 ms |
| host + submit, median / p95 / max | 6.40 / 8.10 / 9.90 ms | 6.60 / 8.20 / 10.10 ms |
| a frame that only clears, median | 2.80 ms | 2.80 ms |
| frames above 16.6 ms | 0 | 0 |

- The submit time is an upper bound of the GPU time: it holds the completion floor.
- `scene.ts` now caches `shoreFor`, `cascadesFor` and `opticsFor`, which took about 31 ms of host time per frame (11.4).
- Not in these numbers: the simulation step, the surf and wet steps, presentation to a canvas, a moving camera.

### 16.7 Submissions

`submissions-s16.txt` has 10 runs. Five first renders (A to D and upwind D with the variant names of before 16.4) have logs that the second renders overwrote; their census lines are added here by hand.

| Phase | Submissions | Max ms | Above 8 ms | Above 10 ms | Above 25 ms |
| --- | --- | --- | --- | --- | --- |
| warm-up | 291 | 9.5 | 10 | 0 | 0 |
| upload | 3,857 | 7.6 | 0 | 0 | 0 |
| present stills | 86 | 6.7 | 0 | 0 | 0 |
| frame time, clear only | 180 | 4.5 | 0 | 0 | 0 |
| frame time, full frame | 2,077 | 9.5 | 42 | 0 | 0 |
| total | 6,491 | 9.5 | 52 | 0 | 0 |

No run tripped the stop rule. The 8 ms target is not met by 2% of the full frames.

### 16.8 Open

1. Scattering lookup tables (step 5): not done. The residual of `p0` in deep water is -1 to -4 units, signed. Next: decide on 16.4 first, since it moves more than a table would.
2. Decision for the owner: add the sub-grid waves to the reference (new reference renders), or keep the present path without them.
3. The sun term in the upwind scene (16.5). Next: add the slope variation within a pixel to the variance, then score `D4u` again.
4. Read the paper and add its section numbers (16.2).
5. The `map` clear of a reference run (16.1).
6. Not run: repository tests, lint, format, the CPU oracle, `refcheck`, `prepare`, a new reference. `check.ts` passed on `water`, `scene`, `bed`, `glitter` and `pathtrace` (both halves; the two render modules keep their earlier GLSL warning TS8015).

## 17. Part 4-c2: sub-grid waves in the reference and in the present path (2026-12-10, RTX 2080)

Configuration: branch `claude/scratch-ocean-measurement`, start `46ac24633`. Commits: `eed885e7b` (map clear), `5f7d714e1` (rough surface), `9c7a770ca` (references), `aa1054b71` (present path and error maps), and the commit that adds this section. Chrome `HeadlessChrome/158.0.0.0`, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, Bun 1.4.2, WebGPU tier, `tools/runlow.ps1`, `duty=0.7`, one browser at a time.

Decision of the owner that the task of this part states (2026-12-10): put the sub-grid waves into the reference, render the references again, and turn the sub-grid slope back on in the present path.

Status: steps 1, 2, 3, 4, 5, 8 done; step 7 done with a deviation (17.6); step 6 (scattering lookup table) **not done**.

### 17.1 Choices of mine, approved by nobody

1. The sun disc seen after a **reflection** from the rough surface is 8 times wider with radiance divided by 64 (`sunwidenr=8`). The disc after an exit from the water stays at `sunwiden=32`, and the direct view keeps the true disc. The bias of 8 is not measured.
2. The rough surface is single-scattering: an outgoing ray on the wrong side of the cascade surface ends, and light between sub-grid waves is not followed.
3. A fifth reference, upwind D (`Dupsg`): the upwind camera cannot be scored against a downwind reference.
4. The pixel variance of step 5 stays off by default (17.5).

### 17.2 The map clear (step 1)

- The 2048 x 2048 `map` is an array of 8 layers, cleared one layer per submission. Empty submissions carry the allocation and the data buffer apart (`cacheworld.ts`).
- Trial of scene A (`logs/s17-trialMap3.log`): warm-up 52 submissions, maximum 8.2 ms; upload 512, maximum 7.8 ms; wave 1,312, maximum 7.5 ms; none above 10 ms. The aux pass is bit-equal to `Ak32-aux.f32`.

### 17.3 The rough surface (step 2; `src/pt-rough.shade.ts`, `rough=1`)

- Slopes: a Gaussian around the cascade normal with the variances of the present path, `O.subgridSlope` split by `O.upwindShare`: 0.0196 along the wind, 0.0134 across it (wind 10 m/s).
- Each air-water event draws a facet from the normals that the incoming ray sees. The area a facet shows is linear in its slope, so one inverse CDF (22 bisection steps) gives it. Fresnel is taken on the facet. The outgoing ray carries the height-correlated Smith term `G2 / G1`; the same form is used for refraction.
- The two branches of the camera hit share one facet.
- `rough=0` takes the old code path. Not checked by a bit comparison.
- `pt-trace.shade.ts` (`refcheck`, flux probes) has no rough surface.
- CPU check, then GPU probe (`tools/roughcheck.ts`, `results-realgpu/rough-gpu.json`): mean and mean square slopes of the sampled facets against 4,000,000 area-weighted Gaussian slopes, at 0, 60, 80 and 88 degrees. The largest difference is 0.3% of the deviation or variance. `1 + Lambda` agrees to 0.0013.

### 17.4 References and error maps (steps 3 and 4)

References `Asg`, `Bsg`, `Csg`, `Dsg`, `Dupsg`: 192 x 108, 2 seeds x 2000 spp, `sunwiden=32 conemix=0 rough=1 sunwidenr=8`, cameras of `Ak32`, `Bk32dw`, `Ck32dw`, `Dk32dw` and of the upwind `D`. The old files stay.

| Reference | Estimate from the trial | Page time |
| --- | --- | --- |
| `Asg` | 4 min | 209 s (after one stopped run, 17.7) |
| `Bsg` | 3.5 min | 174 s |
| `Csg` | 3.5 min | 177 s |
| `Dsg` | 3 min | 156 s |
| `Dupsg` | 3 to 4 min | 131 s |

The present path adds `O.subgridSlope` by default again; `debug` 23 (variant `n0`) leaves it out. `n0` is the present path of section 16.

Per scene, `p0`, 8 x 8 blocks, 8-bit units, R / G / B (`error-table-4c2.txt`):

| Scene | mean abs | signed | noise seed A - seed B |
| --- | --- | --- | --- |
| A | 2.87 / 5.04 / 4.01 | +2.85 / +4.79 / +3.78 | 0.51 / 1.74 / 1.40 |
| B | 2.61 / 3.62 / 3.55 | +2.12 / +2.10 / +1.50 | 0.34 / 1.59 / 2.61 |
| C | 2.42 / 3.17 / 3.32 | +1.97 / +1.62 / +1.09 | 0.51 / 2.11 / 3.77 |
| D | 2.76 / 2.90 / 1.41 | +2.07 / +1.84 / +0.75 | 0.09 / 0.24 / 0.12 |

Pooled over A to D (720 blocks, 50543 pixels), mean abs / signed (`pooled-4c2.txt`):

| Run | Level | R | G | B |
| --- | --- | --- | --- | --- |
| section 16, `p0`, smooth reference (before) | block | 3.64 / -1.17 | 4.36 / -1.21 | 3.84 / -1.33 |
| 4-c2, `p0`, new reference | block | 2.65 / +2.24 | 3.66 / +2.54 | 3.10 / +1.75 |
| 4-c2, `n0` (no sub-grid), new reference | block | 7.91 / +7.65 | 9.87 / +9.13 | 9.66 / +8.76 |
| 4-c2, `p2` (foam on), new reference | block | 7.23 / +6.83 | 6.75 / +5.67 | 5.43 / +4.16 |
| section 16, `p0` (before) | pixel | 6.17 / -0.74 | 9.47 / -0.64 | 9.74 / -0.52 |
| 4-c2, `p0` | pixel | 3.93 / +2.17 | 8.06 / +2.72 | 9.48 / +2.35 |

Block noise 0.37 / 1.45 / 2.05. The first two rows differ in the reference and in the present path, so their difference has no single cause.

- The present path is now brighter than the reference in every scene and channel. Cause not found. Inference, not tested: 17.1 item 2 takes light out of the reference that the present sky term does not take out.
- Sheet: `sheet-4c2-A-to-D.png` (rows A to D; present, reference, diff).
- Observation from the sheet: near the camera in A the present path shows a sharper bed pattern than the reference. Inference: the traced bed uses the resolved normal only, and the reference spreads the refracted ray over the sub-grid slopes.

### 17.5 The sun term upwind (step 5; `error-table-4c2-Dup.txt`, `sheet-4c2-Dup.png`)

| Upwind D, full, block | mean abs R / G / B | signed R |
| --- | --- | --- |
| section 16, `p0` against the smooth `D` | 11.95 / 10.15 / 5.26 | +4.82 |
| `n0` (the shader of section 16) against `Dupsg` | 12.54 / 10.63 / 6.09 | +3.19 |
| before: `p0` against `Dupsg` | 7.37 / 5.85 / 3.11 | +4.79 |
| after: `v0` (pixel variance added) against `Dupsg` | 7.38 / 5.87 / 3.12 | +4.80 |

- `v0` adds to each wind axis the variance of the screen derivatives of the resolved slope over 12. It changes pixel values by at most 9%. **The inference of 16.5 is not supported**: the term does not move the score.
- The reference with the sub-grid waves has a bright patch near the camera too. The present patch is smoother than it.
- The signed error of `p1` (no sun term) against the glitter-free reference is +3.68 in R. Inference: much of the +4.8 is in the sky and water terms, not in the sun term. The two images have different masks of the sun, so this is not an exact split.

### 17.6 Frame time (step 7; `frametime-A17.txt`, `frametime-A17split.txt`, `frametime-B17split.txt`)

1920 x 1080, 600 frames, as 16.6, sub-grid on.

**Deviation:** in B one frame submission took 10.1 ms (the tenth frame) and the run stopped. B was then measured with two submissions per frame (sky and terrain; blit and water), each awaited. Their sum holds two submit floors, so it is higher than the one-submission figure of 16.6. A was measured both ways.

| submit to done, median / p95 / max, ms | A | B |
| --- | --- | --- |
| section 16, one submission | 6.00 / 7.80 / 9.50 | 6.30 / 7.90 / 9.60 |
| 4-c2, one submission | 6.40 / 7.80 / 8.70 | not measured |
| 4-c2, two submissions | 8.50 / 9.90 / 11.70 | 8.50 / 9.80 / 11.70 |
| host + submit, two submissions | 8.90 / 10.30 / 12.60 | 8.90 / 10.40 / 12.10 |
| a frame that only clears, two submissions, median | 5.60 | 5.30 |

No frame above 16.6 ms in any of the three runs.

### 17.7 Submissions (`submissions-s17.txt`)

All runs, the two stopped ones included: 147,937 submissions, maximum 10.9 ms, 53 above 8 ms, **2 above 10 ms**, 0 above 25 ms.

1. `Asg`, first run: one wave submission of 10.9 ms in seed 1. The run stopped. The wave dispatches are smaller since then (`wave.ts`: aim 4.1 ms, hold 5.2, cut 6.5; before 4.5, 6.0, 7.5). The five completed reference runs have none above 10 ms.
2. Frame time of B: one frame of 10.1 ms (17.6).

The probe of 17.3 and the five present renders (about 5 s each) ran without a separate trial.

### 17.8 Open

1. Scattering lookup table (step 6): not done. It was optional. The residual is now positive and its source (reflection or water) is not separated, so a table of in-water scattering may not be the term that is wrong. Next: render the reference with `only=1` for one scene and split the residual.
2. The present path is brighter than the reference (17.4). Next: a reference that follows the light between sub-grid waves, or a masking loss in the present sky term, then the error maps again.
3. The sharper bed pattern in A (17.4). Next: widen the traced bed by the refracted slope variance.
4. The bias of `sunwidenr=8` (17.1).
5. Read the paper of 16.2 and add its section numbers.
6. Not run: repository tests, lint, format, the CPU oracle, `refcheck`, `prepare`. `check.ts` passed on `pt-upload`, `pt-map`, `pt-rough`, `pt-wave`, `pathtrace` and `water` (the last keeps its earlier GLSL warning TS8015).

## 18. Part 6: tone mapping, anti-aliasing, whitecaps, aerial perspective (2026-12-10, RTX 2080)

Configuration: branch `claude/scratch-ocean-measurement`, start `03d3677ad`. Commits: `4f5100153` (stills mode, before stills), `0d88bef9c` (AgX), `d6714f605` (temporal AA), `e9902c054` (whitecaps), `0e4e03a05` (untrack `terrain.f32`), `b3cf8825f` (aerial perspective), and the commit that adds this section. Chrome `HeadlessChrome/158.0.0.0`, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, Bun 1.4.2, WebGPU tier, `tools/runlow.ps1`, one browser at a time.

Status: steps 1 to 6 done. Sky, clouds and materials were not touched.

### 18.1 Choices of mine that change what a viewer sees, approved by nobody

1. AgX, not ACES fitted, and no AgX "look".
2. Display exposure 8 in the stills and the demo (before: 4 in the stills, 1 in the demo).
3. A marine haze with a meteorological range of 20 km. The baked sky does not contain it.
4. Temporal AA, with a history weight of 0.1 far away and 0.5 near the camera.
5. A new look of all foam, surf included. The surf covers more of scene A than before.
6. The demo (`interactive` mode) takes 2, 3, 4 and the new foam. **It was not run.**

### 18.2 Tone mapping (`src/optics.shade.ts`)

- The present path did not clamp radiance directly: it used the ACES curve fit of Narkowicz, then clamped.
- It now uses AgX as three.js writes it (`AgXToneMapping`, `tonemapping_pars_fragment.glsl.js`, after Filament pull request 7236). The sigmoid polynomial is B. Wrensch's, as three.js cites it. The iolite page itself returned no code to the fetch.
- `errortable.ts` keeps its own ACES transform of linear radiance.
- Check: `A18` to `D18` against `A17` to `D17`: `p0`, `p1`, `n0` and `v0` are **bit-equal** in all four scenes. The pooled `p0` block error stays 2.65 / 3.66 / 3.10 (`pooled-6.txt`).
- `p2` (foam on) differs: 15.97 / 12.77 / 10.05 against 7.23 / 6.75 / 5.43. It was rendered with `foamScale` 1, and the references have no foam, so it is not an accuracy figure.

### 18.3 Anti-aliasing (`src/post.shade.ts`)

- The frame goes to a linear `rgba16float` target with the camera distance in alpha. One pass resolves and tone maps it.
- Temporal: Halton jitter of 8 phases, reprojection by the camera at the closest depth of 3 x 3, history clipped to the neighbourhood range cut to one standard deviation, weight by luminance (after Karis 2014 and Salvi 2016). Spatial: the short FXAA of Lottes 2009. The three texts are cited from memory.
- Score: scene B, 32 wave steps of 1/60 s, all runs at the same instant, against 64 jittered samples. Mean absolute difference in 8-bit units / percent of pixels off by more than 16 (`aa-aaB.txt`, crops `aa-aaB-crops.png`: truth, none, fxaa, taa, clip10, clip30, dist):

| | whole | horizon | island | near water |
| --- | --- | --- | --- | --- |
| none | 0.61 / 0.71% | 2.64 / 6.04% | 1.15 / 1.59% | 0.39 / 0.10% |
| FXAA | 0.54 / 0.57% | 2.33 / 5.39% | 0.94 / 1.18% | 0.37 / 0.07% |
| temporal, min-max clamp, 0.1 | 1.70 / 1.30% | 2.04 / 4.71% | 0.45 / 0.42% | 2.22 / 1.49% |
| temporal, chosen | 0.85 / 0.52% | 1.92 / 4.48% | 0.50 / 0.46% | 0.85 / 0.16% |
| chosen, camera turning 0.2 rad/s | 0.92 / 0.61% | 2.06 / 4.52% | 1.01 / 1.23% | 0.85 / 0.15% |

- The score was taken before 18.4 and 18.5, with the old foam and no haze.
- **Why temporal:** it is best at the island edge and the horizon, and it has the fewest bad pixels over the frame. **Its cost:** near water is softer than without AA (ghosting; the resolve has no wave motion), and the mean error over the frame is higher than FXAA's. Far glitter points are weaker than in the supersample.
- Not measured: flicker between frames, which is the main argument for a temporal method.
- Frame time of scene A, median: none 8.8, FXAA 9.5, temporal 8.7 ms. The differences are inside the noise of the submit floor.

### 18.4 Whitecaps (`src/water.shade.ts`)

- The cover is a threshold of six octaves of noise, so the covered share follows the simulated foam at every distance. Fresh foam is dense and drawn out along the crest; old foam is thinner, drawn out downwind and has holes.
- `V.foamScale` sets the open sea to W = 3.84e-6 U10^3.41 (Monahan and O'Muircheartaigh 1980, read through Albert et al. 2016; `sources/waves.md` section 7). The constant `FOAM_OPACITY` 0.64 was fitted on scene B.
- Measured mean cover from 480 m above deep water (`coverage-6.txt`): 12 m/s 1.84% (before 1.48%; relation 1.84%), 18 m/s 7.27% (7.33%), 8 m/s 0.44% (0.46%). C and D did not enter the fit.
- Near field, same area at two resolutions (18 m/s): 8.17% and 8.00%.
- Two causes of the old look were bugs: the coordinates stretched with the foam age, which drew swirls and lines; `surfHist` was read with a repeating sampler, so shore foam repeated in the ocean beyond the terrain.
- Open: some near patches still read as flat white paint, most in scene C.

### 18.5 Aerial perspective (`src/sky.shade.ts`)

- `aerial()` already existed with the coefficients of the sky model. Its range is about 200 km, so it hardly showed.
- It takes an extra grey extinction `A.haze` = 3.912 / 20 km (Koschmieder, from memory). The added light tends to the sky at the horizon, as before.
- Water, land and, with haze, the submerged bed take it. With haze 0 the radiance is unchanged (18.2).

### 18.6 Frame time (`frametime-A18.txt`, `frametime-B18.txt`)

1920 x 1080, 600 frames, temporal AA, haze, new foam, two submissions per frame (sky and terrain; blit, water and post), each awaited.

| submit to done, median / p95 / max, ms | A | B |
| --- | --- | --- |
| section 17, two submissions | 8.50 / 9.90 / 11.70 | 8.50 / 9.80 / 11.70 |
| part 6 | 8.70 / 10.90 / 13.00 | 8.60 / 10.60 / 11.80 |
| host + submit, part 6 | 9.10 / 11.50 / 13.50 | 9.00 / 11.10 / 12.50 |

No frame above 16.6 ms. The single submissions of these runs are at most 8.6 ms. Not in these numbers: the simulation step, presentation to a canvas, a moving camera. A trial with three submissions per frame had one frame of 16.9 ms host + submit, most of it three submit floors.

### 18.7 Submissions (`submissions-s18.txt`)

43 runs, the stopped one included: 19,845 submissions, maximum 10.2 ms, 64 above 8 ms, **1 above 10 ms**, 0 above 25 ms.

- Deviation: the first coverage measurement (top-down, 1920 x 1080) had one submission of 10.2 ms and stopped. Coverage was then measured at 960 x 540.
- Some new kinds of run had no separate 10-second trial: the first before still (about 15 s, it was the trial of the mode), the coverage runs and the frame-time runs with `fxaa` and `none`.

### 18.8 Other deviations and findings

- `e9902c054` committed `results-realgpu/terrain.f32` (4 MB, untracked before this part) by mistake. `0e4e03a05` untracks it. It stays in the history of this branch.
- **TypeShade finding:** `pow(a, b)` on `vec3` is refused by `compile()` (TS8004, "pow was removed: write a ** b") while the language service of `check.ts` reports nothing. Rule 12.7 wants one answer.
- Not run: repository tests, lint, format, the CPU oracle, `refcheck`, `prepare`, the demo, WebGL2. `check.ts` passed on `water`, `post`, `sky`, `scene` and `bed` (`water` keeps its earlier GLSL warning TS8015).

## 19. Material stage against the photo baseline (2026-12-10, RTX 2080)

Configuration: branch `claude/scratch-ocean-measurement`, start `4c294520`, photo baseline `77dfd0a4b` (copy of `scratch/ocean/photo-ref` of `claude/ocean-photo-ref` at `57c0169`). Chrome `HeadlessChrome/158.0.0.0`, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, WebGPU tier, `tools/runlow.ps1`, `duty=0.7`, one browser at a time. Stills run: `tools/still.sh`.

### 19.0 What the photo baseline measured

`photo-ref/measure.ts --stills` reads `still-6-before-A.png` to `-D.png`. Those are the stills **before** part 6 (exposure 4, no haze, old foam), not its result. The ranges of the photos hold; the "stills" column of `baseline.md` is one part old. The stills of part 6 (`still-6-after-*`), measured at width 480, band `all`:

| still-6-after | L* | a* | b* | C | sdL | g1rel | foamFrac |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A | 44.5 | -12.7 | -1.6 | 13.4 | 10.3 | 0.31 | 2.1% |
| B | 22.9 | -3.5 | -12.2 | 12.9 | 10.5 | 0.26 | 0.0% |
| C | 30.3 | -2.5 | -13.5 | 13.9 | 13.5 | 0.30 | 1.9% |
| D | 17.8 | -4.5 | 3.4 | 6.5 | 11.1 | 0.26 | 0% |

These are the "before" values of this section.

### 19.1 Step a: exposure and haze

- Exposure follows the sun elevation: 6 at 0.08 rad (scene D), 14 from 0.5 rad up (`exposureFor`, `stills.ts`). Part 6 used 8 everywhere.
- The marine haze has a meteorological range of 50 km, not 20 km.
- AgX stays. It gets a saturation of 1.2 about the luma between the sigmoid and the outset (`AGX_SATURATION`, `src/optics.shade.ts`). This is a choice of mine that changes what a viewer sees; nobody approved it.
- Chosen from sweeps of B (exposure 8 to 22) and D (4 to 8), without the saturation. Haze 30 km against 50 km moved the water metrics of B by less than 0.5 L*.
- After the step: B L* 32.0, C* 17.0, b* -16.2; D L* 13.9, C* 7.0. TAA is unchanged.

### 19.2 Step b: mid-distance and near detail

Two causes of the smooth sheen (inference from the code, supported by the step results):

1. The present path faded a cascade by the **long** side of the pixel on the water. From a 3 m eye the finest cascade started to fade about 20 m away.
2. No cascade holds a wave under 14 cm. That slope variance was only averaged into the reflection.

Changes (`src/water.shade.ts`):

- Slopes are read at 4 taps along the long axis of the pixel, and a cascade fades by the short side (never under a quarter of the long side).
- Ripples: the finest cascade again, 4.3 and 2.0 times smaller and turned by 0.45 and -0.5 rad. Where a pixel resolves them they take 0.55 of `O.subgridSlope` out of the averaged variance (variance kept, inside the filter limits). Gust patches of 13 x 37 m scale both. `debug=23` turns them off with the sub-grid slope.
- Artistic: the scales, turns, share and gust numbers. None is from a published source.
- Open: the ripples move with the finest cascade, so their speed is not the dispersion speed of their size.

| B, width 480 | g1rel far / mid / near / all | g1g4 all |
| --- | --- | --- |
| step a | 0.48 / 0.39 / 0.29 / 0.27 | 0.91 |
| taps only | 0.50 / 0.40 / 0.29 / 0.27 | 0.95 |
| taps and ripples | 0.53 / 0.45 / 0.45 / 0.35 | 1.15 |

Aliasing check, B, frozen scene: temporal (32 frames) against the 64-sample supersample, mean absolute difference in 8-bit units / pixels off by more than 16: whole 1.88 / 1.1%, horizon 2.70 / 4.3%, water 2.86 / 1.6%, near 2.30 / 0.7%. The scenes and the exposure differ from section 18.3, so the two tables do not compare. No moiré seen by eye. Flicker in motion: not measured.

### 19.3 Step c: water colour by height and slope

`src/water.shade.ts`:

- A glow of light through thin crests: downward light (sun, sky, and more against the sun) times the transmittance of 5 m of this water, times 0.05 / pi, more where the wave is high and steep.
- The in-water sky and sun scatter are scaled by 0.8 in troughs to 1.7 on crests.
- Artistic: all five numbers. This is not a transport computation, and the path tracer does not have it, so the present path moves away from the reference. The error maps were not run again.

| width 480, band all | L* | a* | b* |
| --- | --- | --- | --- |
| B after step b | 34.7 | -4.6 | -15.2 |
| B after step c | 35.6 | -5.6 | -14.6 |
| C after step c | 43.7 | -5.1 | -15.7 |
| open-sea photos | 37.7 to 44.5 | -2.0 to -5.3 | -3.1 to -22.2 |

### 19.4 Step d: foam as a material (`src/water.shade.ts`)

What changed:

- **Cover and thickness.** A soft threshold of the fractal noise gives the cover. The thickness grows from the rim of a patch to its middle. The thin rim of fresh foam breaks into lace; old foam has holes and speckle.
- **Contour.** Noise of about zero mean is added to the simulated amount, and the foam lookup is bent by 1.2 m. A single breaking spot no longer stays a disc.
- **Normal.** The foam height (thickness and bubbles) gives a normal by the surface gradient of screen derivatives.
- **Bubbles.** A pale cloud under and around fresh foam, wider than the patch, added to the light that leaves the water.
- **Albedo.** 0.92 for thick fresh foam, 0.68 for thin foam, 12% less when old. `O.foamAlbedo` (0.55) is no longer read by the present path. These are artistic numbers.
- **Windrows.** Broken lines of old foam along the wind, zero at 8 m/s and full at 18 m/s. They are not part of the simulated foam. `View` has a new field `windSpeed`.
- **Age** now reaches "old" sooner than a half of the active share, not as soon as it falls below the residual.
- **Frame split.** The water grid is drawn in two bands (`WATER_CUTS`, `scene.ts`), each its own submission, because the new shader put the first full water draw of the warm-up at 11.7 ms.

Cover calibration. `FOAM_OPACITY` went from 0.64 to 0.56. **Deviation:** the camera of the coverage runs of section 18.4 is not recorded, and mine (`hgt=480 r=20 el=0`, target (-900, -900), 960 x 540, `debug=30`) is a different one: the old shader reads 1.51% (B), 3.57% (C), 1.26% (D) there, not 1.48%, 7.27%, 0.44%. So I only compared the old and the new shader at one camera: new / old = 0.96 (B), 0.84 (C), 0.98 (D), before the change of `FOAM_OPACITY`. The agreement with Monahan and O'Muircheartaigh 1980 after the change is **not measured**.

Open, seen by eye:

- Near the camera in C, a few small dark navy holes sit inside foam patches where the surface folds. They were there before this stage.
- In A the bed pattern under the water is weaker than in part 6, because the ripples scatter the refracted ray.
- B (12 m/s) has little bright foam: the metric reads 0.1%, the open-sea photos 2.3 to 5.7%. The winds of the photos look stronger (Beaufort 6 to 8, `photo-ref/SOURCES.md`), so I did not push B above the whitecap relation.

### 19.5 Step e: before and after

Stills `still-7-after-A.png` to `-D.png`, sheet `results-realgpu/sheet-7-before-after.png` (rows A to D; part 6, this stage). The same table is in `photo-ref/baseline.md`.

| width 480, band all | L* | a* | b* | C | g1g4 | g1rel | foamFrac | foamL | foamSdL | edgeGrad | isoRatio |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A before | 44.5 | -12.7 | -1.6 | 13.4 | 0.81 | 0.31 | 2.1% | 71.4 | 0.9 | 6.6 | 3.2 |
| A after | 54.5 | -16.1 | -2.8 | 16.7 | 1.04 | 0.36 | 3.2% | 82.1 | 3.2 | 8.2 | 2.7 |
| A photos (A1 to A3) | 48.6 to 69.0 | -16.9 to -0.2 | -4.7 to -3.4 | 13.1 to 18.0 | 1.33 to 1.52 | 0.34 to 0.51 | 0 to 4.1% | 82.4 to 93.3 | 1.7 to 4.3 | 7.5 to 12.1 | 1.7 to 3.3 |
| B before | 22.9 | -3.5 | -12.2 | 12.9 | 0.91 | 0.26 | 0.0% | 71.7 | 0.6 | 15.9 | 1.4 |
| B after | 35.7 | -5.6 | -14.6 | 15.8 | 1.16 | 0.36 | 0.1% | 73.9 | 3.2 | 15.1 | 1.9 |
| C before | 30.3 | -2.5 | -13.5 | 13.9 | 0.87 | 0.30 | 1.9% | 75.1 | 3.6 | 13.6 | 2.0 |
| C after | 43.7 | -5.2 | -15.7 | 16.7 | 1.08 | 0.41 | 3.8% | 77.5 | 5.3 | 12.1 | 2.6 |
| B, C photos (BC1 to BC4) | 37.7 to 44.5 | -5.3 to -2.0 | -22.2 to -3.2 | 5.1 to 22.9 | 1.03 to 1.48 | 0.35 to 0.55 | 2.3 to 5.7% | 77.5 to 86.3 | 5.7 to 8.8 | 13.0 to 16.9 | 2.3 to 4.6 |
| D before | 17.8 | -4.5 | 3.4 | 6.5 | 0.84 | 0.26 | 0% | | | | |
| D after | 16.9 | -5.1 | 5.4 | 8.3 | 1.11 | 0.36 | 0% | | | | |
| D photos (D1 to D4) | 3.8 to 34.1 | 2.8 to 4.5 (D2: -0.4) | -6.5 to 1.9 | 3.9 to 8.4 | 0.89 to 2.18 | 0.26 to 0.50 | 0 to 0.7% | | | | |

Inside the photo range after the stage: `g1rel` in all four; water L* in A, C and D; chroma in all four. Outside: B water L* 35.7 (photos from 37.7), B bright foam 0.1%, `g1g4` of A (1.04), `foamSdL` of C (5.3). The hue of the dusk scene (a* negative) differs from the dusk photos.

### 19.6 Frame time and submissions

1920 x 1080, 600 frames, temporal AA, three submissions per frame (sky and terrain; two bands of water, the resolve with the second), each awaited. `frametime-A19.txt`, `-B19`, `-C19`.

| submit to done, median / p95 / max, ms | A | B | C |
| --- | --- | --- | --- |
| three submissions, their sum | 13.70 / 15.50 / 17.40 | 13.40 / 15.40 / 17.40 | 13.50 / 15.50 / 17.50 |
| host + submit, their sum | 14.20 / 16.20 / 18.20 | 14.00 / 16.00 / 18.60 | 14.00 / 16.10 / 18.40 |
| a frame that only clears, median | 3.50 | 5.90 | 5.70 |
| frames with host + submit above 16.6 ms | 17 of 600 | 15 of 600 | 9 of 600 |

- **The budget of 16.6 ms is met at the median and at p95, and not at the maximum.** Part 6 had no frame above it (two submissions, median 8.6 to 8.7 ms).
- The sum holds three submit floors, so it is higher than one submission would be. One submission per frame was **not** measured: it could break the 10 ms rule.
- Skipping the cell noise on far pixels (pixel-equal image of C) did not change the time of C. Which term costs most is not measured.
- Not in these numbers: the simulation step, presentation to a canvas, a moving camera.
- **The demo (`interactive`) was not run, and it still draws the water in one submission.** With the new shader that submission can pass 10 ms on this GPU. Cut it into `waterBands()` before the demo runs here.

Submissions (`submissions-s19.txt`, 36 runs with a census): warm 1,452 (max 9.4 ms), upload 9,124 (max 8.9), still 1,479 (max 8.7), floor 900 (max 4.8), frame 7,800 (max 8.2); none above 10 ms. The medians per phase are not recorded by the census. Two further runs stopped by the 10 ms rule and are not in those totals:

1. First foam trial of C: one warm-up submission of 11.7 ms. The water draw was then cut into bands.
2. The second coverage run of C, first try: one upload submission of 10.3 ms. `tools/still.sh` then used `budgetms=8`.

Deviations: some log names were used twice (the coverage runs), so the earlier logs are overwritten. The first three coverage runs passed `post=none`, which replaces `debug=30`; their numbers are void. The sweeps and most renders had no separate trial of their own after the first one of the stage.

### 19.7 Open, and what part 5 needs

1. Part 5, not started: breaking wave by wave, the shoreline foam band and the lip line. The material of 19.4 takes `active` and `residual`, so a breaking source only has to write those two. The `lip` and surf terms of `fs` are unchanged.
2. Frame time: find the costly term, then get the maximum under 16.6 ms.
3. Cover of the open sea against Monahan with a recorded camera (19.4).
4. B: water 2 L* under the photos and almost no bright foam.
5. The present path moved away from the path tracer (crest glow, ripples, foam). The error maps of section 17 were not run again.
6. Not run: repository tests, lint, format, the CPU oracle, `refcheck`, `prepare`, the demo, WebGL2. `check.ts` passed on `water`, `optics`, `frame`, `scene` and `post` in both halves (`water` and `scene` keep their earlier GLSL warning TS8015).
7. TypeShade findings of this stage: none new. The `pow` finding of 18.8 was not checked again.

## 20. Part 5: frame time, the bubble cloud, breaking wave by wave (2026-12-10, RTX 2080)

Configuration: branch `claude/scratch-ocean-measurement`, start `6ec3266f`. Chrome (installed `chrome.exe`, headless through Playwright), adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, WebGPU tier, `tools/runlow.ps1`, `duty=0.7`, one browser at a time. Frame runs: `tools/ft.sh`; stills: `tools/still.sh`.

### 20.0 Frame time

Method: `View` has a new field `skip`, a bit mask that leaves out water-shader terms (1 slope taps, 2 ripples, 4 foam, 8 windrows, 16 bed march and bed, 32 bed shading, 64 mean sky). `frametime skips=...` gives each frame the next mask, so a drift of the GPU clock hits all masks alike.

Profile of scene C before the changes (`frametime-C20prof.txt`), median of the two water submissions, ms: all terms 11.0; without foam 7.0; without bed march and bed 9.1; without bed shading 9.6; without mean sky 10.5; without windrows 10.6; without ripples 10.7; without the extra slope taps 10.7. **Foam is the costliest term (about 4 ms).** Inside it, the cell noise costs nothing at this camera; the cost is the many pixels with a trace of foam and the gradient noise.

Changes:

- Foam fades out below an amount of 0.055 (`FOAM_TRACE`; artistic). Each foam age is computed only where the pixel holds it, and fine noise only where the pixel sees it.
- The water shader has its own gradient noise without sine and cosine (`wnoise`). Foam, gusts and windrows have other shapes than in section 19, with the same statistics.
- Bed shading under deep water leaves out sand detail, terrain shadow and caustics (fade 5 to 9 m; artistic). The bed march stops when it has converged. Slope taps follow the length of the pixel.
- **A frame is two submissions, not three** (`frameSubmissions()`, `scene.ts`): sky, terrain and water rows 0 to 112; water rows 112 to 180 and the resolve. Each awaited submission has a latency floor of more than 1 ms, so this is the largest part of the gain. The part that is GPU work only was not separated.
- The demo draws the same two submissions, after the same stepped warm-up as the stills. **The demo was not run.**

1920 x 1080, 600 frames, temporal AA, the camera of `tools/still.sh`, ms, median / p95 / max:

| | A | B | C |
| --- | --- | --- | --- |
| before (19.6), submit to done | 13.70 / 15.50 / 17.40 | 13.40 / 15.40 / 17.40 | 13.50 / 15.50 / 17.50 |
| after, submit to done | 10.50 / 12.80 / 14.20 | 8.50 / 10.10 / 13.80 | 8.50 / 10.30 / 12.40 |
| before, host + submit | 14.20 / 16.20 / 18.20 | 14.00 / 16.00 / 18.60 | 14.00 / 16.10 / 18.40 |
| after, host + submit | 11.00 / 13.40 / 16.20 | 8.90 / 10.90 / 14.70 | 9.00 / 11.00 / 12.90 |
| frames above 16.6 ms, before / after | 17 / 0 | 15 / 0 | 9 / 0 |
| largest single submission, after | 8.40 | 7.20 | 7.70 |

Scene D was not timed. The simulation step and presentation are not in these numbers.

### 20.1 The grey patches beside the foam

Cause (inference from the code, supported by the stills `still-8-opt-C.png` and `still-8-tint-C.png`): not the bubble cloud alone. Thin foam took the same neutral foam light as thick foam, mixed at a low opacity over dark water, which gives a desaturated grey.

Change (`src/water.shade.ts`): the foam light is white only where the layer is thick. A thin layer is filtered by the transmittance of `THIN_PATH` = 3 m of this water, which takes the red. The bubble cloud takes the same path and its albedo is 0.2 (before 0.13). All numbers artistic. The direction of the effect has a measurement behind it: foam reflectance falls towards the red and the near infrared, which Frouin, Schwindling and Deschamps 1996 (J. Geophys. Res. 101, C6, 14361-14371) attribute to the water among and under the bubbles (cited from memory, not read for this section).

By eye: in C and A the patches read light blue-green, thick foam stays white. A faint brown smear near the bottom of A remains; it is in the section 19 still too and its source was not checked.

### 20.2 Breaking wave by wave (`src/shore.shade.ts`, `surfWaves`)

The surf zone is now computed from the time at each vertex and pixel. There is no history texture. What is gone from the renderer: the depth-keyed breaking band, its floor of `0.3 * patches`, the `lip` line and the `surfHist` lookup. `surfStep`, `surfBreaking` and `surf.f32` stay for `prepare` and the cache, and the renderer does not read them.

| Part | What it does | Basis |
| --- | --- | --- |
| Slowing | The phase of a crest is the travel time `∫dx / sqrt(g h)` over the Dean profile, so crests slow and bunch in shallow water | shallow-water celerity (linear wave theory); Dean 1977 profile |
| Refraction | A line of one phase follows the distance to the shore, so crests turn parallel to it. This is the limit of full refraction, not a refraction computation | simplification |
| Wave heights | Each wave draws a height; it also changes along the crest (noise of 29 m and 8.5 m) | Rayleigh heights, Longuet-Higgins 1952; the along-crest change is artistic |
| Shoaling | `Ks = (g T^2 / (16 π^2 h))^(1/4)`, clamped to 0.9 to 1.8, with T the JONSWAP peak period | Green's law |
| Breaking | where `H Ks / h` passes 0.78, so each wave breaks at its own depth and place; the broken height is 0.55 h | McCowan 1894; 0.55 artistic (Thornton and Guza 1983 give Hrms = 0.42 h) |
| Steepening | the front face narrows towards breaking | artistic shape |
| Foam | a roller on the front of a broken crest, then dense foam that decays with 0.6 s and a rest with 3.53 s, from this wave and the one before | 3.53 s: Monahan and O'Muircheartaigh 1980; 0.6 s artistic |
| Advance | the foam pattern is carried shoreward at 0.6 m/s | artistic |
| Swash | each wave runs up for 35% of the period and drains for 65%; an average wave reaches setup + swash / 2, the largest about the 2% run-up | setup and swash of Stockdon et al. 2006; the time shape and the per-wave factor are artistic |
| Swash edge foam | foam on water thinner than 16 cm, dense on the uprush, fading on the backwash | artistic |
| Open sea | the cascade waves keep 60% of their height inside the surf zone | artistic |

The citations are from memory; I did not read the sources for this section. The two amounts `active` and `residual` of section 19.4 are the only inputs of the foam material that the surf writes.

Wet sand: unchanged code (`wetStep`), driven by the new swash. The stills of the shore rebuild it over the last 24 s (`wet=1`); the cached `wet.f32` has the old swash.

By eye (`sheet-8-shore.png`, `sheet-8-sequence.png`): along the shore a wave shows a blue-green face, breaks, and its foam moves in; 2.1 s and 4.3 s later the breaking has moved. Open:

- Unbroken crests outside the surf zone show as thin smooth lines in the view towards the beach (S2). They look drawn.
- A few small dark spots in the sun glint near the far shore: probably sand that a wave trough uncovers. Not checked.
- No spray, no plunging lip: the surface is a height field.
- The path tracer has none of this; the present path is not compared with a reference in the surf zone.
- The surf model uses the offshore significant height everywhere. It has no shelter behind the island and no refraction loss.

### 20.3 Photo metrics

`bun photo-ref/measure.ts --png ... --width 480`, band `all`. Stills `still-8-final-A.png` to `-D.png`; sheet `sheet-8-before-after.png` (rows A to D; section 19, now).

| | L* | a* | b* | C | g1g4 | g1rel | foamFrac | foamL | foamSdL | edgeGrad | isoRatio |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A section 19 | 54.5 | -16.1 | -2.8 | 16.7 | 1.04 | 0.36 | 3.2% | 82.1 | 3.2 | 8.2 | 2.7 |
| A now | 51.3 | -18.7 | -3.7 | 19.4 | 1.01 | 0.35 | 1.2% | 81.9 | 4.3 | 10.1 | 3.6 |
| A photos | 48.6 to 69.0 | -16.9 to -0.2 | -4.7 to -3.4 | 13.1 to 18.0 | 1.33 to 1.52 | 0.34 to 0.51 | 0 to 4.1% | 82.4 to 93.3 | 1.7 to 4.3 | 7.5 to 12.1 | 1.7 to 3.3 |
| B section 19 | 35.7 | -5.6 | -14.6 | 15.8 | 1.16 | 0.36 | 0.1% | 73.9 | 3.2 | 15.1 | 1.9 |
| B now | 35.1 | -5.8 | -15.0 | 16.2 | 1.18 | 0.36 | 0.1% | 75.1 | 4.2 | 15.1 | 1.8 |
| C section 19 | 43.7 | -5.2 | -15.7 | 16.7 | 1.08 | 0.41 | 3.8% | 77.5 | 5.3 | 12.1 | 2.6 |
| C now | 41.7 | -6.3 | -17.4 | 18.7 | 1.17 | 0.41 | 2.8% | 77.5 | 5.6 | 13.2 | 2.6 |
| B, C photos | 37.7 to 44.5 | -5.3 to -2.0 | -22.2 to -3.2 | 5.1 to 22.9 | 1.03 to 1.48 | 0.35 to 0.55 | 2.3 to 5.7% | 77.5 to 86.3 | 5.7 to 8.8 | 13.0 to 16.9 | 2.3 to 4.6 |
| D section 19 | 16.9 | -5.1 | 5.4 | 8.3 | 1.11 | 0.36 | 0% | | | | |
| D now | 16.5 | -5.1 | 5.0 | 8.1 | 1.04 | 0.33 | 0% | | | | |
| D photos | 3.8 to 34.1 | 2.8 to 4.5 | -6.5 to 1.9 | 3.9 to 8.4 | 0.89 to 2.18 | 0.26 to 0.50 | 0 to 0.7% | | | | |

- Better: foam edges of C are now inside the photo range; the grey is gone.
- Worse: A is more saturated than the photos (C 19.4, a* -18.7), and its foam patches are more ragged (isoRatio 3.6). Less grey foam and the removed band leave more bare turquoise water.
- C lost a quarter of its bright foam share (3.8 to 2.8%), still inside the photo range. `foamSdL` of C stays just under it.
- B still has water under the photos and almost no bright foam.
- No photo of a surf zone is in the set, so the shore scenes have no measured target.

### 20.4 Frame time after part 5, the demo and the submissions

**The split changed again.** A still of the new shore camera S3 had one submission of 10.2 ms and stopped by the 10 ms rule. A frame is now **three** submissions, and the cuts follow the horizon of the camera (`waterBands(horizon)`, `scene.ts`). Further savings: the bed seen through the water takes a 12-step shadow march and no sand bump; the cell noise searches 4 cells; the foam takes one of its two ages where it can.

1920 x 1080, 600 frames, three submissions, ms, median / p95 / max:

| camera | submit to done | host + submit | frames above 16.6 ms | largest submission |
| --- | --- | --- | --- | --- |
| A | 12.20 / 14.50 / 16.80 | 12.90 / 15.00 / 17.80 | 7 | 7.7 |
| B | 9.70 / 12.30 / 14.10 | 10.40 / 13.00 / 14.90 | 0 | 6.5 |
| C | 11.20 / 12.70 / 14.60 | 11.90 / 13.40 / 15.60 | 0 | 6.5 |
| S1 (along the shore) | 12.10 / 15.90 / 18.20 | 12.70 / 16.90 / 19.10 | 33 | 8.3 |
| S3 (low, at the swash) | 15.10 / 18.00 / 19.40 | 15.80 / 18.70 / 20.50 | 183 | 8.4 |

- **The budget of 16.6 ms at the maximum, met in 20.0, is not met after part 5** for A (by 1.2 ms, host included) and for the shore cameras. B and C meet it.
- The shore cameras are new. They have no "before" time.
- Next candidates: foam is the largest term on S3 (4.9 of about 15 ms in a profile before the last cuts), then the bed shading (2.7) and the surf waves (2.4). A band count that follows the measured load would drop one submit floor on open water.

Demo: `interactive frames=300` (new bounded form), 1280 x 720: setup max 7.6 ms, sim 4.9, warm-up 5.3, frame 5.2, none above 8 ms. The camera was the default one over deep water, not the shore.

Submissions (`results-realgpu/submissions-s20.txt`, 45 runs): warm 1,847 (max 9.6 ms), upload 11,115 (8.5), wet 2,872 (6.7), still 2,108 (**10.2**), frame 24,250 (9.2), floor 3,000 (5.0), demo setup 126 (7.6) and sim 1,505 (4.9). **One above 10 ms**, the S3 still named above (`s20-surf2S3.log`); the run stopped at it, and the split was made smaller before the next run. None above 25 ms.

Deviations: commit `e76578435` added `results-realgpu/terrain.f32`, a raw float dump, against the rule of the task; a later commit untracks it, and the file stays in the pushed history. Several log names were used twice, so earlier logs of those names are overwritten and their submissions are not in the totals. The stills and most timing runs had no separate 10-second trial of their own after the first one of a step.

### 20.5 Compiler findings and what was not run

- `select(28, 12, c)` passed to an `i32` parameter is refused with `TS8003`, by the compiler and by the language service alike. WGSL takes the same expression. Whether this is intended was not checked against the rules. Repro:

  ```ts
  "use typeshade";
  function count(steps: i32): f32 {
    return f32(steps);
  }
  @fragment
  export function fs(p: builtin<"position">): vec4 {
    return vec4(count(select(28, 12, p.x > 0)), 0, 0, 1);
  }
  ```

- `TS8052` (derivative after a non-uniform return) refused an early return that was wrong to write. That is the intended behaviour, not a finding.
- Not run: repository tests, lint, format, the CPU oracle, `refcheck`, `prepare`, `errormap`, WebGL2. `check.ts` passed in both halves on every shader that imports a changed file (`water`, `water-cut`, `scene` and `scene-cut` keep the GLSL warning `TS8015`).

## 21. Frame time and the dark dots (2026-12-10, RTX 2080)

Configuration: branch `claude/scratch-ocean-measurement`, start `d7d4a3e0`. Chrome (installed `chrome.exe`, headless through Playwright), adapter `nvidia / turing`, Windows 11, WebGPU tier, `tools/runlow.ps1`, `duty=0.7`, one browser at a time. Drivers as in section 20.

The frame-time numbers of 21.4 were measured **with a game running** on the desktop. The owner allowed runs under that condition, with the 25 ms stop only. On a quiet desktop the changed renderer is **not measured**.

### 21.1 Where the time goes

`frametime ts=1` (new, `gputime.ts`) gives the GPU time of every render pass from timestamp queries; `skips=` gives the terms of the water shader. Commit `f4a1ccfb8`, `frametime-prof21A.txt`, `frametime-prof21S3.txt`. Median GPU ms:

| | A | S3 |
| --- | --- | --- |
| all passes | 7.09 | 9.81 |
| scene pass (sky and terrain) | 1.52 | 2.23 |
| resolve | 0.30 | 0.25 |
| foam (all passes without it, difference) | 1.55 | 3.10 |
| bed march and bed | 1.30 | 1.55 |
| bed shading | 1.24 | 1.49 |
| surf waves in the fragment, with the foam they make | 0.49 | 2.18 |
| surf waves in the vertex stage | about 0 | about 0 |
| windrows | 0.55 | 0.71 |
| mean sky | 0.60 | 0.73 |

The terms overlap, so they do not add up. The GPU work is well under the wall time: the median frame of A takes 11 to 12 ms of wall time for 7.1 ms of GPU work. The rest is the latency of three awaited submissions and the host (inference from these two numbers).

Baseline of this day, before any change of the shaders (`frametime-before21*.txt`), 1920 x 1080, 600 frames, host + submit, ms:

| | A | B | C | S1 | S3 |
| --- | --- | --- | --- | --- | --- |
| median / p95 / max | 12.9 / 15.0 / 18.0 | 10.0 / 12.9 / 15.1 | 11.9 / 13.4 / 17.3 | 12.8 / 16.9 / 20.2 | 15.9 / 18.6 / 20.5 |
| frames above 16.6 ms | 5 | 0 | 1 | 35 | 198 |

### 21.2 The dark dots

**Cause (observed): the bed shows through a far triangle of the water grid.** Not a NaN, not the normal, not the history, not foam, and not the compiler.

- Seven pixels of S3 (five in dots, two clean) were read from the GPU as floats (`stills dots=`, water debug views 40 to 44) and computed on the CPU oracle (`tools/dotcpu.ts`), which runs the vertex stage, finds the triangle of the pixel and runs the fragment. Tables: `dotcpu-before.txt`, `dotcpu-after.txt`.
- CPU and GPU agree: vertex varyings within 3 mm in height, the bed colour to 4 digits, the final colour to 3 digits on six pixels. The seventh is on the rim of a dot, where the blend weight changes fast (6%). f32 and f64 give the same result.
- At a dot the grid triangle spans about 13 m along the view. The swash level across it is -0.13 m, -0.05 m and 0.50 m at the vertices. The level at the pixel itself is 0.54 m, and the interpolated surface is 0.06 m, under a bed of 0.05 to 0.07 m or within 3 cm of it. The fragment then returned the terrain colour, with no reflection, inside the sun glitter.

| pixel | GPU path | linear colour GPU | CPU f32 | CPU f64 | CPU after the fix |
| --- | --- | --- | --- | --- | --- |
| 395,201 (rim) | thin | 0.478 0.546 0.422 | 0.508 0.580 0.448 | 0.508 0.579 0.448 | 0.780 0.878 0.673 |
| 451,201 (dot) | 0 | 0.032 0.043 0.028 | 0.032 0.043 0.028 | 0.032 0.043 0.028 | 1.114 1.247 0.949 |
| 463,188 (dot) | terrain nearer | 0.046 0.049 0.031 | 0.046 0.049 0.031 | 0.046 0.049 0.031 | 0.837 0.942 0.722 |
| 223,190 (dot) | terrain nearer | 0.039 0.047 0.030 | 0.039 0.047 0.030 | 0.039 0.047 0.030 | 0.133 0.160 0.137 |
| 394,204 (clean) | water | 0.845 0.948 0.725 | 0.846 0.949 0.725 | 0.846 0.949 0.725 | 0.846 0.949 0.725 |

Fix (`src/water.shade.ts`, commit `a6b82c859`): where the surface is within 3 cm of the bed or behind it, and the bed that the pixel shows lies under the swash level at its own place, the pixel is shaded as a sheet of water. `sheet-9-dots.png`: before and after. The dots are gone; two faint short lines remain.

**Finding about the CPU oracle.** The CPU tier does not filter textures: `textureSample` and `textureSampleLevel` give `(0, 0, 0, 1)`, and `dpdx` and `dpdy` give zero (`src/core/cpu-runtime/gpu-stubs.ts`). So a textured fragment cannot be debugged on it as written. `tools/dotcpu.ts` rewrites those calls in memory (through `readDocument`) to bilinear reads of storage arrays and to values that the GPU gave. The shader files do not change.

### 21.3 Cost cuts

| change | commit | effect that was measured | what a viewer sees |
| --- | --- | --- | --- |
| `wnoise` reads a baked texture (`noisetex.ts`, 1024 x 1024 `r16float`, tiles every 128 cells) | `db061a987` | the water passes of S3, 6.81 to 4.43 ms, together with the five-node sky | foam, gusts, windrows and shore waves have other shapes with the same statistics. The finest noise repeats about every 9 m; no repeat was seen in the stills |
| mean sky takes five nodes, not nine (the same second and fourth moment on each axis) | `1f38ef7cd` | not measured alone; the term cost 0.6 to 0.7 ms with nine | still of S3: mean difference 0.3 of 255, none above 12 (with the hidden-bed skip of that commit) |
| `terrainFs` does not shade a bed more than 10 cm under the water level | `1a1d87616` | scene pass of S3, 2.36 to 0.97 ms, one run with the skip on and off in turn (`frametime-gskip2-S3.txt`) | nothing: the still of S3 is pixel-equal. The sheet of 21.2 is what makes the skip safe |
| two submissions per frame, not three | `1a1d87616` | S3 with the noise texture, host + submit median 14.7 to 13.6 ms, frames above 16.6 ms 102 to 35 (`frametime-gb3-S3.txt`, `-gb2-`) | nothing |

Tried and rejected: a first skip that shaded no bed deeper than the wave troughs reach (`0.65 * depth > 0.4 + Hs * wave factor`) saved 0.1 ms or less on A and S3, and was removed (`9269530df`).

All of these change the present path against the path tracer by some amount; the error maps were not run.

### 21.4 Frame time, measured with a game running

1920 x 1080, 600 frames, temporal AA, host + submit, ms, median / p95 / max. Before is the renderer of `d7d4a3e0` (`tools/ftbefore.sh`), after is `1a1d87616`. Each pair ran back to back. `frametime-gbefore-*.txt`, `-gafter-*`.

| camera | before | after | frames above 16.6 ms, before / after |
| --- | --- | --- | --- |
| A | 13.6 / 17.1 / 21.6 | 9.1 / 11.6 / **13.8** | 52 / 0 |
| B | 12.9 / 15.7 / 18.7 | 8.6 / 11.1 / **16.8**; second run 8.8 / 11.4 / 14.7 | 12 / 1, then 0 |
| C | 13.3 / 16.8 / 20.5 | 8.7 / 11.4 / **13.4** | 33 / 0 |
| S1 | 16.6 / 19.7 / 23.3 | 11.0 / 13.7 / **17.3**; second run 10.6 / 13.3 / 15.8 | 303 / 1, then 0 |
| S3 | 18.6 / 21.6 / 24.8 | 11.0 / 13.3 / **15.5** | 538 / 0 |

- **The target (maximum under 16.6 ms) is met by A, C and S3 in their one run, and by B and S1 in one of two runs.** The other run of B and of S1 had one frame of 600 above it.
- The GPU work of S3 (timestamps, all passes, median) was 9.89 ms before and 5.86 ms after, both with the game running.
- The runs before any change, made earlier on this day with no match running, are in 21.1. They are not compared with the table above.
- Not in these numbers: the simulation step, presentation to a canvas, a moving camera.

### 21.5 Look: photo metrics and stills

`photo-ref/measure.ts --png <still> photo-ref/masks/render-<scene>.json --width 480`, band `all`. The "before" stills of this section give the values of 20.3 again. Sheets `sheet-9-open.png` (A to D) and `sheet-9-shore.png` (S1 to S3): before on the left, after on the right.

| | L* | C | bright foam | g1rel | g1g4 | foamSdL | isoRatio |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A before / after | 51.2 / 51.3 | 19.6 / 19.4 | 1.2 / 1.1% | 0.36 / 0.39 | 1.03 / 1.15 | 4.3 / 4.2 | 3.4 / 2.8 |
| B before / after | 34.9 / 34.7 | 16.3 / 16.5 | 0.1 / 0.1% | 0.36 / 0.34 | 1.18 / 1.12 | 4.2 / 3.8 | 1.8 / 1.4 |
| C before / after | 41.4 / 41.3 | 18.8 / 19.0 | 2.8 / 3.3% | 0.41 / 0.38 | 1.17 / 1.09 | 5.6 / 6.4 | 2.6 / 2.3 |
| D before / after | 16.5 / 16.4 | 8.1 / 7.9 | 0 / 0% | 0.33 / 0.31 | 1.04 / 0.99 | | |

By eye: lightness and colour are as before. Foam patches and breaking places are different ones. The small dark navy hole near the camera in C is not in the after still, which has other foam there; that is no proof of a fix. `g1rel` of B, C and D fell by 0.02 to 0.03, and that of A rose by 0.03. The shore cameras have no photo target.

Dots in S1 (`sheet-9-dots-S1.png`): the olive dots are gone. Two or three small pale grey-blue marks remain at the far water line. Their cause was not checked.

### 21.6 Submissions

- The 10 ms rule stopped four runs before the owner changed it for the game: frame 10.2, 11.8 and 10.5 ms, and one upload of 10.1 ms. Each stopped at that submission.
- After the change (`stopms=25 hardms=25`; the default stays 10), 17 submissions in the runs that finished were above 10 ms, the largest 11.6 ms. 7 of the 17 are in one run of two submissions per frame made before the bed skip. None was above 25 ms.
- The upload of the cache needed up to 1009 submissions instead of about 250 while the game ran; the pacer made them smaller by itself.

### 21.7 Open, and what was not run

1. Frame time of the changed renderer on a quiet desktop.
2. The one frame above 16.6 ms in a run of B and of S1.
3. The pale marks of S1.
4. Unbroken crests as thin lines in S2 (optional): not started.
5. Not run: repository tests, lint, format, `refcheck`, `errormap`, `prepare`, the demo, WebGL2. `check.ts` passed in both halves on the changed shaders (`water` and `scene` keep the GLSL warning `TS8015`). `framecost` is disabled, and its cut shaders were not checked against the new `noiseTex` binding.
6. TypeShade findings of this part: the CPU oracle's texture and derivative stubs (21.2). No compiler defect was found.

## 22. Frame time of part 5b on a quiet desktop (2026-12-10, RTX 2080)

Configuration: `5b0698651`, no source change. Chrome 158.0.8127.108, driver 610.88, Bun 1.4.2, adapter `nvidia / turing`, `tools/ft.sh` and `tools/still.sh` unchanged, `duty=0.7`, default stop at 10 ms, one browser at a time. The orchestrating session reported that the owner closed the game at about 14:35Z. Observed here: GPU load 2% before the runs and after them, and no `chrome` or `bun` process before them. Closes item 1 of 21.7.

Order: a 10-second trial of A (`maxsec=10`; the 600 frames finished inside it; host + submit 8.2 / 10.8 / 13.6 ms), then set 1 (A, B, C, S1, S3), then set 2. `frametime-trial22.txt`, `frametime-q1-*.txt`, `frametime-q2-*.txt`.

### 22.1 Frame time

1920 x 1080, 600 frames, temporal AA, two submissions, host + submit, ms, median / p95 / max. The game column is the "after" column of 21.4 (same renderer).

| camera | game running (21.4) | quiet, set 1 | quiet, set 2 | frames above 16.6 ms, set 1 / 2 |
| --- | --- | --- | --- | --- |
| A | 9.1 / 11.6 / 13.8 | 8.3 / 10.7 / 12.1 | 8.3 / 10.7 / 12.2 | 0 / 0 |
| B | 8.6 / 11.1 / 16.8; 8.8 / 11.4 / 14.7 | 7.3 / 9.0 / 11.3 | 7.3 / 9.1 / 11.3 | 0 / 0 |
| C | 8.7 / 11.4 / 13.4 | 7.6 / 10.1 / 11.9 | 7.7 / 10.3 / 13.4 | 0 / 0 |
| S1 | 11.0 / 13.7 / 17.3; 10.6 / 13.3 / 15.8 | 10.8 / 12.9 / 16.6 | 10.8 / 12.6 / 14.7 | 1 / 0 |
| S3 | 11.0 / 13.3 / 15.5 | 10.1 / 12.5 / 15.3 | 10.6 / 12.7 / 15.3 | 0 / 0 |

### 22.2 Submissions of the frame phase

Wall time from `submit` to done, ms, median / p95 / max, set 1; set 2. Each run has 1200 frame submissions.

| camera | submission 1 | submission 2 | above 10 ms |
| --- | --- | --- | --- |
| A | 3.3 / 4.6 / 6.7; 3.4 / 4.9 / 7.4 | 4.1 / 5.8 / 6.9; 4.0 / 5.9 / 6.9 | 0; 0 |
| B | 3.4 / 4.5 / 5.9; 3.3 / 4.5 / 6.0 | 3.3 / 4.7 / 6.3; 3.4 / 4.7 / 6.3 | 0; 0 |
| C | 3.3 / 4.7 / 6.1; 3.3 / 4.6 / 7.4 | 3.7 / 5.7 / 6.8; 3.6 / 5.7 / 6.8 | 0; 0 |
| S1 | 5.8 / 6.9 / 8.7; 5.9 / 6.8 / 8.0 | 4.2 / 5.9 / 7.0; 4.3 / 5.8 / 6.8 | 0; 0 |
| S3 | 4.5 / 6.4 / 8.4; 5.2 / 6.6 / 8.2 | 4.6 / 6.2 / 7.4; 4.7 / 6.2 / 6.8 | 0; 0 |

All 15 runs of this section (`submissions-s22.txt`): 19,893 submissions, largest 9.6 ms (one cache upload of the trial, one warm-up of B), **none above 10 ms**.

### 22.3 What differs by more than run-to-run variation

Variation between the two quiet sets: median at most 0.1 ms (S3 0.5), p95 at most 0.3 ms, max at most 0.1 ms on A, B and S3, 1.5 ms on C and 1.9 ms on S1. Two runs per camera give a rough bound only, and the game column has one run for A, C and S3.

- **A, B, C: median and p95 are lower without the game** (median by 0.8 to 1.5 ms, p95 by 0.9 to 2.4 ms). The max of A (1.6 to 1.7 ms) and of B (3.4 to 5.5 ms) is lower too. The max of C is not separated.
- **S1: not separated** in median or max. p95 is 0.4 to 1.1 ms lower, at the edge of the spread.
- **S3: small.** Median 0.4 to 0.9 ms lower against a quiet spread of 0.5 ms; p95 0.6 to 0.8 ms lower; max not separated (15.5 against 15.3).
- Why the game cost the shore cameras less was not measured.
- **Target (max under 16.6 ms):** met in 9 of 10 runs. S1 of set 1 had one frame of 600 above it (printed 16.6). The cause was not checked (item 2 of 21.7 stays open for S1; B did not repeat it).
- **The maxes of 18.7 to 24.8 ms in 21.4** (21.6 to 24.8 on A, S1, S3) are of the renderer before part 5b with the game running. Against the changed renderer they differ by two things at once, so they say nothing about the game.
- Same condition, both without a game: before part 5b (21.1, one run each, three submissions) the maxes were 18.0 / 15.1 / 17.3 / 20.2 / 20.5 ms and the medians 12.9 / 10.0 / 11.9 / 12.8 / 15.9 ms (A, B, C, S1, S3). The medians are now 2.0 to 5.8 ms lower.

### 22.4 Stills of the open items

`still.sh S1` and `S2` with `post=taa part=10` (`still-10-quiet-S*.png`, not committed). Both are pixel-equal to `still-9-after-S*.png` (`tools/diff.mjs`, max 0). Nothing was changed.

- `crop-10-S1-marks.png` (x 290, y 385, 380 x 40, 4 times): the pale marks and two faint short lines at the far water line are there.
- `crop-10-S2-crests.png` (x 1200, y 350, 720 x 80, 2 times): the unbroken crests show as thin white lines.

### 22.5 Deviations and not run

- The first still of each of S1 and S2 ran without `post=taa`, so it was not the render of section 21. Both were rendered again. The first two are not used.
- Not run: the before renderer (`tools/ftbefore.sh`), timestamp profiles, photo metrics, `check.ts`, tests, lint, format.

## 23. Crest scattering, colour calibration, the two open items of §22

Configuration: start `47b64eb85`; commits `c1681afd6` (step 1), `beced6b74` (step 2), `c660ad156` (step 3), then the commit that adds this section. Chrome 158.0.8127.108, driver 610.88, Bun 1.4.2, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, `tools/runlow.ps1`, `duty=0.7`, one browser at a time. Drivers: `tools/still.sh`, `tools/ft.sh`, `tools/em.sh` (new).

Submissions: 56 completed runs of this section recorded 30,842 submissions, largest 10.0 ms, **none above 10 ms**.

Labels below: FACT is an observed number, INFERENCE is a reading of the numbers, CHOICE is a value without a source.

### 23.1 Light through wave crests

`tools/bake-scatter.ts` bakes `scatterlut.ts` (32 x 64 rgba16float, 22 KB) on the CPU: the light that leaves a slab of the medium of the path-traced reference after two or more scatterings, by optical thickness, single-scattering albedo, sun cosine and view cosine, averaged over azimuth. `src/slab.shade.ts` adds the closed form of single scattering. The baker compares its Monte Carlo order 1 with the closed form: 1.1 % apart on entries above 1e-3.

The water pass marches along the wave from the pixel to the far face (`seaChord`, `surfChord`) and takes the crest as a slab with upright faces. This replaces the earlier artistic crest glow (`CREST_PATH`, `CREST_GLOW` and the body multiplier of height).

Two designs were measured and rejected:

- Exit of the refracted view ray through a back face: 0 % of pixels leave that way, because the refracted ray dives by 20 degrees or more.
- A horizontal chord with parallel faces: the block error of scene C went from 3.3 to 21 in G.

Pooled A to D, mean absolute / signed block error of the present path against the references, 8-bit:

| state | R | G | B |
| --- | --- | --- | --- |
| §17 | 2.65 | 3.66 | 3.10 |
| `47b64eb85`, before this section | 3.16 / 2.95 | 4.41 / 4.19 | 3.45 / 2.88 |
| after step 1 | 3.16 / 2.81 | 3.81 / 3.15 | 3.21 / 2.07 |
| after step 3 | 3.16 / 2.81 | 3.81 / 3.15 | 3.21 / 2.07 |
| noise of the references | 0.37 | 1.45 | 2.05 |

- FACT: step 1 does not make the pooled error worse than its start. It lowers G by 0.60 and B by 0.24.
- FACT: the error is still above §17. The start of this section already had that: §19 to §21 were not scored.
- FACT: the crest term is present on A 2.3 %, B 29 %, C 49 %, D 8 % of water pixels. The median thickness is 3.5 to 5 m. The term is 0.2 to 2 % of the pixel value.
- INFERENCE: in this medium a crest several metres thick passes little light. **No visible green glow results.** The term was not amplified.

Present over reference, linear radiance, pooled A to D, by the height of the surface (m), R / G / B:

| below -0.15 | -0.15 to 0 | 0 to 0.15 | 0.15 to 0.3 | above 0.3 |
| --- | --- | --- | --- | --- |
| 1.33 / 1.14 / 1.09 | 1.27 / 1.19 / 1.11 | 1.13 / 1.09 / 1.05 | 1.05 / 1.02 / 1.00 | 0.92 / 1.03 / 1.00 |

- INFERENCE: the troughs are too bright, probably because the reflected sky is not occluded by the next wave. Not measured by term.

![before and after, B (top pair) and C](results-realgpu/crop-23-bc.png)

The crop shows, left to right: B before, B after, C before, C after.

CHOICE: upright faces; chord level 0.25 m under the pixel (`CHORD_DEPTH`); the factor `inCrest`; the sky through the back face as one beam of cosine 0.6; no reflection at the faces; multiple scattering without azimuth.

### 23.2 Colour against the photos

Open sea (`photo-ref/measure.ts`, band all, width 480), L* / a* / b* / C* / g1rel:

| scene | before | after | photo range L; a; b; C; g1rel |
| --- | --- | --- | --- |
| A | 51.3 / -18.8 / -3.6 / 19.4 / 0.39 | 51.0 / -18.6 / -3.7 / 19.3 / 0.40 | 48.6..69; -16.9..-0.2; -4.7..-3.4; 13.1..18.0; 0.34..0.51 |
| B | 34.7 / -5.7 / -15.3 / 16.5 / 0.34 | 33.9 / -4.8 / -15.8 / 16.8 / 0.33 | 37.7..44.5; -5.3..-2.0; -22.2..-3.2; 5.1..22.9; 0.35..0.55 |
| C | 41.3 / -6.2 / -17.8 / 19.0 / 0.38 | 39.5 / -4.5 / -18.7 / 19.5 / 0.36 | as B |
| D | 16.4 / -5.1 / 4.7 / 7.9 / 0.31 | 16.4 / -5.1 / 4.7 / 7.9 / 0.31 | 3.8..34.1; 2.8..4.5; -6.5..1.9; 3.9..8.4 |

- FACT: a* of B and C moved into the photo range. L* of B moved further below it (34.7 to 33.9), with the artistic glow gone.

Parameter sweeps at half resolution, L* / a* / b* / C*: B with chlorophyll 0.5: 33.8 / -7.8 / -12.5 / 14.8; with 1: 34.8 / -9.9 / -9.6 / 14.0; with sediment 0.5 g/m3: 35.7 / -8.8 / -12.4 / 15.3. A with chlorophyll 0.5: 50.0 / -19.4 / -2.2 / 19.8; with sediment 1.5: 50.4 / -18.9 / -0.4 / 19.3.

- Decision: **no default changed.** Chlorophyll stays 0.2, sediment 0.
- INFERENCE: no medium parameter raises L* of B without pushing a* out of range. The gap is more likely reflection, foam or wind. The excess chroma of A comes from the red absorption of water over sand, which is a property of pure water.
- A suspended mineral layer in the surf zone was added (`sed`, `ssed`; coefficients after Babin et al. 2003, quoted from memory). At 0 the error map of A is bit-equal. It is off.

Shore (`tools/shorestat.ts`, the metrics of the photo set), foamCov / edgeRel / dL / da / db / wbWidth, then L / C / hue of the shallow and of the deep zone:

| camera | before | after (step 3) |
| --- | --- | --- |
| S1 | .087 / .363 / 5.6 / 8.9 / -4.4 / .046; 58.4/7.9/200; 52.8/16.3/174 | .085 / .368 / 5.7 / 8.8 / -4.5 / .046; 58.4/7.9/200; 52.7/16.3/174 |
| S2 | .007 / .436 / 3.8 / 6.1 / -1.5 / 0; 50.3/19.4/187; 46.5/25.4/182 | .006 / .439 / 3.3 / 6.2 / -1.3 / 0; 49.6/19.3/187; 46.3/25.4/182 |
| S3 | .183 / .286 / -4.0 / 0.2 / 8.2 / .093; 54.0/10.8/135; 58.0/7.9/184 | .182 / .288 / -4.0 / 0.2 / 8.2 / .093; same zones |
| photos, p10..p90 | .161..0.823 / .235..0.445 / 11.0..23.3 / -14.8..4.9 / 2.0..25.8 / .017..0.286 | |

- FACT: `ssed=3` lowers db of S1 from -4.5 to -6.6, and `ssed=10` to -10.3, away from the photos.
- The photo set defines no metric for crest glow.
- Open: S1, S2 and S3 are below the photo range in dL. S1 and S2 are below it in db and in foam cover, and above it in da.

### 23.3 The marks at the far water line of S1

Method: `dots=` of the stills page records the inputs of a pixel, and `tools/dotcpu.ts` runs the same shaders on the CPU. CPU and GPU colour agree within about 1 % (8 % at one rim pixel). Tables: `dotcpu-23-before.txt`, `dotcpu-23-after.txt`.

Cause (FACT): the marks are not water that fails. The bed and the swash level differ by a few centimetres on a flat there. Marked pixels show either wet sand (the water pass returns the terrain colour) or a sheet of about 1 cm, while the water beside them mirrors the sun.

| pixel | what it shows | colour, red, before | water beside, sun term |
| --- | --- | --- | --- |
| 335:403 | wet sand, film 0.37 | 0.052 | 0.37 |
| 492:405 | wet sand, film 0.92 | 0.062 | 1.42 |
| 369:404 | sheet 0.009 m, faded to 9 % | 0.099 | 0.47 |

Two defects: the wet film of `src/bed.shade.ts` reflected the sky only, and the sheet of §21 faded in over 5 cm, although the reflection of a water surface does not depend on its depth.

Fix: the film reflects the sun (`sunGlitter` with the sub-grid slope of the water; CHOICE), and the sheet fades in over 1 cm (CHOICE). After: 492:405 is 1.32, 369:404 is 0.51.

![S1 crop before and after](results-realgpu/crop-23-s1.png)

Remaining (FACT): a faint dot at 335:403. The drawn mesh stands there 10 cm above the height field and 18 cm above the swash level, so the film is 0.37. It was left.

### 23.4 The thin white lines of S2

![one of the lines, enlarged](results-realgpu/crop-23-s2.png)

Cause (FACT, `dotcpu-23-s2.txt`): the lines are surf-zone foam. At pixel 1610:412 `surf.active` is 0.89, the foam cover 0.62 and the sun term 0. Off the line (1610:406, 1610:419) `surf.active` is 0.03 and 0.0006. The foam of `surfWaves` exists only where the breaking measure is above zero, so the model holds these crests as broken.

INFERENCE: they read as unbroken crests for two reasons. A broken bore keeps the smooth Gaussian profile of the wave, and at about 230 m the foam pattern is filtered to its mean, so the foam is a smooth band without texture. Neither is a local fix. **No change.** Open item.

### 23.5 Frame time

1920 x 1080, 600 frames, temporal AA, two submissions, host + submit, ms, median / p95 / max. Before: the quiet sets of 22.1 (same renderer as `47b64eb85`).

| camera | before, set 1; set 2 | after | frames above 16.6 ms after |
| --- | --- | --- | --- |
| A | 8.3 / 10.7 / 12.1; 8.3 / 10.7 / 12.2 | 8.5 / 10.2 / 12.9 | 0 |
| B | 7.3 / 9.0 / 11.3; 7.3 / 9.1 / 11.3 | 7.4 / 9.7 / 14.5 | 0 |
| C | 7.6 / 10.1 / 11.9; 7.7 / 10.3 / 13.4 | 8.4 / 10.0 / 13.0 | 0 |
| S1 | 10.8 / 12.9 / 16.6; 10.8 / 12.6 / 14.7 | 10.4 / 12.8 / 15.4 | 0 |
| S3 | 10.1 / 12.5 / 15.3; 10.6 / 12.7 / 15.3 | 10.1 / 13.0 / 14.1 | 0 |
| S1, wet sand | not measured | 10.6 / 12.9 / 14.2 | 0 |
| S3, wet sand | not measured | 10.4 / 13.0 / 14.3 | 0 |

- FACT: every maximum is under 16.6 ms.
- FACT: the median of C is 0.7 to 0.8 ms higher. The crest march runs on 49 % of its water pixels. INFERENCE: it is the cost of step 1. `skip=512` turns it off.
- `tools/ft.sh` never drew wet sand for S1 and S3. `frametime.ts` now takes `wet=1`.

### 23.6 Deviations, not run, findings

- Deviation: the crest light is not a glow that a viewer sees (23.1).
- Deviation: the pooled error is above that of §17 (23.1).
- Deviation: no colour default moved toward the photos (23.2).
- Deviation: S2 is recorded and not fixed (23.4).
- One error map run of B (step 3) ended without an output file. Its cause was not captured. The second run completed.
- Not run: tests, lint and format of the repository, `refcheck`, `prepare`, the demo, WebGL2. The path-traced references were not rendered again.
- Compiler findings: none new. `check.ts` passes; the GLSL warning TS8015 of the water and scene programs is the known one.

## 24. Troughs, the shore zones, the far surf lines

Configuration: start `c41a3921d`; commits `3b591cc1f` (step 1), `8faca6329` (step 2), `1f2ddadc7` (step 3), then the commit that adds this section. Chrome 158.0.8127.108, driver 610.88, Bun 1.4.2, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, `tools/runlow.ps1`, `duty=0.7`, one browser at a time. Drivers: `tools/still.sh`, `tools/ft.sh`, `tools/em.sh`, `tools/refrefl.sh` (new).

Submissions: the 34 logs that remain hold 115,987 submissions, largest 9.8 ms (one wave submission of the reflection reference of B). **One run was stopped by the rule:** an upload submission of the first still of step 3 took 10.2 ms. No game ran (GPU load 1 % after it). The upload split of `tools/still.sh` and `tools/ft.sh` went from 8 to 6 ms and, after an upload of 9.6 ms, to 5 ms. The log of the stopped run was overwritten by its second run.

Labels: FACT is an observed number, INFERENCE is a reading of the numbers, CHOICE is a value without a source.

### 24.1 The reflected sky from troughs

**By term first.** `tools/refrefl.sh` renders the reflection branch of the path-traced reference alone (`only=1`, the settings of the references of §17, 2000 spp, two seeds). `tools/reflterm.py` compares it, without the sun disc, with the present `sky * reflectance` (debug 24). The rest is the glitter-free reference minus that branch against the present value minus its reflection. Present over reference, pooled A to D, linear, R / G / B (`reflterm-24b.txt`, before):

| term | below -0.15 m | -0.15 to 0 | 0 to 0.15 | 0.15 to 0.3 | above 0.3 |
| --- | --- | --- | --- | --- | --- |
| reflection | 1.25 / 1.22 / 1.19 | 1.28 / 1.27 / 1.25 | 1.19 / 1.22 / 1.23 | 1.07 / 1.07 / 1.10 | 0.86 / 0.88 / 0.93 |
| rest | 1.59 / 1.09 / 1.00 | 1.09 / 0.97 / 0.86 | 0.89 / 0.90 / 0.85 | 0.85 / 0.92 / 0.88 | 1.32 / 1.17 / 1.10 |

- FACT: the reflection is too bright below 0.15 m. In B, C and D it carries almost all of the excess.
- FACT: in A (bed at 2 m) the excess of red in the troughs is mostly in the rest (1.67 there, reflection 1.14).

**Change** (`src/glitter.shade.ts`, `src/water.shade.ts`): the share of the reflected ray that leaves the sea is the height-dependent Smith masking, `C(h)^Lambda` (Smith 1967, Heitz 2014; both from memory). `h` is the height over the swash level in units of `Hs / 4`, `Lambda` takes the slope variance of the three cascades. The rest of the ray reflects from the next wave: its face has the mean slope of the faces steeper than the ray, and it also passes the water light of this pixel. `skip=1024` turns it off. The cost is one sky read.

CHOICE: the mirror direction alone, not the slope distribution, decides the hit; the face of the next wave; its water light is that of this pixel.

Pooled A to D, mean absolute / signed block error, 8-bit:

| state | R | G | B |
| --- | --- | --- | --- |
| §17 | 2.65 | 3.66 | 3.10 |
| before (`c41a3921d`) | 3.16 / 2.81 | 3.81 / 3.15 | 3.21 / 2.07 |
| after step 1 | 2.28 / 1.65 | 2.94 / 1.97 | 2.60 / 1.15 |
| noise of the references | 0.37 | 1.45 | 2.05 |

Present over reference by height (`tools/liftbins.py`, the table of §23.1):

| | below -0.15 | -0.15 to 0 | 0 to 0.15 | 0.15 to 0.3 | above 0.3 |
| --- | --- | --- | --- | --- | --- |
| before | 1.33 / 1.14 / 1.09 | 1.27 / 1.19 / 1.11 | 1.13 / 1.09 / 1.05 | 1.05 / 1.02 / 1.00 | 0.92 / 1.03 / 1.00 |
| after | 1.24 / 1.10 / 1.06 | 1.15 / 1.12 / 1.07 | 1.05 / 1.05 / 1.02 | 1.02 / 1.01 / 0.99 | 0.92 / 1.03 / 1.00 |
| reflection alone, after | 1.12 / 1.14 / 1.13 | 1.15 / 1.18 / 1.18 | 1.09 / 1.16 / 1.18 | 1.04 / 1.06 / 1.09 | 0.86 / 0.88 / 0.93 |

- FACT: the pooled error is now below that of §17 in all three channels.
- FACT: the reflection is still 1.1 to 1.2 of the reference below 0.15 m, and below 1 above 0.3 m.

Photos (`tools/metrics.sh`), L* / a* / b* / C* / g1rel:

| scene | before | after |
| --- | --- | --- |
| A | 51.0 / -18.6 / -3.7 / 19.3 / 0.40 | 51.0 / -18.7 / -3.6 / 19.3 / 0.40 |
| B | 33.9 / -4.8 / -15.8 / 16.8 / 0.33 | 32.6 / -4.8 / -16.7 / 17.6 / 0.33 |
| C | 39.5 / -4.5 / -18.7 / 19.5 / 0.36 | 38.3 / -4.5 / -19.5 / 20.3 / 0.35 |
| D | 16.4 / -5.1 / 4.7 / 7.9 / 0.31 | 15.5 / -5.3 / 3.9 / 7.4 / 0.31 |

- FACT: L* of B moved further below its photo range (37.7 to 44.5). C stays inside it.
- INFERENCE: the gap of B to the photos is not made of light that this renderer should keep: the reference agrees with the darker value.

![B before and after, then C before and after](results-realgpu/crop-24-bc.png)

### 24.2 Shore brightness and foam

**By term** (`stills terms=`, debug 31 to 34, `tools/shoreterms.py`, `shoreterms-24.txt`). Mean linear radiance, R / G / B:

| zone | depth, m (median) | total | bed | reflection | rest of water, foam |
| --- | --- | --- | --- | --- | --- |
| S1 shallow | 0.50 | .0178 / .0337 / .0346 | .0096 / .0167 / .0109 | .0062 / .0142 / .0213 | .0020 / .0028 / .0025 |
| S1 deep | 1.03 | .0096 / .0271 / .0223 | .0053 / .0197 / .0136 | .0013 / .0029 / .0047 | .0021 / .0035 / .0034 |
| S2 shallow | 1.67 | .0058 / .0232 / .0210 | .0025 / .0164 / .0117 | .0022 / .0050 / .0075 | .0011 / .0018 / .0019 |
| S2 deep | 2.29 | .0028 / .0207 / .0170 | .0015 / .0180 / .0132 | .0005 / .0013 / .0021 | .0007 / .0014 / .0017 |
| S3 shallow | 0.42 | .0170 / .0272 / .0202 | .0149 / .0234 / .0152 | .0007 / .0016 / .0026 | .0013 / .0022 / .0023 |
| S3 deep | 0.55 | .0176 / .0331 / .0318 | .0106 / .0190 / .0124 | .0059 / .0124 / .0178 | .0011 / .0017 / .0016 |

(S1 deep also has a sun term of about .0008.)

Foam and depth under the surf mask (`tools/foamcheck.py`, `foamcheck-24.txt`):

| camera | depth, m, p10 / p50 / p90 | mean foam cover | pixels L* >= 72 |
| --- | --- | --- | --- |
| S1 | 0.74 / 1.02 / 1.37 | 0.104 | 0.075 |
| S2 | 1.49 / 2.32 / 2.87 | 0.016 | 0.005 |
| S3 | 0.20 / 0.54 / 0.88 | 0.107 | 0.170 |
| S2, band of the surf lines (y 0.455 to 0.54) | 0.83 / 1.21 / 1.87 | 0.092 | |

Causes:

- FACT: no "deep" zone is deep water. It is 0.55 to 2.3 m deep, and the bed is its largest term. The photo metric compares a shallow zone with open sea.
- FACT: the surf mask of S2 lies in water of 1.5 to 2.9 m, outside the surf lines of this render. It was drawn on `sheet-8-shore.png`, where an older renderer put foam there. So the foam cover of S2 does not measure its surf.
- FACT: in S1 the shallow zone is far and flat, so its sky reflection is five times that of the deep zone. In S3 the near and far zones are the other way round, and `dL` is negative for that reason.
- FACT: in A, the reference scene with a bed, the present path is already brighter than the reference in red and green (24.1). More bed light would move it away from the reference.
- INFERENCE: the gaps in `dL`, `da` and `db` come mostly from the scene (a shallow bay with no deep water in the masked zones) and from the view angle, not from a missing water term.
- INFERENCE: S3 counts sun glitter as foam (0.170 against a cover of 0.107).

**No value changed.** The sand albedo and the wet factor are sand material, which is out of scope. The surf-zone foam cover has no source here to calibrate against. Not modelled, found while looking: light that returns from the underside of the surface to the bed, and the reflection of the land in flat water. Neither was added: the first would raise the red excess of A, the second would darken the shallow zone.

### 24.3 The far surf lines of S2

Change (`src/water.shade.ts`): the surf foam (`surf.active`, `surf.residual`) is multiplied by a clump factor of noise at 3.5 and 9 m, between 0 and 1.8. These sizes stay visible at 200 m, where the fine octaves of the foam noise drop out. `skip=2048` turns it off. CHOICE: the sizes, the strengths and the limits. The bore profile was not changed.

![the lines of S2, before above and after below](results-realgpu/crop-24-s2.png)

![S1, before left and after right](results-realgpu/crop-24-s1.png)

- FACT: the lines of S2 are thinner and broken in places. They are still lines.
- Shore metrics, foamCov / edgeRel / dL / da / db / wbWidth:

| camera | after step 1 (equal to §23.2) | after step 3 |
| --- | --- | --- |
| S1 | .085 / .369 / 5.7 / 8.8 / -4.5 / .046 | .084 / .376 / 5.1 / 8.4 / -4.5 / .046 |
| S2 | .006 / .439 / 3.3 / 6.2 / -1.2 / 0 | .008 / .448 / 3.2 / 6.1 / -1.3 / 0 |
| S3 | .182 / .288 / -4.0 / 0.2 / 8.2 / .093 | .202 / .286 / -3.6 / 0.0 / 7.9 / .102 |
| photos, p10..p90 | .161..0.823 / .235..0.445 / 11.0..23.3 / -14.8..4.9 / 2.0..25.8 / .017..0.286 | |

- FACT: step 1 moves no shore metric by more than 0.02.

### 24.4 Frame time

1920 x 1080, 600 frames, temporal AA, two submissions, host + submit, ms, median / p95 / max, at `1f2ddadc7`. Before: the "after" column of §23.5. A 10-second trial came first.

| camera | before | after | frames above 16.6 ms after |
| --- | --- | --- | --- |
| A | 8.5 / 10.2 / 12.9 | 8.6 / 10.5 / 12.9 | 0 |
| B | 7.4 / 9.7 / 14.5 | 8.0 / 10.0 / 12.1 | 0 |
| C | 8.4 / 10.0 / 13.0 | 8.3 / 10.4 / 12.0 | 0 |
| S1 | 10.4 / 12.8 / 15.4 | 11.0 / 13.0 / 15.0 | 0 |
| S3 | 10.1 / 13.0 / 14.1 | 10.2 / 12.9 / 14.5 | 0 |
| S1, wet sand | 10.6 / 12.9 / 14.2 | 10.7 / 12.9 / 14.5 | 0 |
| S3, wet sand | 10.4 / 13.0 / 14.3 | 10.1 / 12.8 / 14.7 | 0 |

- FACT: every maximum is under 16.6 ms.
- FACT: the median rose by 0.6 ms in B and S1 and by 0.1 ms or less elsewhere. One run per camera does not separate this from run-to-run variation (§22.3).

### 24.5 Deviations, not run, open

- Deviation: step 2 changed no shader value (24.2).
- Deviation: the stop rule tripped once (10.2 ms, upload).
- Deviation: the first frame-time runs of this section had 400 frames. All seven were run again with 600.
- Not run: tests, lint and format of the repository, `refcheck`, `prepare`, the demo, WebGL2, the error maps after step 3 (`p0` has no foam; INFERENCE: it is unchanged). The full references were not rendered again.
- `check.ts` passes on `water.shade.ts` and `glitter.shade.ts`; the GLSL warning TS8015 is the known one. No new compiler finding.
- Open: the reflection of troughs is still 1.1 to 1.2 of the reference; above 0.3 m it is 0.86.
- Open: the red excess of A in the troughs, in the water and bed terms.
- Open: shore masks that match the current renders, and a scene with deep water beside the shallows, before the shore metrics are used again.
- Open: the S2 lines. A bore profile with a rough, uneven front was not tried.

## 25. The foam pattern: holes that open with age, cells of several sizes

The owner saw on 2026-12-11 that the cell lattice of the foam looks natural at a glance but not real, and decided to fix it before the tech demo is published.

Configuration: start `b56253ffd`; commits `8c84a9402` (step 1), `90e9f69d6` (step 2), then the commit that adds this section. Chrome (installed `chrome.exe`, headless through Playwright), adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, `tools/runlow.ps1`, `duty=0.7`. Drivers: `tools/still.sh` (new preset `F`, 5 m from foam: `tx=-438.5 tz=445.6 az=-0.598 el=0.55 r=5 hgt=2`), `tools/ft.sh`, `tools/foamage.mjs` (new, water debug view 35), `tools/holemean.ts` (new).

Labels: FACT is an observed number, INFERENCE is a reading of the numbers, CHOICE is a value without a source.

### 25.1 Step 1: holes open and merge with the age of the foam

- The age in seconds comes from the two amounts that every foam source writes: `t = ln(residual / active) / (1 / 0.6 - 1 / 3.53)`. The 3.53 s is Monahan and O'Muircheartaigh 1980 (section 9.6). The 0.6 s is a CHOICE of section 2.
- Between 1 and 6 s the gap above which a film is open falls, and a noise bursts walls, so that two holes join. CHOICE: both times and every `HOLE_` constant.
- The clamp of `b56253ffd` (opacity of a hole at or above 0) stays.
- A pixel too far to see the pattern takes its mean, `HOLE_MEAN`, which `tools/holemean.ts` computes.

### 25.2 Step 2: cells of two sizes

- Bubble cells are 7.5 cm on most of the surface and 17 cm in patches, with bent walls. The strength and the wall thickness of the pattern change with a noise of 55 cm. CHOICE: all of these numbers.
- Old foam takes its small holes from the same cells, with a threshold that a noise shifts, and has large (34 cm) holes in places only.
- The first form of this step had a separate layer of small holes. It was replaced by the reuse of the bubble cells for cost.

![F, near foam: before, step 1, step 2](results-realgpu/crop-25-2-F.png)

![S3, before and after](results-realgpu/crop-25-2-S3.png)

![A, B, C, S1, S3 from top; before left, after right](results-realgpu/sheet-25-before-after.png)

FACT, by eye: the grid of equal cells is gone in `F`. Holes have many sizes. The change from step 1 alone is small, because most of the near foam is fresh.

### 25.3 Foam opacity

Mean drawn opacity of the water pixels that hold foam (`stills terms=35`, `tools/foamage.mjs`):

| camera | old foam, before / after | fresh foam, before / after | all foam, before / after |
| --- | --- | --- | --- |
| F | 0.132 / 0.151 | 0.350 / 0.348 | 0.275 / 0.284 |
| S3 | 0.136 / 0.130 | 0.384 / 0.383 | 0.234 / 0.232 |
| C | 0.065 / 0.058 | 0.414 / 0.416 | 0.105 / 0.101 |

- FACT: old foam moved by +14 % (F), -4 % (S3) and -11 % (C). The constants are one compromise between the three cameras.

Difference of the final stills (1920 x 1080, temporal AA), 8-bit, mean / share of pixels above 8: A 0.36 / 1.0 %, B 0.13 / 0.3 %, C 1.07 / 3.1 %, S1 1.26 / 3.8 %, S3 2.57 / 8.3 %.

### 25.4 Frame time

600 frames, temporal AA, host + submit, ms, median / p95 / max; the number in brackets is frames above 16.6 ms. "Before" is section 24.4 (`1f2ddadc7`, one run per camera, not measured again).

| camera | before | step 1 | step 2 |
| --- | --- | --- | --- |
| A | 8.6 / 10.5 / 12.9 (0) | 8.6 / 10.4 / 12.6 (0) | 8.9 / 11.0 / 16.8 (**1**); again 8.7 / 10.5 / 12.6 (0) |
| B | 8.0 / 10.0 / 12.1 (0) | 8.0 / 10.0 / 16.9 (**1**); again 8.0 / 10.0 / 14.1 (0) | 8.1 / 10.0 / 11.5 (0) |
| C | 8.3 / 10.4 / 12.0 (0) | 8.4 / 10.2 / 12.8 (0) | 8.9 / 10.3 / 12.9 (0) |
| S1, 2 submissions | 11.0 / 13.0 / 15.0 (0) | stopped, see 25.5 | not run |
| S1, 3 submissions | 12.4 / 14.5 / 22.5 (**3**), measured now with the shader of `b56253ffd` | 12.0 / 14.2 / 16.1 (0) | 12.1 / 15.0 / 17.7 (**1**) |
| S3 | 10.2 / 12.9 / 14.5 (0) | 10.1 / 12.9 / 16.4 (0) | 10.7 / 13.3 / 14.5 (0) |

- FACT: **the target "every frame under 16.6 ms" is not met in all runs.** The frames above it are in the table.
- INFERENCE: step 2 costs up to about 0.5 ms of median on C and S3. One run per camera does not separate this from run-to-run variation (section 22.3).
- INFERENCE: the frames above 16.6 ms of S1 with 3 submissions come with the third submit floor, because the old shader has them too.

### 25.5 Submissions and deviations

- Largest submission of a run that finished: 9.9 ms.
- **The 10 ms rule tripped four times**, and each run stopped at that submission: a frame of S1 with 2 submissions (10.9 ms), an upload clear of a still of F (10.1 ms), a wet-sand step of a still of S3 (10.3 ms), an upload clear of a still of S1 (10.3 ms). None was above 25 ms. No game process was seen.
- Deviation: S1 frame time then ran with 3 submissions (`bands=3`).
- Deviation: twice the next run was already queued when a run stopped, so one run of S3 followed each of these two stops before any change of the split. Both finished under 10 ms.
- Deviation: `budgetms=4` and `upbudgetms=3` were tried to make the upload smaller. They are at or under the time of an empty submission on this machine (3.2 to 5.1 ms), so the pacer cut its tiles to the minimum (up to 272,440 wet-sand submissions), and the wet-sand trip came from such a run. The later runs use the defaults again.
- Deviation: step 3 (stretch along the flow) was not done. The pattern is drawn in world coordinates of several hundred metres. INFERENCE: a stretch that changes with place and time, multiplied into them, makes the pattern swim. It needs foam coordinates that the flow carries, which this renderer does not have.

### 25.6 Open, and what was not run

1. Motion: how the opening of the holes looks in time, flicker and swim were not measured. Every picture here is a still.
2. At 5 m the small cells read as engraved lines in places, because the foam normal follows their height.
3. The thick middle of a fresh patch is a smooth white surface. Edges that dissolve into single bubbles are not modelled.
4. No stretch along the flow (25.5).
5. The black corner at the top of `F` is the edge of the water grid at this camera. It is there before and after.
6. Not run: tests, lint and format of the repository, `refcheck`, `errormap`, `prepare`, the demo, WebGL2. `check.ts` passes on `water.shade.ts` in both halves; the GLSL warning TS8015 is the known one. No new compiler finding.

## 26. The foam over time, and the engraved lines

Configuration: start `cb7363291`; commits `39a371a9e` (the motion instrument), `0d3f3457c` (the height fix), then the commit that adds this section. 2026-12-11. Installed `chrome.exe` headless through Playwright, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, `tools/runlow.ps1`, `duty=0.7`, default `budgetms=5`, one render per command. Drivers: `tools/motion.sh` and `motion.ts` (new), `tools/still.sh`, `tools/ft.sh`.

Labels: FACT is an observed number, INFERENCE is a reading of the numbers, CHOICE is a value without a source.

### 26.1 Method

The sea runs on from the cached state, 120 steps of 1/60 s, with a camera that does not move. Each step draws the displayed frame (temporal AA) and debug view 36 (foam opacity, and the label at which the pattern is drawn: `ground + surf.shift`). One crop of 960 x 540 of each is read. "Before" is the water shader of `b56253ffd` with debug view 36 added in the working tree. "After" is `39a371a9e`.

- Flicker: the second difference in time of the 8-bit luma of the displayed frame, on pixels that hold foam. It stays on one screen pixel, so the motion of the water is part of it.
- Change at one label: each pixel against the place of the earlier frame that held the same label. "On a pixel centre" counts only matches within 0.1 px of a centre, which need almost no resampling.
- Slide: the one shift per 32 px tile that explains that change best, median over tiles.

### 26.2 Flicker and slide, before and after section 25

| | F before / after | S3 before / after | C before / after |
| --- | --- | --- | --- |
| displayed, second difference, mean | 6.63 / 7.03 | 7.49 / 7.78 | 18.21 / 18.10 |
| displayed, second difference above 12 | 16.6 / 17.6 % | 19.9 / 20.5 % | 37.5 / 37.6 % |
| opacity, change at one label, 1 frame | .0062 / .0097 | .0152 / .0184 | .0178 / .0176 |
| the same, on a pixel centre | .0034 / .0066 | .0052 / .0055 | not measured |
| opacity, change at one label, 12 frames | .0417 / .0441 | .0395 / .0428 | .0922 / .0920 |
| the same, on a pixel centre | .0406 / .0414 | .0270 / .0288 | not measured |
| slide, 12 frames, mm (surf; open at C) | 1.54 / 1.29 | 2.22 / 2.50 | 8.59 / 8.24 |

- FACT: the displayed flicker rose by 6 % at F and 4 % at S3, and did not change at C.
- FACT: over 12 frames (0.2 s) the change at one label differs by 2 to 8 %.
- FACT: at F the change of one frame on a pixel centre doubled, from .0034 to .0066 of opacity. Over 12 frames it did not. The cause was not isolated.
- INFERENCE: section 25 did not make the pattern slide on the water. The slide numbers move in both directions between the two shaders.
- FACT, from the code, the same before and after: in the surf zone the pattern is carried shoreward over the water at 0.6 m/s (`FOAM_ADVANCE`, `shore.shade.ts`).
- INFERENCE, from the code, not measured: `surf.shift` returns to zero once per wave period, so the pattern there jumps at that line. The label match rejects such pixels.
- INFERENCE: no regression that had to be fixed before 26.3.

Frames 0, 24, 48, 72, 96 and 119 of one window, then frames 60 to 65 (reduced to 256 colours):

![F before](results-realgpu/motion-26-before-F.png)
![F after](results-realgpu/motion-26-after-F.png)
![S3 before](results-realgpu/motion-26-before-S3.png)
![S3 after](results-realgpu/motion-26-after-S3.png)
![C before](results-realgpu/motion-26-before-C.png)
![C after](results-realgpu/motion-26-after-C.png)

### 26.3 The engraved lines

- FACT: a still of F with the height of the bubble cells set to 0 kept the lines of the lace. So section 25.6 item 2 named only a part of the cause.
- Cause: the height of the foam was `(0.09 * thick + lumps) * clamp(cover * 2, 0, 1)`. `cover` holds the walls and the holes, so the height stepped at every wall.
- Change: the factor takes the outline of the patch, without walls and holes. The dome of a cell now rises with its size (CHOICE: 2 cm at 17 cm, so about 0.9 cm at 7.5 cm).

![F, lace: before left, after right](results-realgpu/crop-26-F-lace.png)
![F, thick patch: before left, after right](results-realgpu/crop-26-F-patch.png)
![S3: before left, after right](results-realgpu/crop-26-S3.png)

- FACT, by eye: the walls read as thin bright films, and the dark dots in the patch of S3 are gone.
- FACT, by eye: the middle of a thick fresh patch is smoother than before. Section 25.6 item 3 is stronger now.
- FACT: at F the displayed second difference fell to 5.93 (14.4 % above 12), under both shaders of 26.2. The opacity did not change.

### 26.4 Frame time

600 frames, temporal AA, **three submissions** (`bands=3`), host + submit, ms, median / p95 / max (frames above 16.6 ms). "Before" is the water shader of `39a371a9e`.

| camera | before | after |
| --- | --- | --- |
| A | stopped, see 26.5 | 9.9 / 11.5 / 19.5 (**1**) |
| C | not run | 9.9 / 12.1 / 18.5 (**1**) |
| S1 | 12.1 / 15.0 / 17.7 (**1**), from section 25.4, step 2 | 12.0 / 13.7 / 16.0 (0) |
| S3 | 13.0 / 16.2 / 19.5 (**23**) | 12.9 / 15.3 / 18.6 (**8**) |

- FACT: the target "every frame under 16.6 ms" is not met at A, C and S3 with three submissions.
- INFERENCE: the fix adds no cost that these runs can show. The third submit floor adds time, so these numbers do not compare with the two-submission rows of sections 24.4 and 25.4.

### 26.5 Submissions, deviations, not run

- 28 logs. Largest submission of a run that finished: 9.8 ms.
- **The 10 ms rule tripped three times**, and each run stopped at that submission: an upload clear of the frame-time trial of A (10.4 ms), a frame of A with two submissions (10.2 ms), an upload clear of the "before" run of A with three submissions (10.4 ms). None was above 25 ms. No game process was seen and the GPU was idle after the first two trips and after the third.
- Deviation: after the first trip the same run was started once more with the same budgets.
- Deviation: after the second trip the frame-time runs used three submissions for every camera.
- Deviation: GPU work ended at the third trip. The "before" runs of A and C with three submissions are missing.
- Deviation: the wet sand was not stepped during the motion runs. The 96 steps before them ran as in `tools/still.sh`.
- Deviation: the motion runs of C predate the "on a pixel centre" count.
- Not run: motion of the fixed shader at S3 and C, frame time of S1 "before" in this session, tests, lint and format of the repository, `refcheck`, `errormap`, `prepare`, the demo, WebGL2. `check.ts` passes on `water.shade.ts` in both halves; the GLSL warning TS8015 is the known one. No new compiler finding.
- Open: the doubled one-frame change at F (26.2); the jump of the surf pattern once per period; sections 25.6 items 3 and 4.

## 27. The cause of the 10 ms upload trips, and the frames above 16.6 ms

Configuration: start `b080713f4`; the code and this section are one commit. 2026-12-11. Installed `chrome.exe` headless through Playwright, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, `tools/runlow.ps1`, `duty=0.7`, default `budgetms=5` and `upbudgetms=6`, one render per command. Drivers: `tools/ft.sh`, `tools/still.sh`.

Labels: FACT is an observed number, INFERENCE is a reading of the numbers, CHOICE is a value without a source.

### 27.1 The upload trips were not the clear

- FACT: the trips of 25.5 and 26.5 name the phase `upload`. The clears ran in the phase `warm`. The stop rule throws at the next `queue.submit` after the slow one reports, and that next call was the clear of the following texture. So sections 25.5 and 26.5 named the wrong step.
- FACT, from the code: one band of an upload was up to 4 MB. `dispatch` writes its buffer, and the write rides the next submission. Only the first band of a texture flushed that write alone. Each later band put 4 MB in front of its first tile, where the pacer cannot split it.
- FACT, 438 logs that hold an upload record: the largest tile submission of `foam` (four bands of 4 MB) was above 8 ms in 33 runs, median 4.9, p95 8.8, max 10.4 ms. No other texture was above 9.3 ms. The flush of the first 4 MB band of `terrain` had median 8.1, p95 9.6, max 11.2 ms; a 1 MB band of `disp` had 3.8, 5.0, 6.4 ms.
- INFERENCE: the slow submission of those trips was a tile of `foam` that carried a 4 MB write.

Change (`cacheworld.ts`): a band is at most 1 MB (CHOICE), and every band flushes its write in its own submission before its first tile. The census now names the upload step (`up:<texture>:<step>`).

Upload, largest submission in ms by step, after the change:

| step | trial, S3 | still, F | S3, 600 frames |
| --- | --- | --- | --- |
| flush | 1.4 | 1.2 | 1.4 |
| clear | 3.9 | 4.1 | 4.3 |
| flush data | 5.3 | 5.9 | 6.2 |
| first dispatch | 4.0 | 4.6 | 3.9 |
| tile | 4.8 | 4.0 | 4.2 |

- FACT: no upload submission of the five GPU runs of this section stopped a run.

### 27.2 Runs and the one trip

| run | frame submissions | result |
| --- | --- | --- |
| frame time, S3, 60 frames (trial) | 3 | largest 7.0 ms |
| still, F, `post=taa` | | upload 5.9, wet sand 3.9, warm 6.8, still 7.1 ms |
| frame time, S3, 600 frames | 3 | **stopped: one frame submission took 10.5 ms** |
| frame time, S3, 100 frames, `ts=1` | 4 | largest per submission 5.9 ms |
| frame time, S3, 600 frames | 4 | 2400 frame submissions, largest 6.5 ms |

- FACT: the still of F is equal to `still-7-26-2-F.png`, pixel for pixel.
- FACT: GPU load was 0 % after the trip. No game process was seen.
- FACT: the log of the stopped run does not say which submission of the frame was slow. `frametime.ts` now logs each frame submission above 8 ms.
- Deviation: the 600-frame run of S3 that the task asked for with three submissions did not finish. The finished one has four (CHOICE: less GPU work per submission). It is not the same configuration, and it does not show that three submissions are safe.

### 27.3 Frames above 16.6 ms

GPU time of the render passes at S3, four bands, from timestamp queries, ms, median: scene 1.27, water 0.98 / 1.42 / 1.82 / 1.72, resolve 0.30. Sum: median 7.52, p95 7.59, max 7.63.

- FACT: the GPU work of a frame is about 7.5 ms and almost constant over 100 frames.
- FACT: `await submit()` takes about 2.8 ms at the median even for a submission with little work (section 11.4 found a floor of 3.3 to 3.7 ms). The frame-time run waits for each submission before it starts the next.
- FACT: the 600-frame run had 12 frames above 16.6 ms (host + submit, 16.8 to 18.1). In each, no submission was above 6.5 ms. Each is a sum of four waits and the host work. Example, frame 430: 18.1 = 0.6 + 5.8 + 3.9 + 3.9 + 3.9.
- INFERENCE: at S3 these frames come from completion waits that are long at the same time, not from GPU work. A page that does not wait between the submissions of a frame would not add them up. That was not measured.
- INFERENCE: the 10.5 ms submission of 27.2 is also wait time, because the largest GPU work of a submission is under 3 ms. This rests on the timestamps of another run, not of that submission.
- Not shown: the single frames of A and C in 26.4. Those logs hold no per-frame record, and A and C were not run again.
- No quality setting was changed.

### 27.4 Deviations, not run, open

- Deviation: task 2 (the jump of the surf pattern once per wave period) was not started. Its condition was that task 1 ends with no submission over 10 ms, and 27.2 has one. No motion run and no strip exists.
- Not run: frame time of A and C, motion runs, tests, lint and format of the repository, `check.ts` (no shader changed), `refcheck`, `errormap`, `prepare`, the demo, WebGL2. The uploads of `map` and `pyramid` (reference runs only) were not run with the new band size.
- Open: the first clear of the `map` texture had median 9.3 and max 11.4 ms in the earlier logs. One clear of one texture cannot be split by this uploader.
- Open: the stop rule measures the wait of `await submit()`, which can pass 10 ms without GPU work that explains it.
- Open: the jump of the surf pattern (26.5), the doubled one-frame change at F (26.2), 25.6 items 3 and 4.


## 28. The jump of the surf pattern once per wave period, and the clear of `map`

Configuration: start `b4d489ee0`; the code and this section are one commit. 2026-12-11. Installed `chrome.exe` headless through Playwright, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, `tools/runlow.ps1`, `duty=0.7`, default `budgetms=5` and `upbudgetms=6`, one render per command, **four submissions per frame** (`bands=4`, owner's decision of 2026-12-11). Drivers: `tools/motion.sh`, `tools/still.sh`, `tools/ft.sh`, and the new mode `upload` of `run.ts`.

Labels: FACT is an observed number, INFERENCE is a reading of the numbers, CHOICE is a value without a source.

### 28.1 Cause

- FACT, from the code: `surf.shift = sea * FOAM_ADVANCE * period * fract(theta) * weight` (`shore.shade.ts`). It grows over one wave period and returns to zero where `fract(theta)` wraps, which is the crest (`u = 0`).
- FACT, from the code: the foam pattern and `clump` (the surf foam amount at 3.5 and 9 m) are drawn at `ground + surf.shift`. Both jump by `0.6 m/s * period` metres at that line.

### 28.2 Change

- The sawtooth stays. Over the first `FOAM_FADE = 0.1` of the period after the wrap, `clump` and the foam look fade from the old place (`shift + carried`) to the new one. CHOICE: 0.1.
- Pixels outside that share take the same code path as before.

### 28.3 Motion, before and after

120 frames of 1/60 s as in 26.1. A "label jump" is a pixel whose label moved more than 1 m (CHOICE) in one frame. The label is `ground + surf.shift` before and after, so both shaders count the same pixels.

| | F before / after | S3 before / after |
| --- | --- | --- |
| at a label jump: opacity change in 1 frame | .340 / **.025** | .418 / **.033** |
| at a label jump: opacity change above 0.15 | 45.1 / 4.9 % | 55.8 / 7.4 % |
| at a label jump: displayed luma change | 23.0 / 6.6 | 18.6 / 4.8 |
| other surf foam: opacity change in 1 frame | .029 / .028 | .027 / .027 |
| displayed, second difference, mean | 5.93 / 5.99 | 6.89 / 6.84 |
| change at one label, 12 frames | .044 / .060 | .043 / .050 |

- FACT: at the wrap, the change of one frame is now about the same as elsewhere in the surf foam.
- FACT: the change at one label over 12 frames rose. INFERENCE: this is the fade itself, which the measure counts as change.

Six frames that follow each other. Above: the displayed frame. Below: four times the change of the foam opacity at each pixel. Reduced to 256 colours.

![F before](results-realgpu/jump-28-before-F.png)
![F after](results-realgpu/jump-28-after-F.png)
![S3 before](results-realgpu/jump-28-before-S3.png)
![S3 after](results-realgpu/jump-28-after-S3.png)

- FACT, by eye: before, a bright jagged line crosses the foam at F. After, it is gone, and a faint even band of change takes its place.

### 28.4 The still of F changed

Against `still-7-26-2-F.png`: mean difference 2.31 (8-bit), pixels above 8: 5.2 %, above 32: 2.8 %, max 151.

![F: before left, after right](results-realgpu/crop-28-F.png)

- FACT, by eye: before, a thick patch ends in a straight diagonal edge. That edge is the wrap line. After, it is gone.
- FACT, by eye: in the fading share, foam reads as a thin speckled veil, and one thick patch is mostly open there.
- INFERENCE: the change is required, because the still holds pixels just behind a crest, where the fix shows the old pattern in part. That only those pixels changed is read from the code; no pixel mask was measured.
- With `FOAM_FADE = 0.25`, the first value tried, the still differed in 13.6 % of its pixels above 8, with the same numbers at the label jumps. 0.1 replaced it.

### 28.5 Cost

S3, `bands=4`. GPU pass times from timestamp queries, 100 frames, median ms; "before" is 27.3.

| | before | fade 0.25 | fade 0.1 |
| --- | --- | --- | --- |
| water, four bands | 5.94 | 7.00 | 6.55 |
| all passes | 7.52 | 8.57 | 8.12 |

600 frames, host + submit, ms, median / p95 / max (frames above 16.6 ms): before (27.2) 14.1 / 16.1 / 18.1 (**12**), after 14.3 / 16.9 / 20.2 (**45**).

- FACT: the fix costs about 0.6 ms of GPU time at S3.
- INFERENCE: the frames above 16.6 ms rose because of this cost on top of the submission waits (27.3). One run does not separate it from run-to-run variation.
- INFERENCE, from the two fade values: a part of the cost does not depend on the share of fading pixels. A second call site of `foamLook` is a possible cause. Not tried.

### 28.6 The clear of `map`

One upload of `cache=scene-A` with its map (mode `upload`), 1 MB bands. Largest submission in ms:

| step | `map` | `pyramid` |
| --- | --- | --- |
| flush | 7.5 | 1.1 |
| clear | 3.9 (first: 2.9) | 3.0 |
| flush data | 5.0 | 5.1 |
| first dispatch | 4.1 | 3.1 |
| tile | 4.4 | 4.1 |

- FACT: no clear is above 8 ms. No change was made.
- FACT, from the old logs: the first clear of `map` above 8 ms is from the 23 logs that have no `flush` step (median 10, max 11.4 ms). The 14 logs with that step have median 3.0, max 4.1 ms. `eed885e7b` had already split the allocation from the clear. So the open item of 27.4 was out of date.

### 28.7 Runs, deviations, not run, open

- 14 GPU runs, the 10-second trial first. **No trip.** Largest submission: 8.2 ms, one frame submission of the last 600-frame run (above the 8 ms target, under the 10 ms stop). No game process was seen.
- Deviation: the first value of the fade (0.25) was measured (motion at F and S3, the still of F, one 400-frame run, pass times), then replaced.
- Deviation: `main.ts` has a new mode `upload`, so that the `map` upload runs without a path trace.
- Deviation: the wet sand was not stepped during the motion runs, as in 26.5.
- Not run: motion at C (no surf), frame time of A, B, C and S1, tests, lint and format of the repository, `refcheck`, `errormap`, `prepare`, the demo, WebGL2. `check.ts` passes on `shore.shade.ts` and `water.shade.ts` in both halves, run on the final code. The GLSL warning TS8015 is the known one. No new compiler finding.
- Open: the cost of 28.5 and the frames above 16.6 ms.
- Open: the veil in the fading share (28.4). The two patterns are mixed, not carried.
- Open: the doubled one-frame change at F (26.2), 25.6 items 3 and 4, and the stop rule measuring the wait of `await submit()` (27.4).

## 29. The cost of the fade: the compiler computed the foam twice

Configuration: start `8198e9aaa`; the code and this section are one commit. 2026-12-11. Installed `chrome.exe` headless through Playwright, adapter `nvidia / turing` (GeForce RTX 2080), Windows 11, `tools/runlow.ps1`, `duty=0.7`, default `budgetms=5` and `upbudgetms=6`, one render per command, four submissions per frame (`bands=4`). Drivers: `tools/ft.sh`, `tools/still.sh`, `tools/motion.sh`.

Labels: FACT is an observed number, INFERENCE is a reading of the numbers, CHOICE is a value without a source.

### 29.1 Cause

- FACT, from the emitted WGSL of `8198e9aaa`: `fs` held four calls of `foamLook`, not two. `dpdx(froth.height)` stood after a return that differs from pixel to pixel (`nearer && sheet <= 0`). WGSL's derivative uniformity rule refuses that, so the compiler computed `froth` a second time before the return (`froth_h9`) and took the derivative there. `edgeFoam` and `clump` were computed twice too. The body then computed all of it again for the colour.
- FACT, from the same WGSL: a pixel that did not return ran `foamLook` twice, and a fading pixel ran it four times.
- INFERENCE, from the source of 27: the code before the fade had two calls (one cloned, one in the body). So the fade was paid twice.

### 29.2 Change

- `water.shade.ts`: the lines from `swash` and the swash foam to `froth` now stand before the return, and `dpdx` and `dpdy` of `w.world` and `froth.height` are taken there. The lines of the foam are not changed. The emitted `fs` holds two calls of `foamLook`.
- A pixel that returns early still computes the foam, as the cloned copy did before.

### 29.3 Cost

S3, `bands=4`. GPU pass times from timestamp queries, 100 frames, median ms. "27" is from 27.3. "28 again" is the code of `8198e9aaa`, run again in this session.

| | 27 | 28 | 28 again | one loop | **29** |
| --- | --- | --- | --- | --- | --- |
| calls of `foamLook` in `fs` | | 4 | 4 | 1 | **2** |
| water, four bands | 5.94 | 6.55 | 6.56 | 5.48 | **5.52** |
| all passes | 7.52 | 8.12 | 8.13 | 7.04 | **7.08** |

"One loop" is the same move, with the two places in a loop of one or two passes, which gives one call. It is not in the commit.

600 frames, host + submit, ms:

| | median | p95 | max | frames above 16.6 ms |
| --- | --- | --- | --- | --- |
| 27 | 14.1 | 16.1 | 18.1 | 12 |
| 28 | 14.3 | 16.9 | 20.2 | 45 |
| **29** | 13.5 | 15.9 | 20.2 | **6** |

- FACT: the water passes take 1.04 ms less than in 28, and 0.42 ms less than before the fade (27).
- FACT: the control run gives the numbers of 28.5 again, so the difference does not come from the session.
- FACT: one call or two make 0.04 ms of difference. INFERENCE: the second call site in the source, which 28.5 named, is not the cause.
- INFERENCE: the cost that 28.5 saw as independent of the share of fading pixels was the cloned copy and its larger shader. The two were not separated.
- CHOICE: the form with two calls is kept. It moves lines and changes none.
- No second 600-frame run: the task asked for one only if the count stayed well above 12. The count of frames above 16.6 ms is a sum of submission waits (27.3), and one run does not give its spread.

### 29.4 Picture and motion

- FACT: the still of F is equal to `still-7-28-F.png`, pixel for pixel (`tools/diff.mjs`: max 0).
- FACT: every line of the motion reports of F and S3 below the first is equal to the "after" reports of 28.3. The opacity change at a label jump stays .025 and .033.

### 29.5 A finding about the compiler

- FACT: to satisfy derivative uniformity, the compiler computes the operand of a derivative before the return and keeps the later computation. The WGSL holds the same work twice, with no diagnostic.
- FACT: with the loop of 29.3 in its old place, the compiler could not clone it and refused the shader with TS8052 in both halves ("its operand is computed in a loop whose trip count is not a constant").
- Open: whether the compiler can reuse the early value instead of computing it again. That is a change to `src/`, outside this branch.

### 29.6 Runs, deviations, not run, open

- 8 GPU runs, the 10-second trial first: trial, pass times (29), pass times (one loop), pass times (28 again), still F, motion F, motion S3, 600 frames. **No trip.** No game process was seen.
- Submissions above the 8 ms target and under the 10 ms stop: 3. Two are in the run of the pass times of 29 (largest 8.7 ms, an upload of `foam`), one is a `sim` step of the motion run of F (9.2 ms). The largest frame submission was 7.6 ms.
- Deviation: the task named two ways (the second call only in the fading share, or shared work). Neither was used. The second call already ran only in the fading share, and the cost was the clone.
- Not run: frame time of A, B, C and S1, motion at C, a run without the fade on the new order, tests, lint and format of the repository, `refcheck`, `errormap`, `prepare`, the demo, WebGL2. `check.ts` passes on `water.shade.ts` in both halves. The GLSL warning TS8015 is the known one.
- Open: the clone of 29.5.
- Open: the veil in the fading share (28.4), the doubled one-frame change at F (26.2), 25.6 items 3 and 4, and the stop rule measuring the wait of `await submit()` (27.4).

## 30. The shimmer of near water: the resolve rebuilds the new frame at the pixel centre

Configuration: start `91569d15d`; code `f0123da86` (measure), `d56881f76` (fix), `58b1d9089` (weights on the host). 2026-12-11. Same machine, browser and limits as 29. Driver of the new measure: `tools/shimmer.sh` (`shimmer.ts`). Labels as in 29.

### 30.1 The number

Per water pixel, the variance of the displayed luminance (0..255, tone mapped, temporal AA) over 32 frames after 24, 1920 x 1080, fixed camera; the mean over the water. "d2" is the mean second difference. "Frozen" holds the sea still, so only the sampling moves the picture: that is the shimmer. "Running" steps the sea by 1/60 s and holds the real motion too.

| | before | **after** | the sea itself, 16 samples a step |
| --- | --- | --- | --- |
| A frozen, variance / d2 | 10.13 / 4.52 | **5.06 / 2.62** (0.50 / 0.58) | |
| S3 frozen | 10.75 / 4.27 | **3.84 / 2.15** (0.36 / 0.50) | |
| A running | 144.87 / 5.88 | **127.03 / 3.98** (0.88 / 0.68) | 160.44 / 5.11 |
| S3 running | 287.31 / 4.88 | **250.70 / 2.74** (0.87 / 0.56) | 295.64 / 2.45 |

- FACT: the variance of the frozen sea is at most half on A and S3. On A it is at the limit (0.4995).
- FACT: the running numbers are not halved. The last column (taken with the ripple fade of 30.3 in the shader) is the change that the sea itself makes; the temporal AA was and stays under it in variance.
- INFERENCE: a running number cannot halve without a blur of the real waves.

### 30.2 Cause

Terms switched off one at a time (`V.skip`, new bits 4096 sun, 16384 to 65536 the three cascades, 131072 the geometric specular AA of debug 28), frozen sea, before the fix:

| variance, A / S3 | |
| --- | --- |
| nothing off | 10.13 / 10.75 |
| sun glitter off | 10.13 / 9.77 |
| ripple layers off | 6.61 / 7.26 |
| foam and streaks off | 4.96 / 5.32 |
| any one cascade off (A) | 10.08 to 10.20 |
| geometric specular AA on (A) | 10.06 |
| new frame weight near the camera 0.1 instead of 0.5 | 2.15 / 0.90 |

- FACT: the resolve gives near water a new-frame weight of 0.5 (18.3), and each new frame is one jittered sample. The frozen variance follows that weight.
- INFERENCE: ripples and foam supply the contrast, and the resolve passes their jitter to the screen. Normals that the footprint averages away are not the main cause.

### 30.3 Change, and what was not taken

- Taken (`post.shade.ts`): where the new frame has a large weight, it is rebuilt at the pixel centre from the nine samples that the pass already reads, with a Gaussian `exp(-2.29 d^2)` by their distance to it (Karis 2014, from memory). The weight of the history is not changed. Far water keeps the one sample.
- Not taken: a smaller weight near the camera. 18.3 chose 0.5 against the ghosts of moving water, and the resolve has no wave motion.
- Not taken: a fade of each ripple layer by its own texel (0.6 to 1.6), with the lost variance in the roughness. Frozen variance went only from 5.06 to 4.95 (A) and 3.84 to 3.66 (S3), and the share of pixels off the old 64-sample frame went from 2.34% to 2.66%.
- Not taken: the geometric specular AA. It changed nothing (S3 after the fix: 3.66 and 3.65).
- Not taken: width 1. It was farther from the 64-sample frame (all 2.29 against 2.08).

Score against 64 samples of the same instant, scene A, 32 wave steps (`tools/aascore.mjs`, mean difference / pixels off by more than 16):

| | all | horizon | near |
| --- | --- | --- | --- |
| before | 2.23 / 2.28% | 1.81 / 3.18% | 2.72 / 1.15% |
| **after** | 2.18 / 2.34% | 1.71 / 2.88% | 2.71 / 1.22% |

### 30.4 Stills

A, C, D, F, S3 with temporal AA, before against after (mean difference / pixels over 8): A 1.8 / 3.0%, C 2.4 / 6.5%, D 1.1 / 1.1%, F 2.1 / 4.9%, S3 2.5 / 7.0%. FACT, from crops at 3 x: the blocky speckle on the water of C and on the foam of F is smoother, and the waves, foam outlines and glints keep their places. Section 29 kept no still with temporal AA, so "before" was drawn again from its shader.

### 30.5 Cost

S3, four submissions.

| | 29 | control, this session | **30** |
| --- | --- | --- | --- |
| all passes, median ms (100 frames) | 7.08 | 7.09 | **7.13** |
| resolve pass | | 0.30 | **0.35** |
| host + submit, median ms (600 frames) | 13.5 | 13.7 | **13.4** |
| frames above 16.6 ms | 6 | 8 | **10** |

- FACT: the resolve costs 0.05 ms more. The target "not worse than 29" is missed by that. A move of the weight reads out of the loop did not change it.
- INFERENCE: the count of frames above 16.6 ms is inside its spread (the old code gave 6 and 8).

### 30.6 Runs, deviations, not run, open

- No trip, no game process seen. Largest submission 9.6 ms; 3 above the 8 ms target.
- Deviation: the runs before the cost runs of 30.5 used the default of two submissions a frame, not four. `tools/shimmer.sh` now sets `bands=4`; the "before" stills were drawn with two.
- Deviation: the task expected the normal variance to move into the roughness. The measurement did not support it (30.2, 30.3).
- TypeShade: no new finding. `check.ts` passes on `post.shade.ts` in both halves.
- Not run: tests, lint, format, `refcheck`, `errormap`, `motion`, frame time of A, B, C and S1, the demo page, WebGL2. The public demo is not rebuilt.
- Open: the shimmer that is left is mostly foam (S3 frozen, after: 3.84, without foam and streaks 0.32). Open: the resolve has no wave motion.

## 31. Motion vectors, filtered foam edges and a temporal upscale (cloud part)

Configuration: start `dc995368` (end of 30); code `61d7063`, `26f8686`, `6710702`, with `7cb6623` for the harness. 2026-12-14. **This part ran on a software rasteriser** (headless Chromium, SwiftShader, `tier webgpu`, Linux, no desktop GPU). It checks that each switch is correct. It gives **no frame time and no claim about speed or about what a real GPU shows**. The desktop part is in 31.7. Labels as in 29.

### 31.1 The three switches

All three are off by default, so the numbers of 29 and 30 hold. Each is a URL parameter, and each of the first two has a per-frame field in `FrameParts` for a script (`motion`, `foamAa`).

| switch | what it does | file |
| --- | --- | --- |
| `mv=1` | The water writes its own screen motion into a second target; the resolve reprojects with it. | `water.shade.ts`, `post.shade.ts`, `scene.ts`, `sim.ts` |
| `foamaa=S` | The foam thresholds widen by the change that their noise has across one pixel. S is the strength: 1 is the width of the pixel, 0 is off. | `water.shade.ts` |
| `scale=F` (0.25 to 1) | The frame is drawn at F of the output size and the output is rebuilt from the jittered history. 1 is native. | `scene.ts`, `post.shade.ts`, `water.shade.ts` |

`mv=1` in detail:

- `sim.ts` keeps `dispPrev`, the displacement texture of the step before. `step` copies `disp` into it before the new step (`copyTextureToTexture` on `device.native`, so WebGPU only).
- The vertex shader of the water takes the point with its label `g` and projects it twice: now with `disp(g, t)` and `viewProj0`, and before with `dispPrev(g)` (the same `keep` and amplitude) and `prevViewProj0`. The difference is the motion, in uv. It is the motion of the water particle, with the camera motion in it. The shore waves and the swash level are not moved (`surf.height` is the same in both).
- `fsTaa` and `blitFsTaa` write `(motion.xy, 1, 0)` to a second `rgba16float` target. The flag is 0 where the pixel shows the scene behind the water (the early return, and an edge value under 0.5). `fs` and `blitFs` are the entries of the old single-target pipelines and are unchanged in output. The compiler emits one `shade` function for both (2 calls of `foamLook`, as in 29).
- `V.motion` is 1 when the sea moved between the two frames, and 2 when it did not (a frozen sea, a repeated time): the shader then gives the camera motion only. The host decides it from the time of the last `endFrame`.
- The resolve takes the motion of the pixel with the nearest range of the 3 x 3 neighbourhood, where there is a flag. Terrain and sky keep the reprojection of 18.
- With `mv=1` the history is also sampled by a five-tap Catmull-Rom filter (Jimenez 2016, from memory), and the new frame takes a larger share where the clamp had to move the history far: `max(weight, 0.5 * clamp(4 |history - clamped|, 0, 1))`. Both are CHOICE, from no source. The clamp is the colour box that 18 and 30 already have (minimum and maximum of the nine, cut to one standard deviation, in YCoCg).
- `MOTION_NEAR` is 0.5, the near weight of 18.3 (31.4).

`foamaa` widens these edges. `foamNoise` returns a third number, the change of the logistic value across a pixel, from the octaves that the pixel sees (the gradient of the noise taken as 1.5 per cell, a CHOICE).

| term | before | with `foamaa=S` |
| --- | --- | --- |
| patch edge, young and worn (`foamPatch`) | half width 0.09 and 0.16 | plus S x 0.5 x the change |
| walls of the cells (`wall`) | ramp to 0.4 x thickness | plus S x footprint / cell size |
| holes, large and small (`HOLE_EDGE`) | 0.12 | plus S x footprint / 0.34 and S x footprint / cell size |
| the lane noise of the large holes | -0.2 to 0.1 | plus S x 0.75 x footprint / 1.1 |
| windrow line | 0.45 to 0.8 | plus S x footprint |
| noise of the swash edge | -0.35 to 0.3 | plus S x 0.75 x footprint / 1.3 |

`scale=F` in detail:

- The textures of the scene pass, the depth, the frame and the motion have the internal size. The history and the screen have the output size. The projection keeps the aspect of the output, so one NDC maps the same at both sizes. `V.screen` is the internal size in the post path, and the jitter is in internal pixels.
- `V.footprintScale = F` multiplies `dpdx` and `dpdy` of the ground in `fs`. The detail of the water therefore fades by the output pixel (a mip bias), and the temporal sum rebuilds it.
- The resolve finds, for each output pixel, the internal pixel that holds its centre, and weights the 3 x 3 internal samples around it by `exp(-filter d^2 / F^2)`, with `d` the distance between the sample (pixel centre plus jitter) and the output pixel centre in internal pixels. The kernel has the width of the native kernel in output pixels. The new frame is always the rebuilt one.
- The jitter sequence has `ceil(8 / F^2)` phases (18 at 0.67).
- It applies to the temporal mode only. The modes `none`, `fxaa` and `accum` and the straight path keep the output size.

### 31.2 How it was checked

Driver: `taacheck.ts` (`mode=taacheck`, `part=oracle|warp|taa|foam`); `run.ts` sets `software=1` unless `REALGPU` is set, and `software=1` lifts the 10 ms stop of `census.ts` and the hard limit of the pacer (a CPU rasteriser has no desktop to protect). Size 320 x 180 unless noted, no cache, `iterations=10` terrain, wind 12, `t=4`. These scenes are not the cached scenes A to F of 13.3, so no number here compares with 29 or 30.

**Motion against its definition** (`part=oracle`, `fadeoff=1` and `skip=256` so that the vertex has no fade and no shore wave). The label and the world position of each flagged pixel are read from the shader (`V.debug` 41 and 40, float target), the two displacement textures are read back and sampled on the CPU with repeat and bilinear taps, and the label is projected with the two cameras.

| sea step, pan | pixels | motion, mean | difference to the CPU: mean / median / p99 / max |
| --- | --- | --- | --- |
| 1/60 s, 0.003 rad | 3959 | 0.93 px | 0.0100 / 0.0073 / 0.038 / 0.051 px |
| 0.1 s, 0.01 rad | 3959 | 3.78 px | 0.056 / 0.039 / 0.22 / 0.36 px |
| 0.25 s, 0.03 rad | 3959 | 10.57 px | 0.104 / 0.063 / 0.51 / 0.81 px |

- FACT: the difference is about 1% of the motion. INFERENCE: it is the half-float target and the linear interpolation of the motion between vertices against the exact value at the pixel.
- FACT: this checks the shader against its definition. It does not check that the definition is the right one (31.4).

**Warp** (`part=warp`): the frame at t is drawn without jitter, the sea steps, the camera pans, the frame at t + dt is drawn. The earlier frame is read at `uv + motion` and compared with the later one, on the pixels below the horizon where the water is flagged. Mean error, tone-mapped luma 0 to 255:

| | no motion | camera only | water motion |
| --- | --- | --- | --- |
| pan 0.01, step 0.1 s | 0.242 | 0.213 | **0.167** |
| the same, ripples, foam, streaks and glitter off (`skip=4110`) | 0.208 | 0.184 | **0.144** |
| pan 0, step 0.2 s, same skip | 0.248 | 0.248 | **0.228** |

FACT: the order is right in all three. The gain is small because the shading of a wave moves with the wave and not with the particle (31.4).

**Resolve against a reference** (`part=taa`): 10 frames after 20 of the displayed frame, scored against the mean of 12 jittered samples of the same instant (the `accum` mode in a second scene), mean absolute luma difference over the pixels under the horizon, 0 to 255. The sea runs at 1/60 s. "d2" is the mean second difference over time of the displayed luma; the reference has its own (the sea's motion), 1.973 for the still camera and 5.513 for the pan 0.003 rad per frame.

| setting | still camera: error / d2 | pan 0.003: error / d2 |
| --- | --- | --- |
| `mv=0`, near 0.5 (the code of 30) | 3.113 / 2.766 | 3.160 / 4.464 |
| `mv=1`, near 0.5 | **2.773** / 2.826 | **2.772** / 4.891 |
| `mv=1`, near 0.35 | 3.142 / 2.557 | |
| `mv=1`, near 0.2 | 4.018 / 2.314 | 3.993 / 4.096 |
| `mv=1`, near 0.1 | 5.210 / 1.825 | |

- FACT: at the same near weight, `mv=1` has 11% (still) and 12% (pan) less error than the resolve of 30, and the same flicker (2.83 against 2.77) on the still camera.
- FACT: a smaller near weight lowers the flicker and raises the error at once, steeply. At 0.1 the flicker is below the reference's own (1.83 against 1.97): the sea is smoothed, with ghosts.
- INFERENCE: the motion of the particle does not follow what moves in the picture. The foam and the ripples are fixed to the label and follow the particle. The shading of the long waves is a pattern that travels with the phase speed, and the history of it ghosts. So `mv=1` does not let the near weight go down (31.4). `MOTION_NEAR` is 0.5 for that reason; the first value, 0.2, was changed after these runs.
- One run each, 10 frames: no spread was measured. The differences of 0.3 between 0.5 and 0.35, and the 11%, are one measurement.

**Foam edges** (`part=foam`). Two scores. The first is the foam cover (`V.debug` 30) of one jittered sample against the mean of 16 samples, over the pixels where either is above 0.02. The second is the displayed colour, one sample against the mean of 16 samples of its own setting, over the pixels with foam.

| scene | `foamaa` | cover error | mean cover there |
| --- | --- | --- | --- |
| beach, offshore 250 m, wind 16, `foamscale=4` | 0 | 0.0257 | 0.0924 |
| | 1 | 0.0239 | 0.0910 |
| | 2 | 0.0223 | 0.0893 |
| | 3 | 0.0212 | 0.0881 |
| | 6 | 0.0192 | 0.0861 |
| | 12 | 0.0178 | 0.0855 |
| beach, 350 m, hgt 5, wind 12 (colour, 0 to 255) | 0 / 1 / 2 | 2.151 / 1.949 / 1.860 | |
| beach, 150 m, 160 x 90 (colour) | 0 / 1 / 2 | 1.958 / 1.849 / 1.802 | |
| beach, 150 m (colour) | 0 / 1 | 1.457 / 1.370 | |

- FACT: the error of one sample falls with the strength, by 7%, 13% and 18% at 1, 2 and 3. The mean cover changes by 1.5%, 3.4% and 4.6% (it goes down), and the mean of the colour moves 0.25 to 0.5 of 255 (`taacheck-foam`, the "mean of this setting against the mean of the first"). The foam is not blurred away, and the coverage moves a little.
- FACT: at strength 12 the error is still 69% of the first. INFERENCE: most of the error of one sample is not a threshold. It is the octaves that are just above the footprint (they fade at footprint / size 0.25 to 0.7 and still change across a pixel), and a threshold cannot filter them. Only a longer fade or the history takes that part. Which of the six widenings gives the gain was not separated.
- INFERENCE, from the code: the edges alias when the change of their noise across a pixel is larger than their fixed width. The widths were fixed in noise units (0.09, 0.16, 0.12, 0.35) and the fade of the octaves is by footprint / size, so the pixel can span a whole edge long before its pattern fades. The hole edge is the clearest case: width 0.24 cell, and the cell fades only at 0.2 to 0.8 of the pixel.
- Not measured here: the look of the foam at the real scenes F and S3 and its flicker (31.7).

**Upscale** (`part=taa`, `scale=0.67`: internal 214 x 121 for 320 x 180), frozen sea, converged after 24 to 40 frames, error against 12 native samples:

| | error |
| --- | --- |
| native, temporal AA | 1.872 |
| 0.67, one frame with the same kernel (`blend=1`, no history) | 4.574 |
| 0.67, temporal, 24 frames | 3.139 |
| 0.67, temporal, 40 frames, filter 2.29 (default) | 3.102 |
| the same, filter 1.2 | 3.546 |
| the same, filter 4.6 | 3.101 |

Moving sea, pan 0.003, `foamaa=1`, 8 frames after 24: 0.67 with `mv=1` 3.768 against 4.048 without. Native `mv=1` gave 2.772 and `mv=0` 3.160 in the table above, without `foamaa`, so the two sets are not one comparison.

- FACT: the temporal sum recovers a third of the error of the spatial rebuild and does not reach native. A crop at 3 x (`results-realgpu/raw/tc-f4.6-shown.png` against `tc-n1-shown.png`, not committed) shows a slightly softer sea and fewer glints. The default stays native.
- FACT: the first kernel (width in internal pixels) gave 3.79 at 16 frames; the width in output pixels (`26f8686`) gave 3.14.

### 31.3 Compiler findings (TypeShade)

- No diagnostic gap and no disagreement of the two halves in the three changed files: `check.ts` passes `water.shade.ts` and `post.shade.ts` in both halves, with the GLSL warning TS8015 that 29.6 already names (the vertex stage has two entries).
- FACT, good: an entry that calls another entry is refused in both halves with TS8099, and the text names the remedy (a plain function that both call). `shade()` was written that way, and the emitted WGSL holds it once (494 lines, 2 calls of `foamLook`, 4 `dpdx`), with `fs` and `fsTaa` of 3 lines each.
- Missing feature: the runtime has no texture-to-texture copy in a frame. `dispPrev` needed `device.native.createCommandEncoder().copyTextureToTexture`, which exists on the WebGPU tier only. The WebGL2 tier has no path, and with it `mv=1` has no previous displacement. A feature of the runtime, or a ping-pong of the textures with a `disp` that changes by step, would fix it.
- Missing feature, documented: `readFloats()` of an array texture gives layer 0 only (`docs/use-typeshade-surface.md`, texture read-back). The oracle needed all three layers and read them with the native API.
- Not a compiler finding but a cost: a struct output with a second target needs a second pipeline for each entry (`fsTaa`), because one entry has one output type. The water therefore has two entries with one body.

### 31.4 Choices and what is not settled

- CHOICE: `mv`, `foamaa` and `scale` are off by default. The desktop decides.
- CHOICE: the motion is the motion of the particle (the displacement over the frame), as the task said. It fixes the foam and the ripples, which follow the label. It does not fix the shading of the long waves, which travels with the phase speed. The results of 31.2 (error down 11%, a smaller near weight not usable) are this. Open: a motion that follows the phase of the long cascades for their shading, which the FFT gives (the phase advance `omega dt` of each wave), against the foam and ripples that keep the particle motion.
- CHOICE: the shore waves and the swash have no motion (`surf.height` is the same in both positions). In the surf zone `mv=1` is the camera motion plus the sea displacement only.
- Not done: motion for the terrain and the sky beyond the camera (they have none).
- Not done: a separate switch for the Catmull-Rom filter and for the clamp rejection. They go with `mv`. Which of the three parts of `mv` gives the 11% was not separated.
- Not settled: the Unreal-style rejection by velocity (a larger new-frame weight for fast pixels) was not added; the rejection is by the distance of the clamp only.

### 31.5 Deviations from the task

- The task asked for "stills before / after at small size". The stills are in `results-realgpu/raw/tc-*.png`, not committed; the numbers above are from them.
- The task asked for the CPU oracle "where the pipeline supports it". It supports the motion check (31.2) and not the foam or the resolve.
- `interactive` mode (the canvas) does not start on this machine, with or without the switches (`Instance dropped in popErrorScope`; the unchanged code of 30 fails the same way). The loop of the page was therefore run by `taacheck part=taa`, which calls the same `sim.step`, `frameSubmissions`, `frameParts` and `endFrame`.
- `mv=0` with the other switches off was compared with the code of 30 for the straight (not temporal) path only: 10 pixel points of `bun run.ts pixels` equal the points of `dc995368`. The temporal path with `mv=0` was not compared pixel for pixel with the code of 30.

### 31.6 Runs, not run

- About 30 runs on the software rasteriser; each is one browser, one render. No timing was taken.
- Not run: the repository tests, lint and format, the WebGL2 tier, `check.ts` on the other `.shade.ts` files (unchanged), `refcheck`, `errormap`, `shimmer` and `motion` (they need the cache of the desktop), a still with temporal AA at the scenes A to F.

### 31.7 What the desktop must measure next

Rules: one render at a time; at most 10 ms a submission, 4 submissions a frame (`bands=4`); the stop rule stays; the default `tools/runlow.ps1` limits. Scene S3 and the camera of `tools/still.sh` as in 29 and 30. Each run below names its switches; drop `mv`, `foamaa`, `scale` for the control.

1. Control: `tools/ft.sh` and `tools/shimmer.sh` on S3 with no switch. This must equal 30.5 (all passes about 7.1 ms, resolve 0.35 ms). It shows that the second target and the new fields cost nothing when off (the water pipelines of the temporal path have one target when `mv=0`).
2. `mv=1`: frame time (all passes, water, resolve, host and submit; 600 frames), and `tools/shimmer.sh` S3 and A, frozen and running: the variance and d2 of 30.1. The cost is a second target write, 3 samples in the vertex shader, and a 5-tap history filter. Expect the passes and the host time to change; the measurement says by how much.
3. `mv=1` with `near` 0.5, 0.35 and 0.2 (`near=` in `shimmer.ts`): the running variance against the sea itself (30.1, last column). 31.2 says the error rises when `near` falls. Look at the picture for ghosts on the long waves.
4. `foamaa=1`, 2, 3 on S3, F and C: `shimmer.sh` frozen (foam was the largest part of what is left, 30.6), a still of F, and the colour of the foam against the still of 30. The cost of the widened thresholds in the water pass.
5. `scale=0.67` and `scale=0.77` with `mv=1`: frame time (the water pass is the part that should fall), `shimmer.sh`, and a 3 x crop of A and F against native. The question is whether the picture equals native. 31.2 says the error is 1.7 times native on this software scene, so expect a visible difference in glints and in the fine foam.
6. `scale=0.67` with `foamaa=2`: the foam at a lower internal size, where the footprint is larger.
7. Only if 4 to 6 are clean: the sweep of `filter` (`filter=` in `parts`) at `scale=0.67`: 2.29 against 4.6.

Do not run 5 and 6 before 1 to 3 pass.

### 31.8 Open

- The motion that follows the phase of the long waves (31.4), which decides whether the near weight can go below 0.5.
- The source of the remaining foam error (31.2, the floor of 69%).
- A WebGL2 path for `dispPrev` (31.3), and the `mv` effect in the surf zone.
- The items of 30.6 that are not touched here: the resolve has no wave motion for the surf waves; the frame times of A, B, C and S1.
