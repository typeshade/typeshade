import { at } from '../../core/overrides.js';
import { describe } from '../../core/host-entry.js';
import { residentState } from '../../core/resident/registry.js';
import type { PackEntry } from '../../core/manifest-types.js';
import type { RhiBuffer } from '../../rhi/rhi.js';
import { partFor } from '../parts.js';
import type { ProgramImpl } from '../program.js';

export function residentGeometryBuffer(
  program: ProgramImpl,
  v: unknown,
  field: 'indices' | 'vertices',
  entry: PackEntry,
): RhiBuffer | undefined {
  const state = residentState(v);
  if (state === undefined) return undefined;
  return partFor('buffers', `geometry.${field}`).geometry(program, state, field, entry);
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
