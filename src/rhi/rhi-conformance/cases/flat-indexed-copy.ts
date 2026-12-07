import { QUAD_FLAT, flatQuadCopiedFrames, flatQuadImage } from '../interpolation.js';
import type { ConformanceCase } from '../types.js';

export const flatIndexedCopy: ConformanceCase = {
  name: 'interpolation: flat on an indexed list that a buffer copy replaced between two draws',
  covers: ['drawIndexed', 'copyBufferToBuffer'],
  async run(device) {
    const got = await flatQuadCopiedFrames(device, [0, 1, 2, 2, 1, 3], [1, 2, 0, 3, 2, 1]);
    return {
      got,
      want: [
        ...flatQuadImage(QUAD_FLAT[0], QUAD_FLAT[2]),
        ...flatQuadImage(QUAD_FLAT[1], QUAD_FLAT[3]),
      ],
    };
  },
};
