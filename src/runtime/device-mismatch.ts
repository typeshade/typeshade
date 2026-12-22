import type { ResidentArrayState } from '../core/resident.js';
import { ownerGpus } from './device-owners.js';

export function refuseBufferOfOtherDevice(
  where: string,
  state: ResidentArrayState,
  native: unknown,
): void {
  const owner = state.ownedBy;
  const home = owner === undefined ? undefined : ownerGpus.get(owner);
  if (owner === undefined || home === undefined || native === undefined || home === native) return;
  throw new TypeError(
    `${where} is a Buffer of ${owner.label}, which is on another GPU device than this frame. A Buffer lives on one device. Bind the Buffer in a frame of the Device that made it (${owner.label}.frame()), or make the Buffer with array() on the Device that records this frame.`,
  );
}
