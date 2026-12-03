// Step 12. The host calls the function with the array. The compiler runs its loop on the GPU.
// When the promise resolves, the array holds what the function wrote.
import { doubled } from './double-array.shade.ts';

export async function run(count = 100): Promise<Float32Array> {
  const numbers = Float32Array.from({ length: count }, (_, i) => i);
  await doubled(numbers);
  return numbers;
}
