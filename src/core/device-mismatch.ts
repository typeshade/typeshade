export const textureGpus = new WeakMap<object, object>();

const CALL =
  'is a Texture of a runtime on another GPU device than this call. A Texture lives on one device. Make the texture with device.texture() on the Device of the call, or make that Device from the runtime with createDevice({ runtime }) and call inside device.use().';

const RUNTIME =
  'is a Texture of another GPU device than this runtime. A Texture lives on one device. Make the texture with this runtime (texture()), or make a Device from this runtime with createDevice({ runtime }) and use its device.texture().';

export function refuseTextureOfOtherDevice(
  at: string,
  texture: unknown,
  native: unknown,
  inRuntime = false,
): void {
  const home =
    typeof texture === 'object' && texture !== null ? textureGpus.get(texture) : undefined;
  if (home === undefined || native === undefined || home === native) return;
  throw new TypeError(`${at} ${inRuntime ? RUNTIME : CALL}`);
}
