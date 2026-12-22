"use typeshade";

export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = xs[i] * 2.;
  }
}

export function triple(x: f32): f32 {
  return x * 3.;
}

@fragment
export function paint(): vec4 {
  return vec4(1., 0., 0., 1.);
}
