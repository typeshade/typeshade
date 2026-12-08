// Implements: Rule 11.23
import { runScope, type FuseScope } from '../core/fuse-record.js';
import type { FuseReport } from '../core/fuse-report.js';
import { glContext } from '../core/gl-context.js';
import { automaticFp64Flavor, deviceInfo, type DeviceInfo } from '../core/device-info.js';
import { checkLimitValues, isMinimumLimit } from '../core/device-limits.js';
import {
  pendingClears,
  reportOf,
  requestCallDevice,
  type CallRequest,
  type GpuDevice,
  type Layout,
} from '../core/host-entry.js';
import type { CallOwner } from '../core/owner.js';
import type { Fp64Flavor } from '../core/passes/fp64-lower.js';
import { probeSubgroups, type SubgroupObservation } from '../core/subgroup-probe.js';
import {
  checkFp64Flavor,
  disposeState,
  handleOf,
  kernelQueue,
  makeResident,
  plainNumbers,
  refill,
  renew,
  residentState,
  ZEROED_ELEMENTS,
  ZeroedState,
  type Resident,
  type ResidentArrayState,
  type ZeroedElement,
} from '../core/resident.js';
import { CpuTexture, cpuFormatGap } from '../core/cpu-texture.js';
import { ownerInUse, textureOwners } from '../core/owner.js';
import { TIERS, tierNames, type Tier } from '../core/tiers.js';
import type { Sampler, SamplerOptions, Texture, TextureOptions } from './resources.js';
import type { Pack, PackBindings } from '../core/manifest-types.js';
import type { Frame, LoadOptions, Runtime } from './runtime.js';
import type { Program } from './program.js';
import { FrameLayer } from './device/frame-layer.js';
import {
  type FrameOptions,
  cpuRuntime,
  derivedLimits,
  frameOptionsOf,
  webgl2Runtime,
  webgpuRuntime,
} from './device/runtimes.js';
import { checkTextureOptions, framesHold } from './device/texture-options.js';
import {
  forgetOwner,
  type AnyBuffer,
  type Buffer,
  type ElementOfTyped,
  type ScalarArray,
  type ZeroedBufferElement,
} from './resource.js';
import { fitChunk, learnRate, type ChunkRate } from './chunk.js';
import { DEFAULT_POOL_BYTES, FreePool } from './free-pool.js';
import { defaultDevice, endUse, pushUse } from './default-device.js';
import { isWebGl2 } from './runtime.js';

export type { ChunkRate } from './chunk.js';

export type { Device, DeviceOptions, DeviceStatistics, DeviceUse } from './device/types.js';
import type {
  Device,
  DeviceOptions,
  DeviceStatistics,
  SkippedTier,
  DeviceUse,
} from './device/types.js';

type PooledElement = ZeroedElement | 'f64';

interface Slot {
  readonly state: ResidentArrayState;
  readonly key: string | undefined;
  readonly element: PooledElement | undefined;
  readonly length: number;
  readonly bytes: number;
}

const DEFAULT_TIME_BUDGET_MS = 250;
const MOST_TIME_BUDGET_MS = 60000;

function elementOf(v: unknown): PooledElement | undefined {
  if (v instanceof Float32Array) return 'f32';
  if (v instanceof Int32Array) return 'i32';
  if (v instanceof Uint32Array) return 'u32';
  if (v instanceof Float64Array) return 'f64';
  return undefined;
}

const BYTES: Record<PooledElement, number> = { f32: 4, i32: 4, u32: 4, f64: 8 };

let count = 0;

class DeviceImpl implements Device {
  readonly info: DeviceInfo;
  readonly tier: Tier;
  readonly fp64Flavor: Fp64Flavor;
  readonly timeBudgetMs: number;
  readonly skipped: readonly SkippedTier[];
  readonly limits: Readonly<Record<string, number>>;
  readonly lost: Promise<{ readonly reason: string; readonly message: string }>;
  readonly label: string;
  readonly owner: CallOwner;
  readonly #gpu: GpuDevice | null;
  readonly #own: boolean;
  readonly #live = new Map<ResidentArrayState, Slot>();
  readonly #free: FreePool<Slot>;
  readonly #scratch = new WeakMap<ZeroedState, Slot>();
  #liveBytes = 0;
  #allocations = 0;
  #reuses = 0;
  #uploadBytes = 0;
  #readBytes = 0;
  readonly #rates = new Map<string, ChunkRate>();
  readonly #variants = new Map<string, 'tree' | 'subgroup'>();
  #disposing: Promise<void> | undefined;
  readonly #frames: FrameLayer;

