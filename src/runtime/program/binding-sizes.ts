import { at } from '../../core/overrides.js';
import { byteSize } from '../../core/host-entry.js';
import { residentState } from '../../core/resident/registry.js';
import type { PackEntry } from '../../core/manifest-types.js';
import type { Bindings, PipelineShape, ProgramImpl, Slot } from '../program.js';

const RESOURCE_KINDS = new Set(['uniform-buffer', 'storage-buffer']);

export function checkBindingSizes(
  program: ProgramImpl,
  shape: PipelineShape,
  entry: PackEntry,
  values: Bindings,
): void {
  if (typeof values !== 'object' || values === null) return;
  const limits = program.rt.limits;
  for (const g of shape.groups)
    for (const s of g.slots) {
      const b = s.binding;
      if (
        b.name === '_console' ||
        b.name === '_fp64' ||
        !RESOURCE_KINDS.has(b.resource.resourceKind)
      )
        continue;
      const v = values[b.name];
      if (v === undefined) continue;
      const sizes = sizesOf(program, s, v);
      if (sizes === undefined) continue;
      const uniform = b.resource.resourceKind === 'uniform-buffer';
      const bind = uniform ? 'maxUniformBufferBindingSize' : 'maxStorageBufferBindingSize';
      const where = `"${entry.name}"${at(entry)}, binding "${b.name}" (${b.type})`;
      const bound = limits[bind];
      if (bound !== undefined && sizes.bound > bound)
        throw new RangeError(
          `${where} is ${sizes.bound} bytes; this device binds at most ${bound} bytes in one ${uniform ? 'uniform' : 'storage'} binding (${bind}).`,
        );
      const max = limits['maxBufferSize'];
      if (sizes.made !== undefined && max !== undefined && sizes.made > max)
        throw new RangeError(
          `${where} is ${sizes.made} bytes; this device makes at most ${max} bytes in one buffer (maxBufferSize).`,
        );
    }
}

function sizesOf(
  program: ProgramImpl,
  s: Slot,
  v: unknown,
): { bound: number; made?: number } | undefined {
  const b = s.binding;
  const uniform = b.resource.resourceKind === 'uniform-buffer';
  try {
    const host =
      typeof v === 'object' && v !== null ? program.device.fromNative('buffer', v) : undefined;
    if (host !== undefined) return { bound: host.size };
    const state = residentState(v);
    if (state !== undefined) {
      if (s.layout === undefined) return undefined;
      const size = byteSize(s.layout, state.host, b.name);
      return { bound: size, made: size };
    }
    if (s.layout === undefined) return undefined;
    const size = byteSize(s.layout, v, b.name);
    const pooled = Math.max(16, Math.ceil(size / 16) * 16);
    return { bound: uniform ? pooled : size, made: pooled };
  } catch {
    return undefined;
  }
}
