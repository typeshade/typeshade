import { filteredFrame, grey } from '../filtered-frame.js';
import type { ConformanceCase } from '../types.js';

export const linearMagnification: ConformanceCase = {
  name: 'linear magnification between texel centres, clamped at the edges',
  covers: ['createSampler'],
  refusedOnCpu: 'which the CPU tier does not support yet (Rule 8.24, Rule 11.7)',
  async run(device) {
    return {
      got: await filteredFrame(device, 4),
      want: [0, 63, 189, 252].flatMap(grey),
    };
  },
};
