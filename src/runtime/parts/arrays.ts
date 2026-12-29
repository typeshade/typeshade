import {
  disposeState,
  makeResident,
  plainNumbers,
  refill,
  residentState,
  type Resident,
  type ZeroedElement,
} from '../../core/resident.js';
import { BYTES, elementOf, rezero, type PooledElement, type Slot } from '../device/pooled.js';
import { holdBuffers } from '../device/buffer-part.js';
import type { BufferStore } from '../device/buffer-store.js';
import { parts } from '../parts.js';

function arrayOfDevice(
  store: BufferStore,
  at: string,
  args: readonly unknown[],
): Resident<unknown> {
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
  if (!zeroed && el !== undefined) store.uploaded(bytes);
  const pooled = key === undefined ? undefined : store.pooled(key);
  if (pooled !== undefined) {
    disposeState(probeState);
    store.reused();
    if (zeroed) rezero(store.gpu, pooled, el as ZeroedElement, length);
    else refill(pooled.state, value);
    return store.handle(pooled);
  }
  const slot: Slot = { state: probeState, key, element: el, length, bytes };
  probeState.ownedBy = store.owner;
  store.keep(slot);
  return store.handle(slot);
}

export function install(): void {
  holdBuffers();
  parts.arrays = arrayOfDevice;
}
