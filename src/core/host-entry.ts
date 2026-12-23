// Implements: Rule 8.21 (docs/language-design.md; traced in reqs/).
// ═══ An entry point called from host code (Rule 8.24, surface §67) ═══
//
// `entry(bindings, workgroups)` on a `@compute` entry a host file imported (change 0016). The
// Vite plugin writes everything the call needs into the generated module at build time, as a
// `ComputeEntry` literal: the module's WGSL, the entry's workgroup shape and builtins, and for
// each binding the entry reaches its group, binding, address space, whether the entry writes
// it, and its byte layout. So the runtime packs, dispatches and reads back from data alone, and
// the application ships no compiler (Rule 11.7).
//
// The WebGPU and CPU paths below, which `core/host-compute.ts` selects under the owner's
// tier policy (Rule 11.8):
//
//   1. WebGPU. The module is created and the pipeline built on the first call, and both are
//      kept per device. Each binding is packed into a buffer by its layout, the entry is
//      dispatched over the workgroup count as written, or over the count a `Resident` holds
//      (`dispatchWorkgroupsIndirect`, change 0075), and every storage binding it writes is
//      copied back and read into the caller's value in place.
//   2. The CPU tier: the generated code (Rule 11.7), each invocation of each workgroup in turn
//      (z, then y, then x), with the builtins filled in and the workgroup memory zeroed per
//      workgroup. An entry that reaches a barrier has no CPU tier: lockstep needs the
//      interpreter's generators, which the runtime does not ship.
//
// Like the rest of `typeshade/runtime` it imports no compiler, and it names no WebGPU type:
// the library build has no host types (`types: []`), so the few WebGPU calls it makes go
// through the small structural interfaces below, as `core/compute/runner.ts` does.

import type { GlComputeProgram } from './passes/gl-compute.js';
import type { Fp64Flavor } from './passes/fp64-lower.js';
import type { CpuValue } from './cpu-runtime.js';
import type { PackOverride } from './manifest-types.js';
import type { ConsoleLog } from './console.js';
import { copyLimits } from './device-limits.js';
import { probeSubgroups } from './subgroup-probe.js';
import { requestCallDevice } from './host-entry/request-device.js';
import type { Layout } from './host-entry/layout-types.js';
import type { GpuBuffer, GpuDevice } from './host-entry/gpu-types.js';
import { gpuHandle } from './host-entry/gpu-handle.js';
import { imageOf, samplingOf, type Image, type Sampling } from './host-entry/image-source.js';
import { isBuffer, isGuard, boxed } from './host-entry/binding-kinds.js';
import type { Checked } from './host-entry/check-bindings.js';
import { USAGE } from './host-entry/usage.js';
export { pendingClears, type Clearable } from './host-entry/pending-clears.js';
export { requestCallDevice } from './host-entry/request-device.js';
export {
  Misfit,
  describe,
  flatWidth,
  matrixFlat,
  bulkOf,
  runtimeCount,
  byteSize,
  pack,
  readInto,
} from './host-entry/layout.js';
export { DEVICE_VIEW } from './host-entry/device-view.js';
export { imageOf, samplingOf, gpuHandle, type Image, type Sampling };
export type { LayoutNumber, Layout } from './host-entry/layout-types.js';
export { projectInputLayout } from './host-input-projection.js';
export { isBuffer, isGuard, boxed, type Checked };
export type { GpuBuffer, GpuDevice };
export { toCpu, fromCpu, copy } from './host-entry/cpu-values.js';
export { onCpu } from './host-entry/on-cpu.js';
export { STAGE, pipelineLayout } from './host-entry/pipelines.js';
export { keepBuffer, forgetBuffer } from './host-entry/bind-cache.js';
export { bindCacheStats, groupEntries } from './host-entry/bind-groups.js';
export { checkBindings, packed } from './host-entry/check-bindings.js';
export { consoleFor, type ConsoleBinding } from './host-entry/console-buffer.js';
export {
  workgroupsOf,
  recordDispatches,
  type IndirectArgument,
  type GpuCounts,
  type Workgroups,
} from './host-entry/workgroups.js';
export { DispatchBatch, onGpu } from './host-entry/dispatch-batch.js';

