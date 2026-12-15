import { floatBytes, generatedLevels, lcg } from '../mip-generate.js';
import type { ConformanceCase } from '../types.js';

export const mipGenerateFloatEven: ConformanceCase = {
  name: 'generated mip levels of an 8x8 r32float texture of sixteenths are the f32 mean',
  covers: [
    'createTexture',
    'writeTexture',
    'createView',
    'createRenderPipelineSync',
    'beginRenderPass',
    'readTexture',
  ],
  async run(device) {
    return generatedLevels(device, {
      format: 'r32float',
      size: [8, 8],
      levels: 4,
      channels: 1,
      rule: 'float',
      texels: (n) => lcg(n, 64).map((v) => v / 16),
      pack: floatBytes,
    });
  },
};
