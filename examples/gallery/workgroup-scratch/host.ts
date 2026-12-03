// Workgroup memory as scratch: each invocation squares its value in its own slot of the workgroup array.
import { scratch } from './workgroup-scratch.shade.ts';

export async function run(count = 100): Promise<{ dst: Float32Array; counts: Uint32Array }> {
  const src = Float32Array.from({ length: count }, (_, i) => (i % 9) - 4);
  const dst = new Float32Array(count);
  const counts = new Uint32Array(count);
  await scratch({ src, dst, counts }, Math.ceil(count / 64));
  return { dst, counts };
}
