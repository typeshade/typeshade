import type { FuseScope } from '../../core/fuse-record.js';
import type { FuseReport } from '../../core/fuse-report.js';
import type { DeviceInfo } from '../../core/device-info.js';
import type { Fp64Flavor } from '../../core/passes/fp64-lower.js';
import type { Tier } from '../../core/tiers.js';
import type { ConsoleSink } from '../../core/console.js';
import type { Pack, PackBindings } from '../../core/manifest-types.js';
import type { Frame, LoadOptions } from '../runtime.js';
import type { Program } from '../program.js';
import type { Sampler, SamplerOptions, Texture, TextureOptions } from '../resources.js';
import type {
  AnyBuffer,
  Buffer,
  ElementOfTyped,
  ScalarArray,
  ZeroedBufferElement,
} from '../resource.js';
import type { ZeroedElement } from '../../core/resident.js';
import type { ChunkRate } from '../chunk.js';

/** How `createDevice()` opens a device. `prefer`, `device` and `runtime` are exclusive in
 * TypeScript and at runtime (change 0085). Compose extra options with an intersection,
 * `DeviceOptions & { label?: string }`; an interface cannot extend this union. */
export type DeviceOptions = {
  /** WebGPU limits required by this owner, independent of configure(). Requested devices
   * negotiate them with their adapter; supplied devices and runtimes must already enable them.
   * WebGL2 and CPU fallbacks have no WebGPU limits. */
  readonly limits?: Readonly<Record<string, number>> | undefined;
  /** WebGPU features required by this owner, independent of configure(). Supplied devices
   * and runtimes must already enable them. Unsupported requirements skip WebGPU when the
   * owner's preference permits another tier. */
  readonly features?: readonly string[] | undefined;
  /** The most bytes of released arrays the device keeps for a later `array()` of the same
   *  element and length. 64 MiB by default. `0` keeps none. */
  readonly poolBytes?: number | undefined;
  /** The flavor setting of the emulated double (change 0085). Omission or `'auto'` selects
   *  `'integer'` from Apple or Metal signals on the actual device, otherwise `'float'`; CPU
   *  selects `'float'`. Explicit `'float'` and `'integer'` override selection. Unknown GPU
   *  signals retain the selector's float fallback, without establishing hardware precision. A kernel
   *  call, an entry call and a `fuse()` plan of the device dispatch the WGSL of that flavor for a
   *  module that emulates `f64`, the `_fp64` guard bound under `'float'` and absent under
   *  `'integer'`. A module that emulates no `f64` is unchanged. */
  readonly fp64Flavor?: 'auto' | Fp64Flavor | undefined;
  /** Whether a kernel call of the device dispatches the subgroup variant of a function's WGSL
   *  (change 0119, Rule 11.23). `'auto'`, the default, runs the subgroup probe when a WebGPU device that has
   *  the `subgroups` feature opens, and dispatches the variant where the probe passed;
   *  `info.subgroups` holds what it saw. `'off'` runs no probe and keeps every call on the
   *  tree, for a measurement of the two texts on one device. There is no `'on'`: a device
   *  without the feature cannot compile the variant. */
  readonly subgroups?: 'auto' | 'off' | undefined;
  /** The time one chunk of a long kernel may take, in milliseconds (change 0074): 250 by default.
   *  `device.chunkSize()` sizes each chunk of a key to fit eight tenths of it. A value that is not
   *  a finite number from 1 to 60000 is a `RangeError`. */
  readonly timeBudgetMs?: number | undefined;
  /** The programs the requested device must be able to run (change 0174): their features and
   *  the limits they need join `features` and `limits`, the larger limit winning where both name
   *  one. A supplied `device` is not checked at open; `load()` refuses a missing feature. */
  readonly programs?: readonly Pack[] | undefined;
  /** Where the events of an entry's `console.*` calls go in the frames and the `submit()` of this
   *  device: printed (`'print'`, the default), or handed to a sink (change 0174). Entry calls and
   *  kernel calls keep their own print path. */
  readonly console?: 'print' | ConsoleSink | undefined;
  /** The console buffer of each dispatch and draw that a frame records, in bytes. 1 MiB. */
  readonly consoleBytes?: number | undefined;
  /** The load-time emitter, `repack` from `typeshade/emit`, for `load(m, { console: true })`. */
  readonly emit?: ((manifest: Pack, options: { readonly console?: boolean }) => Pack) | undefined;
} & (
  | {
      /** The tiers to try, in order, `['webgpu', 'webgl2', 'cpu']` by default. One tier makes it
       * required. Tiers after the one that opens stay a call's fallback (Rule 11.8). */
      readonly prefer?: readonly Tier[] | undefined;
      readonly device?: never | undefined;
      readonly runtime?: never | undefined;
    }
  | {
      /** A `GPUDevice` or a WebGL2 context the host already has. The device uses it and never
       * destroys it. A WebGL2 context takes no `limits` and no `features` (change 0174). */
      readonly device: object;
      readonly prefer?: never | undefined;
      readonly runtime?: never | undefined;
    }
  | {
      /** A program runtime of `createRuntime()` whose device the owner never destroys.
       * A WebGL2 runtime is refused: calls use a context of their own there (Rule 11.11). */
      readonly runtime: { readonly device: object; readonly tier?: string | undefined };
      readonly prefer?: never | undefined;
      readonly device?: never | undefined;
    }
);

