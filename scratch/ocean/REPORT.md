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
