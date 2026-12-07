import { image } from '../helpers.js';
import { FLAT, interpolatedFrame, interpolatedTexel } from '../interpolation.js';
import type { ConformanceCase } from '../types.js';

export const flatInterpolation: ConformanceCase = {
  name: "interpolation: flat, from the first vertex of the triangle (WebGPU's provoking vertex)",
  covers: ['draw'],
  async run(device) {
    const w = [1, 2, 4] as const;
    const got = await interpolatedFrame(device, w, () => 0.25, FLAT);
    return { got, want: image(8, 8, (x, y) => interpolatedTexel(w, x, y)) };
  },
};
