import { pendingClears, type GpuDevice, type Layout } from '../../core/host-entry.js';
import type { CallOwner } from '../../core/owner.js';
import {
  disposeState,
  handleOf,
  ZeroedState,
  type Resident,
  type ResidentArrayState,
} from '../../core/resident.js';
import { FreePool } from '../free-pool.js';
import { BYTES, elementOf, type Slot } from './pooled.js';

export class BufferStore {
  readonly owner: CallOwner;
  readonly gpu: GpuDevice | null;
  readonly #live = new Map<ResidentArrayState, Slot>();
  readonly #free: FreePool<Slot>;
  readonly #scratch = new WeakMap<ZeroedState, Slot>();
  #liveBytes = 0;
  #allocations = 0;
  #reuses = 0;
  #uploadBytes = 0;
  #readBytes = 0;

  constructor(owner: CallOwner, gpu: GpuDevice | null, poolBytes: number) {
    this.owner = owner;
    this.gpu = gpu;
    this.#free = new FreePool(poolBytes, (slot) => this.#drop(slot));
  }

  counts() {
    return {
      live: this.#live.size,
      liveBytes: this.#liveBytes,
      pooledBytes: this.#free.bytes,
      allocations: this.#allocations,
      reuses: this.#reuses,
      uploadBytes: this.#uploadBytes,
      readBytes: this.#readBytes,
    };
  }

  pooled(key: string): Slot | undefined {
    return this.#free.takeOldest(key, () => true);
  }

  uploaded(bytes: number): void {
    this.#uploadBytes += bytes;
  }

  reused(): void {
    this.#reuses++;
  }

  release(state: ResidentArrayState): void {
    const slot = this.#live.get(state);
    const { label } = this.owner;
    if (slot === undefined)
      throw new TypeError(
        state.ownedBy === this.owner
          ? `${label}.release(): this Buffer was disposed.`
          : `${label}.release(): this Buffer belongs to ${state.ownedBy?.label ?? 'the default owner (array())'}, not to ${label}.`,
      );
    this.#release(slot);
  }

  dispose(): void {
    for (const slot of this.#live.values()) disposeState(slot.state);
    this.#live.clear();
    this.#free.drain();
    this.#liveBytes = 0;
  }

  #release(slot: Slot): void {
    if (this.#free.has(slot)) return;
    if (slot.key === undefined || slot.bytes === 0) this.#drop(slot);
    else this.#free.put(slot.key, slot, slot.bytes);
  }

  handle(slot: Slot): Resident<unknown> {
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

  result(state: ResidentArrayState): Resident<unknown> {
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
    this.keep(slot);
    return this.handle(slot);
  }

  keep(slot: Slot): void {
    this.#live.set(slot.state, slot);
    this.#liveBytes += slot.bytes;
    this.#allocations++;
  }

  scratchBuffer(state: ZeroedState, d: GpuDevice, layout: Layout): void {
    if (this.#scratch.has(state) || d !== this.gpu) return;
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
  }

  releaseScratch(state: ZeroedState): boolean {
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

  #drop(slot: Slot): void {
    this.#forget(slot);
    disposeState(slot.state);
  }

  #forget(slot: Slot): void {
    this.#free.remove(slot);
    this.#live.delete(slot.state);
    this.#liveBytes -= slot.bytes;
  }
}
