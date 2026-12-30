# Shore metrics: photos and renders of the surf zone

Status: scratch, 2026-12-10. Tool: `shore.ts` (Bun, `jpeg-js`, no GPU), built on the image code of `measure.ts`. Photos: `SOURCES.md`, section "Shoreline set" (18 photos). Masks: `shore-masks/`.

Command, run in `scratch/ocean/photo-ref/`: `bun shore.ts --sheet <path to sheet-8-shore.png>`. The sheet is `scratch/ocean/results-realgpu/sheet-8-shore.png` of branch `claude/scratch-ocean-measurement` at `f4a1ccf` (read only, not copied into the tree).

## 1. Method

1. Draw regions by hand for each photo, as polygons in fractions of the image width and height: `surf` (the band that holds breaking and white water), `shallow` (clear water over sand or near the shore), `deep` (water seaward of the surf), `wet` (wet sand) and `dry` (dry sand). A photo that does not show a region has none. Files: `shore-masks/<photo>.json`. The flag `oblique` is true for a camera that looks at the horizon and false for a near-down view.
2. Resample the photo to 192 px width (box filter, linear light), as `measure.ts` does for an assumed field of view. Convert to CIELAB (D65).
3. Foam pixel: inside `surf`, `L* >= 72` and chroma `C <= 25`. A fixed threshold is used here and not the adaptive one of `measure.ts`, because foam covers more than half of the surf band in some photos and a median-based threshold then fails.
4. Compute the metrics below. A metric prints `n/a` when its regions are absent or too small (surf under 200 pixels, shallow/deep/wet/dry under 100 pixels).

## 2. Metrics

- `foamCov` (a): foam pixels over `surf` pixels.
- `edgeGrad` (a): mean central-difference gradient of `L*` (per pixel, 192 px width) over the foam boundary pixels inside `surf`. High means a sharp foam edge.
- `edgeRel` (a): `edgeGrad` divided by (mean foam `L*` minus mean non-foam `L*` in `surf`). It is the share of the foam contrast that falls on one pixel at the edge. A step edge gives 1; a soft edge gives less. It removes the effect of exposure.
- `dL`, `da`, `db` (b): mean `L*`, `a*`, `b*` of `shallow` minus the same of `deep`. Foam pixels are left out. A positive `dL` means the shallow water is lighter than the deep water.
- `wetDry` (c): mean `L*` of `wet` over mean `L*` of `dry`. Foam is not left out here. A wet band is expected below 1.
- `wbWidth` (d): for each image column that has at least 4 `surf` pixels, the count of foam pixels in the column over the image height. The metric is the median over the columns. Only for `oblique` photos. It is the foam depth of the white-water band as a share of the image height, and it depends on the camera height and pitch. A top-down view does not measure it.

## 3. Limits (read before the tables)

1. The polygons are hand-drawn rectangles and a few free polygons, drawn on the stored photos. They are my judgement and have no second reader.
2. `dL`, `da`, `db`: only 4 photos (S01, S03, S15, S17) show a clean shallow region and a clean deep region. The baseline of these three metrics is four numbers, and p10 to p90 is nearly the full range of them. In S03 the "shallow" region is the pale water behind the white water. Read them as an order of magnitude only. (S04 was removed: its water is grey churned water, not shallow against deep.)
3. `wetDry`: 8 photos. The median is 0.99, so the metric does not separate wet from dry sand here. In S13, S16 and S18 the wet band is lighter than the dry sand (1.09 to 1.27), because wet sand mirrors the sky and the foam sheen. A value below 1 was expected. I do not trust this metric until the wet band is drawn on matte wet sand only.
4. `wbWidth` depends on the camera, so the photo range is wide (0.00 to 0.62). S07 (close crop) gives 0.62.
5. The 18 photos mix wind, light and weather. A photo with strong surf (S05, S07, S16) has foam all over the surf band.
6. Sun glitter and a bright sky reflection can pass the foam test (`L* >= 72`, low chroma). It is not separated.
7. The tone curve of each photo is unknown (JPEG from the camera).

## 4. Photos: metric per photo

