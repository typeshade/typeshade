# Baseline: photos against renders of the scratch ocean

Date: 2026-12-10. Tool: `measure.ts` (Bun 1.4.4, `jpeg-js` 0.4.4, no GPU). Metrics: `METRICS.md`. Photos: `SOURCES.md`. Base commit of the branch: `8dae03a`; the commit that adds this file carries the final `measure.ts`.

Commands (run in `scratch/ocean/`):

1. `bun photo-ref/measure.ts --photos --sheet results-realgpu/sheet-4c2-A-to-D.png --stills results-realgpu` (table 1)
2. `bun photo-ref/measure.ts --photos --stills results-realgpu --width 480` (table 2)

Render inputs (what I measured, and what I did not):

- `still-A` to `still-D`: `results-realgpu/still-6-before-A.png` to `-D.png`, 1920 x 1080. These are the full-size present-path stills (foam on). Mask: `masks/still-*.json`, from just below the horizon to the bottom. Horizon rows read by eye from the images.
- `render-X-present`, `render-X-reference`: the two left tiles of each row of `results-realgpu/sheet-4c2-A-to-D.png` (576 x 324 px, each box-reduced 3 times to 192 x 108). The third column (diff) is not measured. The tiles come from the error-map run of section 17 of `REPORT.md`; the reference tile is a path-traced image with Monte Carlo noise and no foam model.
- The tiles and the stills are different products. The tile of the present path in scene B has `g1g4` 0.53 and the still has 1.02 at the same width. I did not find the cause. Read the stills as the picture the owner sees, and the tiles as the error-map pair.
- Winds: A and B 12 m/s, C 18 m/s, D 8 m/s (`REPORT.md` section 13.3). Field of view of the renders: vertical 0.9 rad, 16:9, horizontal 81.4 degrees (`errormap.ts` default `fov`, not re-read from each manifest).
- Photos: 13 files of `img/`, field of view unknown, so each photo is resampled to the same pixel width as the render (192 or 480), `fov = assumed`.
- Not measured: the other 114 PNGs of `results-realgpu/` (all 192 x 108 error maps and diffs).

Columns: `L a b C` mean CIELAB and chroma; `sdL`, `sdAB` spread; `g1 g2 g4` gradient energy of `L*` at 1, 2, 4 pixels; `g1g4 = g1/g4`; `g1rel = g1/sdL`; `foamFrac foamL foamSdL edgeGrad perimArea isoRatio` foam metrics. Band = third of the mask rows (far, mid, near) or `all`.

## Table 1: width 192 (render pixel density)

