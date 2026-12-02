// ═══ typeshade examples — shared example descriptor ═══
//
// Each example is authored ONCE (real DSL, no runtime dep) and consumed by two surfaces
// from this single source: the CLI printer (examples/print.ts) and the interactive site
// page (/shader-dsl), which emits the module live and RENDERS it on a WebGL2 canvas.
//
// `controls` tells a host how to fill each uniform-struct FIELD per frame; the host
// recovers each field's std140 byte offset from `reflect(module)` — so the same
// reflection that documents the pipeline also drives the live uniform packing.

import type { ModuleDecl } from '../src/index.js';

/** How a host fills one uniform-struct field each frame. */
export type Control =
  | { readonly kind: 'time' } // elapsed seconds → an f32 field
  | { readonly kind: 'resolution' } // canvas size in px → a vec2<f32> field
  // Pointer state → a vec4<f32> field: [x, y, down, used].
  //   x, y — last known pointer position in PIXELS (same units as `resolution`,
  //          bottom-left origin so it divides straight into uv space); updates on
  //          hover as well as drag, so a gallery visitor gets interactivity
  //          without clicking.
  //   down — 1 while a button/touch is held, else 0.
  //   used — 0 until the pointer first enters, 1 forever after: the shader's
  //          autopilot flag (`mix(autopilot, interactive, m.w)`), so a frame
  //          that has never been touched renders the canonical view (thumbnails,
  //          render gates, and reduced-motion all see used = 0).
  | { readonly kind: 'mouse' }
  | { readonly kind: 'const'; readonly value: readonly number[] } // fixed scalar / vec value
  | {
      readonly kind: 'slider';
      readonly label: string;
      readonly min: number;
      readonly max: number;
      readonly step: number;
      readonly value: number;
      /** Also drive this slider from the mouse wheel over the canvas (zoom UX). */
      readonly wheel?: boolean;
    }
  // On/off switch → an f32 field (1 / 0). `value` is the default state — it is
  // what thumbnails, render gates, and an untouched page all see.
  | { readonly kind: 'toggle'; readonly label: string; readonly value: boolean }
  // Drag-to-pan 2D camera → a vec2<f64> uniform field. `value` is the default
  // center as TWO full-precision JS doubles; the host accumulates drags in
  // double precision and packs the DF64Vec2 hi/lo planes with splitF64 each
  // frame (an untouched canvas renders the default center — thumbnails and
  // render gates see the canonical view). Drag scale: a full-canvas-width drag
  // moves the center by `unitsPerWidth × 10^(−v)` where v is the live value of
  // the `zoomExpField` control (the wheel-zoom slider).
  | {
      readonly kind: 'pan2d';
      readonly value: readonly [number, number];
      readonly zoomExpField: string;
      readonly unitsPerWidth: number;
    }
  // Log-magnitude sweep → a vec2<f64> uniform field. The coordinate is
  // `base·10^s + offset` for s = the live value of the `magField` slider, packed
  // as a DF64Vec2 host-side (full JS-double precision). Sweeping s carries the
  // world coordinate from where f32 still resolves the detail (small s) THROUGH
  // the ~2^24 threshold where it collapses (large s) — so the f32 half visibly
  // shatters at a threshold the viewer controls, while the f64 half holds.
  | {
      readonly kind: 'logmag2d';
      readonly magField: string;
      readonly base: readonly [number, number];
      readonly offset: readonly [number, number];
    }
  // Scalar twin of logmag2d → a SCALAR f64 uniform field (`base·10^s + offset`).
  | {
      readonly kind: 'logmag1d';
      readonly magField: string;
      readonly base: number;
      readonly offset: number;
    };

/** One pass of an example drawn in several (change 0026): a program drawn before the example's
 *  own file each frame, into a texture the size of the canvas. A `texture_2d<f32>` binding
 *  named `name`, in any pass or in the example's own file, reads that texture: this frame's
 *  when the pass was drawn earlier, the frame before's when it is the reader or a later pass. */
export interface ShaderPass {
  /** The pass's name, which is also the name of every binding that reads its output. */
  readonly name: string;
  /** Its source file, relative to `examples/` (`passes/trail.shade.ts`). */
  readonly file: string;
  readonly module: ModuleDecl;
}

