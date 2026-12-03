// Step 15. A `@compute` entry runs once per invocation. The host passes the arrays by name and a count of workgroups; here one workgroup does the whole sum.
// The CPU tier does not run a barrier yet (Rule 8.24). WebGL2 runs it as a pass program (Rule 11.8). This host runs on WebGPU.
import { sum } from './parallel-sum.shade.ts';

export async function run(count = 1000): Promise<number> {
  const numbers = Float32Array.from({ length: count }, (_, i) => (i % 10) + 1);
  const total = new Float32Array(1);
  await sum({ numbers, total }, 1);
  return total[0]!;
}
