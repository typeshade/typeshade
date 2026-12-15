import { at } from '../../core/overrides.js';
import { describe, type GpuDevice, type Layout } from '../../core/host-entry.js';
import { decide, geometryKind, residentState } from '../../core/resident.js';
import { hostSite } from '../../core/submission.js';
import type { PackEntry } from '../../core/manifest-types.js';
import type { RhiBuffer } from '../../rhi/rhi.js';
import type { ProgramImpl } from '../program.js';

export function residentGeometryBuffer(
  program: ProgramImpl,
  v: unknown,
  field: 'indices' | 'vertices',
  entry: PackEntry,
): RhiBuffer | undefined {
  const state = residentState(v);
  if (state === undefined) return undefined;
  decide(
    state,
    geometryKind(field, entry.vertex?.attributes),
    `"${entry.name}"${at(entry)}: the geometry's ${field}`,
    hostSite,
  );
  const host = state.view();
  const takes =
    field === 'indices'
      ? host instanceof Uint32Array
      : host instanceof Float32Array || host instanceof Int32Array || host instanceof Uint32Array;
  if (!takes)
    throw new TypeError(
      `"${entry.name}"${at(entry)}: the geometry's ${field} is a Buffer of ${describe(host)}; ${
        field === 'indices'
          ? 'indices take a Buffer<u32>'
          : 'vertices take a Buffer<f32>, a Buffer<i32> or a Buffer<u32>'
      }.`,
    );
  const t = host instanceof Float32Array ? 'f32' : host instanceof Int32Array ? 'i32' : 'u32';
  const layout: Layout = { k: 'a', n: null, st: 4, e: { k: 's', t } };
  const bytes = (): ArrayBuffer => {
    const a = state.host as Uint32Array;
    return a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength) as ArrayBuffer;
  };
  return program.residentBuffer(
    state.bufferFor(program.device.native as GpuDevice, layout, bytes, false),
  );
}

export function uploadedGeometryBuffer(
  program: ProgramImpl,
  v: ArrayBufferView | object,
  usage: 'vertex' | 'index',
  entry: PackEntry,
): RhiBuffer {
  const rt = program.rt;
  if (!ArrayBuffer.isView(v)) {
    const host = rt.rhi.fromNative('buffer', v);
    if (host === undefined)
      throw new TypeError(
        `"${entry.name}"${at(entry)}: the geometry's ${usage === 'vertex' ? 'vertices' : 'indices'} ${describe(v)} is no buffer of this device.`,
      );
    return host;
  }
  const size = Math.ceil(v.byteLength / 4) * 4;
  const buffer = rt.pool.take(size, [usage, 'copy-dst']);
  const bytes = new Uint8Array(size);
  bytes.set(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
  rt.rhi.writeBuffer(buffer, 0, bytes);
  return buffer;
}
