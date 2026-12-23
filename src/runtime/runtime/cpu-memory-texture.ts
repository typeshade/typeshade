import { CPU_MEMORY, CpuTexture, type CpuMemory } from '../../core/cpu-texture.js';
import type { CpuTexture as BackendTexture } from '../../rhi/cpu/canvas.js';
import { TextureImpl } from '../resources.js';

export class CpuMemoryTexture extends TextureImpl {
  [CPU_MEMORY](): Promise<CpuMemory> {
    const backend = this.handle as BackendTexture;
    const { buffer } = backend.bytes;
    const texture = new CpuTexture(
      this.width,
      this.height,
      this.format,
      buffer as ArrayBuffer,
      backend.mipLevelCount,
    );
    return Promise.resolve({ texture, flush: () => Promise.resolve() });
  }
}
