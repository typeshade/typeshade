import { image } from '../helpers.js';
import { interpolatedFrame, interpolatedTexel } from '../interpolation.js';
import type { ConformanceCase } from '../types.js';

export const perspectiveInterpolation: ConformanceCase = {
  name: 'interpolation: perspective-correct, and linear in screen space',
  covers: ['draw'],
  async run(device) {
    const w = [1, 2, 4] as const;
    const got = await interpolatedFrame(device, w, () => 0.25);
    return { got, want: image(8, 8, (x, y) => interpolatedTexel(w, x, y)) };
  },
};
