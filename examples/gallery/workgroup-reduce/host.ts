// A workgroup reduction: 64 invocations sum 64 values through workgroup memory, one sum for each workgroup.
import { reduce } from './workgroup-reduce.shade.ts';

export async function run(groups = 16): Promise<{ sums: Float32Array }> {
  const src = Float32Array.from({ length: groups * 64 }, (_, i) => (i % 7) - 3);
  const sums = new Float32Array(groups);
  await reduce({ src, sums }, groups);
  return { sums };
}
