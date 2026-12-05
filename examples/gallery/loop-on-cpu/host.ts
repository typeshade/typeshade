// Loops the proof refuses run on the CPU tier: the host calls each one, and the loop means what it says.
import { counted, firstNegative, halve, logged, nearest, prefix } from './loop-on-cpu.shade.ts';

export async function run(count = 8): Promise<{
  halved: Float32Array;
  first: number;
  nearest: number;
  prefix: Float32Array;
  counted: Float32Array;
  logged: Float32Array;
}> {
  const xs = Float32Array.from({ length: count }, (_, i) => ((i * 5) % 7) - (i % 4 === 3 ? 3 : 0));
  const halved = xs.slice();
  await halve(halved);
  const first = await firstNegative(xs);
  const closest = await nearest(xs, 4.2);
  const sums = xs.slice();
  await prefix(sums);
  const tallied = xs.slice();
  await counted(tallied);
  const doubled = xs.slice();
  await logged(doubled);
  return { halved, first, nearest: closest, prefix: sums, counted: tallied, logged: doubled };
}