| name | band | n | fov | L | a | b | C | sdL | sdAB | g1 | g2 | g4 | g1g4 | g1rel | foamFrac | foamL | foamSdL | edgeGrad | perimArea | isoRatio |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A1-malapascua-lagoon | far | 3300 | assumed | 63.78 | -16.81 | -6.89 | 18.65 | 6.21 | 4.62 | 1.58 | 2.03 | 2.68 | 0.590 | 0.254 | 0 |  |  |  |  |  |
| A1-malapascua-lagoon | mid | 3648 | assumed | 70.57 | -17.53 | -4.21 | 18.20 | 2.64 | 2.73 | 1.21 | 1.01 | 1.04 | 1.16 | 0.459 | 0 |  |  |  |  |  |
| A1-malapascua-lagoon | near | 3648 | assumed | 72.15 | -16.25 | -3.41 | 16.82 | 3.13 | 2.97 | 1.82 | 1.59 | 1.17 | 1.55 | 0.581 | 0 |  |  |  |  |  |
| A1-malapascua-lagoon | all | 10596 | assumed | 69.00 | -16.86 | -4.77 | 17.86 | 5.53 | 3.83 | 1.53 | 1.50 | 1.54 | 0.992 | 0.277 | 0 |  |  |  |  |  |
| A2-malapascua-beach | far | 3471 | assumed | 65.76 | -12.57 | -5.53 | 14.79 | 7.26 | 6.16 | 2.66 | 2.31 | 2.04 | 1.31 | 0.366 | 0.007 | 92.07 | 1.39 | 11.22 | 2.20 | 1.16 |
| A2-malapascua-beach | mid | 3648 | assumed | 65.71 | -14.86 | -3.90 | 15.83 | 4.42 | 4.30 | 2.62 | 2.19 | 1.64 | 1.60 | 0.592 | 0 |  |  |  |  |  |
| A2-malapascua-beach | near | 3648 | assumed | 64.09 | -15.73 | -2.58 | 16.43 | 5.05 | 4.35 | 3.13 | 2.78 | 2.37 | 1.32 | 0.619 | 0 |  |  |  |  |  |
| A2-malapascua-beach | all | 10767 | assumed | 65.18 | -14.42 | -3.98 | 15.70 | 5.73 | 5.30 | 2.80 | 2.42 | 1.98 | 1.41 | 0.488 | 0.002 | 92.07 | 1.39 | 11.22 | 2.20 | 1.16 |
| A3-playa-estayns | far | 5965 | assumed | 63.51 | -0.866 | -16.41 | 16.67 | 8.60 | 5.84 | 2.82 | 2.09 | 2.08 | 1.36 | 0.328 | 0.000 |  |  |  |  |  |
| A3-playa-estayns | mid | 6528 | assumed | 46.79 | 0.337 | -3.94 | 8.89 | 15.95 | 9.77 | 7.19 | 5.70 | 4.73 | 1.52 | 0.450 | 0.001 |  |  |  |  |  |
| A3-playa-estayns | near | 6528 | assumed | 41.18 | -0.500 | 9.17 | 11.35 | 21.84 | 9.93 | 9.90 | 8.47 | 7.21 | 1.37 | 0.453 | 0.006 | 83.23 | 2.58 | 14.09 | 3.55 | n/a |
| A3-playa-estayns | all | 19021 | assumed | 50.11 | -0.327 | -3.35 | 12.18 | 19.02 | 13.60 | 6.76 | 5.53 | 4.76 | 1.42 | 0.355 | 0.002 | 83.14 | 2.59 | 13.47 | 3.62 | n/a |
| BC1-ifremer-42171 | far | 6912 | assumed | 47.25 | -5.17 | -20.75 | 21.46 | 9.27 | 5.00 | 4.68 | 4.41 | 3.92 | 1.19 | 0.504 | 0.035 | 81.15 | 8.77 | 14.35 | 2 | 2.40 |
| BC1-ifremer-42171 | mid | 6912 | assumed | 42.03 | -5.65 | -22.24 | 23.00 | 6.12 | 3.60 | 3.77 | 3.13 | 2.77 | 1.36 | 0.616 | 0.002 | 73.55 | 2.48 | 13.21 | 3.47 | n/a |
| BC1-ifremer-42171 | near | 6912 | assumed | 45.79 | -4.90 | -22.87 | 23.43 | 7.01 | 3.63 | 3.80 | 3.16 | 2.99 | 1.27 | 0.542 | 0.005 | 74.16 | 3.18 | 9.99 | 2.97 | 1.49 |
| BC1-ifremer-42171 | all | 20736 | assumed | 45.02 | -5.24 | -21.95 | 22.63 | 7.90 | 4.23 | 4.08 | 3.56 | 3.21 | 1.27 | 0.517 | 0.014 | 79.87 | 8.51 | 13.52 | 2.20 | 2.36 |
| BC2-ifremer-42175 | far | 5376 | assumed | 46.80 | -2.56 | -8.84 | 9.93 | 19.57 | 6.61 | 8.08 | 9.72 | 10.86 | 0.744 | 0.413 | 0.156 | 85.37 | 8.44 | 18.28 | 0.939 | 2.91 |
| BC2-ifremer-42175 | mid | 5184 | assumed | 34.75 | -3.20 | -15.22 | 15.62 | 6.85 | 3.13 | 3.60 | 3.23 | 3.08 | 1.17 | 0.526 | 0.002 | 84.21 | 8.32 | 22.35 | 1.67 | 2.51 |
| BC2-ifremer-42175 | near | 5184 | assumed | 32.79 | -3.00 | -16.48 | 16.79 | 5.25 | 2.49 | 3.31 | 2.79 | 2.42 | 1.37 | 0.632 | 0.000 |  |  |  |  |  |
| BC2-ifremer-42175 | all | 15744 | assumed | 38.22 | -2.91 | -13.46 | 14.06 | 13.93 | 5.62 | 5.02 | 5.25 | 5.40 | 0.930 | 0.360 | 0.054 | 85.33 | 8.45 | 18.42 | 0.957 | 2.91 |
| BC3-ifremer-42177 | far | 4800 | assumed | 42.06 | -1.47 | -10.21 | 10.43 | 9.42 | 3.81 | 4.99 | 4.73 | 4.91 | 1.02 | 0.530 | 0.023 | 80.49 | 7.59 | 16.91 | 1.95 | 2.13 |
| BC3-ifremer-42177 | mid | 4608 | assumed | 38.34 | -2.17 | -10.75 | 11.27 | 11.18 | 4.63 | 5.46 | 5.29 | 4.95 | 1.10 | 0.489 | 0.032 | 82.44 | 8.01 | 19.50 | 1.49 | 2.31 |
| BC3-ifremer-42177 | near | 4608 | assumed | 35.27 | -2.28 | -11.60 | 12.11 | 10.03 | 4.59 | 4.73 | 5.02 | 4.93 | 0.959 | 0.471 | 0.018 | 80.01 | 7.80 | 17.14 | 1.88 | 2.03 |
| BC3-ifremer-42177 | all | 14016 | assumed | 38.61 | -1.97 | -10.84 | 11.26 | 10.60 | 4.40 | 5.07 | 5.02 | 4.93 | 1.03 | 0.478 | 0.024 | 81.22 | 7.90 | 18.00 | 1.73 | 2.21 |
| BC4-ifremer-23521 | far | 8256 | assumed | 55.49 | -2.72 | -3.92 | 4.99 | 9.45 | 2.31 | 4.09 | 3.54 | 2.97 | 1.38 | 0.433 | 0.041 | 75.81 | 3.71 | 7.47 | 2.59 | 1.77 |
| BC4-ifremer-23521 | mid | 8256 | assumed | 44.43 | -3.45 | -3.10 | 4.99 | 12.34 | 2.60 | 5.90 | 5.19 | 4.42 | 1.34 | 0.478 | 0.018 | 75.12 | 3.20 | 11.00 | 2.74 | 1.84 |
| BC4-ifremer-23521 | near | 8064 | assumed | 36.51 | -3.53 | -2.39 | 4.62 | 13.28 | 2.52 | 7.50 | 6.13 | 4.96 | 1.51 | 0.565 | 0.009 | 76.12 | 4.03 | 14.47 | 3.25 | 1.96 |
| BC4-ifremer-23521 | all | 24576 | assumed | 45.55 | -3.23 | -3.14 | 4.87 | 14.12 | 2.58 | 5.82 | 4.95 | 4.12 | 1.41 | 0.412 | 0.022 | 75.66 | 3.65 | 9.48 | 2.71 | 1.80 |
| D1-noaa-corp2735 | far | 4416 | assumed | 43.29 | 3.30 | -2.31 | 4.49 | 10.04 | 2.43 | 2.06 | 1.83 | 2.09 | 0.986 | 0.205 | 0 |  |  |  |  |  |
| D1-noaa-corp2735 | mid | 4416 | assumed | 36.84 | 4.23 | -2.55 | 5.30 | 9.51 | 2.58 | 2.89 | 2.48 | 2.48 | 1.16 | 0.303 | 0 |  |  |  |  |  |
| D1-noaa-corp2735 | near | 4416 | assumed | 23.48 | 5.87 | -4.69 | 7.71 | 10.79 | 3.47 | 3.85 | 3.92 | 4.26 | 0.904 | 0.357 | 0 |  |  |  |  |  |
| D1-noaa-corp2735 | all | 13248 | assumed | 34.54 | 4.47 | -3.19 | 5.84 | 13.06 | 3.24 | 2.93 | 2.73 | 2.91 | 1.01 | 0.225 | 0 |  |  |  |  |  |
| D2-ifremer-50834 | far | 3264 | assumed | 39.99 | -0.268 | -4.84 | 9.63 | 11.43 | 9.39 | 3.26 | 4.07 | 6.04 | 0.540 | 0.285 | 0.011 | 72.88 | 1.98 | 11.25 | 1.89 | 1.23 |
| D2-ifremer-50834 | mid | 3264 | assumed | 26.93 | -0.877 | -8.43 | 8.52 | 4.83 | 1.88 | 2.07 | 1.78 | 2.64 | 0.785 | 0.429 | 0 |  |  |  |  |  |
| D2-ifremer-50834 | near | 3072 | assumed | 15.58 | -0.064 | -6.07 | 6.13 | 5.27 | 1.93 | 2.63 | 2.31 | 2.99 | 0.877 | 0.498 | 0 |  |  |  |  |  |
| D2-ifremer-50834 | all | 9600 | assumed | 27.74 | -0.410 | -6.45 | 8.13 | 12.64 | 5.90 | 2.64 | 2.69 | 3.79 | 0.697 | 0.209 | 0.004 | 72.88 | 1.98 | 11.25 | 1.89 | 1.23 |
| D3-north-atlantic-sunset | far | 3264 | assumed | 20.45 | 3.78 | 0.204 | 7.64 | 6.00 | 7.61 | 1.87 | 1.79 | 1.71 | 1.09 | 0.312 | 0 |  |  |  |  |  |
| D3-north-atlantic-sunset | mid | 3072 | assumed | 18.02 | 2.47 | 2.86 | 6.52 | 6.39 | 6.62 | 2.83 | 1.73 | 1.50 | 1.88 | 0.444 | 0 |  |  |  |  |  |
| D3-north-atlantic-sunset | near | 3072 | assumed | 11.85 | 2.04 | 2.83 | 5.24 | 6.76 | 5.54 | 3.37 | 2.28 | 2.28 | 1.48 | 0.499 | 0 |  |  |  |  |  |
| D3-north-atlantic-sunset | all | 9408 | assumed | 16.85 | 2.79 | 1.93 | 6.49 | 7.34 | 6.82 | 2.68 | 1.92 | 1.80 | 1.49 | 0.365 | 0 |  |  |  |  |  |
| D4-noaa-corp2750 | far | 1920 | assumed | 5.66 | 4.96 | -2.03 | 5.42 | 2.52 | 2.56 | 0.738 | 1.29 | 2.06 | 0.359 | 0.293 | 0 |  |  |  |  |  |
| D4-noaa-corp2750 | mid | 1920 | assumed | 2.98 | 2.76 | -1.43 | 3.15 | 0.694 | 0.727 | 0.447 | 0.336 | 0.375 | 1.19 | 0.644 | 0 |  |  |  |  |  |
| D4-noaa-corp2750 | near | 1920 | assumed | 2.69 | 2.66 | -1.55 | 3.12 | 0.967 | 0.743 | 0.618 | 0.496 | 0.350 | 1.76 | 0.639 | 0 |  |  |  |  |  |
| D4-noaa-corp2750 | all | 5760 | assumed | 3.78 | 3.46 | -1.67 | 3.90 | 2.09 | 1.94 | 0.595 | 0.680 | 0.827 | 0.720 | 0.285 | 0 |  |  |  |  |  |
| F1-noaa-fly01030 | far | 9216 | assumed | 59.23 | -3.58 | -20.67 | 20.99 | 1.84 | 1.97 | 0.859 | 0.738 | 0.602 | 1.43 | 0.466 | 0.000 |  |  |  |  |  |
| F1-noaa-fly01030 | mid | 9216 | assumed | 59.81 | -3.98 | -19.06 | 19.50 | 2.28 | 1.82 | 0.994 | 0.877 | 0.762 | 1.31 | 0.436 | 0.001 |  |  |  |  |  |
| F1-noaa-fly01030 | near | 9216 | assumed | 60.83 | -3.26 | -15.21 | 15.58 | 2.49 | 2.09 | 0.945 | 0.885 | 0.819 | 1.15 | 0.380 | 0.001 | 89.06 | 3.70 | 12.72 | 3.10 | n/a |
| F1-noaa-fly01030 | all | 27648 | assumed | 59.96 | -3.61 | -18.31 | 18.69 | 2.32 | 3.03 | 0.933 | 0.834 | 0.729 | 1.28 | 0.403 | 0.001 | 87.94 | 3.30 | 12.46 | 3.21 | n/a |
| F2-noaa-ship1175 | far | 3206 | assumed | 67.76 | -2.35 | -6.78 | 7.45 | 11.49 | 3.18 | 3.97 | 4.66 | 5.36 | 0.741 | 0.345 | 0.083 | 88.42 | 5.93 | 12.02 | 1.09 | 2.61 |
| F2-noaa-ship1175 | mid | 3507 | assumed | 51.17 | -3.51 | -6.16 | 8.93 | 13.27 | 7.43 | 6.53 | 6.42 | 6.32 | 1.03 | 0.492 | 0.051 | 86.58 | 5.25 | 12.83 | 1.61 | 2.68 |
| F2-noaa-ship1175 | near | 2929 | assumed | 48.47 | -3.11 | -3.83 | 9.78 | 13.82 | 9.35 | 6.08 | 5.84 | 6.07 | 1.00 | 0.440 | 0.023 | 86.43 | 6.03 | 12.85 | 2.31 | 1.24 |
| F2-noaa-ship1175 | all | 9642 | assumed | 55.87 | -3.00 | -5.66 | 8.70 | 15.42 | 7.19 | 5.56 | 5.68 | 5.95 | 0.934 | 0.360 | 0.053 | 87.51 | 5.80 | 12.51 | 1.43 | 2.44 |
| render-A-present | far | 4032 | set | 24.32 | -13.17 | -5.64 | 14.56 | 5.07 | 3.47 | 2.72 | 1.80 | 1.79 | 1.52 | 0.535 | 0 |  |  |  |  |  |
| render-A-present | mid | 4032 | set | 20.68 | -15.31 | -2.23 | 15.64 | 4.05 | 3.49 | 3.03 | 2.08 | 1.38 | 2.19 | 0.750 | 0 |  |  |  |  |  |
| render-A-present | near | 3840 | set | 19.88 | -16.94 | 0.820 | 17.03 | 4.05 | 3.35 | 2.88 | 2.47 | 1.93 | 1.49 | 0.710 | 0 |  |  |  |  |  |
| render-A-present | all | 11904 | set | 21.66 | -15.11 | -2.40 | 15.72 | 4.83 | 4.59 | 2.88 | 2.11 | 1.67 | 1.72 | 0.596 | 0 |  |  |  |  |  |
| render-A-reference | far | 4032 | set | 21.01 | -11.99 | -6.31 | 13.84 | 4.71 | 3.38 | 2.89 | 1.73 | 1.59 | 1.82 | 0.615 | 0 |  |  |  |  |  |
| render-A-reference | mid | 4032 | set | 18.93 | -14.50 | -2.42 | 14.91 | 3.99 | 3.55 | 3.27 | 1.70 | 1.02 | 3.20 | 0.818 | 0 |  |  |  |  |  |
| render-A-reference | near | 3840 | set | 18.95 | -16.32 | 0.331 | 16.44 | 4.44 | 3.57 | 3.64 | 1.87 | 1.30 | 2.80 | 0.819 | 0 |  |  |  |  |  |
| render-A-reference | all | 11904 | set | 19.64 | -14.24 | -2.85 | 15.04 | 4.50 | 4.77 | 3.26 | 1.77 | 1.28 | 2.54 | 0.725 | 0 |  |  |  |  |  |
| render-B-present | far | 4416 | set | 10.70 | -1.63 | -10.66 | 10.83 | 2.82 | 1.39 | 0.695 | 0.893 | 1.34 | 0.518 | 0.247 | 0 |  |  |  |  |  |
| render-B-present | mid | 4224 | set | 6.77 | -0.857 | -8.84 | 8.99 | 4.07 | 2.35 | 1.25 | 1.77 | 2.17 | 0.576 | 0.307 | 0 |  |  |  |  |  |
| render-B-present | near | 4224 | set | 2.80 | -0.053 | -5.78 | 5.79 | 1.96 | 2.02 | 0.356 | 0.560 | 0.750 | 0.474 | 0.182 | 0 |  |  |  |  |  |
| render-B-present | all | 12864 | set | 6.82 | -0.857 | -8.46 | 8.57 | 4.46 | 2.88 | 0.774 | 1.09 | 1.47 | 0.526 | 0.173 | 0 |  |  |  |  |  |
| render-B-reference | far | 4416 | set | 8.35 | -0.581 | -10.81 | 10.96 | 3.92 | 4.55 | 2.81 | 1.74 | 1.25 | 2.24 | 0.717 | 0 |  |  |  |  |  |
| render-B-reference | mid | 4224 | set | 6.31 | -0.651 | -8.26 | 8.47 | 3.97 | 5.36 | 2.64 | 1.71 | 1.41 | 1.88 | 0.665 | 0 |  |  |  |  |  |
| render-B-reference | near | 4224 | set | 3.46 | -0.088 | -6.38 | 6.54 | 3.22 | 6.05 | 2.31 | 1.34 | 0.896 | 2.58 | 0.716 | 0 |  |  |  |  |  |
| render-B-reference | all | 12864 | set | 6.07 | -0.442 | -8.52 | 8.69 | 4.23 | 5.66 | 2.59 | 1.60 | 1.20 | 2.16 | 0.612 | 0 |  |  |  |  |  |
| render-C-present | far | 4416 | set | 10.01 | 0.606 | -14.91 | 14.94 | 1.75 | 0.931 | 0.544 | 0.710 | 1.00 | 0.542 | 0.310 | 0 |  |  |  |  |  |
| render-C-present | mid | 4224 | set | 8.13 | 0.584 | -13.64 | 13.69 | 3.15 | 1.76 | 1.12 | 1.47 | 1.81 | 0.620 | 0.356 | 0 |  |  |  |  |  |
| render-C-present | near | 4224 | set | 4.87 | 1.06 | -11.43 | 11.49 | 3.37 | 1.96 | 0.466 | 0.717 | 0.945 | 0.493 | 0.139 | 0 |  |  |  |  |  |
| render-C-present | all | 12864 | set | 7.70 | 0.750 | -13.35 | 13.40 | 3.54 | 2.17 | 0.714 | 0.979 | 1.29 | 0.556 | 0.202 | 0 |  |  |  |  |  |
| render-C-reference | far | 4416 | set | 8.36 | 1.28 | -14.33 | 14.56 | 4.60 | 7.20 | 3.85 | 2.10 | 1.31 | 2.94 | 0.836 | 0 |  |  |  |  |  |
| render-C-reference | mid | 4224 | set | 7.54 | 0.761 | -12.14 | 12.36 | 4.65 | 7.64 | 3.67 | 2.11 | 1.40 | 2.63 | 0.790 | 0 |  |  |  |  |  |
| render-C-reference | near | 4224 | set | 5.60 | 1.11 | -10.68 | 10.94 | 4.93 | 8.90 | 3.78 | 2.06 | 1.18 | 3.20 | 0.767 | 0 |  |  |  |  |  |
| render-C-reference | all | 12864 | set | 7.19 | 1.06 | -12.41 | 12.65 | 4.87 | 8.08 | 3.77 | 2.09 | 1.30 | 2.89 | 0.774 | 0 |  |  |  |  |  |
| render-D-present | far | 3840 | set | 9.97 | -4.74 | 4.81 | 7.06 | 3.68 | 3.83 | 1.31 | 1.88 | 2.32 | 0.566 | 0.357 | 0 |  |  |  |  |  |
| render-D-present | mid | 3648 | set | 4.15 | -2.28 | 1.01 | 2.66 | 2.72 | 2.49 | 0.930 | 1.24 | 1.52 | 0.611 | 0.342 | 0 |  |  |  |  |  |
| render-D-present | near | 3648 | set | 1.72 | -0.848 | 0.083 | 0.950 | 1.10 | 0.813 | 0.296 | 0.542 | 0.858 | 0.345 | 0.269 | 0 |  |  |  |  |  |
| render-D-present | all | 11136 | set | 5.36 | -2.66 | 2.02 | 3.62 | 4.43 | 3.76 | 0.856 | 1.23 | 1.58 | 0.543 | 0.193 | 0 |  |  |  |  |  |
| render-D-reference | far | 3840 | set | 8.01 | -4.26 | 2.52 | 5.15 | 3.09 | 2.72 | 1.75 | 1.78 | 1.75 | 0.999 | 0.564 | 0 |  |  |  |  |  |
| render-D-reference | mid | 3648 | set | 4.00 | -2.15 | 1.24 | 2.67 | 2.54 | 2.46 | 0.909 | 1.04 | 1.24 | 0.733 | 0.358 | 0 |  |  |  |  |  |
| render-D-reference | near | 3648 | set | 1.77 | -0.908 | 0.161 | 1.03 | 0.910 | 0.857 | 0.352 | 0.458 | 0.629 | 0.560 | 0.387 | 0 |  |  |  |  |  |
| render-D-reference | all | 11136 | set | 4.65 | -2.47 | 1.33 | 2.99 | 3.53 | 2.76 | 1.01 | 1.10 | 1.22 | 0.832 | 0.287 | 0 |  |  |  |  |  |
| still-A | far | 4032 | set | 32.29 | -10.48 | -2.82 | 11.53 | 9.77 | 5.13 | 3.89 | 5.02 | 5.94 | 0.655 | 0.398 | 0 |  |  |  |  |  |
| still-A | mid | 4032 | set | 22.81 | -14.35 | -1.88 | 14.69 | 5.74 | 4.06 | 3.35 | 2.77 | 2.36 | 1.42 | 0.584 | 0 |  |  |  |  |  |
| still-A | near | 4032 | set | 20.54 | -16.68 | 0.866 | 16.84 | 5.67 | 3.51 | 2.58 | 2.79 | 2.78 | 0.928 | 0.455 | 0 |  |  |  |  |  |
| still-A | all | 12096 | set | 25.22 | -13.84 | -1.28 | 14.35 | 8.91 | 5.23 | 3.28 | 3.50 | 3.60 | 0.910 | 0.368 | 0 |  |  |  |  |  |
| still-B | far | 4416 | set | 12.39 | -1.70 | -10.12 | 10.34 | 4.38 | 2.25 | 2.46 | 2.13 | 1.92 | 1.28 | 0.562 | 0 |  |  |  |  |  |
| still-B | mid | 4416 | set | 8.66 | -1.46 | -8.71 | 8.95 | 4.95 | 2.23 | 2.34 | 2.38 | 2.44 | 0.960 | 0.473 | 0 |  |  |  |  |  |
| still-B | near | 4224 | set | 3.31 | -0.233 | -5.88 | 5.91 | 2.98 | 2.05 | 0.901 | 0.983 | 1.16 | 0.780 | 0.302 | 0 |  |  |  |  |  |
| still-B | all | 13056 | set | 8.19 | -1.14 | -8.27 | 8.44 | 5.60 | 2.87 | 1.92 | 1.86 | 1.89 | 1.02 | 0.343 | 0 |  |  |  |  |  |
| still-C | far | 4416 | set | 14.64 | 0.164 | -12.66 | 12.70 | 7.65 | 3.70 | 4.07 | 3.67 | 3.28 | 1.24 | 0.532 | 0 |  |  |  |  |  |
| still-C | mid | 4416 | set | 9.66 | 0.149 | -13.30 | 13.35 | 4.51 | 1.77 | 2.04 | 2.08 | 2.11 | 0.965 | 0.452 | 0 |  |  |  |  |  |
| still-C | near | 4224 | set | 6.10 | 0.890 | -11.23 | 11.35 | 8.11 | 2.53 | 1.46 | 1.82 | 2.04 | 0.713 | 0.180 | 0.008 | 73.22 | 1.56 | 17.41 | 0.875 | 1.40 |
| still-C | all | 13056 | set | 10.19 | 0.394 | -12.41 | 12.48 | 7.76 | 2.93 | 2.53 | 2.52 | 2.46 | 1.03 | 0.326 | 0.002 | 73.22 | 1.56 | 17.41 | 0.875 | 1.40 |
| still-D | far | 3840 | set | 11.63 | -5.05 | 5.39 | 7.64 | 4.14 | 3.60 | 2.29 | 2.33 | 2.40 | 0.951 | 0.552 | 0 |  |  |  |  |  |
| still-D | mid | 3648 | set | 6.12 | -2.88 | 2.88 | 4.39 | 4.83 | 4.35 | 2.25 | 2.27 | 2.33 | 0.965 | 0.465 | 0 |  |  |  |  |  |
| still-D | near | 3648 | set | 2.18 | -1.10 | 0.530 | 1.41 | 2.08 | 1.98 | 0.959 | 1.12 | 1.32 | 0.724 | 0.462 | 0 |  |  |  |  |  |
| still-D | all | 11136 | set | 6.73 | -3.05 | 2.97 | 4.54 | 5.49 | 4.31 | 1.85 | 1.93 | 2.05 | 0.900 | 0.336 | 0 |  |  |  |  |  |

