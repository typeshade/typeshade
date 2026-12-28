// Functions handed to an array method of a kernel function that assign their own parameters
// (issue 3303): the copy of the parameter once read a name that the kernel does not declare.

export const KERNEL_CALLBACK_WRITE_SOURCE = `"use typeshade";
export function stored(a: array<f32>, out: array<f32>): void {
  a.forEach((v, i) => { v = v * 2.; out[i] = v; });
}
export function foldedByWriter(a: array<f32>): f32 {
  return a.reduce((p: f32, v: f32): f32 => { v = v * 2.; return p + v; }, 0.);
}
export function testedByWriter(a: array<f32>): bool {
  return a.some((v) => { v += 1.; return v > 3.; });
}
export function foundByWriter(a: array<f32>): i32 {
  return a.findIndex((v) => { v += 1.; return v > 3.; });
}
export function nested(a: array<f32>, out: array<f32>): void {
  a.forEach((v, i) => {
    v += 1.;
    out[i] = a.reduce((p, v) => { v = v * 2.; return p + v; }, 0.) + v;
  });
}
`;
