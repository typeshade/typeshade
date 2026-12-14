import { flatLevel, mipFrame } from '../mip-frame.js';
import { grey } from '../filtered-frame.js';
import type { ConformanceCase } from '../types.js';

export const mipLodClamp: ConformanceCase = {
  name: 'lodMinClamp and lodMaxClamp pick the level whatever the lod',
  covers: ['createSampler'],
  refusedOnCpu: 'which the CPU tier does not support yet (Rule 8.24, Rule 11.7)',
  async run(device) {
    const levels = [flatLevel(2, 200), flatLevel(1, 40)];
    const draw = (sampler: { lodMinClamp?: number; lodMaxClamp?: number }, lod: number) =>
      mipFrame(device, { levels, declareLevels: 2, sampler, lod, frame: 1, uvDivisor: 1 });
    const got = [
      ...(await draw({ lodMinClamp: 1 }, 0)),
      ...(await draw({ lodMaxClamp: 0 }, 1)),
      ...(await draw({ lodMaxClamp: 0 }, 6)),
      ...(await draw({}, 0)),
    ];
    return { got, want: [...grey(40), ...grey(200), ...grey(200), ...grey(200)] };
  },
};