  constructor(
    tier: Tier,
    tiers: readonly Tier[],
    skipped: readonly SkippedTier[],
    gpu: GpuDevice | null,
    own: boolean,
    poolBytes: number,
    fp64Flavor: 'auto' | Fp64Flavor,
    timeBudgetMs: number,
    makeRuntime: () => Runtime,
    subgroups: SubgroupObservation | null = null,
  ) {
    this.tier = tier;
    const native = gpu ?? (tier === 'webgl2' ? glContext() : null);
    this.info = deviceInfo(tier, native, subgroups);
    this.fp64Flavor =
      fp64Flavor === 'auto' ? automaticFp64Flavor(tier, native, this.info) : fp64Flavor;
    this.timeBudgetMs = timeBudgetMs;
    this.skipped = Object.freeze(skipped.map((s) => Object.freeze({ ...s })));
    this.#gpu = gpu;
    this.#own = own;
    this.#free = new FreePool(poolBytes, (slot) => this.#drop(slot));
    this.label = `Device #${++count}`;
    this.#frames = new FrameLayer(this.label, makeRuntime);
    this.limits = gpu === null ? Object.freeze({}) : reportOf(gpu).limits;
    this.lost =
      gpu === null
        ? new Promise(() => undefined)
        : gpu.lost.then((info) => {
            const i = (info ?? {}) as { reason?: unknown; message?: unknown };
            return Object.freeze({
              reason: typeof i.reason === 'string' ? i.reason : 'unknown',
              message: typeof i.message === 'string' ? i.message : 'the WebGPU device was lost',
            });
          });
    this.owner = Object.freeze({
      label: this.label,
      tiers: () => tiers,
      device: () => Promise.resolve(gpu),
      fp64Flavor: () => this.fp64Flavor,
      subgroupFolds: () => this.info.subgroups !== null,
      dispatched: (kernel: string, variant: 'tree' | 'subgroup') => {
        this.#variants.set(kernel, variant);
      },
      assertCall: () => this.#usable('call()'),
      scratchBuffer: (state: ZeroedState, device: GpuDevice, layout: Layout) =>
        this.#scratchBuffer(state, device, layout),
      releaseScratch: (state: ZeroedState) => this.#releaseScratch(state),
      result: (state: ResidentArrayState) => this.#result(state),
    });
  }

