import type { RhiDevice, RhiTexture } from './rhi.js';

export function whiteTexture(rhi: RhiDevice): RhiTexture {
  const texture = rhi.createTexture({
    size: [1, 1, 1],
    format: 'rgba8unorm',
    usage: ['sampled', 'copy-dst'],
  });
  rhi.writeTexture(texture, new Uint8Array([255, 255, 255, 255]), {
    bytesPerRow: 4,
    width: 1,
    height: 1,
  });
  return texture;
}
