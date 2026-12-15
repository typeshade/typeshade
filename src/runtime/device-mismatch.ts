import type { ResidentArrayState } from '../core/resident.js';
import { ownerGpus, textureGpus } from './device-owners.js';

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

export function refuseTextureOfOtherDevice(at: string, texture: unknown, native: unknown): void {
  const home =
    typeof texture === 'object' && texture !== null ? textureGpus.get(texture) : undefined;
  if (home === undefined || native === undefined || home === native) return;
  throw new TypeError(
    `${at} is a Texture of a runtime on another GPU device than this call. A Texture lives on one device. Make the texture with device.texture() on the Device of the call, or make that Device from the runtime with createDevice({ runtime }) and call inside device.use().`,
  );
}
