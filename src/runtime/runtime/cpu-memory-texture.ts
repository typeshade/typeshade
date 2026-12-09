import { CPU_MEMORY, CpuTexture, type CpuMemory } from '../../core/cpu-texture.js';
import type { CpuTexture as BackendTexture } from '../../rhi/cpu/canvas.js';
import type { RhiDevice } from '../../rhi/rhi.js';
import { TextureImpl, type TextureOptions } from '../resources.js';

export class CpuMemoryTexture extends TextureImpl {
  [CPU_MEMORY](): Promise<CpuMemory> {
    const { buffer } = (this.handle as BackendTexture).bytes;
    const texture = new CpuTexture(this.width, this.height, this.format, buffer as ArrayBuffer);
    return Promise.resolve({ texture, flush: () => Promise.resolve() });
  }
}

export function textureOf(
  rhi: RhiDevice,
  options: TextureOptions | object,
  track: (texture: TextureImpl, live: boolean) => void,
): TextureImpl {
  return rhi.backend === 'cpu'
    ? new CpuMemoryTexture(rhi, options, track)
    : new TextureImpl(rhi, options, track);
}
