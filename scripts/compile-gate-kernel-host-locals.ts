// Kernel locals named like the two uniforms the WebGL2 kernel host sets by name (issue 2219).

export const KERNEL_HOST_LOCAL_SOURCE = `"use typeshade";
export function dispatchLocal(out: array<f32>, a: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { let _dispatch = 2.; out[i] = a[i] * _dispatch; }
}
export function startLocal(out: array<f32>, a: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { let _start = a[i] * 2.; out[i] = _start + 1.; }
}
`;
