import type { DocTexts } from '../types.js';

export const ATTRIBUTE_TYPE_TEXTS: DocTexts = {
  builtin:
    'A WebGPU builtin value, of the type WGSL gives it: `i: builtin<"vertex_index">` on an entry parameter is a `u32`, `pos: builtin<"position">` on an entry IO field a `vec4`. An option is the second argument: `builtin<"position", { invariant: true }>`. `clip_distances` is the one name that writes its type, `builtin<"clip_distances", array<f32, 4>>`. A written type that WGSL fixes, `builtin<"vertex_index", u32>`, is the migration form: the compiler warns on it (TS8028), and `typeshade migrate` rewrites it.',
  location:
    'A shader IO location of type `T`, at the number written: `uv: location<0, vec2>`. An input or output that writes none, `uv: vec2`, takes its location from the compiler; write `location<n, T>` to fix the number or to carry an option. Options: `{ interpolate: "flat" }` or `{ interpolate: ["linear", "centroid"] }`, and `{ blend_src: 0 | 1 }` on a field of a dual-source fragment output struct.',
};