/** What a device counts of the arrays it made. The bytes are those of typed arrays. */
export interface DeviceStatistics {
  /** The arrays the device made and has not freed, the pooled ones among them. */
  readonly live: number;
  readonly liveBytes: number;
  /** The bytes of the released arrays kept for reuse. */
  readonly pooledBytes: number;
  /** How many arrays `array()` made new. */
  readonly allocations: number;
  /** How many arrays `array()` took from the pool instead. */
  readonly reuses: number;
  /** The bytes of the values `array(value)` was given. */
  readonly uploadBytes: number;
  /** The bytes `read()` of the device's arrays returned. */
  readonly readBytes: number;
  /** The text the last kernel call of each function dispatched on WebGPU (change 0119), by the
   *  function's name: `'subgroup'` for the subgroup variant, `'tree'` for the function's own.
   *  A function whose face has no variant, and every call on another tier, is `'tree'`. */
  readonly variants: Readonly<Record<string, 'tree' | 'subgroup'>>;
}

export interface SkippedTier {
  readonly tier: Tier;
  readonly reason: string;
}

/**
 * The owner of a host's kernel calls (change 0071): the tier they run on, the `Buffer`s
 * they take and the pool those arrays return to, the device's limits and lost signal, the plans
 * of `fuse()`, and `dispose()`. Made by {@link createDevice}. Two devices in one context are
 * independent: each has its tier, its arrays, its pool and its plans.
 * Ordinary kernel, compute-entry and draw calls infer this owner from its arrays and textures.
 * Mixing owners is refused before execution. A kernel or entry call without owned resources uses
 * the device in use (`use()`, change 0138, R3), else the default owner; a draw, the default owner.
 *
 * Exported from `typeshade` and `typeshade/runtime`.
 */
