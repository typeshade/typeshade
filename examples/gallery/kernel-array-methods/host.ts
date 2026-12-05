// Array methods in kernel functions: a reduction, then a scale by what it found, in two calls.
import { firstAbove, scale, sumOfSquares } from './kernel-array-methods.shade.ts';

export async function run(count = 8): Promise<{ normalized: Float32Array; first: number }> {
  const xs = Float32Array.from({ length: count }, (_, i) => i + 1);
  const length = Math.sqrt(await sumOfSquares(xs));
  const normalized = new Float32Array(count);
  await scale(xs, normalized, 1 / length);
  const first = await firstAbove(normalized, 0.5);
  return { normalized, first };
}
