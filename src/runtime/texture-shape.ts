import type { TextureShape } from '../core/texture-write.js';
import type { RhiTexture } from '../rhi/rhi.js';
import type { TextureOptions } from './resources.js';
import { layoutOf } from './texture-layout.js';

export function shapeOf(gpu: RhiTexture, options: TextureOptions | undefined): TextureShape {
  const dimension = options === undefined ? gpu.dimension : options.dimension;
  const samples = options === undefined ? gpu.sampleCount : options.sampleCount;
  return {
    format: gpu.format,
    width: gpu.width,
    height: gpu.height,
    levels: gpu.mipLevelCount,
    layers: options === undefined ? undefined : (options.size[2] ?? 1),
    kind: dimension === '3d' ? '3d' : (samples ?? 1) > 1 ? 'multisampled' : undefined,
    texel: layoutOf(gpu.format)?.bytes,
    snormRefused: false,
  };
}
