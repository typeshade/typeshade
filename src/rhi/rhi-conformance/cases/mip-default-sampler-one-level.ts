import { image } from '../helpers.js';
import { mipFrame } from '../mip-frame.js';
import type { ConformanceCase } from '../types.js';

export const mipDefaultSamplerOneLevel: ConformanceCase = {
  name: 'a default sampler with mipmapFilter linear on a one-level texture reads its texels',
  covers: ['createSampler'],
  refusedOnCpu: 'which the CPU tier does not support yet (Rule 8.24, Rule 11.7)',
  async run(device) {
    const texels = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255];
    const got = await mipFrame(device, {
      levels: [{ width: 2, height: 2, bytes: texels }],
      sampler: { mipmapFilter: 'linear' },
      frame: 4,
      uvDivisor: 4,
    });
    const want = image(4, 4, (x, y) => {
      const i = ((y >> 1) * 2 + (x >> 1)) * 4;
      return texels.slice(i, i + 4);
    });
    return { got, want };
  },
};