export interface Device {
  /** Frozen historical metadata of the opened device (change 0083), readable after loss or
   * disposal. It does not identify the effective tier of each call. */
  readonly info: DeviceInfo;
  /** The tier that opened: `'webgpu'`, `'webgl2'` or `'cpu'`. */
  readonly tier: Tier;
  /** The resolved flavor of the emulated double. Automatic selection is resolved when this
   * device opens; this property is always `'float'` or `'integer'` (change 0085). */
  readonly fp64Flavor: Fp64Flavor;
  /** Each tier of `prefer` before the one that opened, with the reason it did not open. */
  readonly skipped: readonly { readonly tier: Tier; readonly reason: string }[];
  /** The families of compressed texture formats this device holds, in the order `'bc'`, `'etc2'`
   *  and `'astc'`, frozen (change 0186). The device reads the list from its program runtime on
   *  the first read of this member or the first `texture()`, not in `createDevice()`; after
   *  `dispose()` a list that was never read is empty. `texture()` makes a texture of a format of
   *  a held family; a host reads the list before it chooses which blocks to fetch. It is empty on
   *  the CPU tier and on a device made without the compression features. On WebGL2, `'bc'` needs
   *  all four BC extensions; a context with fewer still makes the BC formats of the extensions it
   *  has. */
  readonly textureCompression: readonly ('bc' | 'etc2' | 'astc')[];
  /** The device's WebGPU limits, by their names in `GPUSupportedLimits`, frozen (change 0051).
   *  Empty on a tier that has none. */
  readonly limits: Readonly<Record<string, number>>;
  /** Resolves when the browser invalidates the WebGPU device. On another tier it never resolves. */
  readonly lost: Promise<{ readonly reason: string; readonly message: string }>;
  /** A `Buffer` of scalars that holds a copy of the typed array `value`, as `array(value)` makes
   *  one (Rule 11.8; change 0138, Amendment A10, Q-I), owned by this device: taken from the pool
   *  when a released array of the same element and length is there, and made new otherwise.
   *  @throws `TypeError` for a value that is no array, and for an array that holds anything but
   *    numbers (Amendment A11, Q3 and Q4). */
  array<T extends ScalarArray>(value: T): Buffer<ElementOfTyped<T>>;
  /** A `Buffer<f32>` of the numbers of `value`, as `array(value)` makes one: a `number[]` is held
   *  as a `Float32Array` (change 0138; the owner's decision of 2026-11-11). */
  array(value: readonly number[]): Buffer<number>;
  /** A zeroed `Buffer` of `length` numbers of `element`, as `array(length, element)` makes one
   *  (change 0065), owned by this device: taken from the pool and zeroed on the device when a
   *  released array of the same element and length is there, and made new otherwise. */
  array<E extends ZeroedElement>(length: number, element: E): Buffer<ZeroedBufferElement<E>>;
  /** A texture of `options`, owned by this device (change 0174): a sampled texture, a copy source
   *  and destination and a render target, as a program runtime's texture is; `size` takes two
   *  numbers or three, and `dimension`, `sampleCount` and `storage` are those of `TextureOptions`.
   *  A call takes it as a texture parameter and a frame binds it; a call of another owner refuses
   *  it. An object that is not an options object is a host texture, which the device wraps and
   *  never destroys. A format of a family in `textureCompression` makes a texture that is sampled
   *  and written in blocks, and is no target and no copy source (change 0186). `dispose()` destroys
   *  what the device made. On the CPU tier the texture is the CPU backend's, of a format that tier
   *  holds.
   *  @throws `TypeError` for options that do not fit, and for a format the tier does not hold. */
  texture(options: TextureOptions | object): Texture;
  /** A sampler of `options`, or one that wraps the host's `GPUSampler` (change 0174). */
  sampler(options?: SamplerOptions | object): Sampler;
  /** Load a program from its manifest, as a program runtime does (change 0174). A manifest with
   *  no CPU program is refused on the CPU tier.
   *  @throws `TypeError` after `dispose()`. */
  load<E extends PackBindings>(program: Pack<E>, options?: LoadOptions): Program<E>;
  /** A frame of this device: the dispatches and passes it records are submitted together
   *  (change 0174). The frame layer is transitional (0174, decision 6).
   *  @throws `TypeError` after `dispose()`, and on the CPU tier for a form its backend does not
   *    run yet. */
  frame(): Frame;
  /** Submit the host's own command encoders. Rejects on a WebGL2 device, which has none.
   *  Escape hatch (Rule 11.17). */
  submit(...encoders: readonly object[]): ReturnType<Frame['submit']>;
  /** The `GPUDevice`, the `WebGL2RenderingContext`, or `null` on the CPU tier.
   *  Escape hatch (Rule 11.17): the device itself, for the host's own calls on it. */
  readonly native: object | null;
  /** Give an array back. The device keeps it for a later `array()` of the same element and
   *  length while the pool has room, and frees it otherwise. The handle is not used after.
   *  @throws `TypeError` for an array another owner made. */
  release(array: AnyBuffer): void;
  /** What the device counts of its arrays. */
  readonly statistics: DeviceStatistics;
  /** Record the kernel calls and entry calls `body` makes and run them as one plan on this device
   *  (Rule 11.13). A call inside the body that takes a `Buffer` of another owner is refused with
   *  a `TypeError` naming both owners. A page that imports `typeshade/fuse` plans the scope; with no
   *  planner installed the scope runs in order and the report has `inOrder: true` (change 0196).
   *  The body runs synchronously; the queued plan automatically loads its local executor.
   *  Deploy every emitted chunk. A loading failure reaches each recorded call and written Buffer.
   *  A failed content dependency rejects the whole plan with the same error (0129).
   *  An earlier write-only call in the plan can recover a handle before a later call reads it.
   *
   *  With `{ chunk: { key, units } }` the plan is one chunk of a long kernel (change 0074): `key`
   *  names the kernel loop and `units` is the work the chunk holds. The plan runs alone, at the
   *  place `fuse` was called. The device first waits for the work submitted before, as `wait()`
   *  does, and starts a wall clock (`performance.now()`). It runs the plan, fences it as `wait()`
   *  does and stops the clock. It learns the rate of `key` (`chunkRates`), and the report carries
   *  the `chunk` row. The promise resolves after the fence. A plan with no `chunk` runs as before
   *  and does not wait for the fence.
   *  @throws `TypeError`, as a rejection, for a `chunk` whose `key` is not a non-empty string or
   *    whose `units` is not a whole number of 1 or more; and for a chunked plan inside the body
   *    of another `fuse()`, since it runs alone. */
  fuse(
    body: (scope: FuseScope) => void,
    options?: { readonly chunk?: { readonly key: string; readonly units: number } },
  ): Promise<FuseReport>;
  /** The time one chunk of a long kernel may take, in milliseconds: `createDevice({
   *  timeBudgetMs })`'s value, 250 when none was given (change 0074). */
  readonly timeBudgetMs: number;
  /** The units of the next chunk of `key` (change 0074). With no chunk of `key` measured yet, it is
   *  `min`, capped at `max`: the first chunk teaches the rate. After that, it is the units that fit
   *  eight tenths of `timeBudgetMs` at the learned rate, at most four times the last chunk's
   *  units, at least `min` and at least 1. It is never more than `max`. On the CPU tier, which has
   *  no watchdog, it is `max`, so the whole work runs as one chunk.
   *  @throws `TypeError` for a `key` that is not a non-empty string; `RangeError` for a `max` or a
   *    `min` that is not a whole number of 1 or more. */
  chunkSize(key: string, max: number, min?: number): number;
  /** What the device measured of each chunk key a chunked `fuse()` named, by key (change 0074). A
   *  frozen copy, empty before the first chunk. */
  readonly chunkRates: Readonly<Record<string, ChunkRate>>;
  /** Resolves when the device has completed every plan submitted so far: on WebGPU
   *  `queue.onSubmittedWorkDone()`, after the kernel queue has settled; on the other tiers when
   *  the calls have settled. */
  wait(): Promise<void>;
  /** Wait for the plans in flight. Land what a call of this device wrote into each exported storage
   *  array, and drop this device's copy of it (change 0138, R3). Then destroy
   *  every array the device holds, pooled or not, each once, and destroy the WebGPU device the
   *  owner requested. A `GPUDevice` or a runtime the host handed in is left as it is. It also
   *  waits for each frame whose `submit()` has not settled, then releases the frame layer (change
   *  0174); a frame recorded and never submitted is dropped. A use after `dispose()` is a
   *  `TypeError`, a `Program`, a pipeline and a `Frame` that the device made among the uses. */
  dispose(): Promise<void>;
  /** Make this device the device in use until the returned handle is disposed (the default
   *  device of change 0138, Amendment A2): `using _ = device.use()`. Uses nest, and the innermost
   *  is the device in use. `texture()`, `zeros()`, `array()` and `uniform()` make what they make
   *  on it, and a kernel call or an entry call with no owned resource runs on it (change 0138,
   *  R3). A `Uniform` takes no part in the choice of a call's device. The uses are one stack for
   *  each instance of the runtime module, not one for each async task: while a task awaits inside
   *  a block, a resource or a call with no owned resource that another task makes takes this
   *  device. Caution: do not await inside a block while other tasks may make resources or calls.
   *  Where the `lib` declares no `Symbol.dispose`, call `dispose()` on the handle.
   *  @throws `TypeError` after `dispose()`. */
  use(): DeviceUse;
}

export type DeviceUse = Disposable & {
  dispose(): void;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Disposable {}
}
