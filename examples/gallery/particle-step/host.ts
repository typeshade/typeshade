// A compute entry whose methods change their object: each particle moves, bounces and may come to rest.
import { k } from './particle-step.shade.ts';

export async function run(
  count = 20,
  delta = 0.25,
): Promise<{ pos: number[][]; vel: number[][]; age: number[] }> {
  const ps = Array.from({ length: count }, (_, i) => {
    const slow = i % 7 === 6;
    const vx = slow ? 0.002 : 0.5 + 0.25 * (i % 3);
    const vy = slow ? 0.004 : i % 3 === 0 ? -2 : 1;
    return { pos: [0.5 * i, 0.125 + 0.25 * (i % 4)] as const, vel: [vx, vy] as const, age: 0 };
  });
  await k({ ps, delta }, Math.ceil(count / 64));
  return {
    pos: ps.map((p) => [...p.pos]),
    vel: ps.map((p) => [...p.vel]),
    age: ps.map((p) => p.age),
  };
}