## Table 2: width 480 (photos and stills only; finer detail)

| name | band | n | fov | L | a | b | C | sdL | sdAB | g1 | g2 | g4 | g1g4 | g1rel | foamFrac | foamL | foamSdL | edgeGrad | perimArea | isoRatio |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A1-malapascua-lagoon | far | 19920 | assumed | 63.86 | -16.93 | -6.84 | 18.82 | 6.10 | 4.94 | 1.82 | 1.58 | 1.71 | 1.07 | 0.299 | 0.000 |  |  |  |  |  |
| A1-malapascua-lagoon | mid | 23040 | assumed | 70.48 | -17.55 | -4.23 | 18.30 | 3.16 | 3.22 | 1.57 | 1.27 | 1.06 | 1.48 | 0.497 | 0 |  |  |  |  |  |
| A1-malapascua-lagoon | near | 23040 | assumed | 72.08 | -16.27 | -3.43 | 16.91 | 4.04 | 3.46 | 2.42 | 1.89 | 1.66 | 1.45 | 0.598 | 0 |  |  |  |  |  |
| A1-malapascua-lagoon | all | 66000 | assumed | 69.04 | -16.91 | -4.74 | 17.97 | 5.70 | 4.18 | 1.94 | 1.57 | 1.45 | 1.33 | 0.340 | 0.000 |  |  |  |  |  |
| A2-malapascua-beach | far | 21048 | assumed | 65.59 | -12.72 | -5.50 | 15.02 | 7.95 | 6.46 | 3.25 | 2.74 | 2.39 | 1.36 | 0.408 | 0.012 | 93.30 | 1.69 | 7.28 | 1.65 | 3.39 |
| A2-malapascua-beach | mid | 23040 | assumed | 65.58 | -14.90 | -3.89 | 16.00 | 5.65 | 4.90 | 3.35 | 2.73 | 2.33 | 1.44 | 0.593 | 0 |  |  |  |  |  |
| A2-malapascua-beach | near | 23040 | assumed | 63.91 | -15.78 | -2.60 | 16.59 | 6.38 | 4.84 | 3.77 | 3.23 | 2.89 | 1.30 | 0.590 | 0.001 | 92.60 | 1.92 | 9.17 | 2.47 | 1.44 |
| A2-malapascua-beach | all | 67128 | assumed | 65.01 | -14.52 | -3.95 | 15.89 | 6.74 | 5.69 | 3.46 | 2.90 | 2.53 | 1.37 | 0.514 | 0.004 | 93.26 | 1.72 | 7.49 | 1.70 | 3.27 |
| A3-playa-estayns | far | 37938 | assumed | 62.90 | -0.820 | -16.39 | 16.92 | 10.95 | 6.89 | 5.36 | 3.53 | 2.50 | 2.15 | 0.490 | 0.055 | 80.28 | 2.13 | 6.05 | 2.94 | 1.81 |
| A3-playa-estayns | mid | 40800 | assumed | 44.74 | 0.525 | -3.88 | 10.67 | 19.28 | 11.87 | 9.98 | 7.92 | 6.32 | 1.58 | 0.518 | 0.028 | 82.91 | 4.32 | 14.32 | 3.19 | 1.66 |
| A3-playa-estayns | near | 40320 | assumed | 38.95 | -0.292 | 9.18 | 12.09 | 24.48 | 11.56 | 11.52 | 10.04 | 8.81 | 1.31 | 0.471 | 0.040 | 84.61 | 5.12 | 17.98 | 3.10 | 1.67 |
| A3-playa-estayns | all | 119058 | assumed | 48.57 | -0.180 | -3.44 | 13.14 | 21.69 | 14.71 | 9.04 | 7.25 | 5.95 | 1.52 | 0.417 | 0.041 | 82.35 | 4.33 | 12.10 | 3.06 | 1.74 |
| BC1-ifremer-42171 | far | 43200 | assumed | 46.64 | -5.21 | -21.03 | 21.80 | 10.67 | 5.42 | 5.15 | 4.58 | 4.26 | 1.21 | 0.482 | 0.042 | 83.44 | 9.57 | 14.92 | 1.63 | 2.88 |
| BC1-ifremer-42171 | mid | 43200 | assumed | 41.55 | -5.65 | -22.46 | 23.26 | 8.06 | 4.07 | 5.06 | 3.88 | 3.16 | 1.60 | 0.628 | 0.008 | 77.31 | 5.75 | 15.84 | 2.95 | 1.68 |
| BC1-ifremer-42171 | near | 43200 | assumed | 45.21 | -4.88 | -23.14 | 23.73 | 9.14 | 3.95 | 5.54 | 3.99 | 3.22 | 1.72 | 0.606 | 0.019 | 77.20 | 5.60 | 13.75 | 2.86 | 1.95 |
| BC1-ifremer-42171 | all | 129600 | assumed | 44.47 | -5.25 | -22.21 | 22.93 | 9.59 | 4.63 | 5.25 | 4.15 | 3.54 | 1.48 | 0.547 | 0.023 | 81.05 | 8.82 | 14.65 | 2.11 | 2.68 |
| BC2-ifremer-42175 | far | 33120 | assumed | 46.29 | -2.58 | -9.03 | 10.24 | 20.61 | 6.87 | 6.72 | 7.38 | 9.04 | 0.743 | 0.326 | 0.162 | 86.47 | 8.58 | 16.23 | 0.692 | 4.60 |
| BC2-ifremer-42175 | mid | 33120 | assumed | 34.38 | -3.23 | -15.28 | 15.72 | 8.52 | 3.51 | 4.42 | 3.53 | 3.19 | 1.38 | 0.519 | 0.006 | 83.22 | 8.59 | 16.15 | 1.46 | 3.54 |
| BC2-ifremer-42175 | near | 32640 | assumed | 32.37 | -2.99 | -16.62 | 16.96 | 6.92 | 2.71 | 4.36 | 3.35 | 2.85 | 1.53 | 0.630 | 0.001 | 78.54 | 6.07 | 19.92 | 2.75 | 1.53 |
| BC2-ifremer-42175 | all | 98880 | assumed | 37.71 | -2.93 | -13.63 | 14.29 | 14.84 | 5.78 | 5.17 | 4.75 | 5.00 | 1.03 | 0.348 | 0.057 | 86.30 | 8.61 | 16.31 | 0.733 | 4.58 |
| BC3-ifremer-42177 | far | 29280 | assumed | 41.45 | -1.48 | -10.44 | 10.83 | 11.14 | 4.41 | 5.63 | 4.77 | 4.42 | 1.27 | 0.505 | 0.034 | 82.41 | 8.37 | 17.04 | 1.77 | 2.86 |
| BC3-ifremer-42177 | mid | 29280 | assumed | 37.82 | -2.21 | -10.87 | 11.50 | 12.33 | 4.98 | 5.44 | 5.26 | 5.20 | 1.05 | 0.441 | 0.035 | 84.48 | 8.32 | 17.92 | 1.04 | 2.81 |
| BC3-ifremer-42177 | near | 29280 | assumed | 35.01 | -2.34 | -11.65 | 12.29 | 10.79 | 4.98 | 4.25 | 4.62 | 4.83 | 0.880 | 0.394 | 0.021 | 80.96 | 7.82 | 14.77 | 1.09 | 2.46 |
| BC3-ifremer-42177 | all | 87840 | assumed | 38.09 | -2.01 | -10.99 | 11.54 | 11.74 | 4.84 | 5.11 | 4.89 | 4.82 | 1.06 | 0.435 | 0.030 | 82.87 | 8.34 | 16.86 | 1.33 | 2.74 |
| BC4-ifremer-23521 | far | 51360 | assumed | 55.02 | -2.76 | -3.99 | 5.15 | 11.16 | 2.55 | 5.47 | 4.27 | 3.66 | 1.49 | 0.491 | 0.078 | 77.75 | 5.83 | 9.48 | 2.33 | 2.42 |
| BC4-ifremer-23521 | mid | 51360 | assumed | 43.62 | -3.56 | -3.19 | 5.23 | 14.42 | 2.86 | 7.08 | 5.94 | 5.30 | 1.34 | 0.491 | 0.044 | 77.07 | 5.13 | 13.53 | 2.54 | 2.40 |
| BC4-ifremer-23521 | near | 51360 | assumed | 34.58 | -3.76 | -2.55 | 5.00 | 16.48 | 2.80 | 9.85 | 7.58 | 6.16 | 1.60 | 0.598 | 0.037 | 77.69 | 5.80 | 18.72 | 2.88 | 1.78 |
| BC4-ifremer-23521 | all | 154080 | assumed | 44.41 | -3.36 | -3.24 | 5.13 | 16.47 | 2.83 | 7.47 | 5.93 | 5.04 | 1.48 | 0.453 | 0.053 | 77.54 | 5.65 | 13.02 | 2.51 | 2.33 |
| D1-noaa-corp2735 | far | 27840 | assumed | 42.83 | 3.28 | -2.38 | 4.77 | 10.95 | 3.16 | 3.19 | 2.46 | 2.08 | 1.53 | 0.292 | 0 |  |  |  |  |  |
| D1-noaa-corp2735 | mid | 27360 | assumed | 36.31 | 4.34 | -2.60 | 5.60 | 10.81 | 3.21 | 4.17 | 3.29 | 2.73 | 1.53 | 0.386 | 0 |  |  |  |  |  |
| D1-noaa-corp2735 | near | 27360 | assumed | 22.89 | 6.03 | -4.80 | 7.99 | 11.52 | 3.80 | 4.17 | 3.90 | 3.90 | 1.07 | 0.362 | 0 |  |  |  |  |  |
| D1-noaa-corp2735 | all | 82560 | assumed | 34.06 | 4.54 | -3.26 | 6.11 | 13.86 | 3.75 | 3.84 | 3.21 | 2.90 | 1.33 | 0.277 | 0 |  |  |  |  |  |
| D2-ifremer-50834 | far | 20160 | assumed | 40.34 | -0.258 | -4.69 | 10.26 | 12.29 | 10.40 | 3.48 | 3.34 | 3.72 | 0.937 | 0.284 | 0.020 | 74.76 | 3.23 | 10.32 | 1.59 | 2.46 |
| D2-ifremer-50834 | mid | 20160 | assumed | 26.91 | -0.892 | -8.62 | 8.73 | 6.65 | 2.06 | 3.84 | 2.35 | 1.79 | 2.14 | 0.577 | 0 |  |  |  |  |  |
| D2-ifremer-50834 | near | 20160 | assumed | 15.19 | -0.064 | -6.14 | 6.24 | 7.09 | 2.31 | 4.33 | 2.99 | 2.38 | 1.82 | 0.611 | 0 |  |  |  |  |  |
| D2-ifremer-50834 | all | 60480 | assumed | 27.48 | -0.404 | -6.48 | 8.41 | 13.69 | 6.48 | 3.88 | 2.88 | 2.60 | 1.49 | 0.284 | 0.007 | 74.76 | 3.23 | 10.32 | 1.59 | 2.46 |
| D3-north-atlantic-sunset | far | 19680 | assumed | 20.04 | 3.79 | 0.058 | 8.00 | 6.76 | 8.06 | 2.89 | 2.03 | 1.70 | 1.71 | 0.428 | 0 |  |  |  |  |  |
| D3-north-atlantic-sunset | mid | 19680 | assumed | 17.04 | 2.63 | 2.77 | 7.36 | 8.80 | 7.76 | 5.42 | 3.36 | 2.06 | 2.63 | 0.616 | 0 |  |  |  |  |  |
| D3-north-atlantic-sunset | near | 19200 | assumed | 10.86 | 2.07 | 2.51 | 5.87 | 8.70 | 6.85 | 5.27 | 3.65 | 2.49 | 2.11 | 0.606 | 0 |  |  |  |  |  |
| D3-north-atlantic-sunset | all | 58560 | assumed | 16.02 | 2.83 | 1.77 | 7.09 | 8.98 | 7.71 | 4.53 | 3.01 | 2.08 | 2.18 | 0.504 | 0 |  |  |  |  |  |
| D4-noaa-corp2750 | far | 12480 | assumed | 5.76 | 5.07 | -2.04 | 5.53 | 2.64 | 2.71 | 0.492 | 0.624 | 1.06 | 0.464 | 0.186 | 0 |  |  |  |  |  |
| D4-noaa-corp2750 | mid | 12000 | assumed | 2.98 | 2.76 | -1.43 | 3.15 | 0.864 | 0.814 | 0.548 | 0.470 | 0.368 | 1.49 | 0.634 | 0 |  |  |  |  |  |
| D4-noaa-corp2750 | near | 12000 | assumed | 2.69 | 2.66 | -1.55 | 3.13 | 1.17 | 0.837 | 0.688 | 0.635 | 0.542 | 1.27 | 0.588 | 0 |  |  |  |  |  |
| D4-noaa-corp2750 | all | 36480 | assumed | 3.83 | 3.51 | -1.68 | 3.96 | 2.24 | 2.07 | 0.575 | 0.574 | 0.646 | 0.890 | 0.256 | 0 |  |  |  |  |  |
| F1-noaa-fly01030 | far | 57600 | assumed | 59.20 | -3.58 | -20.68 | 21.02 | 2.32 | 2.20 | 1.03 | 0.861 | 0.736 | 1.40 | 0.444 | 0.001 | 89.00 | 3.47 | 13.29 | 2.85 | 1.97 |
| F1-noaa-fly01030 | mid | 57600 | assumed | 59.77 | -3.98 | -19.08 | 19.53 | 2.78 | 2.08 | 1.10 | 0.974 | 0.866 | 1.28 | 0.397 | 0.003 | 89.27 | 3.33 | 13.03 | 2.56 | 1.80 |
| F1-noaa-fly01030 | near | 57600 | assumed | 60.80 | -3.26 | -15.22 | 15.60 | 2.87 | 2.23 | 0.996 | 0.921 | 0.875 | 1.14 | 0.347 | 0.003 | 89.86 | 3.49 | 12.21 | 2.25 | 1.44 |
| F1-noaa-fly01030 | all | 172800 | assumed | 59.92 | -3.61 | -18.33 | 18.71 | 2.75 | 3.17 | 1.04 | 0.919 | 0.826 | 1.26 | 0.380 | 0.002 | 89.45 | 3.44 | 12.79 | 2.50 | 1.63 |
| F2-noaa-ship1175 | far | 20112 | assumed | 67.35 | -2.41 | -6.86 | 7.64 | 12.90 | 3.51 | 3.76 | 3.70 | 4.38 | 0.857 | 0.291 | 0.104 | 88.51 | 6.33 | 12.53 | 1.03 | 3.46 |
| F2-noaa-ship1175 | mid | 21762 | assumed | 50.30 | -3.57 | -6.35 | 9.30 | 14.87 | 7.77 | 6.88 | 6.28 | 6.14 | 1.12 | 0.463 | 0.075 | 86.76 | 6.19 | 14.39 | 1.55 | 3.28 |
| F2-noaa-ship1175 | near | 18226 | assumed | 47.78 | -3.18 | -4.12 | 10.12 | 15.01 | 9.70 | 6.00 | 5.83 | 5.60 | 1.07 | 0.400 | 0.051 | 85.43 | 5.77 | 14.07 | 1.87 | 2.68 |
| F2-noaa-ship1175 | all | 60100 | assumed | 55.24 | -3.06 | -5.84 | 8.99 | 16.70 | 7.49 | 5.58 | 5.29 | 5.41 | 1.03 | 0.334 | 0.078 | 87.28 | 6.29 | 13.69 | 1.38 | 3.14 |
| still-A | far | 25440 | set | 31.85 | -10.73 | -2.99 | 11.90 | 10.46 | 5.48 | 3.44 | 3.61 | 4.54 | 0.758 | 0.329 | 0 |  |  |  |  |  |
| still-A | mid | 24960 | set | 22.36 | -14.62 | -2.02 | 15.03 | 6.68 | 4.23 | 3.37 | 3.23 | 2.72 | 1.24 | 0.504 | 0.000 | 70.72 | 0.588 | 21.08 | 3.56 | n/a |
| still-A | near | 24960 | set | 20.47 | -16.65 | 0.845 | 16.81 | 5.89 | 3.67 | 1.77 | 2.42 | 2.75 | 0.645 | 0.301 | 0 |  |  |  |  |  |
| still-A | all | 75360 | set | 24.94 | -13.98 | -1.40 | 14.56 | 9.39 | 5.41 | 2.87 | 3.09 | 3.33 | 0.861 | 0.305 | 0.000 | 70.72 | 0.588 | 21.08 | 3.56 | n/a |
| still-B | far | 27360 | set | 12.12 | -1.63 | -10.28 | 10.54 | 5.17 | 2.50 | 2.49 | 2.38 | 2.10 | 1.19 | 0.483 | 0 |  |  |  |  |  |
| still-B | mid | 27360 | set | 8.60 | -1.38 | -8.72 | 8.97 | 5.37 | 2.51 | 2.11 | 2.25 | 2.30 | 0.917 | 0.393 | 0 |  |  |  |  |  |
| still-B | near | 26880 | set | 3.32 | -0.219 | -5.88 | 5.92 | 3.17 | 2.15 | 0.759 | 0.891 | 0.944 | 0.804 | 0.239 | 0 |  |  |  |  |  |
| still-B | all | 81600 | set | 8.04 | -1.08 | -8.31 | 8.49 | 5.91 | 3.07 | 1.80 | 1.85 | 1.80 | 0.997 | 0.304 | 0 |  |  |  |  |  |
| still-C | far | 27360 | set | 13.93 | 0.257 | -13.23 | 13.31 | 8.63 | 3.79 | 3.89 | 3.72 | 3.41 | 1.14 | 0.451 | 0.001 | 72.60 | 1.59 | 20.21 | 2.67 | 1.38 |
| still-C | mid | 27360 | set | 9.59 | 0.198 | -13.35 | 13.41 | 4.88 | 2.00 | 1.84 | 1.95 | 2.00 | 0.919 | 0.377 | 0.001 | 73.52 | 1.49 | 25.03 | 2.57 | 2.04 |
| still-C | near | 26880 | set | 6.06 | 0.895 | -11.26 | 11.39 | 8.10 | 2.56 | 1.04 | 1.35 | 1.68 | 0.620 | 0.128 | 0.008 | 73.68 | 1.76 | 10.99 | 0.670 | 2.03 |
| still-C | all | 81600 | set | 9.88 | 0.447 | -12.62 | 12.71 | 8.06 | 3.06 | 2.26 | 2.34 | 2.36 | 0.960 | 0.281 | 0.003 | 73.57 | 1.76 | 16.03 | 0.968 | 2.02 |
| still-D | far | 23520 | set | 11.58 | -4.98 | 5.19 | 7.55 | 4.69 | 4.19 | 2.20 | 2.27 | 2.23 | 0.987 | 0.471 | 0 |  |  |  |  |  |
| still-D | mid | 23520 | set | 6.12 | -2.83 | 2.75 | 4.33 | 5.27 | 4.72 | 2.04 | 2.17 | 2.19 | 0.929 | 0.386 | 0 |  |  |  |  |  |
| still-D | near | 23040 | set | 2.20 | -1.10 | 0.529 | 1.43 | 2.27 | 2.19 | 0.693 | 0.935 | 1.05 | 0.660 | 0.305 | 0 |  |  |  |  |  |
| still-D | all | 70080 | set | 6.66 | -2.98 | 2.84 | 4.46 | 5.76 | 4.59 | 1.65 | 1.80 | 1.84 | 0.898 | 0.287 | 0 |  |  |  |  |  |

