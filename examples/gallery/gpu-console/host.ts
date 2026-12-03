// A compute entry that logs from the GPU: the host reads the doubled values the entry wrote.
import { main } from './gpu-console.shade.ts';

export async function run(count = 8): Promise<Float32Array> {
  const xs = Float32Array.from({ length: count }, (_, i) => i + 1);
  const out = new Float32Array(count);
  await main({ xs, out }, 1);
  return out;
}
