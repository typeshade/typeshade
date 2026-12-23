import type {
  Checked,
  ComputeEntry,
  DrawBinding,
  EntryBinding,
  GpuBuffer,
  GpuDevice,
} from '../host-entry.js';
import type { GpuPipeline } from './gpu-types.js';
import {
  bindsOf,
  bufferIds,
  forgetBuffer,
  keepBuffer,
  kept,
  type DeviceBinds,
} from './bind-cache.js';
import { isBuffer } from './binding-kinds.js';
import type { ConsoleBinding } from './console-buffer.js';
import { packed } from './check-bindings.js';
import { USAGE } from './usage.js';

const pipelineIds = new WeakMap<object, number>();
let idCount = 0;
const idOf = (o: object, ids: WeakMap<object, number>): number => {
  let id = ids.get(o);
  if (id === undefined) ids.set(o, (id = ++idCount));
  return id;
};

const MAX_GROUPS = 512;

export function bindCacheStats(d: GpuDevice): {
  hits: number;
  misses: number;
  clears: number;
  groups: number;
  keys: number;
  uniformBytes: number;
} {
  const s = bindsOf(d);
  let keys = 0;
  for (const k of s.keysOf.values()) keys += k.size;
  return { ...s.stats, groups: s.groups.size, keys, uniformBytes: s.cap };
}

function ringFor(d: GpuDevice, s: DeviceBinds, total: number): GpuBuffer {
  if (s.ring === undefined || s.cap < total) {
    const cap = Math.max(total, s.cap * 2, 4096);
    const old = s.ring;
    s.ring = keepBuffer(d.createBuffer({ size: cap, usage: USAGE.UNIFORM | USAGE.COPY_DST }));
    s.cap = cap;
    if (old !== undefined) {
      forgetBuffer(d, old);
      old.destroy();
    }
  }
  return s.ring;
}

interface UniformAt {
  readonly buffer: GpuBuffer;
  readonly at: number;
  readonly size: number;
}

export function uniformsOf(
  d: GpuDevice,
  taken: readonly { readonly e: ComputeEntry; readonly checked: Checked }[],
): Map<EntryBinding, UniformAt>[] {
  const align = d.limits?.minUniformBufferOffsetAlignment ?? 256;
  const bytes = taken.map(({ e, checked }) => {
    const found = new Map<EntryBinding, ArrayBuffer>();
    for (const b of e.bindings)
      if (isBuffer(b) && b.space === 'uniform' && checked.onDevice?.get(b.name) === undefined)
        found.set(b, packed(b, checked.values[b.name]));
    return found;
  });
  let total = 0;
  for (const found of bytes)
    for (const v of found.values()) total += Math.ceil(v.byteLength / align) * align;
  const s = bindsOf(d);
  const ring = total === 0 ? undefined : ringFor(d, s, total);
  let at = 0;
  return bytes.map((found) => {
    const placed = new Map<EntryBinding, UniformAt>();
    for (const [b, v] of found) {
      d.queue.writeBuffer(ring!, at, v);
      placed.set(b, { buffer: ring!, at, size: v.byteLength });
      at += Math.ceil(v.byteLength / align) * align;
    }
    return placed;
  });
}

export function offsetsOf(
  bindings: readonly DrawBinding[],
  g: number,
  at: ReadonlyMap<DrawBinding, number>,
): number[] {
  return bindings
    .filter((b) => b.group === g && b.space === 'uniform')
    .sort((x, y) => x.binding - y.binding)
    .map((b) => at.get(b)!);
}

export function bindGroupFor(
  d: GpuDevice,
  pipeline: GpuPipeline,
  g: number,
  entries: readonly { readonly binding: number; readonly resource: unknown }[],
): unknown {
  let key = `${idOf(pipeline, pipelineIds)}/${g}`;
  for (const { binding, resource } of entries) {
    const r = resource as { buffer?: object; offset?: number; size?: number };
    if (r.buffer === undefined || !kept.has(r.buffer))
      return d.createBindGroup({ layout: pipeline.getBindGroupLayout(g), entries });
    key += `;${binding}:${idOf(r.buffer, bufferIds)}:${r.offset ?? 0}:${r.size ?? 'all'}`;
  }
  const s = bindsOf(d);
  let group = s.groups.get(key)?.group;
  if (group !== undefined) s.stats.hits++;
  else {
    s.stats.misses++;
    if (s.groups.size >= MAX_GROUPS) {
      s.stats.clears++;
      s.groups.clear();
      s.keysOf.clear();
    }
    group = d.createBindGroup({ layout: pipeline.getBindGroupLayout(g), entries });
    const ids = entries.map(({ resource }) =>
      idOf((resource as { buffer: object }).buffer, bufferIds),
    );
    s.groups.set(key, { group, ids });
    for (const id of ids) {
      const keys = s.keysOf.get(id);
      if (keys === undefined) s.keysOf.set(id, new Set([key]));
      else keys.add(key);
    }
  }
  return group;
}

export function groupEntries(
  bindings: readonly DrawBinding[],
  resource: (b: DrawBinding) => unknown,
  log: ConsoleBinding | undefined,
): Map<number, { binding: number; resource: unknown }[]> {
  const groups = new Map<number, { binding: number; resource: unknown }[]>();
  const add = (g: number, e: { binding: number; resource: unknown }): void => {
    let list = groups.get(g);
    if (list === undefined) groups.set(g, (list = []));
    list.push(e);
  };
  for (const b of bindings) add(b.group, { binding: b.binding, resource: resource(b) });
  if (log !== undefined) add(log.group, log.entry);
  return new Map([...groups].sort(([a], [b]) => a - b));
}
