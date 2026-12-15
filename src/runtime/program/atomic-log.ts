import type { Pack, PackEntry } from '../../core/manifest-types.js';
import type { PackAtomicFallbackEntry } from '../../core/manifest/atomic-fallback-types.js';
import {
  FALLBACK_NAMES,
  INDIRECT_ISSUE,
  LOG_HEADER_BYTES,
  REQUEST_WORDS,
} from '../../core/passes/atomic-fallback/names.js';
import type { RuntimeImpl } from '../runtime.js';
import { CallBuffer } from './call-values.js';

const REQUEST_BYTES = REQUEST_WORDS * 4;

export function logPlanOf(manifest: Pack, e: PackEntry): PackAtomicFallbackEntry | undefined {
  const form = manifest.atomicFallback;
  if (form === undefined || 'none' in form || manifest.wgsl !== form.wgsl) return undefined;
  return form.log.entries[e.name];
}

export function refuseIndirect(e: PackEntry): never {
  throw new TypeError(
    `"${e.name}": an indirect dispatch of an entry that stores to an atomic<vec2u> is not supported yet on this device: the request log cannot be sized from counts that only the device knows (issue #${INDIRECT_ISSUE}).`,
  );
}

export function bindLog(
  rt: RuntimeImpl,
  e: PackEntry,
  plan: PackAtomicFallbackEntry,
  invocations: number,
  bindings: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const bytes = LOG_HEADER_BYTES + invocations * plan.perInvocation * REQUEST_BYTES;
  const limit = Math.min(
    rt.limits['maxStorageBufferBindingSize'] ?? Infinity,
    rt.limits['maxBufferSize'] ?? Infinity,
  );
  if (bytes > limit)
    throw new RangeError(
      `"${e.name}": the request log of ${invocations} invocations is ${bytes} bytes; this device binds at most ${limit} bytes in one storage binding, and a dispatch split into chunks is not supported yet (issue #2346).`,
    );
  const buffer = rt.pool.take(bytes, ['storage', 'copy-dst']);
  rt.rhi.writeBuffer(buffer, 0, new Uint32Array(LOG_HEADER_BYTES / 4));
  return { ...bindings, [FALLBACK_NAMES.binding]: new CallBuffer(buffer, bytes) };
}

export const workgroupSizeOf = (shape: readonly [number, number, number]): number =>
  shape[0] * shape[1] * shape[2];
