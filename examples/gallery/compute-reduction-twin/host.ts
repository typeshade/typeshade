// A compute entry that folds a window of eight numbers into one, with the output count in a uniform.
import { reduce_windows } from './compute-reduction-twin.shade.ts';

export async function run(windows = 100): Promise<Float32Array> {
  const input = Float32Array.from({ length: windows * 8 }, (_, i) => (i % 13) + 1);
  const output = new Float32Array(windows);
  await reduce_windows({ input, output, params: [windows, 0, 0, 0] }, Math.ceil(windows / 64));
  return output;
}
