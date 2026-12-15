import type { PackEntry } from '../core/manifest-types.js';
import type { Buffer } from './resource.js';
import type { f32, i32, u32 } from './host-types.js';
import { at } from '../core/overrides.js';
import { describe } from '../core/host-entry.js';
import { residentState } from '../core/resident.js';
import type { RhiRenderPass } from '../rhi/rhi.js';

/** What a draw draws: `count` vertices (or indices), `instances` times, from the vertex buffer
 *  the manifest lays out. A typed array is uploaded at the draw; a `Buffer` is uploaded on its
 *  first use and bound as it is after (change 0053); a `GPUBuffer` is bound as is. */
export interface Geometry {
  /** How many vertices, or indices when `indices` is given. */
  readonly count: number;
  /** How many instances: 1 when omitted. */
  readonly instances?: number;
  /** The vertex buffer, laid out as the manifest's vertex entry reads it (its `@location`
   *  inputs, tightly packed): a typed array, uploaded at each draw; a `Buffer<f32>`, `Buffer<i32>`
   *  or `Buffer<u32>`, uploaded once (change 0138, Amendment A11, Q3), a `Buffer<number>` among
   *  them, whose element the attributes' scalar fixes (Amendment A12, D3); or the host's
   *  `GPUBuffer`.
   *  Omitted for a vertex entry with no `@location` input, such as a full-screen triangle drawn
   *  from `vertex_index`.
   *  Escape hatch (Rule 11.17): a host `GPUBuffer`, or on WebGL2 a `WebGLBuffer`, bound
   *  as it is. */
  readonly vertices?: ArrayBufferView | Buffer<f32> | Buffer<i32> | Buffer<u32> | object;
  /** The index buffer: a `Uint16Array` or `Uint32Array`, uploaded at each draw; a `Buffer<u32>`,
   *  uploaded once, its format `uint32`, a `Buffer<number>` among them, which it fixes as `u32`
   *  (Amendment A12, D3); or `{ buffer, format }`, the host's
   *  `GPUBuffer` bound as it is.
   *  Escape hatch (Rule 11.17): a host `GPUBuffer`, or on WebGL2 a `WebGLBuffer`, as the
   *  `buffer` of `{ buffer, format }`. */
  readonly indices?:
    | Uint16Array
    | Uint32Array
    | Buffer<u32>
    | { readonly buffer: object; readonly format: 'uint16' | 'uint32' };
  /** The vertex of `vertices` where a draw without `indices` starts, counted in vertices of the
   *  vertex entry's layout and not in bytes: 0 when omitted. A draw with `indices` refuses it;
   *  use `firstIndex` and `baseVertex`. */
  readonly firstVertex?: number;
  /** The index of `indices` where an indexed draw starts, counted in indices and not in bytes:
   *  0 when omitted. A draw without `indices` refuses it; use `firstVertex`. */
  readonly firstIndex?: number;
  /** A whole number that an indexed draw adds to each index it reads, from -2147483648 to
   *  2147483647: 0 when omitted. A draw without `indices` refuses it; use `firstVertex`. */
  readonly baseVertex?: number;
  /** The instance number of the first instance, which `instance_index` reads: 0 when omitted. */
  readonly firstInstance?: number;
}

export function checkGeometryCount(entry: PackEntry, geometry: Geometry): void {
  if (
    typeof geometry !== 'object' ||
    geometry === null ||
    !Number.isInteger(geometry.count) ||
    geometry.count < 0
  )
    throw new TypeError(
      `"${entry.name}"${at(entry)}: the geometry needs a whole-number count; got ${describe(geometry)}.`,
    );
}

const U32_MAX = 4294967295;

function checkOffsets(geometry: Geometry): void {
  for (const key of ['firstVertex', 'firstIndex', 'firstInstance'] as const) {
    const value = geometry[key];
    if (value !== undefined && !(Number.isInteger(value) && value >= 0 && value <= U32_MAX))
      throw new TypeError(
        `geometry.${key} takes a whole number of 0 or more (a u32). Got ${describe(value)}.`,
      );
  }
  const base = geometry.baseVertex;
  if (base !== undefined && !(Number.isInteger(base) && base >= -2147483648 && base <= 2147483647))
    throw new TypeError(
      `geometry.baseVertex takes a whole number from -2147483648 to 2147483647. Got ${describe(base)}.`,
    );
  if (geometry.indices !== undefined && geometry.firstVertex !== undefined)
    throw new TypeError(
      'geometry.firstVertex starts a draw without indices. An indexed draw starts with firstIndex and baseVertex.',
    );
  if (geometry.indices === undefined)
    for (const key of ['firstIndex', 'baseVertex'] as const)
      if (geometry[key] !== undefined)
        throw new TypeError(
          `geometry.${key} belongs to an indexed draw. This geometry gives no indices; use firstVertex.`,
        );
}