  get statistics(): DeviceStatistics {
    return Object.freeze({
      live: this.#live.size,
      liveBytes: this.#liveBytes,
      pooledBytes: this.#free.bytes,
      allocations: this.#allocations,
      variants: Object.freeze(Object.fromEntries(this.#variants)),
      reuses: this.#reuses,
      uploadBytes: this.#uploadBytes,
      readBytes: this.#readBytes,
    });
  }

  array<T extends ScalarArray>(value: T): Buffer<ElementOfTyped<T>>;
  array(value: readonly number[]): Buffer<number>;
  array<E extends ZeroedElement>(length: number, element: E): Buffer<ZeroedBufferElement<E>>;
  array(...args: unknown[]): unknown {
    return this.arrayAs(`${this.label}.array()`, args);
  }

  arrayAs(at: string, args: readonly unknown[]): Resident<unknown> {
    this.#usable('array()');
    const zeroed = args.length >= 2;
    const [given, element] = args as [unknown, unknown];
    const numbers = zeroed ? undefined : plainNumbers(given, at);
    const value = zeroed ? given : (numbers ?? given);
    const probe = makeResident(at, zeroed ? [value, element] : [value]);
    const probeState = residentState(probe)!;
    const el: PooledElement | undefined = zeroed
      ? (element as ZeroedElement)
      : numbers !== undefined
        ? 'f32'
        : elementOf(value);
    const length = zeroed
      ? (value as number)
      : el !== undefined
        ? (value as ArrayLike<number>).length
        : 0;
    const key = el === undefined ? undefined : `${el}:${length}`;
    const bytes = el === undefined ? 0 : length * BYTES[el];
    if (!zeroed && el !== undefined) this.#uploadBytes += bytes;
    const pooled = key === undefined ? undefined : this.#free.takeOldest(key, () => true);
    if (pooled !== undefined) {
      disposeState(probeState);
      this.#reuses++;
      if (zeroed) this.#rezero(pooled, el as ZeroedElement, length);
      else refill(pooled.state, value);
      return this.#handleOf(pooled);
    }
    const slot: Slot = {
      state: probeState,
      key,
      element: el,
      length,
      bytes,
    };
    probeState.ownedBy = this.owner;
    this.#live.set(probeState, slot);
    this.#liveBytes += bytes;
    this.#allocations++;
    return this.#handleOf(slot);
  }

  texture(options: TextureOptions | object): Texture {
    this.#usable('texture()');
    const at = `${this.label}.texture()`;
    const plain = checkTextureOptions(at, options);
    const made = plain ? (options as TextureOptions) : undefined;
    if (made !== undefined && !framesHold(this.tier, made.format)) {
      const gap = cpuFormatGap(made.format);
      if (gap !== undefined) throw new TypeError(`${at}: ${gap}.`);
      if (made.size.length === 3 || made.dimension === '3d' || (made.sampleCount ?? 1) !== 1)
        throw new TypeError(
          `${at}: a layered, 3D or multisampled texture is not supported yet on the ${this.tier} tier.`,
        );
      const memory = new CpuTexture(made.size[0], made.size[1], made.format);
      textureOwners.set(memory, this.owner);
      return memory as unknown as Texture;
    }
    const texture = this.#frames.texture(options);
    textureOwners.set(texture, this.owner);
    return texture;
  }

  sampler(options?: SamplerOptions | object): Sampler {
    this.#usable('sampler()');
    return this.#frames.sampler(options);
  }

  load<E extends PackBindings>(program: Pack<E>, options?: LoadOptions): Program<E> {
    this.#usable('load()');
    return this.#frames.load(program, options);
  }

  frame(): Frame {
    this.#usable('frame()');
    return this.#frames.frame();
  }

  submit(...encoders: readonly object[]): ReturnType<Frame['submit']> {
    return this.#frames.submit(...encoders);
  }

  get native(): object | null {
    return this.#gpu ?? (this.tier === 'webgl2' ? glContext() : null);
  }

  release(array: AnyBuffer): void {
    this.#usable('release()');
    const slot = this.#slotOf(array, 'release()');
    this.#release(slot);
  }

  #release(slot: Slot): void {
    if (this.#free.has(slot)) return;
    if (slot.key === undefined || slot.bytes === 0) this.#drop(slot);
    else this.#free.put(slot.key, slot, slot.bytes);
  }

  get chunkRates(): Readonly<Record<string, ChunkRate>> {
    return Object.freeze(Object.fromEntries(this.#rates));
  }

  chunkSize(key: string, max: number, min = 1): number {
    this.#usable('chunkSize()');
    checkKey(`${this.label}.chunkSize()`, 'key', key);
    for (const [name, v] of [
      ['max', max],
      ['min', min],
    ] as const)
      if (!Number.isSafeInteger(v) || v < 1)
        throw new RangeError(
          `${this.label}.chunkSize(): ${name} takes a whole number of 1 or more.`,
        );
    if (this.tier === 'cpu') return max;
    return fitChunk(this.#rates.get(key), this.timeBudgetMs, max, min);
  }

  fuse(
    body: (scope: FuseScope) => void,
    options?: { readonly chunk?: { readonly key: string; readonly units: number } },
  ): Promise<FuseReport> {
    let chunk: { readonly key: string; readonly units: number } | undefined;
    try {
      this.#usable('fuse()');
      chunk = chunkOf(`${this.label}.fuse()`, options);
    } catch (error) {
      return Promise.reject(error);
    }
    if (chunk === undefined) return runScope(body, this.owner);
    return this.#chunk(runScope, body, chunk);
  }

  #chunk(
    open: (body: (scope: FuseScope) => void, owner: CallOwner) => Promise<FuseReport>,
    body: (scope: FuseScope) => void,
    chunk: { readonly key: string; readonly units: number },
  ): Promise<FuseReport> {
    let started: Promise<number>;
    try {
      started = kernelQueue.run(() => this.#fence());
    } catch (error) {
      return Promise.reject(error);
    }
    const plan = open(body, this.owner) as Promise<FuseReport>;
    const stopped = kernelQueue.run(() => this.#fence());
    return Promise.all([started, plan, stopped]).then(([from, report, to]) => {
      const elapsedMs = to - from;
      this.#rates.set(chunk.key, learnRate(this.#rates.get(chunk.key), chunk.units, elapsedMs));
      return { ...report, chunk: Object.freeze({ key: chunk.key, units: chunk.units, elapsedMs }) };
    });
  }

  async #fence(): Promise<number> {
    const queue = this.#gpu?.queue as { onSubmittedWorkDone?: () => Promise<void> } | undefined;
    if (typeof queue?.onSubmittedWorkDone === 'function') await queue.onSubmittedWorkDone();
    return performance.now();
  }

  async wait(): Promise<void> {
    this.#usable('wait()');
    await kernelQueue.idle();
    await this.#fence();
  }

  use(): DeviceUse {
    this.#usable('use()');
    const use = pushUse<Device>(this);
    const end = (): void => endUse(use);
    const handle = { dispose: end };
    const key = (Symbol as { readonly dispose?: symbol }).dispose;
    if (typeof key === 'symbol') Object.defineProperty(handle, key, { value: end });
    return handle as DeviceUse;
  }

  dispose(): Promise<void> {
    if (this.#disposing !== undefined) return this.#disposing;
    this.#disposing = (async () => {
      const framesDone = this.#frames.dispose();
      await kernelQueue.idle();
      await framesDone;
      await forgetOwner(this.owner);
      for (const slot of this.#live.values()) disposeState(slot.state);
      this.#live.clear();
      this.#free.drain();
      this.#liveBytes = 0;
      if (this.#own && this.#gpu !== null) {
        const d = this.#gpu as GpuDevice & { destroy?: () => void };
        kernelQueue.whenIdle(() => d.destroy?.());
      }
    })();
    return this.#disposing;
  }

  #handleOf(slot: Slot): Resident<unknown> {
    return handleOf(slot.state, {
      read: (v) => {
        if (ArrayBuffer.isView(v)) this.#readBytes += v.byteLength;
      },
      set: (v) => {
        this.#uploadBytes += v.byteLength;
      },
      dispose: () => {
        if (this.#live.has(slot.state)) this.#forget(slot);
      },
    });
  }

  #result(state: ResidentArrayState): Resident<unknown> {
    const el = state.elem === undefined ? elementOf(state.host) : undefined;
    const length = el !== undefined ? (state.host as ArrayLike<number>).length : 0;
    const slot: Slot = {
      state,
      key: el === undefined ? undefined : `${el}:${length}`,
      element: el,
      length,
      bytes: el === undefined ? 0 : length * BYTES[el],
    };
    state.ownedBy = this.owner;
    this.#live.set(state, slot);
    this.#liveBytes += slot.bytes;
    this.#allocations++;
    return this.#handleOf(slot);
  }

  #scratchBuffer(state: ZeroedState, d: GpuDevice, layout: Layout): void {
    if (this.#scratch.has(state) || d !== this.#gpu) return;
    const key = `${state.element}:${state.length}`;
    const bytes = state.length * 4;
    let slot = this.#free.takeOldest(
      key,
      (s) => s.state.gpu === undefined || (s.state.gpu.d === d && s.state.gpu.size === bytes),
    );
    if (slot === undefined) {
      const held = new ZeroedState(state.length, state.element);
      held.ownedBy = this.owner;
      slot = {
        state: held,
        key,
        element: state.element,
        length: state.length,
        bytes,
      };
      this.#live.set(held, slot);
      this.#liveBytes += bytes;
    }
    this.#scratch.set(state, slot);
    const held = slot.state;
    state.gpu = held.gpu;
    held.gpu = undefined;
    held.host = undefined;
    held.error = undefined;
    held.clearPending = false;
    if (state.gpu !== undefined) {
      state.gpu = { ...state.gpu, layout };
      pendingClears.delete(state.gpu.buffer);
      if (state.host === undefined) {
        state.fresh = 'device';
        state.clearPending = true;
        pendingClears.set(state.gpu.buffer, state);
      }
    }
    // allocations/reuses describe array() calls. Scratch adds no entry to those counters.
  }

  #releaseScratch(state: ZeroedState): boolean {
    const slot = this.#scratch.get(state);
    if (slot === undefined) return false;
    this.#scratch.delete(state);
    if (state.gpu !== undefined) pendingClears.delete(state.gpu.buffer);
    state.clearPending = false;
    slot.state.gpu = state.gpu;
    slot.state.fresh = state.gpu === undefined ? 'host' : 'device';
    this.#release(slot);
    return true;
  }

  #rezero(slot: Slot, element: ZeroedElement, length: number): void {
    const state = slot.state;
    renew(state);
    const ahead = ZEROED_ELEMENTS[element](length);
    state.next = ahead;
    kernelQueue.whenIdle(() => {
      if (state.next === ahead) state.next = undefined;
      state.error = undefined;
      const zeros = ZEROED_ELEMENTS[element](length);
      const d = this.#gpu;
      if (state.gpu !== undefined && d !== null && state.gpu.d === d) {
        state.host = zeros;
        state.fresh = 'device';
        state.clearPending = true;
        pendingClears.set(state.gpu.buffer, state);
        return;
      }
      state.assign(zeros);
    });
  }

  #drop(slot: Slot): void {
    this.#forget(slot);
    disposeState(slot.state);
  }

