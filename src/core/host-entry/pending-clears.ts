import type { GpuBuffer } from '../host-entry.js';

export interface Clearable {
  clearPending: boolean;
  readonly gpu: { readonly size: number } | undefined;
}

export const pendingClears = new WeakMap<GpuBuffer, Clearable>();

export type TakenClears = [GpuBuffer, Clearable][];

export function takePendingClears(
  buffers: Iterable<GpuBuffer>,
  taken: TakenClears,
  clear: (buffer: GpuBuffer, size: number) => void,
): void {
  for (const buffer of buffers) {
    const pending = pendingClears.get(buffer);
    if (pending === undefined) continue;
    pendingClears.delete(buffer);
    pending.clearPending = false;
    taken.push([buffer, pending]);
    clear(buffer, pending.gpu?.size ?? 0);
  }
}

export function restorePendingClears(taken: TakenClears): void {
  for (const [buffer, pending] of taken.splice(0)) {
    pendingClears.set(buffer, pending);
    pending.clearPending = true;
  }
}
