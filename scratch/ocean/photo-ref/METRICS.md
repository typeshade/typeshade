# Metrics: photos and renders of the sea surface

Status: scratch, 2026-12-10. `measure.ts` computes every metric below.
It reads a photo or a render PNG and a polygon mask of the water.
It reads no pixel outside the mask.

## 1. Procedure

1. Draw the water region of the image as a polygon in `masks/<name>.json`.
   The polygon uses fractions of the image width and height, `[x, y]`, with the origin at the top left.
2. The top edge of the polygon is the horizon line, or a few pixels below it.
   The polygon leaves out sky, land, ships, people and surf on the beach.
3. Resample the image to the angular pixel density of the renders.
   - The renders use a vertical field of view of 0.9 rad at 16:9. Horizontal: 81.4 degrees, 192 pixels. Density: 2.36 pixels per degree.
   - The mask file gives `hfovDeg` of a photo. The photo is box-resampled (in linear light) to `hfovDeg * 2.36` pixels of width.
   - Where `hfovDeg` is null, the width is 192 pixels and the table says `fov = assumed`.
4. Convert linear sRGB to CIELAB (D65, CIE 15:2004).
5. Split the mask into three distance bands by image row: `far` is the top third of the mask rows, `mid` the middle third, `near` the bottom third. `all` is the whole mask.
   - Reason: for a flat sea the depression angle below the horizon grows with the row. So the rows stand for distance bands.
   - Limit: the bands of two images share one distance range only if their camera heights and pitches agree.
6. Print one row per image and band. A band of fewer than 200 pixels prints no metric.

## 2. Colour (columns `L a b C sdL sdAB`)

- Mean of `L*`, `a*`, `b*` and chroma `C = sqrt(a*^2 + b*^2)` over the band.
- `sdL`: standard deviation of `L*`. `sdAB`: `sqrt(sd(a*)^2 + sd(b*)^2)`.
- Use: shows whether the water is too saturated (`C`), too uniform (`sdL`, `sdAB`), or the wrong hue (`a*`, `b*`).
- Source for the colour space: CIE 15:2004, *Colorimetry*, 3rd edition.

## 3. Breakup of reflections (columns `g1 g2 g4 g1g4 g1rel`)

- Take `L*` of the band. For each scale `k` in 1, 2, 4 pixels, blur `L*` with a `k x k` box, then take the central difference at step `k`.
- `gk` is the mean gradient magnitude of `L*` at scale `k`. The unit is `L*` per `k` pixels. A pixel counts only when its four neighbours at step `k` are inside the mask.
- `g1g4 = g1 / g4`: the share of fine detail against coarse detail. Photon noise and Monte Carlo noise raise `g1g4`. A smooth sheen lowers it.
- `g1rel = g1 / sdL`: the fine gradient against the total spread.
- Use: a sea with a broken, fine-grained reflection has a high `g1` and a high `g2` at the same `sdL`. An "oily" sheen has a low `g1` and `g2` and a low `g1g4`.
- This is a gradient-energy measure. The method follows the first-order gradient statistics of natural images (Ruderman 1994, *Network* 5(4), the scale-invariance of natural-image statistics). It is not a published sea-surface metric.
- Warning: a Monte Carlo render carries pixel noise. The noise raises `g1` and `g1g4` of that render. The reference column of a sheet is noisy. The present-path column is clean.

## 4. Foam (columns `foamFrac foamL foamSdL edgeGrad perimArea isoRatio`)

Foam pixel: inside the mask, `L* >= max(70, median(L*) + 25)` and `C <= 25`.
The test takes white, low-chroma, bright pixels, after the thresholding idea of automated whitecap extraction (Callaghan and White 2009, *J. Atmos. Oceanic Technol.* 26(2), 383-394). It is a fixed threshold, not their adaptive one.

- `foamFrac`: foam pixels over mask pixels. Expected value for open sea (Monahan and O'Muircheartaigh 1980, *J. Phys. Oceanogr.* 10, 2094-2099): `W = 3.84e-6 * U10^3.41`. That gives 0.5% at 8 m/s, 1.8% at 12 m/s, 7.3% at 18 m/s. Spread between published fits is a factor of several. Use it as an order of magnitude only.
- `foamL`, `foamSdL`: mean and standard deviation of `L*` over foam pixels.
- `edgeGrad`: mean `g1` over the foam boundary. A boundary pixel is a foam pixel with a non-foam 4-neighbour, or that neighbour. High means a sharp edge, low means a soft edge.
- `perimArea`: boundary length (count of foam/non-foam 4-neighbour pairs) over foam area. It depends on the pixel size.
- `isoRatio`: area-weighted mean over connected foam patches of `P / (2 sqrt(pi A))`. A disc gives about 1.13 on a pixel grid (4-neighbour perimeter). Raggedness raises it. Patches under 6 pixels are skipped.
- A row prints no foam metric when it has fewer than 8 foam pixels.

## 5. Limits

1. The photos have unknown tone curves. A camera applies its own contrast curve, and a render applies ACES (`tools/png.ts`). Compare shapes and ratios (`g1g4`, `isoRatio`, `foamFrac`) before absolute values (`L`).
2. The renders are 192 x 108. At this size the foam of a photo shrinks to few pixels. Foam metrics at this size describe patches of more than about 4 pixels only.
3. The field of view of a photo comes from its EXIF data where the file keeps it. Otherwise the mask says `null`, and the table says `assumed`.
4. A sun glint, a white sky reflection or a bright pixel of Monte Carlo noise can pass the foam test. The table does not separate them.
5. A photo of a coast, a boat wake or surf over a shallow bank shows more foam than an open sea of the same wind.
6. One photo is not a sample of a distribution. Read the spread over the photos of one scene type.
