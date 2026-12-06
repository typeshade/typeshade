import { image } from '../helpers.js';
import { interpolatedFrame, interpolatedTexel } from '../interpolation.js';
import type { ConformanceCase } from '../types.js';

export const clipping: ConformanceCase = {
  name: 'clipping: a triangle cut by the near and the far plane keeps the values between them',
  covers: ['draw'],
  async run(device) {
    const w = [1, 2, 1] as const;
    const got = await interpolatedFrame(device, w, (y) => 0.5 - y);
    const want = image(8, 8, (x, y) =>
      y >= 2 && y < 6 ? interpolatedTexel(w, x, y) : [0, 0, 0, 255],
    );
    return { got, want };
  },
};