  #forget(slot: Slot): void {
    this.#free.remove(slot);
    this.#live.delete(slot.state);
    this.#liveBytes -= slot.bytes;
  }

  #slotOf(array: unknown, at: string): Slot {
    const state = residentState(array);
    if (state === undefined)
      throw new TypeError(`${this.label}.${at}: takes a Buffer this device made with array().`);
    const slot = this.#live.get(state);
    if (slot === undefined)
      throw new TypeError(
        state.ownedBy === this.owner
          ? `${this.label}.${at}: this Buffer was disposed.`
          : `${this.label}.${at}: this Buffer belongs to ${state.ownedBy?.label ?? 'the default owner (array())'}, not to ${this.label}.`,
      );
    return slot;
  }

  #usable(at: string): void {
    if (this.#disposing !== undefined)
      throw new TypeError(
        `${this.label}.${at}: this Device was disposed. Make a new one with createDevice().`,
      );
  }
}

function checkKey(at: string, field: string, key: unknown): void {
  if (typeof key !== 'string' || key === '')
    throw new TypeError(`${at}: ${field} takes a non-empty string that names the kernel loop.`);
}

function chunkOf(
  at: string,
  options: unknown,
): { readonly key: string; readonly units: number } | undefined {
  if (options === undefined) return undefined;
  if (typeof options !== 'object' || options === null)
    throw new TypeError(`${at}: the second argument takes an object, { chunk: { key, units } }.`);
  const chunk = (options as { chunk?: unknown }).chunk;
  if (chunk === undefined) return undefined;
  if (typeof chunk !== 'object' || chunk === null)
    throw new TypeError(`${at}: chunk takes an object, { key, units }.`);
  const { key, units } = chunk as { key?: unknown; units?: unknown };
  checkKey(at, 'chunk.key', key);
  if (typeof units !== 'number' || !Number.isSafeInteger(units) || units < 1)
    throw new TypeError(`${at}: chunk.units takes a whole number of 1 or more.`);
  return { key: key as string, units };
}