/** One binding an entry reaches. `s` is its TypeShade type, which a refusal names. */
export interface EntryBinding {
  readonly name: string;
  readonly group: number;
  readonly binding: number;
  readonly space: 'uniform' | 'storage';
  /** Whether the entry writes it, so the call reads it back. */
  readonly writes: boolean;
  /** A storage binding declared `read_write`, which its bind group layout says. */
  readonly rw?: true;
  readonly layout: Layout;
  readonly s: string;
}

/** A `texture_2d<f32>` or `sampler` binding an entry reaches, or a 2D storage texture a kernel
 *  function's loop binds (change 0077). */
export interface HandleBinding {
  readonly name: string;
  readonly group: number;
  readonly binding: number;
  readonly space: 'texture' | 'sampler' | 'storage-texture';
  /** A storage texture's format and access, as its bind group layout says them. */
  readonly storage?: {
    readonly format: string;
    readonly access: 'write-only' | 'read-only' | 'read-write';
  };
  readonly s: string;
  /** The `_fp64` guard of a module that emulates `f64`: a 1x1 texture whose texel reads 1.0,
   *  which the runtime supplies and the host never passes. */
  readonly guard?: true;
}

/** A binding an entry reaches: a buffer (read only: a draw reads nothing back) or a
 *  handle. */
export type DrawBinding = EntryBinding | HandleBinding;

export type FragmentBinding = DrawBinding & { readonly glsl: string };

/** An entry as the generated module writes it: the WGSL under the `'float'` flavor, the one under
 *  the `'integer'` flavor when the module emulates `f64`, and the bindings, the guard among them. */
interface Flavored {
  readonly wgsl: string;
  readonly wgslInteger?: string;
  readonly bindings: readonly DrawBinding[];
}

/** The entry each flavor dispatches, derived once for each entry: a pipeline is cached per entry
 *  object, and the two texts are two pipelines. */
const flavoredEntries = new WeakMap<Flavored, Flavored>();

/**
 * The entry `e` as a call of an owner whose flavor is `flavor` dispatches it (change 0073). Under
 * `'float'`, and for a module that emulates no `f64`, it is `e` itself. Under `'integer'` it is
 * `e` with the integer flavor's WGSL and no `_fp64` guard among its bindings, the same object at
 * every call, so the pipeline caches key on it as on `e`.
 */
export function flavored<E extends Flavored>(e: E, flavor: Fp64Flavor): E {
  if (flavor !== 'integer' || e.wgslInteger === undefined) return e;
  let f = flavoredEntries.get(e) as E | undefined;
  if (f === undefined) {
    f = { ...e, wgsl: e.wgslInteger, bindings: e.bindings.filter((b) => !isGuard(b)) };
    flavoredEntries.set(e, f);
  }
  return f;
}

/** Whether a `Resident` may stand for `b` (Rule 8.24): a storage array with no size. */
export const residentable = (b: EntryBinding): boolean =>
  b.space === 'storage' && b.layout.k === 'a' && b.layout.n === null;

