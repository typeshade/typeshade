// Atomics in a compute entry: a histogram, a count and a maximum, and the first value that arrived.
import { histogram } from './atomic-histogram.shade.ts';

export async function run(count = 200): Promise<{
  bins: Uint32Array;
  count: number;
  maxBin: number;
  firstValue: Uint32Array;
}> {
  const src = Float32Array.from({ length: count }, (_, i) => ((i * 7) % 20) / 20);
  const bins = new Uint32Array(8);
  const summary = { count: 0, maxBin: 0 };
  const firstValue = new Uint32Array(1);
  await histogram({ src, bins, summary, firstValue }, Math.ceil(count / 64));
  return { bins, count: summary.count, maxBin: summary.maxBin, firstValue };
}
