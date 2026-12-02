// Reductions in kernel functions: a sum, a mean and variance from one pass, and a histogram.
import { histogram, meanVariance, sum } from './loop-reduction.shade.ts';

export async function run(count = 1000): Promise<{
  total: number;
  mean: number;
  variance: number;
  bins: Uint32Array;
}> {
  const xs = Float32Array.from({ length: count }, (_, i) => (i % 10) + 1);
  const total = await sum(xs);
  const [mean, variance] = await meanVariance(xs);
  const bins = new Uint32Array(10);
  await histogram(xs, bins, 1, 1);
  return { total, mean, variance, bins };
}
