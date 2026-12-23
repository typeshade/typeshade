import type { Fp64Passes } from './emit/lower.js';
import { fusedFor, type FusedMember, type Fused, type Unbuilt } from './fuse-entry.js';
import type { Fp64Flavor } from './passes/fp64-lower.js';

export const fp64Source = {
  load: (): Promise<Fp64Passes> => import('./passes/fp64-passes.js').then((m) => m.FP64_PASSES),
};

export async function fusedWithF64(
  members: readonly FusedMember[],
  contracted: readonly number[],
  flavor: Fp64Flavor,
): Promise<Fused | Unbuilt> {
  const built = fusedFor(members, contracted, flavor);
  if (!('needsF64' in built)) return built;
  let passes: Fp64Passes;
  try {
    passes = await fp64Source.load();
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    return { none: `the code for f64 did not load (${why})` };
  }
  return fusedFor(members, contracted, flavor, passes);
}
