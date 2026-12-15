import { bytesOf, generatedLevels } from '../mip-generate.js';
import type { ConformanceCase } from '../types.js';

export const mipGenerateWorkedCases: ConformanceCase = {
  name: 'generated mip levels give the worked cases of the filter rule: 3x1 r8unorm 0, 0, 255 is 85',
  covers: [
    'createTexture',
    'writeTexture',
    'createView',
    'createRenderPipelineSync',
    'beginRenderPass',
    'readTexture',
  ],
  async run(device) {
    const three = await generatedLevels(device, {
      format: 'r8unorm',
      size: [3, 1],
      levels: 2,
      channels: 1,
      rule: 'unorm',
      texels: () => [0, 0, 255],
      pack: bytesOf,
    });
    const five = await generatedLevels(device, {
      format: 'r8unorm',
      size: [5, 3],
      levels: 3,
      channels: 1,
      rule: 'unorm',
      texels: () => [0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0, 1, 2, 3, 4].map((v) => v * 50),
      pack: bytesOf,
    });
    return {
      got: [...three.got, ...five.got],
      want: [0, 0, 255, 85, ...five.want],
    };
  },
};
