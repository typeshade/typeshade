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

export const indirectDraw: ConformanceCase = {
  name: 'an indirect draw reads its counts, first vertex, first index and base vertex from a buffer',
  covers: ['drawIndirect', 'drawIndexedIndirect'],
  refusedOnWebgl2: 'not supported yet: the runtime reads the record on the host on this tier',
  async run(device) {
    const { pipeline, layout } = await pipelineOf(device, VERTEX_Q, [UNIFORM_ENTRY], {
      buffers: XY_BUFFERS,
    });
    const u = uniform(device, [1, 1, 1, 1]);
    const vertices = vertexBuffer(
      device,
      [-1, -1, 0, -1, 0, 1, -1, -1, 0, 1, -1, 1, 0, -1, 1, -1, 1, 1, 0, 1],
    );
    const indices = indexBuffer(device, [0, 0, 0, 0, 1, 2, 0, 2, 3, 0]);
    const records = device.createBuffer({ size: 36, usage: ['indirect', 'copy-dst'] });
    device.writeBuffer(records, 0, new Uint32Array([6, 1, 0, 0, 6, 1, 3, 6, 0]));
    const got = await renderFrame(device, { size: [4, 4], clear: [0, 0, 0, 1] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout, { buffer: u }));
      pass.setVertexBuffer(0, vertices);
      pass.drawIndirect(records, 0);
      pass.setIndexBuffer(indices, 'uint16');
      pass.drawIndexedIndirect(records, 16);
    });
    const want = image(4, 4, () => [255, 255, 255, 255]);
    return { got, want };
  },
};