## What the numbers say

Facts are numbers of the tables (width 480, band `all`, stills against the open-sea photos BC1 to BC4 unless said). Inferences are marked.

### Oily sheen and breakup of reflections

- Fact: fine detail against total spread, `g1rel`: stills 0.28 to 0.31 (A, B, C, D); open-sea photos 0.35, 0.44, 0.45, 0.55.
- Fact: fine against coarse gradient, `g1g4`: stills B 1.00, C 0.96, D 0.90, A 0.86; open-sea photos 1.03, 1.06, 1.48, 1.48.
- Fact: gradient in absolute `L*` units, `g1`: stills 1.7 to 2.9; open-sea photos 5.1 to 7.5. The stills are 4 to 5 times darker (below), so this compares weakly.
- Fact: the 192 px tiles of the present path in B, C, D have `g1g4` of 0.53 to 0.56. Their reference tiles have 2.2 to 2.9, from Monte Carlo noise.
- Inference: the present path has less fine reflection breakup than the photos, by about a third in `g1rel` and about 10 to 40% in `g1g4`. This agrees with a smooth, oily look. Thirteen photos, four of them open sea, is a small sample, and the photos are JPEG with unknown sharpening.

### Colour

- Fact: mean `L*` of the water: stills B 8.0, C 9.9, D 6.7, A 24.9. Open-sea photos 37.7 to 44.5. Shallow-water photos A1 to A3: 48.6 to 69.0.
- Fact: chroma `C`: stills B 8.5, C 12.7, A 14.6. Photos: open sea 5.1 to 22.9, shallow 13.1 to 18.0. The stills lie inside the photo range. They are not more saturated.
- Fact: spread of colour `sdAB`: stills B 3.1, C 3.1; open-sea photos 2.8 to 5.8. The stills sit at the low end.
- Fact: hue of the deep-sea stills (`b*` -8 to -12, `a*` about -1 to 0) is blue. The photos BC1 to BC3 have `b*` -11 to -22 and `a*` -2 to -5: the photos are more cyan and more saturated.
- Inference: "too saturated" is not supported. "Too dark" is: the water is 4 to 5 times lower in `L*` than the photos. Part of this difference can be camera exposure and tone curve: the photos are auto-exposed, and the stills use fixed exposure with a tone map (`tools/png.ts`). A dark, smooth, uniform blue is what an oily look can be.