| name | foamCov | edgeGrad | edgeRel | dL | da | db | wetDry | wbWidth |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S01-spilling-swash-sand | 0.290 | 10.460 | 0.367 | 12.481 | -7.209 | 12.009 | 0.958 | 0.078 |
| S02-plunging-splash-wetsand | 0.354 | 7.722 | 0.254 | n/a | n/a | n/a | n/a | 0.133 |
| S03-plunging-curl-green | 0.517 | 6.453 | 0.289 | 22.957 | 0.718 | 31.776 | n/a | 0.188 |
| S04-bore-grey-pebble | 0.258 | 5.877 | 0.238 | n/a | n/a | n/a | n/a | 0.074 |
| S05-storm-bore-jetty | 0.292 | 5.505 | 0.228 | n/a | n/a | n/a | n/a | 0.108 |
| S06-spilling-rocks | 0.192 | 8.710 | 0.336 | n/a | n/a | n/a | n/a | 0.025 |
| S07-whitewater-closeup | 0.782 | 4.073 | 0.238 | n/a | n/a | n/a | n/a | 0.618 |
| S08-splash-beach-logs | 0.404 | 12.503 | 0.443 | n/a | n/a | n/a | n/a | 0.102 |
| S09-low-multi-bore | 0.725 | 7.829 | 0.419 | n/a | n/a | n/a | n/a | 0.147 |
| S10-turquoise-shorebreak | 0.533 | 8.756 | 0.330 | n/a | n/a | n/a | 0.998 | 0.094 |
| S11-elevated-rock-sand | 0.087 | 7.455 | 0.330 | n/a | n/a | n/a | n/a | 0.014 |
| S12-flat-wet-sand-band | 0.041 | 8.762 | 0.536 | n/a | n/a | n/a | n/a | 0.000 |
| S13-swash-foam-down | 0.440 | 7.418 | 0.411 | n/a | n/a | n/a | 1.088 | n/a |
| S14-drone-bore-turquoise | 0.922 | 10.414 | 0.417 | n/a | n/a | n/a | 0.958 | n/a |
| S15-drone-pastel-swash | 0.384 | 6.926 | 0.449 | 10.409 | 6.683 | 10.137 | 0.946 | n/a |
| S16-elevated-bore-sand | 0.918 | 5.009 | 0.270 | n/a | n/a | n/a | 1.098 | 0.328 |
| S17-turquoise-plunge-lowcam | 0.426 | 4.803 | 0.325 | 23.508 | -18.073 | -1.480 | 0.983 | 0.047 |
| S18-drone-wetsand-bands | 0.326 | 6.432 | 0.205 | n/a | n/a | n/a | 1.265 | n/a |

## 5. Region sizes of the photos (pixels at 192 px width)

| name | surf | shallow | deep | wet | dry |
| --- | --- | --- | --- | --- | --- |
| S01-spilling-swash-sand | 6336 | 1920 | 3072 | 1920 | 3072 |
| S02-plunging-splash-wetsand | 9792 | 0 | 0 | 3840 | 0 |
| S03-plunging-curl-green | 9408 | 3072 | 4224 | 0 | 0 |
| S04-bore-grey-pebble | 6720 | 0 | 0 | 0 | 0 |
| S05-storm-bore-jetty | 8832 | 0 | 0 | 0 | 0 |
| S06-spilling-rocks | 1632 | 1720 | 0 | 0 | 0 |
| S07-whitewater-closeup | 22080 | 0 | 0 | 0 | 0 |
| S08-splash-beach-logs | 5184 | 0 | 0 | 0 | 693 |
| S09-low-multi-bore | 4992 | 0 | 0 | 0 | 0 |
| S10-turquoise-shorebreak | 3186 | 1474 | 0 | 1925 | 1710 |
| S11-elevated-rock-sand | 6528 | 0 | 2688 | 0 | 0 |
| S12-flat-wet-sand-band | 864 | 3072 | 0 | 3456 | 0 |
| S13-swash-foam-down | 15525 | 0 | 0 | 3105 | 5130 |
| S14-drone-bore-turquoise | 4224 | 7488 | 0 | 2496 | 3840 |
| S15-drone-pastel-swash | 5184 | 2052 | 9288 | 1620 | 2052 |
| S16-elevated-bore-sand | 8640 | 0 | 4992 | 1536 | 2304 |
| S17-turquoise-plunge-lowcam | 2934 | 2496 | 480 | 1206 | 2010 |
| S18-drone-wetsand-bands | 11136 | 0 | 5568 | 1920 | 4224 |

## 6. Baseline: median and 10 to 90 % range over the photos

| metric | n | median | p10 | p90 | min | max |
| --- | --- | --- | --- | --- | --- | --- |
| foamCov | 18 | 0.394 | 0.161 | 0.823 | 0.041 | 0.922 |
| edgeGrad | 18 | 7.437 | 4.947 | 10.428 | 4.073 | 12.503 |
| edgeRel | 18 | 0.330 | 0.235 | 0.445 | 0.205 | 0.536 |
| dL | 4 | 17.719 | 11.030 | 23.343 | 10.409 | 23.508 |
| da | 4 | -3.246 | -14.814 | 4.893 | -18.073 | 6.683 |
| db | 4 | 11.073 | 2.005 | 25.846 | -1.480 | 31.776 |
| wetDry | 8 | 0.991 | 0.954 | 1.148 | 0.946 | 1.265 |
| wbWidth | 14 | 0.098 | 0.017 | 0.286 | 0.000 | 0.618 |

