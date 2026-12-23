# `typeshade` examples

Self-contained shaders authored with the DSL. Each builds a `module`, and from that single
source emits **WGSL** (WebGPU) + **GLSL ES 3.00** (WebGL2) + the `reflect()` pipeline metadata —
with **no dependency on any host runtime**. They import only from the package's own source
(the builder from `../src/core/ir/index.ts`, the `typeshade/core/ir` subpath, and the rest from
`../src/index.ts`), so they run straight from a checkout.

Every example is also exported (`module` + metadata) from [`index.ts`](./index.ts), so the same
sources power the interactive **/shader-dsl** site page (which renders the renderable ones live
on a WebGL2 canvas) and the CLI printer.
`index.ts` is generated: after a change to an example file or to `groups.json`, run `bun scripts/gen-example-registry.ts`, which rewrites the indexes itself, and `example-index-drift.test.ts` fails when an index is stale.

The fullscreen boilerplate — the `{time, resolution, …}` uniform head, the `VsOut` ioStruct,
and the fullscreen-triangle vertex stage — is shared from [`_fullscreen.ts`](./_fullscreen.ts)
(`fullscreenUniforms(extra)` / `VsOut` / `vs`), so a fullscreen example declares only its
fragment stage and extra uniform fields.

Interactivity: the site host fills a `{ kind: 'mouse' }` control with pointer state
(`vec4 [x, y, down, used]` — the contract lives in [`_shared.ts`](./_shared.ts)). Shaders
gate the interactive path on `m.w`, so an untouched frame renders the canonical autopilot
view — what thumbnails, the render gates, and reduced-motion users see. The e2e gate
`_shader-dsl-mouse-interaction.spec.ts` asserts every mouse example visibly responds to the
pointer. Transport controls (play/pause, scrub, speed, reset, fullscreen) are host chrome
on the site detail page and need nothing from the example.

A `"use typeshade"` example (`*.shade.ts`) the Playground or the editor's canvas draws has a
different contract. Its uniform struct declares `mouse: vec2`, which the host fills with the
pointer **in 0 to 1** over the canvas, origin bottom-left: the space `uv` is in. Read it as it
is (`u.mouse`, or `u.mouse * u.resolution` for pixels) and never divide it by `resolution`,
the ShaderToy `iMouse` habit, which shrinks it to nearly 0. An untouched canvas holds
`(0.5, 0.5)`, not 0, so a `u.mouse.x > 0.0` gate is always true: read the pointer as an offset
from the centre (`u.mouse - vec2(0.5)`) so the untouched frame is the canonical view.
`capsule-corp-namek-class.shade.ts` once did both, and its camera sat behind the ship at
ground level in every still.

## Coordinate spaces