/** A `@compute` entry a host can call, as the generated module writes it. */
export interface ComputeEntry {
  /** The name the host imports. */
  readonly name: string;
  /** The entry's name in the generated CPU code. */
  readonly fn: string;
  /** The entry's name in the WGSL, when it differs from `fn` (Proposal 0070). */
  readonly entryPoint?: string;
  readonly wgsl: string;
  /** The module's WGSL under the `'integer'` flavor of the emulated double, present when the
   *  module emulates `f64` (change 0073): a call of an owner whose flavor is `'integer'`
   *  dispatches it, and binds no `_fp64` guard. */
  readonly wgslInteger?: string;
  /** `@workgroup_size(x, y, z)`. */
  readonly wg: readonly [number, number, number];
  /** Declared constants and symbolic dimensions (0057, 0084). Absent on older host modules. */
  readonly overrides?: readonly PackOverride[];
  readonly workgroupSizeOverrides?: readonly [string | null, string | null, string | null];
  /** Selected values keyed by WGSL spelling, used only for pipeline creation. */
  readonly constants?: Readonly<Record<string, number>>;
  /** Authored spellings for the generated CPU closure and symbolic workgroup allocations. */
  readonly overrideValues?: Readonly<Record<string, number>>;
  /** Reachable workgroup allocations: size is the default byte size. Only an outer array's
   *  count can be symbolic, so its byte stride is size / the default zero array's length. */
  readonly workgroupVars?: readonly {
    readonly name: string;
    readonly size: number;
    readonly override?: string;
  }[];
  /** Each parameter's builtin, in order. */
  readonly params: readonly string[];
  readonly bindings: readonly DrawBinding[];
  /** The module's workgroup variables and their zero values, for the CPU tier. */
  readonly workgroupZero: Readonly<Record<string, CpuValue>>;
  /** Where the entry reaches a barrier, when it does: then it has no CPU tier. */
  readonly barrier?: string;
  /** Why the CPU tier cannot run the entry otherwise, when it cannot (a texture, a call only a
   *  GPU computes). */
  readonly noCpu?: string;
  /** The entry's pass program for the WebGL2 tier (change 0054), or why it has none. */
  readonly gl?: GlComputeProgram | undefined;
  readonly noGl?: string;
  /** Whether the entry's WGSL records `console.*` calls (`vite dev`), and `log`, the table the
   *  runtime decodes the `_console` buffer with. */
  readonly console?: true;
  readonly log?: ConsoleLog;
}

export type { GeneratedCpu } from './host-entry/generated-cpu.js';

/** A Resident's buffer serves any binding of the program runtime too (change 0025): storage,
 *  uniform, vertex or index data; and the workgroup counts of an entry call (change 0075, D3). */
const RESIDENT_USAGE =
  USAGE.STORAGE |
  USAGE.UNIFORM |
  USAGE.VERTEX |
  USAGE.INDEX |
  USAGE.INDIRECT |
  USAGE.COPY_DST |
  USAGE.COPY_SRC;

/** A storage buffer holding `bytes`, which stays on the device: a `Resident`'s (Rule 11.8). */
export function storageBuffer(d: GpuDevice, bytes: ArrayBuffer): GpuBuffer {
  const buffer = d.createBuffer({ size: bytes.byteLength, usage: RESIDENT_USAGE });
  d.queue.writeBuffer(buffer, 0, bytes);
  return buffer;
}

/** A storage buffer of `size` bytes that holds zeros, as WebGPU makes every new buffer, so that
 *  nothing is uploaded: the buffer of a scratch array a `fuse` scope keeps (change 0058). */
export function zeroedBuffer(d: GpuDevice, size: number): GpuBuffer {
  return d.createBuffer({ size, usage: RESIDENT_USAGE });
}

/** Overwrite a storage buffer with `bytes`. */
export function uploadTo(d: GpuDevice, buffer: GpuBuffer, bytes: ArrayBuffer): void {
  d.queue.writeBuffer(buffer, 0, bytes);
}

/** Requirements of the default call owner or an independent device owner (Rule 11.8,
 * changes 0051 and 0085). Left out, a list is empty. */
export interface CallRequest {
  readonly limits: Readonly<Record<string, number>>;
  readonly features: readonly string[];
  /** Limits the programs of a device need (change 0174): each is capped at the adapter's, and the
   *  larger of it and the same name in `limits` is requested. */
  readonly derived?: Readonly<Record<string, number>>;
}

/** What `callDevice()` reports of the device the calls run on (change 0051, Rule 11.13 F5): its
 *  numeric limits, keyed by WebGPU's names, and its enabled features in sorted order. */
export interface DeviceReport {
  readonly limits: Readonly<Record<string, number>>;
  readonly features: readonly string[];
}

