// ═══ typeshade examples — registry ═══
//
// GENERATED — DO NOT EDIT.
// Regenerate with: bun scripts/gen-example-registry.ts
//
// The single import surface for the examples: the CLI printer (print.ts) and the site's
// interactive /shader-dsl page both consume `examples` from here. Each entry carries its
// built DSL `module` (emit WGSL/GLSL + reflect from it) plus the metadata the site needs
// to render + control it. This file is runtime-free and browser-safe (no console / node).
//
// The ORDER is data, not a list: each literal states its `group` (an id of `groups.json`), and
// the registry sorts by the group's `order`, then by id. Adding an example is: write the file
// with its `group`, run the command above.

import { colorRamp } from './color-ramp.js';
import { domainWarp } from './domain-warp.js';
import { fbmClouds } from './fbm-clouds.js';
import { graticule } from './graticule.js';
import { heart } from './heart.js';
import { hillshade } from './hillshade.js';
import { julia } from './julia.js';
import { kaleidoscope } from './kaleidoscope.js';
import { mandelbrot } from './mandelbrot.js';
import { metaballs } from './metaballs.js';
import { ocean } from './ocean.js';
import { plasma } from './shadertoy-plasma.js';
import { raymarchBoxes } from './raymarch-boxes.js';
import { raymarchSphere } from './raymarch-sphere.js';
import { starfield } from './starfield.js';
import { truchet } from './truchet.js';
import { tunnel } from './tunnel.js';
import { voronoi } from './voronoi.js';
import { fp64BurningShip } from './fp64-burning-ship.js';
import { fp64Cancellation } from './fp64-cancellation.js';
import { fp64CheckerPlane } from './fp64-checker-plane.js';
import { fp64Clock } from './fp64-clock.js';
import { fp64DeepZoom } from './fp64-deep-zoom.js';
import { fp64Julia } from './fp64-julia.js';
import { fp64Loran } from './fp64-loran.js';
import { fp64Mandelbrot } from './fp64-mandelbrot.js';
import { fp64MandelbrotDe } from './fp64-mandelbrot-de.js';
import { fp64MercatorTiles } from './fp64-mercator-tiles.js';
import { fp64Newton } from './fp64-newton.js';
import { fp64Rtc } from './fp64-rtc.js';
import { fp64SineSweep } from './fp64-sine-sweep.js';
import { computeReduction } from './compute-reduction.js';
import { discardCutout } from './discard-cutout.js';
import { gradient } from './gradient-pass.js';
import { overrideQuality } from './override-quality.js';
import { textureArrayLod } from './texture-array-lod.js';
import type { ShaderExample } from './_shared.js';

export type { ShaderExample, Control, HostExample, PathExample } from './_shared.js';
// The host examples (change 0061): a module and the host file that runs it, in
// `examples/hosts/`, listed with their text by `hosts/index.ts` (written by `hosts/_registry.ts`).
export { hostExamples } from './hosts/index.js';
// The learning path (change 0145): a module and its host file for each step, in `examples/path/`,
// listed with their text by `path/index.ts` (written by `path/_registry.ts`).
export { pathExamples } from './path/index.js';
export {
  colorRamp,
  domainWarp,
  fbmClouds,
  graticule,
  heart,
  hillshade,
  julia,
  kaleidoscope,
  mandelbrot,
  metaballs,
  ocean,
  plasma,
  raymarchBoxes,
  raymarchSphere,
  starfield,
  truchet,
  tunnel,
  voronoi,
  fp64BurningShip,
  fp64Cancellation,
  fp64CheckerPlane,
  fp64Clock,
  fp64DeepZoom,
  fp64Julia,
  fp64Loran,
  fp64Mandelbrot,
  fp64MandelbrotDe,
  fp64MercatorTiles,
  fp64Newton,
  fp64Rtc,
  fp64SineSweep,
  computeReduction,
  discardCutout,
  gradient,
  overrideQuality,
  textureArrayLod,
};

/** All examples, by the order of their group in `groups.json`, then by id. */
export const examples: readonly ShaderExample[] = [
  colorRamp,
  domainWarp,
  fbmClouds,
  graticule,
  heart,
  hillshade,
  julia,
  kaleidoscope,
  mandelbrot,
  metaballs,
  ocean,
  plasma,
  raymarchBoxes,
  raymarchSphere,
  starfield,
  truchet,
  tunnel,
  voronoi,
  fp64BurningShip,
  fp64Cancellation,
  fp64CheckerPlane,
  fp64Clock,
  fp64DeepZoom,
  fp64Julia,
  fp64Loran,
  fp64Mandelbrot,
  fp64MandelbrotDe,
  fp64MercatorTiles,
  fp64Newton,
  fp64Rtc,
  fp64SineSweep,
  computeReduction,
  discardCutout,
  gradient,
  overrideQuality,
  textureArrayLod,
];
