import type { DocTexts } from '../types.js';

export const ATTRIBUTE_TEXTS: DocTexts = {
  vertex:
    "Marks the pipeline's vertex-stage entry point, on the function declaration: `@vertex export function vs(…) { … }`. The entry takes the function's name.",
  fragment:
    "Marks the pipeline's fragment-stage entry point, on the function declaration: `@fragment export function fs(…) { … }`. The entry takes the function's name.",
  pure: 'Marks a function that the host supplies, on a `declare function`: `@pure declare function project(p: vec3): vec4;`. It promises that the function writes nothing, does not `discard`, takes no derivative in a fragment entry (a texture sample with an implicit level among them), and gives one value for equal arguments. The compiler may then share and drop calls, and it never runs a call that the program would not run. A wrong mark gives a wrong picture with no diagnostic.',
  compute:
    'Marks a compute-stage entry point with its workgroup size, one to three extents, on the function declaration: `@compute([64]) export function main(…) { … }`. A bare `@compute` takes 64.',
  workgroup_size:
    'Optionally states the workgroup size of each loop that does not reduce in a kernel function, an exported function that takes an array with no size or a 2D storage texture, as one extent: `@workgroup_size([128]) export function scale(xs: array<f32>) { … }`. Without it the compiler chooses the size, and a loop that reduces runs at 256 whatever is written. An entry takes its size as `@compute([128])`.',
  builtin:
    'The decorated form of `builtin<N>`, a WebGPU builtin value: `i: builtin<"vertex_index">` for `@builtin("vertex_index") i: u32`.',
  location:
    'The decorated form of `location<I, T>`, a numeric shader IO location: `uv: location<0, vec2>` for `@location(0) uv: vec2`.',
  interpolate:
    'The decorated form of the `interpolate` option, `location<0, u32, { interpolate: "flat" }>`, or a type and a sampling as `{ interpolate: ["linear", "centroid"] }`. An integer varying takes `flat` automatically. `"linear"` and the `"sample"` position are not supported yet by the GLSL backend (Rule 10.3; GLSL ES 3.00 has `smooth`, `flat` and `centroid` only), so they fail the module closed there.',
  invariant:
    'The decorated form of the `invariant` option, `builtin<"position", { invariant: true }>`: WGSL\'s promise that this position is computed the same way in two pipelines, so a depth pre-pass matches the shading pass. Emits `invariant gl_Position;` on GLSL ES 3.00.',
  blend_src:
    'The decorated form of the `blend_src` option, `location<0, vec4, { blend_src: 0 }>` beside `{ blend_src: 1 }`: which of the two colours a dual-source blend mixes this fragment output is. Derives the `dualSourceBlending` capability; the GLSL lowering of a second source is not supported yet (Rule 10.3), so a module using it fails closed there.',
};
