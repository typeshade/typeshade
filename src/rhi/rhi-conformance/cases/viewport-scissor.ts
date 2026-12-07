import {
  pipelineOf,
  renderFrame,
  bind,
  uniform,
  image,
  UNIFORM_COLOUR,
  UNIFORM_ENTRY,
} from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const viewportScissor: ConformanceCase = {
  name: 'a viewport and a scissor, in framebuffer coordinates with y down',
  covers: ['setViewport', 'setScissorRect'],
  async run(device) {
    const { pipeline, layout } = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY]);
    const u = uniform(device, [1, 1, 1, 1]);
    const got = await renderFrame(device, { size: [8, 8], clear: [0, 0, 0, 1] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout, { buffer: u }));
      pass.setViewport(0, 0, 4, 4, 0, 1);
      pass.setScissorRect(0, 1, 2, 7);
      pass.draw(3);
    });
    const want = image(8, 8, (x, y) =>
      x < 2 && y >= 1 && y < 4 ? [255, 255, 255, 255] : [0, 0, 0, 255],
    );
    return { got, want };
  },
};
