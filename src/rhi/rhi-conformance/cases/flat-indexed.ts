import { QUAD_FLAT, flatQuadFrame, flatQuadImage } from '../interpolation.js';
import type { ConformanceCase } from '../types.js';

export const flatIndexed: ConformanceCase = {
  name: 'interpolation: flat on an indexed list, from the first index of each triangle',
  covers: ['drawIndexed'],
  async run(device) {
    const got = await flatQuadFrame(device, [0, 1, 2, 2, 1, 3]);
    return { got, want: flatQuadImage(QUAD_FLAT[0], QUAD_FLAT[2]) };
  },
};
