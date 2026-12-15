import { describe } from '../core/host-entry.js';
import type { Layout } from '../core/host-entry.js';
import { DEFAULT_OWNER_LABEL, deviceOwners } from './device-owners.js';
import { decide, residentState, type ResidentArrayState } from '../core/resident.js';
import { hostSite } from '../core/submission.js';
import type { PackEntry } from '../core/manifest-types.js';
import type { RhiBuffer, RhiRenderPass } from '../rhi/rhi.js';
import type { Geometry, IndirectGeometry } from './geometry.js';
import type { GpuDevice } from '../core/host-entry.js';
import type { ProgramImpl } from './program.js';

export interface DrawSite {
  readonly rhi: object;
  readonly bindings: unknown;
}

const DIRECT_KEYS = [
  'count',
  'instances',
  'firstVertex',
  'firstIndex',
  'baseVertex',
  'firstInstance',
] as const;

const RECORD_LAYOUT: Layout = { k: 'a', n: null, st: 4, e: { k: 's', t: 'u32' } };

export const recordWords = (geometry: Geometry): 4 | 5 => (geometry.indices === undefined ? 4 : 5);

export function indirectState(geometry: IndirectGeometry): ResidentArrayState {
  return residentState(geometry.indirect)!;
}

export function recordOffset(geometry: IndirectGeometry): number {
  return geometry.offset ?? 0;
}

export function checkIndirectGeometry(
  geometry: IndirectGeometry,
  entry: PackEntry,
  draw?: DrawSite,
): void {
  for (const key of DIRECT_KEYS)
    if (geometry[key] !== undefined)
      throw new TypeError(
        `the geometry gives indirect and ${key}. An indirect draw reads its counts from the record.`,
      );
  const value: unknown = geometry.indirect;
  const state = residentState(value);
  if (state === undefined)
    throw new TypeError(`geometry.indirect takes a Buffer<u32>. Got ${describe(value)}.`);
  if (state.destroyed)
    throw new TypeError(
      'geometry.indirect: this Buffer was disposed; make a new one with array().',
    );
  const owner = deviceOwners.get(draw?.rhi ?? {});
  if (state.ownedBy !== owner) {
    const theirs = state.ownedBy?.label ?? DEFAULT_OWNER_LABEL;
    const ours = owner?.label ?? DEFAULT_OWNER_LABEL;
    throw new TypeError(
      `geometry.indirect belongs to ${theirs}, and a draw of ${ours} takes the Buffers of ${ours}.`,
    );
  }
  decide(state, 'u32', 'geometry.indirect', hostSite);
  const view = state.view();
  if (ArrayBuffer.isView(view) && !(view instanceof Uint32Array))
    throw new TypeError(
      `geometry.indirect takes a Buffer<u32>. Got a Buffer of ${describe(view)}.`,
    );
  const at = geometry.offset;
  if (at !== undefined && !(Number.isInteger(at) && at >= 0))
    throw new TypeError(`geometry.offset takes a whole number of elements. Got ${describe(at)}.`);
  const words = recordWords(geometry);
  const length = (state.view() as ArrayLike<number>).length;
  if (recordOffset(geometry) + words > length)
    throw new TypeError(
      `geometry.offset ${recordOffset(geometry)}: the record takes ${words} elements, and the Buffer has ${length}.`,
    );
  const bindings = draw?.bindings;
  const written = new Set(entry.bindings?.filter((b) => b.writes).map((b) => b.name));
  if (typeof bindings === 'object' && bindings !== null)
    for (const [name, bound] of Object.entries(bindings))
      if (residentState(bound) === state && written.has(name))
        throw new TypeError(
          `geometry.indirect is also binding "${name}". WebGPU cannot read a record from a buffer that the same draw binds as storage, so pass another Buffer.`,
        );
}

const cpuRecords = new WeakMap<ResidentArrayState, { device: object; buffer: RhiBuffer }>();

function cpuRecordBuffer(program: ProgramImpl, state: ResidentArrayState): RhiBuffer {
  const host = state.view() as Uint32Array;
  const held = cpuRecords.get(state);
  let buffer = held?.device === program.device ? held.buffer : undefined;
  if (buffer === undefined || buffer.size !== host.byteLength) {
    buffer = program.device.createBuffer({
      size: host.byteLength,
      usage: ['indirect', 'copy-dst'],
    });
    cpuRecords.set(state, { device: program.device, buffer });
  }
  program.device.writeBuffer(buffer, 0, host);
  return buffer;
}

function recordBuffer(program: ProgramImpl, state: ResidentArrayState): RhiBuffer {
  if (program.device.native === null || program.device.native === undefined)
    return cpuRecordBuffer(program, state);
  return program.residentBuffer(
    state.bufferFor(
      program.device.native as GpuDevice,
      RECORD_LAYOUT,
      () => {
        const a = state.host as Uint32Array;
        return a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength) as ArrayBuffer;
      },
      false,
    ),
  );
}

export function drawRecord(
  pass: RhiRenderPass,
  geometry: IndirectGeometry,
  program: ProgramImpl,
): void {
  const buffer = recordBuffer(program, indirectState(geometry));
  const byteOffset = 4 * recordOffset(geometry);
  if (geometry.indices === undefined) pass.drawIndirect(buffer, byteOffset);
  else pass.drawIndexedIndirect(buffer, byteOffset);
}
