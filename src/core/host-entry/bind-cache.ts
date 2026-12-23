import type { GpuBuffer, GpuDevice } from '../host-entry.js';

export interface DeviceBinds {
  ring?: GpuBuffer;
  cap: number;
  groups: Map<string, { readonly group: unknown; readonly ids: readonly number[] }>;
  keysOf: Map<number, Set<string>>;
  stats: { hits: number; misses: number; clears: number };
}

const deviceBinds = new WeakMap<GpuDevice, DeviceBinds>();
export const kept = new WeakSet<object>();
export const bufferIds = new WeakMap<object, number>();

export function bindsOf(d: GpuDevice): DeviceBinds {
  let s = deviceBinds.get(d);
  if (s === undefined)
    deviceBinds.set(
      d,
      (s = {
        cap: 0,
        groups: new Map(),
        keysOf: new Map(),
        stats: { hits: 0, misses: 0, clears: 0 },
      }),
    );
  return s;
}

export function keepBuffer(buffer: GpuBuffer): GpuBuffer {
  kept.add(buffer);
  return buffer;
}

export function forgetBuffer(d: GpuDevice, buffer: GpuBuffer): void {
  kept.delete(buffer);
  const s = deviceBinds.get(d);
  const id = bufferIds.get(buffer);
  if (s === undefined || id === undefined) return;
  for (const key of s.keysOf.get(id) ?? []) {
    for (const other of s.groups.get(key)?.ids ?? [])
      if (other !== id) s.keysOf.get(other)?.delete(key);
    s.groups.delete(key);
  }
  s.keysOf.delete(id);
}