let device: Promise<GpuDevice | null> | undefined;
/** Whether `device` is a request that found no WebGPU device. The `null` stays cached for the
 *  page's life, as before change 0051, until `configure({ limits, features })` asks again. */
let noDevice = false;
/** The request `configure({ limits, features })` made, for the next device the calls request. */
let asked: CallRequest = { limits: Object.freeze({}), features: Object.freeze([]) };
/** The report of the device the call layer holds, once it is made. */
let made: DeviceReport | undefined;
/** The runtime `configure({ runtime })` named, whose device every call uses instead. */
let hostRuntime: { readonly device: object } | undefined;

/** The request `configure({ limits, features })` made. */
export function requestedDevice(): CallRequest {
  return asked;
}

/** Make `request` the one the next device the call layer requests is asked for. */
export function setRequestedDevice(request: CallRequest): void {
  asked = request;
  // A cached `null` was the answer to the earlier request: the next call asks with this one.
  if (noDevice) {
    device = undefined;
    noDevice = false;
  }
}

/** The report of the call layer's device, or undefined while no device is made. */
export function madeReport(): DeviceReport | undefined {
  return made;
}

/** Whether the call layer holds a device or a request for one, so that `configure()` cannot
 *  change what the device was asked for. A request that found no WebGPU device fixes nothing. */
export function deviceFixed(): boolean {
  return device !== undefined && !noDevice;
}

/** Make every call run on `rt`'s device, or on the default one again (`undefined`). */
export function useRuntime(rt: { readonly device: object } | undefined): void {
  hostRuntime = rt;
}

/** The device `configure({ runtime })` named, if any. */
export function configuredRuntime(): { readonly device: object } | undefined {
  return hostRuntime;
}

/** The device every call shares: the configured runtime's (change 0025), or one requested on
 *  the first call with what `configure({ limits, features })` asked for (change 0051); null
 *  where WebGPU is absent. The program runtime's default runtime is on it too, so a resource
 *  made on either layer is used on the other. */
export function gpuDevice(): Promise<GpuDevice | null> {
  if (hostRuntime !== undefined) return Promise.resolve(hostRuntime.device as GpuDevice);
  if (device === undefined) {
    // The promise a call awaits is the request, then the subgroup probe on the device it gave
    // (change 0119, Rule 11.23): the first call waits for the probe, so that every call of the
    // device runs the text the probe selected.
    const request = requestCallDevice(asked).then(async (d) => {
      if (d !== null) await probeSubgroups(d);
      return d;
    });
    device = request;
    request.then(
      (d) => {
        if (device !== request) return;
        // No WebGPU device: the `null` is kept, so a later call does not ask again (D4).
        if (d === null) {
          noDevice = true;
          return;
        }
        made = reportOf(d);
        // A lost device is requested again by the next call.
        void d.lost.then(() => {
          if (device === request) {
            device = undefined;
            made = undefined;
          }
        });
      },
      () => {
        if (device === request) device = undefined;
      },
    );
  }
  return device;
}

/** The report of the device the calls run on, as `gpuDevice()` gives it: the device is requested
 *  as a call requests it (change 0051). Null where WebGPU is absent. */
export function callDevice(): Promise<DeviceReport | null> {
  return gpuDevice().then((d) => (d === null ? null : reportOf(d)));
}

const reports = new WeakMap<object, DeviceReport>();

/** A device's report: its numeric limits and its enabled features, copied once (change 0051).
 *  Synchronous, so a caller that has the device adds no step to its own awaits. */
export function reportOf(d: GpuDevice): DeviceReport {
  let report = reports.get(d);
  if (report === undefined) {
    // A `GPUSupportedFeatures` is a set-like: it iterates over its names.
    const names = Array.from((d.features ?? []) as unknown as Iterable<string>).sort();
    report = { limits: copyLimits(d.limits), features: Object.freeze(names) };
    reports.set(d, report);
  }
  return report;
}
