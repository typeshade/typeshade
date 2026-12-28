import { isCpuTexture } from '../core/cpu-texture-brand.js';
import { describe } from '../core/host-entry.js';
import type { RhiDevice } from '../rhi/rhi.js';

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
