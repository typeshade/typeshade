import { CPU_MEMORY, CpuTexture, type CpuMemory } from '../../core/cpu-texture.js';
import type { CpuTexture as BackendTexture } from '../../rhi/cpu/canvas.js';
import type { RhiDevice } from '../../rhi/rhi.js';
import { TextureImpl, type TextureOptions } from '../resources.js';

export class CpuMemoryTexture extends TextureImpl {
  [CPU_MEMORY](): Promise<CpuMemory> {
    if (this.destroyed) return Promise.reject(destroyedTexture());
    const { buffer } = (this.handle as BackendTexture).bytes;
    const texture = new CpuTexture(this.width, this.height, this.format, buffer as ArrayBuffer);
    return Promise.resolve({ texture, flush: () => Promise.resolve() });
  }
}

export const destroyedTexture = (): TypeError =>
  new TypeError(
    'A kernel call took a texture that was destroyed; make a new one with device.texture().',
  );

export function textureOf(
  rhi: RhiDevice,
  options: TextureOptions | object,
  track: (texture: TextureImpl, live: boolean) => void,
): TextureImpl {
  return rhi.backend === 'cpu'
    ? new CpuMemoryTexture(rhi, options, track)
    : new TextureImpl(rhi, options, track);
}
