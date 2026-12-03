// Compare-exchange and a uniform load: one invocation of a workgroup wins a claim, and all read the winner.
import { cs } from './compute-sync.shade.ts';

export async function run(): Promise<{ claimed: number; out: Uint32Array }> {
  const out = Uint32Array.from({ length: 64 }, (_, i) => i * 3);
  const claimed = new Uint32Array(1);
  await cs({ claimed, out }, 1);
  return { claimed: claimed[0]!, out };
}
