// Step 14. Call the kernel function like any async function. The host passes no workgroup count.
import { sum } from './sum-array.shade.ts';

export async function run(count = 1000): Promise<number> {
  const numbers = Float32Array.from({ length: count }, (_, i) => (i % 10) + 1);
  const total = await sum(numbers);
  return total;
}
