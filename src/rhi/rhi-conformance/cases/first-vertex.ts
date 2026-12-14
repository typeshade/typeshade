import {
  pipelineOf,
  renderFrame,
  bind,
  vertexBuffer,
  XY_BUFFERS,
  uniform,
  image,
  UNIFORM_ENTRY,
  VERTEX_Q,
} from '../helpers.js';
import type { ConformanceCase } from '../types.js';

const LEFT = [-1, -1, 0, -1, 0, 1, -1, -1, 0, 1, -1, 1];
const RIGHT = [0, -1, 1, -1, 1, 1, 0, -1, 1, 1, 0, 1];

export const firstVertex: ConformanceCase = {
  name: 'a direct draw from a first vertex reads the attributes and starts at that vertex',
  covers: ['draw'],
  async run(device) {
    const { pipeline, layout } = await pipelineOf(device, VERTEX_Q, [UNIFORM_ENTRY], {
      buffers: XY_BUFFERS,
    });
    const u = uniform(device, [1, 1, 1, 1]);
    const vertices = vertexBuffer(device, [...LEFT, ...RIGHT]);
    const got = await renderFrame(device, { size: [4, 4], clear: [0, 0, 0, 1] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout, { buffer: u }));
      pass.setVertexBuffer(0, vertices);
      pass.draw(6, 1, 6);
    });
    const want = image(4, 4, (x) => (x >= 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    return { got, want };
  },
};