### Foam

- Fact: foam coverage `foamFrac` of the stills: 0.0% (A, B, D) and 0.3% (C). Photos: 2.3%, 3.0%, 5.3%, 5.7% (open sea); expected 1.8% at 12 m/s and 7.3% at 18 m/s (Monahan and O'Muircheartaigh 1980, order of magnitude only).
- Fact: foam brightness `foamL`: stills 70.7 (A) and 73.6 (C); photos 74.8 to 93.3 (open sea 77.5 to 86.3).
- Fact: spread of foam brightness `foamSdL`: stills 0.6 and 1.8; photos 3.2 to 8.8. The stills have flat foam.
- Fact: edge gradient `edgeGrad`: stills 21.1 (A) and 16.0 (C); photos 10.3 to 16.9, except A2 7.5. The stills have sharper foam edges, but only one or two foam patches pass the test, so the number rests on very few pixels.
- Fact: raggedness `isoRatio`: still C 2.0; photos 1.6 to 4.6 (open sea 2.3 to 4.6). Still A has no value (patch too small at this threshold).
- Fact, from looking at the stills (not from a metric): the foam of A is white line drawings and flat blobs, the foam of C has round discs.
- Inference: the foam is too little, too grey, too flat and a little too sharp. "Too round" is seen in the picture and not shown by the metric.
- Limit: the foam threshold (`L*` at least 70, chroma at most 25) passes only the brightest foam. The grey foam of the stills sits at the threshold, so `foamFrac` of the stills is a lower bound.

### What these numbers cannot say

1. Wind, sun and sky of the photos are unknown, so the match of scenes is rough.
2. The photos are not calibrated. Absolute `L*` and chroma depend on the camera.
3. One mask per image, drawn by eye. The A3 mask includes the stone bed (the `L*` spread of A3 is mostly the bed).
4. Table 1 and table 2 give different values for the same still (width 192 against 480). `g1g4` of the stills rises with width.

## After the material stage (2026-12-10, `REPORT.md` section 19)

"Before" is `results-realgpu/still-6-after-X.png` (the result of part 6). Tables 1 and 2 above measure `still-6-before-X.png`, one part older. "After" is `results-realgpu/still-7-after-X.png`. The photo rows are the range over the files of table 2.

Command, from `scratch/ocean/`: `bun photo-ref/measure.ts --png results-realgpu/still-7-after-X.png photo-ref/masks/still-X.json --width 480`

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
