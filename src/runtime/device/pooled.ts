import { pendingClears, type GpuDevice } from '../../core/host-entry.js';
import {
  kernelQueue,
  renew,
  ZEROED_ELEMENTS,
  type ResidentArrayState,
  type ZeroedElement,
} from '../../core/resident.js';

export type PooledElement = ZeroedElement | 'f64';

export interface Slot {
  readonly state: ResidentArrayState;
  readonly key: string | undefined;
  readonly element: PooledElement | undefined;
  readonly length: number;
  readonly bytes: number;
}

export function elementOf(v: unknown): PooledElement | undefined {
  if (v instanceof Float32Array) return 'f32';
  if (v instanceof Int32Array) return 'i32';
  if (v instanceof Uint32Array) return 'u32';
  if (v instanceof Float64Array) return 'f64';
  return undefined;
}

export const BYTES: Record<PooledElement, number> = { f32: 4, i32: 4, u32: 4, f64: 8 };

export function rezero(
  gpu: GpuDevice | null,
  slot: Slot,
  element: ZeroedElement,
  length: number,
): void {
  const state = slot.state;
  renew(state);
  const ahead = ZEROED_ELEMENTS[element](length);
  state.next = ahead;
  kernelQueue.whenIdle(() => {
    if (state.next === ahead) state.next = undefined;
    state.error = undefined;
    const zeros = ZEROED_ELEMENTS[element](length);
    const d = gpu;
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
