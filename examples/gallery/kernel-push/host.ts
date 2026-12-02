// A kernel function that appends with `push`: the host passes the capacity and reads the indices.
import { strong } from './kernel-push.shade.ts';

export async function run(count = 40, threshold = 0.5): Promise<Uint32Array> {
  const xs = Float32Array.from({ length: count }, (_, i) => ((i * 7) % 10) / 10);
  const out = new Uint32Array(count);
  const appended = await strong(xs, threshold, out);
  return out.slice(0, Math.min(appended, out.length));
}
