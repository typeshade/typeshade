// Kernel functions collect into JavaScript's own `Set` and `Map`, passed by reference.
import { labels, latest, lookup } from './kernel-set-unique.shade.ts';

export async function run(count = 64): Promise<{
  seen: number[];
  count: number;
  last: [number, number][];
  found: Float32Array;
}> {
  const pixels = Uint32Array.from({ length: count }, (_, i) => (i * 5) % 7);
  const seen = new Set<number>();
  const unique = await labels(pixels, seen);
  const weights = Float32Array.from({ length: count }, (_, i) => i / 4);
  const last = new Map<number, number>();
  await latest(pixels, weights, last);
  const found = new Float32Array(10);
  await lookup(
    Uint32Array.from({ length: 10 }, (_, i) => i),
    last,
    found,
  );
  return { seen: [...seen], count: unique, last: [...last], found };
}
