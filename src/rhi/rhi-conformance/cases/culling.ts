import {
  pipelineOf,
  renderFrame,
  bind,
  vertexBuffer,
  XY_BUFFERS,
  uniform,
  image,
  UNIFORM_COLOUR,
  UNIFORM_ENTRY,
  VERTEX_Q,
} from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const culling: ConformanceCase = {
  name: 'culling: frontFace ccw in WebGPU clip space, the back face culled',
  covers: ['createRenderPipeline'],
  async run(device) {
    const { pipeline, layout } = await pipelineOf(
      device,
      {
        wgsl: VERTEX_Q.wgsl,
        vertex: VERTEX_Q.vertex,
        fragment: UNIFORM_COLOUR.fragment,
        shade: VERTEX_Q.shade,
      },
      [UNIFORM_ENTRY],
      { buffers: XY_BUFFERS, cullMode: 'back' },
    );
    const u = uniform(device, [1, 1, 1, 1]);
    const vertices = vertexBuffer(device, [-1, -1, 0, -1, -1, 1, 0, -1, 0, 1, 1, -1]);
    const got = await renderFrame(device, { size: [4, 4], clear: [0, 0, 0, 1] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout, { buffer: u }));
      pass.setVertexBuffer(0, vertices);
      pass.draw(6);
    });
    const want = image(4, 4, (x, y) =>
      y + 0.5 > 2 * (x + 0.5) ? [255, 255, 255, 255] : [0, 0, 0, 255],
    );
    return { got, want };
  },
};
