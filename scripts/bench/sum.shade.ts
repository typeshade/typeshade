"use typeshade";

export function sum(xs: array<f32>): f32 {
  let s = 0.;
  for (const x of xs) s += x;
  return s;
}
