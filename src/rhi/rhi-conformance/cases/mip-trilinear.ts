import { flatLevel, mipFrame } from '../mip-frame.js';
import type { ConformanceCase } from '../types.js';

export const mipTrilinear: ConformanceCase = {
  name: 'trilinear sampling at lod 0.5 blends two flat levels',
  covers: ['createSampler'],
  refusedOnCpu: 'which the CPU tier does not support yet (Rule 8.24, Rule 11.7)',
  async run(device) {
    const got = await mipFrame(device, {
      levels: [flatLevel(2, 255), flatLevel(1, 0)],
      declareLevels: 2,
      sampler: { mipmapFilter: 'linear' },
      lod: 0.5,
      frame: 1,
      uvDivisor: 1,
    });
    const blended = got.slice(0, 3).every((v) => v >= 126 && v <= 129);
    return { got: blended ? [127, 127, 127, got[3]!] : got, want: [127, 127, 127, 255] };
  },
};