export interface ShaderExample {
  readonly id: string;
  readonly title: string;
  readonly blurb: string;
  /** One id of `groups.json` (change 0145, M4.4). The registry orders `examples` by the group's
   *  `order`, then by id. A builder example states it in its literal; the `"use typeshade"`
   *  corpus states it in `example.json`. */
  readonly group?: string;
  /** Free words for search and filter (change 0145, M4.4). Optional. */
  readonly tags?: readonly string[];
  /**
   * What the example is FOR, and — for `source` — what surface it is authored on.
   *
   * `cartographic` / `generic` / `compute` group the `fn()` EDSL corpus by subject: they
   * are the three the site's examples table renders, and the order it renders them in.
   *
   * `source` is not a fourth subject, it is the other AUTHORING SURFACE: a `.shade.ts`
   * file that opens with `"use typeshade"` and is compiled to the same IR by `compile()`
   * rather than built by `fn()` / `module()` calls. Same `ShaderExample` shape, same
   * `module`, so every consumer that reads `module` + `renderable` (the compile gate, the
   * emit goldens) takes both corpora without knowing which surface wrote them.
   *
   * These entries live in `shadeExamples` (`_shade.ts`), NOT in `examples` (`index.ts`) —
   * see that file's header for the three site gates that decide it.
   */
  readonly category: 'cartographic' | 'generic' | 'compute' | 'source';
  /** Source-file path relative to `examples/` — lets the site pair this example with its `?raw`
   *  source for display. The basename for a file of that directory; `hosts/<id>/<id>.shade.ts`
   *  for a host example's module (change 0061). */
  readonly file: string;
  readonly module: ModuleDecl;
  /** WebGL2-renderable? The site draws no image for a compute kernel → false. `compile()` emits no GLSL text for one; the WebGL2 tier runs it as a pass program (Rule 11.8). */
  readonly renderable: boolean;
  /** Per-uniform-field fill strategy, keyed by the uniform struct's field name. */
  readonly controls?: Readonly<Record<string, Control>>;
  /** For split-screen comparison examples: on-canvas badges naming the halves
   *  ([left, right]) — the host overlays them so the comparison reads at a glance. */
  readonly splitLabels?: readonly [string, string];
  /** The passes drawn before this example's own file each frame, in draw order (change 0026).
   *  Absent for an example drawn in one pass, which is every example but a few. */
  readonly passes?: readonly ShaderPass[];
}

/**
 * A host example (change 0061): a `"use typeshade"` module and the host file that runs it, written
 * as an application writes it. The host imports the module through the Vite plugin
 * (`typeshade/vite`, surface §64) and runs it through `typeshade/runtime`, and its `run()`
 * resolves to what it read back. Both files are in `examples/hosts/<id>/`; this record carries
 * their text, so a reader of `typeshade/examples` shows them without reading the filesystem.
 */
export interface HostExample {
  /** The example's id, which names its directory and its module: `hosts/<id>/<id>.shade.ts`. */
  readonly id: string;
  /** A short title, from the module's `@example` block. */
  readonly title: string;
  /** What the host does, in a paragraph, from the module's `@example` block. */
  readonly blurb: string;
  /** The module's path, relative to `examples/`. */
  readonly shadeFile: string;
  /** The module's text: `"use typeshade"` source. */
  readonly shadeSource: string;
  /** The host file's path, relative to `examples/`. */
  readonly hostFile: string;
  /** The host file's text: TypeScript, as an application writes it. */
  readonly hostSource: string;
  /** The tiers on which the host's whole `run()` gives its reference with that tier alone, in the
   *  order a call tries them: WebGPU, WebGL2, and the CPU tier of the generated module (Rule
   *  11.7), which the program runtime does not have. Checked, not believed: `bun run
   *  gate:journeys` runs every host on each GPU tier and the unit suite on the CPU tier. */
  readonly tiers: readonly ('webgpu' | 'webgl2' | 'cpu')[];
}

/**
 * A step of the learning path (change 0145): a `"use typeshade"` module and the host file that
 * runs it, as a {@link HostExample} is, in `examples/path/<id>/`. A step uses only the concepts
 * of the steps before it.
 */
export interface PathExample extends HostExample {
  /** The step's number in the path, from 1. */
  readonly step: number;
  /** The part of the path that holds the step, by its name. */
  readonly part: string;
}
