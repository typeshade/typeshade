import { QUAD_FLAT, flatQuadFrame, flatQuadImage } from '../interpolation.js';
import type { ConformanceCase } from '../types.js';

export const flatStrip: ConformanceCase = {
  name: 'interpolation: flat on a triangle strip, from the first vertex of each triangle',
  covers: ['draw'],
  refusedOnCpu: 'topology',
  async run(device) {
    const got = await flatQuadFrame(device);
    return { got, want: flatQuadImage(QUAD_FLAT[0], QUAD_FLAT[1]) };
  },
};
