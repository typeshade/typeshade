import { isCpuTexture } from '../core/cpu-texture-brand.js';
import { describe } from '../core/host-entry.js';
import { kernelQueue } from '../core/resident.js';
import { checkMipmaps, recordMipmaps } from '../rhi/mipmaps/generate.js';
import type { RhiDevice, RhiTexture } from '../rhi/rhi.js';

export function mipmapTexture<T extends { readonly rhi: RhiDevice; readonly destroyed: boolean }>(
  who: string,
  texture: unknown,
  device: RhiDevice,
  isTexture: (t: unknown) => t is T,
): T {
  if (isCpuTexture(texture)) (texture as unknown as { generateMipmaps(): void }).generateMipmaps();
  if (!isTexture(texture) || texture.rhi !== device)
    throw new TypeError(
      `${who} takes a Texture that this device made with device.texture(); got ${describe(texture)}.`,
    );
  if (texture.destroyed)
    throw new TypeError(`${who}: the texture was destroyed; make a new one with device.texture().`);
  return texture;
}

export function generateMipmapsNow(
  device: RhiDevice,
  texture: () => RhiTexture,
  fail: (error: unknown) => void,
): void {
  checkMipmaps(device, texture());
  const run = async (): Promise<void> => {
    device.pushValidationScope();
    let submitted: Promise<void> | undefined;
    try {
      const encoder = device.createCommandEncoder();
      recordMipmaps(device, encoder, texture());
      submitted = device.submit([encoder]);
    } catch (error) {
      fail(error);
    }
    const scope = device.popValidationScope();
    try {
      await submitted;
    } catch (error) {
      fail(error);
    }
    const message = await scope;
    if (message !== null) fail(new Error(`generateMipmaps() did not validate: ${message}`));
  };
  if (kernelQueue.busy()) void kernelQueue.run(run);
  else void run();
}
