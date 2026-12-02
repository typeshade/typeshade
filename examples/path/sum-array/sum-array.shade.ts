"use typeshade";

// Step 14. A function that takes an array and returns a number is a kernel function. Its loop runs on the GPU.
export function sum(xs: array<f32>): f32 {
  let s = 0.;
  for (const x of xs) {
    s += x;
  }
  return s;
}
