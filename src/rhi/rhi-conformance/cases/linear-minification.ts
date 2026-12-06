import { filteredFrame, grey } from '../filtered-frame.js';
import type { ConformanceCase } from '../types.js';

export const linearMinification: ConformanceCase = {
  name: 'linear minification: one pixel over two texels',
  covers: ['createSampler'],
  refusedOnCpu: 'which the CPU tier does not support yet (Rule 8.24, Rule 11.7)',
  async run(device) {
    return { got: await filteredFrame(device, 1), want: grey(126) };
  },
};
