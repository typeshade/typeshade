import type { TextureShape } from '../core/texture-target.js';
import type { RhiTexture } from '../rhi/rhi.js';
import type { TextureOptions } from './resources.js';
import { compressedFormatOf } from '../rhi/compressed/formats.js';
import { layoutOf } from './texture-layout.js';

export function blockOf(format: string): TextureShape['block'] {
  const block = compressedFormatOf(format);
  return block === undefined
    ? undefined
    : { width: block.blockWidth, height: block.blockHeight, bytes: block.blockBytes };
}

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
    block: blockOf(gpu.format),
  };
}

export function viewDimensionOf(gpu: RhiTexture, options: TextureOptions | undefined): string {
  const dimension = options === undefined ? gpu.dimension : options.dimension;
  if (dimension === '3d' || dimension === '1d') return dimension;
  const layers =
    options === undefined
      ? (gpu as { readonly depthOrArrayLayers?: number }).depthOrArrayLayers
      : options.size[2];
  return (layers ?? 1) > 1 ? '2d-array' : '2d';
}