ownerInUse.of = () => {
  const d = defaultDevice();
  return d instanceof DeviceImpl ? d.owner : undefined;
};

/**
 * Open the owner of a host's kernel calls (change 0071): on the first tier of `prefer` that opens,
 * on a `GPUDevice` the host already has, or on the device of a program runtime. The device's
 * `array()` makes the `Buffer`s its calls take, `fuse()` runs a body's calls as one plan
 * on it, and `dispose()` frees what it made. Two devices in one context are independent, and the
 * process-global `configure()`, `array()` and `fuse()` describe the default owner as before.
 *
 * Exported from `typeshade` and `typeshade/runtime`.
 *
 * @param options - `prefer`, `device` or `runtime`, one of them; instance-local WebGPU `limits`
 *   and `features`; `poolBytes`, `fp64Flavor` and
 *   `timeBudgetMs`, the time one chunk of a long kernel may take (change 0074). Omitted
 *   `fp64Flavor` means `'auto'`, resolved from this device without requesting an unrelated adapter.
 * @returns the device.
 * @throws `TypeError` for options that do not fit, a word that is not a flavor among them;
 *   `RangeError` for a `timeBudgetMs` that is not a finite number from 1 to 60000; `Error` naming
 *   each tier's reason when no tier of `prefer` opens.
 */
