import { renderFrame, image } from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const clearPass: ConformanceCase = {
  name: 'a pass that clears its target and draws nothing',
  covers: ['createView', 'beginRenderPass', 'end'],
  async run(device) {
    const got = await renderFrame(device, { size: [4, 4], clear: [0.2, 0.4, 0.6, 1] }, () => {});
    return { got, want: image(4, 4, () => [51, 102, 153, 255]) };
  },
};
