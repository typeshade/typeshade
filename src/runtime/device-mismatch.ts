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
    `${where} is a Buffer of ${owner.label}, which is on another GPU device than this runtime. A Buffer lives on one device. Make the Device from this runtime with createDevice({ runtime }), or bind the Buffer in a frame of that Device (${owner.label}.frame()).`,
  );
}