export async function createDevice(options: DeviceOptions = {}): Promise<Device> {
  if (typeof options !== 'object' || options === null)
    throw new TypeError('createDevice(): takes an options object.');
  const given = (['prefer', 'device', 'runtime'] as const).filter((o) => options[o] !== undefined);
  if (given.length > 1)
    throw new TypeError(
      `createDevice(): ${given.map((o) => `"${o}"`).join(' and ')} are exclusive; pass one of prefer, device and runtime.`,
    );
  const frames = frameOptionsOf(options);
  const request = instanceRequest(options);
  const poolBytes = options.poolBytes ?? DEFAULT_POOL_BYTES;
  if (!Number.isSafeInteger(poolBytes) || poolBytes < 0)
    throw new TypeError('createDevice(): poolBytes takes a whole number of bytes, 0 or more.');
  const timeBudgetMs = options.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS;
  if (
    typeof timeBudgetMs !== 'number' ||
    !Number.isFinite(timeBudgetMs) ||
    timeBudgetMs < 1 ||
    timeBudgetMs > MOST_TIME_BUDGET_MS
  )
    throw new RangeError(
      `createDevice(): timeBudgetMs takes a finite number of milliseconds from 1 to ${MOST_TIME_BUDGET_MS}.`,
    );
  const fp64Flavor =
    options.fp64Flavor === undefined
      ? 'auto'
      : checkFp64Flavor('createDevice({ fp64Flavor })', options.fp64Flavor);
  if (
    options.subgroups !== undefined &&
    options.subgroups !== 'auto' &&
    options.subgroups !== 'off'
  )
    throw new TypeError(
      `createDevice({ subgroups }): ${JSON.stringify(options.subgroups)} is not a setting; the choices are 'auto' and 'off'.`,
    );
  const probe = (d: GpuDevice): Promise<SubgroupObservation | null> =>
    options.subgroups === 'off' ? Promise.resolve(null) : probeSubgroups(d);
  if (options.device !== undefined) {
    if (typeof options.device !== 'object' || options.device === null)
      throw new TypeError('createDevice({ device }): device takes a GPUDevice.');
    if (isWebGl2(options.device))
      throw new TypeError(
        'createDevice({ device }): a WebGL2 context is not supported yet (change 0174, milestone 2); pass a GPUDevice, or omit device.',
      );
    checkCapabilities(options.device as GpuDevice, request);
    return new DeviceImpl(
      'webgpu',
      TIERS,
      [],
      options.device as GpuDevice,
      false,
      poolBytes,
      fp64Flavor,
      timeBudgetMs,
      webgpuRuntime(options.device, frames),
      await probe(options.device as GpuDevice),
    );
  }
  if (options.runtime !== undefined) {
    const rt = options.runtime;
    if (
      typeof rt !== 'object' ||
      rt === null ||
      typeof rt.device !== 'object' ||
      rt.device === null
    )
      throw new TypeError(
        'createDevice({ runtime }): runtime takes a runtime from createRuntime().',
      );
    if (rt.tier === 'webgl2' || isWebGl2(rt.device))
      throw new TypeError(
        'createDevice({ runtime }): runtime takes a WebGPU runtime; on WebGL2 the calls use a context of their own.',
      );
    checkCapabilities(rt.device as GpuDevice, request);
    return new DeviceImpl(
      'webgpu',
      TIERS,
      [],
      rt.device as GpuDevice,
      false,
      poolBytes,
      fp64Flavor,
      timeBudgetMs,
      webgpuRuntime(rt.device, frames),
      await probe(rt.device as GpuDevice),
    );
  }
  const prefer = options.prefer ?? TIERS;
  if (!Array.isArray(prefer) || prefer.length === 0)
    throw new TypeError('createDevice(): prefer takes a non-empty list of tiers.');
  for (const t of prefer)
    if (!TIERS.includes(t))
      throw new TypeError(
        `createDevice(): "${String(t)}" is not a tier; the tiers are ${tierNames()}.`,
      );
  if (new Set(prefer).size !== prefer.length)
    throw new TypeError('createDevice(): prefer names a tier twice.');
  const skipped: SkippedTier[] = [];
  for (const [i, tier] of prefer.entries()) {
    const tiers = prefer.slice(i);
    if (tier === 'webgpu') {
      let d: GpuDevice | null;
      try {
        d = await requestCallDevice(requestFor(request, frames), 'createDevice');
      } catch (error) {
        skipped.push({ tier, reason: error instanceof Error ? error.message : String(error) });
        continue;
      }
      if (d !== null)
        return new DeviceImpl(
          tier,
          tiers,
          skipped,
          d,
          true,
          poolBytes,
          fp64Flavor,
          timeBudgetMs,
          webgpuRuntime(d, frames),
          await probe(d),
        );
      skipped.push({ tier, reason: 'there is no WebGPU device' });
    } else if (tier === 'webgl2') {
      const gl = glContext();
      if (gl !== null)
        return new DeviceImpl(
          tier,
          tiers,
          skipped,
          null,
          false,
          poolBytes,
          fp64Flavor,
          timeBudgetMs,
          await webgl2Runtime(gl),
        );
      skipped.push({ tier, reason: 'there is no WebGL2 context' });
    } else
      return new DeviceImpl(
        tier,
        tiers,
        skipped,
        null,
        false,
        poolBytes,
        fp64Flavor,
        timeBudgetMs,
        cpuRuntime(frames),
      );
  }
  throw new Error(
    `createDevice(): no tier of prefer opened (${skipped.map((s) => `${s.tier}: ${s.reason}`).join('; ')}).`,
  );
}

