import type { Fp64Passes } from './emit/lower.js';
import { fusedFor, type Fused, type FusedMember, type Unbuilt } from './fuse-entry.js';
import type { RecordedCall } from './fuse-record.js';
import type { KernelFace } from './host-kernel.js';
import { fromPortable } from './ir/portable.js';
import type { CallOwner } from './owner.js';
import type { Fp64Flavor } from './passes/fp64-lower.js';
import { moduleUsesF64 } from './passes/fp64-lower/usage.js';

export const fp64Source = {
  load: (): Promise<Fp64Passes> => import('./passes/fp64-passes.js').then((m) => m.FP64_PASSES),
};

export type F64Code = { readonly passes: Fp64Passes } | { readonly failed: string };

let loaded: { readonly load: typeof fp64Source.load; readonly passes: Fp64Passes } | undefined;

const holding = new WeakMap<KernelFace, boolean>();

function holdsF64(k: KernelFace): boolean {
  let holds = holding.get(k);
  if (holds === undefined) {
    try {
      holds = k.fuse !== undefined && moduleUsesF64(fromPortable(k.fuse.ir));
    } catch {
      holds = false;
    }
    holding.set(k, holds);
  }
  return holds;
}

export function f64CodeFor(
  calls: readonly RecordedCall[],
  owner: CallOwner,
): F64Code | Promise<F64Code | undefined> | undefined {
  const faces = calls.flatMap((c) => (c.kind === 'kernel' ? [c.k] : []));
  if (faces.length < 2 || !owner.tiers().includes('webgpu') || !faces.some(holdsF64))
    return undefined;
  const { load } = fp64Source;
  if (loaded?.load === load) return { passes: loaded.passes };
  const loading = (): Promise<F64Code> =>
    load().then(
      (passes) => {
        loaded = { load, passes };
        return { passes };
      },
      (error: unknown) => ({ failed: error instanceof Error ? error.message : String(error) }),
    );
  return owner.device().then((device) => (device === null ? undefined : loading()));
}

export function fusedWithF64(
  code: F64Code | undefined,
  members: readonly FusedMember[],
  contracted: readonly number[],
  flavor: Fp64Flavor,
): Fused | Unbuilt {
  const passes = code !== undefined && 'passes' in code ? code.passes : undefined;
  const built = fusedFor(members, contracted, flavor, passes);
  if (!('needsF64' in built) || code === undefined || !('failed' in code)) return built;
  return { none: `the code for f64 did not load (${code.failed})` };
}
