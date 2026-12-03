// A kernel function over an array of structs: the host passes plain objects and gets them updated in place.
import { step } from './loop-struct-array.shade.ts';

export async function run(count = 8, dt = 0.125): Promise<{ pos: number[][]; vel: number[][] }> {
  const ps = Array.from({ length: count }, (_, i) => ({
    pos: [i, 0.0625 * (i % 4), 0.5 * i, 1] as const,
    vel: [0.5, i % 2 === 0 ? -2 : 3, 0.25 * i, 0] as const,
  }));
  await step(ps, dt);
  return { pos: ps.map((p) => [...p.pos]), vel: ps.map((p) => [...p.vel]) };
}