function knownBytes(buffer: unknown): number | undefined {
  const state = residentState(buffer);
  if (state === undefined) return ArrayBuffer.isView(buffer) ? buffer.byteLength : undefined;
  const host = state.next ?? state.host;
  if (ArrayBuffer.isView(host))
    return (host as unknown as Float32Array).BYTES_PER_ELEMENT === 4 ? host.byteLength : undefined;
  const zeroed = (state as { length?: unknown }).length;
  return typeof zeroed === 'number' ? zeroed * 4 : undefined;
}

function checkSlice(
  key: 'firstVertex' | 'firstIndex',
  given: number | undefined,
  count: number,
  buffer: string,
  what: string,
  length: number | undefined,
): void {
  const first = given ?? 0;
  if (length !== undefined && first + count > length)
    throw new TypeError(
      given === undefined
        ? `geometry.count ${count} passes the ${buffer}, which has ${length} ${what}.`
        : `geometry.${key} ${first} and count ${count} pass the ${buffer}, which has ${length} ${what}.`,
    );
}

function checkSlices(geometry: Geometry, stride: number | undefined): void {
  const idx = geometry.indices;
  if (idx === undefined) {
    if (stride === undefined || stride === 0) return;
    const bytes = knownBytes(geometry.vertices);
    checkSlice(
      'firstVertex',
      geometry.firstVertex,
      geometry.count,
      'vertices',
      'vertices',
      bytes === undefined ? undefined : bytes / stride,
    );
    return;
  }
  const hosted =
    typeof idx === 'object' && !ArrayBuffer.isView(idx) && residentState(idx) === undefined;
  const bytes = knownBytes(hosted ? (idx as { buffer: unknown }).buffer : idx);
  const format = hosted
    ? (idx as { format: string }).format
    : idx instanceof Uint32Array || residentState(idx) !== undefined
      ? 'uint32'
      : 'uint16';
  checkSlice(
    'firstIndex',
    geometry.firstIndex,
    geometry.count,
    'indices',
    'indices',
    bytes === undefined ? undefined : bytes / (format === 'uint32' ? 4 : 2),
  );
}

export function checkGeometry(entry: PackEntry, geometry: Geometry, vertexStride?: number): void {
  checkGeometryCount(entry, geometry);
  checkOffsets(geometry);
  checkSlices(geometry, vertexStride);
}

export function snapshotGeometry(geometry: Geometry): Geometry {
  const snapshot: { -readonly [K in keyof Geometry]: Geometry[K] } = { count: geometry.count };
  for (const key of SNAPSHOT_KEYS) {
    const value = geometry[key];
    if (value !== undefined) Object.assign(snapshot, { [key]: value });
  }
  return Object.freeze(snapshot);
}

const SNAPSHOT_KEYS = [
  'instances',
  'vertices',
  'indices',
  'firstVertex',
  'firstIndex',
  'baseVertex',
  'firstInstance',
] as const satisfies readonly (keyof Geometry)[];

export function drawGeometry(pass: RhiRenderPass, geometry: Geometry): void {
  const { count, firstVertex, firstIndex, baseVertex, firstInstance } = geometry;
  const instances = geometry.instances ?? 1;
  const offset = firstInstance ?? 0;
  if (geometry.indices === undefined) {
    if (firstVertex === undefined && firstInstance === undefined) pass.draw(count, instances);
    else pass.draw(count, instances, firstVertex ?? 0, offset);
  } else if (firstIndex === undefined && baseVertex === undefined && firstInstance === undefined)
    pass.drawIndexed(count, instances);
  else pass.drawIndexed(count, instances, firstIndex ?? 0, baseVertex ?? 0, offset);
}