Three spaces appear in these shaders — name the one you are in (X-GIS #842):

1. **uv** — `vo.uv`, `[0,1]²`, origin bottom-left. What the vertex stage hands you.
2. **centred isotropic** — `screenCoords(vo.uv, res)` (from `_fullscreen.ts`): y spans ±1
   over the height, x spans ±aspect over the width, so **one unit covers the same number of
   pixels on both axes**. Compute distances / angles / shapes here — a circle stays a circle.
3. **pattern space** — whatever a shader scales/warps those into (tiles, polar, fractal plane).

Never mix units across spaces in one measurement: the ocean example once measured the
sun-disc distance between an aspect-scaled x and a raw uv y — units differed 2× and the sun
rendered as an ellipse. Every gate passed; only visual review caught it.

| File                     | Category     | What it shows                                                                                                                                                                                            |
| ------------------------ | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `graticule.ts`           | cartographic | A lon/lat graticule — anti-aliased grid lines (screen-constant width via `fwidth`), a gold equator, spinning over `time`.                                                                                |
| `fp64-deep-zoom.ts`      | cartographic | The fp64 hello-world: fract() stripes at a world coordinate near 1e8 — plain f32 (left) collapses flat, the emulated-double f64 type (right) keeps them.                                                 |
| `fp64-checker-plane.ts`  | cartographic | A 1-unit checkerboard 10⁸ units from the origin (one f32 ulp = 8 cells) — floor/fract on the f64 type recover parity + anti-aliased borders; the f32 half is flat.                                       |
| `fp64-loran.ts`          | cartographic | LORAN hyperbolic navigation: bands of d₁−d₂ to two stations 10⁷ units out — cancellation + fract via the vec64 `distance` reduction; the f32 half is band garbage.                                       |
| `fp64-mercator-tiles.ts` | cartographic | The tile-engine formula (Web-Mercator × 2^z, floor/fract) at z 12–23 — 2^z built by exact doubling; f32 smears tiles into ulp-blocks from z ≈ 18.                                                        |
| `fp64-rtc.ts`            | cartographic | Relative-to-center rendering: subtract in df64 FIRST, then narrow the small delta — the f32 half narrows first and its reticle quantizes to the 8-unit ulp grid.                                         |
| `hillshade.ts`           | cartographic | Shaded relief — a reusable `terrain()` DSL function (called 3× for height + a finite-difference normal), Lambert-lit by a movable sun, hypsometrically tinted.                                           |
| `color-ramp.ts`          | cartographic | A choropleth colour ramp — a reusable `ramp()` maps a value field through a 5-stop palette, with anti-aliased contour isolines.                                                                          |
| `discard-cutout.ts`      | generic      | A circular cutout with a radial gradient — a fragment helper that can `discard` feeds the IO-struct constructor, the shape ANGLE's D3D11 backend miscompiles inline.                                     |
| `shadertoy-plasma.ts`    | generic      | The classic sum-of-sines plasma through an RGB palette — the "hello shader".                                                                                                                             |
| `voronoi.ts`             | generic      | Animated Voronoi (cellular noise) — a 3×3 neighbour scan shades each fragment by `distance` to its nearest animated feature point; nested `Loop`.                                                        |
| `julia.ts`               | generic      | Animated Julia set — escape-time fractal (`z ← z² + c`) coloured through a cosine palette; `Loop` + early `Break` + a mutable `var` accumulator.                                                         |
| `mandelbrot.ts`          | generic      | The Mandelbrot set with SMOOTH escape-time colouring (log₂ log₂ \|z\|² kills the banding), breathing in and out of the seahorse valley.                                                                  |
| `fbm-clouds.ts`          | generic      | fBm clouds — value noise summed over octaves (frequency doubling, amplitude halving), drifting over `time`; helper fns + a `Loop` octave accumulator.                                                    |
| `domain-warp.ts`         | generic      | Domain warping — `fbm(p + w·fbm(p + fbm(p)))` melts lattice noise into marbled flow; the intermediate warp vectors double as colour axes.                                                                |
| `raymarch-sphere.ts`     | generic      | Raymarched sphere — an SDF sphere-traced from a camera ray then Blinn-Phong shaded; `normalize`/`length`/`dot`, a `Loop` march with early `Break`.                                                       |
| `raymarch-boxes.ts`      | generic      | Domain repetition — one rounded-box SDF floor-modded into an infinite lattice, flown through forever; a reusable `scene()` fn serves the march AND the 6-tap normal.                                     |
| `tunnel.ts`              | generic      | The demoscene tunnel — polar remap (angle around, 1/radius into the depth) makes a checker fly past forever; `atan2` + fog + a twist control.                                                            |
| `metaballs.ts`           | generic      | 2D metaballs — inverse-square fields summed per ball, iso-contoured into merging blobs; hue is field-weighted so colours blend where blobs touch.                                                        |
| `ocean.ts`               | generic      | An ocean horizon — rows below the horizon perspective-divided into a water plane waved by fBm, plus a sun disc and its glitter path.                                                                     |
| `starfield.ts`           | generic      | A textureless night sky — three hash-grid parallax layers decide per cell whether a star exists, where it sits, and how it twinkles.                                                                     |
| `truchet.ts`             | generic      | Truchet tiles — two quarter-circle arcs mirrored per cell by a hash bit weave an endless maze; `fwidth`-anti-aliased, energy pulsing along the arcs.                                                     |
| `kaleidoscope.ts`        | generic      | The kaleidoscope fold — the angle floor-modded into one sector and mirrored, so every sector repeats the same wedge of swirling fbm + rings.                                                             |
| `heart.ts`               | generic      | The sextic heart curve `(x²+y²−1)³ = x²y³`, sign-filled and `fwidth`-anti-aliased, thumping to a sharpened-sine heartbeat with a beat-synced glow.                                                       |
| `fp64-mandelbrot.ts`     | generic      | The classic double-float demo: a needle-spike filament at a ~1e-7 span — the f32 half collapses flat, the f64 half keeps the filament; drag/wheel deep-zoom camera.                                      |
| `fp64-julia.ts`          | generic      | The Julia twin: seed fixed, the PIXEL becomes z₀ — camera parked on a repelling fixed point (on the set at every scale), so the spiral survives any depth in f64.                                        |
| `fp64-burning-ship.ts`   | generic      | The Burning Ship — the \|Re\|,\|Im\| fold runs as df64 `abs` INSIDE the extended-precision iteration; ember-palette escape bands to the df64 floor.                                                      |
| `fp64-newton.ts`         | generic      | Newton fractal for z³ = 1 — a full complex DIVISION per step through `df64_div`; Wada basins keep all three root colours interleaved at any zoom.                                                        |
| `fp64-mandelbrot-de.ts`  | generic      | Distance-estimate Mandelbrot with precision split mid-formula: orbit z in f64, derivative dz in f32 — glowing boundary filaments, depth-invariant shading.                                               |
| `fp64-clock.ts`          | generic      | The long-uptime bug: fract(epoch + time) at epoch ≈ 1e8 s — the f32 dial freezes (ulp = 8 s), the f64 dial sweeps; epoch as an f64 literal, split at build time.                                         |
| `fp64-cancellation.ts`   | generic      | The numerics-textbook plot: (x−1)⁷ EXPANDED near x = 1 — f32 returns 7000× noise, df64 hugs the curve, and the factored-form reference shows the real fix.                                               |
| `fp64-sine-sweep.ts`     | generic      | sin(x) at a large base plus a small sweep — past ~2²⁴ the f32 wave collapses into an aliased staircase; the injected `df64_sin` keeps the curve smooth.                                                  |
| `gradient-pass.ts`       | generic      | A two-colour gradient with a biasable blend + the `If`/`elif` control-flow combinator.                                                                                                                   |
| `override-quality.ts`    | generic      | A pipeline-overridable `quality` constant: WGSL `override` + GLSL `#define` guard a branch the driver removes per variant. WGSL + reflection.                                                            |
| `texture-array-lod.ts`   | generic      | A tile atlas as ONE `texture_2d_array<f32>` binding — per-sample layer, all three array reads. WGSL + reflection (the live runner binds no atlas).                                                       |
| `compute-reduction.ts`   | compute      | A `@workgroup_size` compute kernel folding a window of a storage buffer with `reduce()`. `compile()` emits WGSL + reflection and no GLSL text (Rule 10.3); WebGL2 runs it as a pass program (Rule 11.8). |

> Licensing note: the generic set covers the classic ShaderToy-era effects (plasma, tunnel,
> Mandelbrot/Julia, metaballs, seascape, starfield, domain warping, truchet, raymarching,
> kaleidoscope) as ORIGINAL DSL implementations of the well-known techniques — no code is
> ported from shadertoy.com listings, whose default license (CC BY-NC-SA) is incompatible
> with this repository's Apache 2.0 license.

## `"use typeshade"` source examples

The 71 `*.shade.ts` files are the OTHER authoring surface. Instead of building a graph with
`fn()` / `module()` calls, they are TypeScript source that opens with `"use typeshade"` and is
compiled to the same IR by `compile()` — so `vec4`, `u32` and `uniform<T>` are the shader
language's own names, and the `@vertex` attribute and the `builtin<"...">` type are the language's own syntax. A host
program cannot type-check them as TypeScript modules (nothing in a host program declares those
names), which is why `tsconfig.tests.json` and `examples/tsconfig.json` both exclude the pattern
from the type check. A host imports one through the Vite plugin instead, which hands `tsc` a
generated host view in its place (surface §64).

Each one registers itself: a `/* @example { "title": …, "blurb": …, "renderable": … } */` JSON
block directly after the directive carries what `compile()` cannot infer (and a `reason` when
`renderable` is false, a `twinOf` for a twin). A module with one fragment entry that reads builtins only and no vertex entry may be `renderable: true`. The runtime draws it with its own fullscreen vertex (`src/core/fullscreen-vertex.ts`), so the goldens and the compile gate take that vertex as its `.vertex.glsl` and its WGSL vertex entry. [`_shade.ts`](./_shade.ts) finds every file by
its extension, in id order, reads that block and compiles the file into the same
`ShaderExample` shape the EDSL corpus uses (`category: 'source'`). A reader that needs one file calls `exampleFile(id)` or `exampleSource(id)` from [`_example-file.ts`](./_example-file.ts), which `_shade.ts` re-exports, and names no path. That array is
`shadeExamples`, kept separate from `examples` because the site consumes `examples` at build
time and three of its gates fail on a fourth category — the reasoning is written out in
`_shade.ts`'s header. Adding a file here is: write `<id>.shade.ts` with its `@example` block, bake the goldens. A
file whose block is missing, is not JSON or leaves out a field fails `shade-examples.test.ts`
rather than going unregistered. A directory that holds an `example.json` states the same fields there
instead (change 0145, amendment A2; the learning-path steps do so and carry no block), and the scan reads
`example.json` where there is one and the block otherwise. The scan reads this directory's top level, and the module of
each host example and each learning-path step below, so a shader library in `lib/` is not an example of its own:
`gallery/imported-noise/imported-noise.shade.ts` imports `noise.shade.ts` of its own directory (surface §68), and `_shade.ts` compiles it
with what it imports.

The host examples (change 0061) are in `hosts/`, one directory each: `hosts/<id>/<id>.shade.ts`,
the module, and `hosts/<id>/host.ts`, the host file that runs it, written as an application
writes it. The host imports the module through the Vite plugin and exports `run()`, which
resolves to what the host read back. The module is an example of the corpus like the files of
this directory. `hosts/tsconfig.json` type-checks the host files with the host views
`typeshade sync` writes, `host-examples.test.ts` runs each `run()` on the CPU tier against
`hosts/_reference.ts`, and `bun run gate:journeys` runs it on WebGPU and on WebGL2 against the same reference.
`hosts/index.ts` is `hostExamples`, the list `typeshade/examples` exports, with the text of both
files; `hosts/_order.ts` is its order and the tiers of each host, which those checks hold to what passed. Adding a host example is: write
the two files, add its id to `hosts/_order.ts`, add its reference to `hosts/_reference.ts` and its
run to `hosts/_drive.ts`, its call arguments to `run-calls.ts`, run `bun examples/hosts/_registry.ts`, and bake the goldens.

The learning path (change 0145) is in `path/`: one directory for each step, `path/<id>/<id>.shade.ts`
and `path/<id>/host.ts`, in the order of `path/_order.ts`, which lists the ids. Each step's `path/<id>/example.json` holds its
title, blurb, `group`, `part`, `step`, `tiers`, `host`, `renderable` and, when `tiers` omits one, its
`tierNotes` (`_manifest.ts` is the schema, `groups.json` the groups). A step uses only the concepts of the steps
before it. Its host imports the module and exports `run(canvas)`, and also `animate(canvas)` where
the step moves; the Playground calls `animate` when both exist, and a check calls `run`. A compute
step exports `run()` only and returns what the kernel wrote: its numbers, with `values` as the key a
check reads. Step 13, `image-blur`, is the exception: it calls a kernel function that blurs a painting (`image-blur/painting.ts`,
licence in `ATTRIBUTION.md`) and `run(canvas)` draws the original and the blur side by side, so a
check reads `pixels`. The host
holds no pipeline, buffer, bind group or encoder code. `path/tsconfig.json` type-checks the host
files with the host views `typeshade sync` writes, `path-examples.test.ts` runs each `run()` on the CPU
tier against `path/_reference.ts`, and `path/index.ts` is `pathExamples`, the list
`typeshade/examples` exports, written by `bun examples/path/_registry.ts`. Adding a step is: write
the two files and `example.json`, add its id to `path/_order.ts`, add its reference to `path/_reference.ts` and its run
to `path/_drive.ts`, its call arguments to `run-calls.ts`, run the registry script, and bake the goldens.
`run-calls.ts` is the one list of the arguments each `run()` is called with: both drivers use it, a page can import it, and `run-calls.test.ts` fails an example without an entry. Steps 1 to 8, 12 to 15 and 17
exist (steps 9 to 11 and 16 wait for change 0138 milestone 5, as change 0145 says); the gallery in `hosts/` and the top level keeps its own form until a later milestone of change 0145.

One driver reads the registry (change 0145 A2, M4.6). `_driver.ts` lists every example whose
`example.json` says `"host": "run"` (and the host examples of `hosts/`, which have no manifest yet),
and runs the ones that list `cpu`. `registry-driver.test.ts` holds C4 (two runs equal, all numbers
finite, `check.ts` where it exists) and C5 (the CPU `run()` against the `f64` oracle of the same IR,
`_oracle.ts`, with the bindings of `path/_oracle-cases.ts` and `hosts/_oracle-cases.ts`). C5 does not
cover an example with no oracle case; the test names each one with its reason. `_compare.ts` is the
one compare helper that both `_reference.ts` files and these checks use.

An example can be drawn in several passes (change 0026). Its block names them in draw order,
`"passes": [{ "name": "trail", "file": "passes/trail.shade.ts" }]`, and the example's own file
is drawn last, into the canvas. A pass is a complete program under `passes/`, which the scan
does not read either, drawn into a texture the size of the canvas. A `texture_2d<f32>` binding
named like a pass reads that texture: this frame's output of a pass drawn earlier, and the frame
before's of the pass itself or a later one, which reads zeroes on the first frame. `_shade.ts`
compiles every pass and refuses a graph that cannot be drawn: a name that is no identifier or is
used twice, a pass without one vertex and one fragment entry, a binding named like a pass that is
not a `texture_2d<f32>`, and a pass no file reads. `separable-blur` reads a pass in the frame it
was drawn, and `feedback-trail` reads one the frame after.

A pass's output is read at the pixel's own position: `textureLoad(trail, vec2i(v.pos.xy), 0)`
for the pixel itself, or the position divided by the resolution for a sampled read. A texture's
rows run down from the top on WebGPU and up from the bottom on WebGL2, and a pass writes each
pixel where its position says on both, so the position finds the pixel the pass drew. A `uv`
computed from the clip-space position runs up the screen on both backends, and read through it
the texture comes back upside down on WebGPU.

The table lists the first seven, the hello programs and the first twin; every other file's
title and blurb are in its own `@example` block, or, for a module that moved into
`examples/gallery/<id>/` (change 0145, M4.3), in the `example.json` beside it.

| File                              | Renderable | What it shows                                                                                                                                                 |
| --------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hello.shade.ts`                  | yes        | The smallest complete program — a vertex stage positioning three corners from `vertex_index`, a flat-red fragment stage.                                      |
| `hello-vsout.shade.ts`            | yes        | The same triangle carrying a `uv` varying through a shared `VsOut` interface: the `builtin<"position">` field beside a plain `uv: vec2`.                      |
| `hello-vsin.shade.ts`             | yes        | Vertex input from a buffer — a `VsIn` class of `@location` attributes becomes GLSL `in` declarations and a WGSL struct.                                       |
| `hello-uniform.shade.ts`          | yes        | A bare `declare const scale: uniform<f32>` keeps its numeric host value; GLSL places it in a private std140 block.                                            |
| `hello-camera.shade.ts`           | no         | A `mat4` + `vec3` `Camera` behind `uniform<Camera>`, read by a plain helper — a module with no entry point is a module.                                       |
| `hello-uniform-struct.shade.ts`   | yes        | A `Uniforms` class behind `uniform<T>` groups several values in one std140 block on both targets, read from both stages.                                      |
| `compute-reduction-twin.shade.ts` | no         | The source-language twin of `compute-reduction.ts` — a storage `array` reduced by a `for` loop. WGSL text only; WebGL2 runs it as a pass program (Rule 11.8). |

## Run

```bash
npx tsx examples/print.ts            # every example
npx tsx examples/print.ts hillshade  # just one, by id
```

(or `bunx tsx …`). Each prints the emitted WGSL, the GLSL ES 3.00 vertex + fragment (for the
WebGL2-renderable ones), and the JSON `Reflection` (bind groups, std140/std430 struct layouts,
entry-point signatures).

## Verified

- **Emit gate** — `examples.test.ts` (run with `bun run test examples/examples.test.ts`) asserts every renderable example
  emits WebGL2-valid GLSL ES 3.00 (no `f32()` cast leak, no `in` reserved-word identifier, the
  `uint(gl_VertexID)` cast) and that the compute example has WGSL text and no GLSL text.
- **Source-corpus gate** — `shade-examples.test.ts` compiles every `*.shade.ts` file, pins its
  WGSL (and both GLSL stages, where it has them) in `__emit-goldens__/`, and checks the directory
  against the registry in both directions so an unregistered file cannot go quiet.
- **Compile gate** — `bun run gate:compile` emits all 127 registered examples (both corpora),
  and every pass of the ones drawn in several, and hands the WGSL to Tint and every renderable
  GLSL pair to a real WebGL2 context. It then draws each example with passes on WebGL2, reads
  the canvas at frame 0 and frame 30, and for one that reads a frame before, checks that frame
  30 differs from the same frame drawn with no history. It draws each one on WebGPU too, and
  frame 30 there must match WebGL2's, which a pass read upside down on one backend does not.
- **Render gate** — not run in this repository. It was
  X-GIS's `playground/e2e/_shader-dsl-examples-render.spec.ts`, which compiles + links + draws
  each renderable example on a real WebGL2 context (packing the UBO from `reflect()`) and reads
  back a non-blank, varying frame.

## Porting status

[`PORTING.md`](./PORTING.md) classifies all 36 EDSL examples by whether they can be written
in `"use typeshade"` today, with the blocking feature and its [issue #8](https://github.com/typeshade/typeshade/issues/8)
item for each, weighted by how many examples each missing feature holds up. The compiler
accepts the source of two of them; one has shipped as a twin, and the other is held by a
backend bug that writing the twin uncovered.