Quantiles use linear interpolation (type 7). With 4 to 18 photos per metric the p10 and p90 are close to the min and the max.

## 7. Renders of sheet-8-shore

| name | foamCov | edgeGrad | edgeRel | dL | da | db | wetDry | wbWidth |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V1-before | 0.056 | 5.273 | 0.242 | 7.703 | 12.015 | -0.870 | n/a | 0.000 |
| V1-after | 0.250 | 7.234 | 0.304 | 6.442 | 10.627 | -0.673 | n/a | 0.083 |
| V2-before | 0.108 | 8.573 | 0.373 | -1.504 | 5.032 | -0.447 | n/a | 0.037 |
| V2-after | 0.007 | 11.916 | 0.396 | 3.885 | 6.090 | -1.483 | n/a | 0.000 |
| V3-before | 0.103 | 5.411 | 0.277 | 1.344 | 3.739 | 10.562 | n/a | 0.019 |
| V3-after | 0.164 | 6.334 | 0.263 | -5.070 | 0.482 | 9.279 | n/a | 0.037 |

## 8. Renders against the photo range (p10 to p90)

| name | foamCov | edgeGrad | edgeRel | dL | da | db | wetDry | wbWidth |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V1-before | below | in | in | below | ABOVE | below | n/a | below |
| V1-after | in | in | in | below | ABOVE | below | n/a | in |
| V2-before | below | in | in | below | ABOVE | below | n/a | in |
| V2-after | below | ABOVE | in | below | ABOVE | below | n/a | below |
| V3-before | below | in | in | below | in | in | n/a | in |
| V3-after | in | in | in | below | in | in | n/a | in |

## 9. Region sizes of the renders

| name | surf | shallow | deep | wet | dry |
| --- | --- | --- | --- | --- | --- |
| V1-before | 7280 | 266 | 1694 | 0 | 0 |
| V1-after | 7280 | 266 | 1694 | 0 | 0 |
| V2-before | 9024 | 945 | 2156 | 0 | 0 |
| V2-after | 9024 | 945 | 2156 | 0 | 0 |
| V3-before | 11487 | 1188 | 1056 | 0 | 399 |
| V3-after | 11487 | 1188 | 1056 | 0 | 399 |

## 10. Our renders against the photos

Source: `sheet-8-shore.png`, 1284 x 1092, six panels of 640 x 360 with 4 px black separators. Left column = before part 5, right column = after. The three rows are three views, called V1 (top), V2 (middle) and V3 (bottom) here; V1 and V3 have a beach on the right, V2 shows a sand island. Masks: `shore-masks/sheet-8-shore-V1.json` to `-V3.json`. The same polygons are used for the left and the right panel of a view. Each panel is resampled to 192 px width.

Facts from section 8:

1. `foamCov` is below the photo range in 4 of 6 panels (V1-before 0.06, V2-before 0.11, V2-after 0.01, V3-before 0.10). The photo p10 is 0.16. In V1-after (0.25) and V3-after (0.16) it is inside the range, at the low end. V2-after has almost no foam (0.007).
2. `edgeGrad` is inside the range in 5 of 6 panels and above it in V2-after (11.9; photo p90 10.4). That panel has few foam pixels, so its edge value rests on a small sample.
3. `edgeRel` is inside the range in all 6 panels (0.24 to 0.40). The foam edge of the renders is not sharper or softer than the photos.
4. `dL` is below the photo range in all 6 panels (renders -5.1 to +7.7; photos p10 11.0). `db` is below it in 4 of 6 (V1 and V2; renders about -1 to 0; photos p10 2.0, median 11.1). `da` is above it in the 4 panels of V1 and V2 (+5 to +12; photo p90 4.9). In the renders the shallow water is not lighter than the deep water, and it is less yellow and more red than in the photos. The photo baseline has four numbers (limit 2), so this is weak evidence. The shallow region of V1 is small (266 pixels).
5. `wbWidth` is below the range in 2 panels (V1-before 0.00, V2-after 0.00) and inside it in 4. The photo p10 is 0.017, so "inside" is easy to reach.
6. `wetDry` is `n/a` for all six panels: the sheet shows no wet-sand band that I could draw, and the dry sand polygon exists only in V3.

Inference (not measured): the largest gap is foam coverage. The renders before part 5 have too little foam in the surf band; part 5 raises it in V1 and V3 and lowers it in V2.

## 11. What this does not show

1. Whether a render looks like a photo. The metrics are measures of foam and colour only.
2. The glitter: the render panels V1 and V3 carry a bright sun glitter column. The polygons of V1 and V3 stay to the right of it, but in V1-after the glitter reaches into the surf polygon and can add false foam pixels.
3. The photo baseline has no photo with a scene like V2 (island with a shallow sand bank at distance).