function requestFor(request: CallRequest, frames: FrameOptions): CallRequest {
  const wanted = (frames.programs ?? []).flatMap((p) => p.features);
  return {
    ...request,
    features: Object.freeze([...new Set([...request.features, ...wanted])]),
    derived: Object.freeze(derivedLimits(frames)),
  };
}

function instanceRequest(options: DeviceOptions): CallRequest {
  if (options.limits !== undefined) {
    if (
      typeof options.limits !== 'object' ||
      options.limits === null ||
      Array.isArray(options.limits)
    )
      throw new TypeError('createDevice({ limits }): limits takes an object of limit values.');
    checkLimitValues(options.limits, 'createDevice({ limits })');
  }
  if (
    options.features !== undefined &&
    (!Array.isArray(options.features) || options.features.some((f) => typeof f !== 'string'))
  )
    throw new TypeError('createDevice({ features }): features takes a list of feature names.');
  return {
    limits: Object.freeze({ ...options.limits }),
    features: Object.freeze([...new Set(options.features ?? [])]),
  };
}

function checkCapabilities(device: GpuDevice, request: CallRequest): void {
  const have = reportOf(device).limits;
  for (const [name, asked] of Object.entries(request.limits)) {
    const value = have[name];
    if (value === undefined)
      throw new TypeError(
        `createDevice({ limits }): "${name}" is not a limit this device reports.`,
      );
    if (isMinimumLimit(name) ? asked < value : asked > value)
      throw new TypeError(
        `The device has ${name} ${value}; createDevice({ limits }) asks for ${asked}. Enable the limit when requesting this device, or omit device and runtime.`,
      );
  }
  for (const name of request.features)
    if (device.features?.has(name) !== true)
      throw new TypeError(
        `createDevice({ features }): the supplied device has not enabled "${name}". Enable it when requesting this device, or omit device and runtime.`,
      );
}
