export const textureGpus = new WeakMap<object, object>();

const REFUSAL =
  'is a Texture of another GPU device than this frame. A Texture lives on one device. Make the texture with device.texture() on the Device that records the frame.';

export function refuseTextureOfOtherDevice(at: string, texture: unknown, native: unknown): void {
  const home =
    typeof texture === 'object' && texture !== null ? textureGpus.get(texture) : undefined;
  if (home === undefined || native === undefined || home === native) return;
  throw new TypeError(`${at} ${REFUSAL}`);
}
