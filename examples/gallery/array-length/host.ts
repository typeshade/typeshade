// A compute entry guards on `src.length`: the host binds buffers, and the entry reads their length.
import { scale_all } from './array-length.shade.ts';

export async function run(count = 100): Promise<Float32Array> {
  const src = Float32Array.from({ length: count }, (_, i) => i + 1);
  const dst = new Float32Array(count);
  await scale_all({ src, dst }, Math.ceil(count / 64));
  return dst;
}
