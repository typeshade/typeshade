"use typeshade";

// Weighted components expose lane and column swaps; the host passes the bare value.
declare const double3Value: uniform<vec3f64>;

@vertex
export function vs(i: builtin<"vertex_index">): vec4 {
  const xs: array<f32, 3> = [-1., 3., -1.];
  const ys: array<f32, 3> = [-1., -1., 3.];
  return vec4(xs[i], ys[i], 0., 1.);
}

@fragment
export function fs(): location<0, vec4> {
  const d = (double3Value - vec3f64(f64(1), f64(1), f64(1))) * f64(1073741824);
  return vec4(f32(d.x + d.y * f64(2) + d.z * f64(3)) / 64., 0.25, 0.75, 1.);
}
