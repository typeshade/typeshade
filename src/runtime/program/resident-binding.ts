import {
  byteSize,
  describe,
  Misfit,
  pack,
  type GpuDevice,
  type Layout,
} from '../../core/host-entry.js';
import { at } from '../../core/overrides.js';
import { decide, geometryKind, layoutKind, type ResidentArrayState } from '../../core/resident.js';
import { hostSite } from '../../core/submission.js';
import type { PackBinding, PackEntry } from '../../core/manifest-types.js';
import type { RhiBindResource, RhiBuffer } from '../../rhi/rhi.js';
import { refuseBufferOfOtherDevice } from '../device-mismatch.js';
import type { ProgramImpl } from '../program.js';

export function boundBuffer(
  program: ProgramImpl,
  state: ResidentArrayState,
  layout: Layout | undefined,
  b: PackBinding,
  entry: PackEntry,
  where: string,
): RhiBindResource {
  refuseBufferOfOtherDevice(where, state, program.device.native);
  decide(state, layout === undefined ? undefined : layoutKind(layout), where, hostSite);
  if (layout === undefined)
    throw new TypeError(
      `${where} has no host value${b.noLayout !== undefined ? `: ${b.noLayout}` : ''}.`,
    );
  const writes = entry.bindings?.find((x) => x.name === b.name)?.writes ?? false;
  try {
    return {
      buffer: program.residentBuffer(
        state.bufferFor(
          program.device.native as GpuDevice,
          layout,
          () => {
            const bytes = new ArrayBuffer(byteSize(layout, state.host, b.name));
            pack(new DataView(bytes), 0, layout, state.host, b.name);
            return bytes;
          },
          writes,
        ),
      ),
    };
  } catch (err) {
    if (err instanceof Misfit) throw new TypeError(`${where}: ${err.path} ${err.problem}.`);
    throw err;
  }
}

export function geometryBufferOfState(
  program: ProgramImpl,
  state: ResidentArrayState,
  field: 'indices' | 'vertices',
  entry: PackEntry,
): RhiBuffer {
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
