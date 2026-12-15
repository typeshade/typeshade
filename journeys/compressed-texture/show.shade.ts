"use typeshade";

// The kernel half of the compressed-texture journey (change 0186, step C4). A fullscreen triangle
// loads each texel of an 8 x 8 compressed texture that the host wrote with `Texture.write()`, and
// draws it into an `rgba8unorm` target. The shader does not name the compressed format: a
// compressed texture binds where a module declares a filterable float texture.

declare const tex: texture_2d<f32>;

@vertex
export function vs(vi: builtin<"vertex_index">): vec4 {
  const xs: array<f32, 3> = [-1., 3., -1.];
  const ys: array<f32, 3> = [-1., -1., 3.];
  const i = i32(vi);
  return vec4(xs[i], ys[i], 0., 1.);
}

@fragment
export function fs(p: builtin<"position">): vec4 {
  return textureLoad(tex, vec2i(p.xy), 0);
}
