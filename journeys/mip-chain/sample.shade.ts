"use typeshade";

// The kernel half of the mip-chain journey (change 0177). One row of five pixels samples the
// centre of a texture at a level of detail that grows by one half for each pixel: 0, 0.5, 1, 1.5
// and 2. A trilinear sampler reads the two levels around it and mixes them.

declare const tex: texture_2d<f32>;
declare const smp: sampler;

@vertex
export function vs(vi: builtin<"vertex_index">): vec4 {
  const xs: array<f32, 3> = [-1., 3., -1.];
  const ys: array<f32, 3> = [-1., -1., 3.];
  const i = i32(vi);
  return vec4(xs[i], ys[i], 0., 1.);
}

@fragment
export function fs(p: builtin<"position">): vec4 {
  return textureSampleLevel(tex, smp, vec2(0.5, 0.5), (p.x - 0.5) * 0.5);
}
