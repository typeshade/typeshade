import {
  pipelineOf,
  renderFrame,
  bind,
  vertexBuffer,
  indexBuffer,
  XY_BUFFERS,
  uniform,
  image,
  UNIFORM_ENTRY,
  VERTEX_Q,
} from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const firstIndex: ConformanceCase = {
  name: 'an indexed draw from a first index reads the indices from that element',
  covers: ['drawIndexed'],
  async run(device) {
    const { pipeline, layout } = await pipelineOf(device, VERTEX_Q, [UNIFORM_ENTRY], {
      buffers: XY_BUFFERS,
    });
    const u = uniform(device, [1, 1, 1, 1]);
    const vertices = vertexBuffer(device, [-1, -1, 0, -1, 0, 1, -1, 1, 0, -1, 1, -1, 1, 1, 0, 1]);
    const indices = indexBuffer(device, [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const got = await renderFrame(device, { size: [4, 4], clear: [0, 0, 0, 1] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout, { buffer: u }));
      pass.setVertexBuffer(0, vertices);
      pass.setIndexBuffer(indices, 'uint16');
      pass.drawIndexed(6, 1, 6);
    });
    const want = image(4, 4, (x) => (x >= 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    return { got, want };
  },
};
