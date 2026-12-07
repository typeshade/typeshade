import type { RhiBuffer, RhiRenderPass } from '../../rhi.js';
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

export const fillRule: ConformanceCase = {
  name: 'the fill rule: two triangles that share an edge through pixel centres cover each once',
  covers: ['draw'],
  async run(device) {
    const { pipeline, layout } = await pipelineOf(device, VERTEX_Q, [UNIFORM_ENTRY], {
      buffers: XY_BUFFERS,
    });
    const fb = [0.5, 0.5, 2.5, 0.5, 0.5, 2.5, 2.5, 0.5, 2.5, 2.5, 0.5, 2.5];
    const ndc = fb.map((v, i) => (i % 2 === 0 ? v / 2 - 1 : 1 - v / 2));
    const first = vertexBuffer(device, ndc);
    const second = vertexBuffer(device, ndc.slice(6));
    const red = uniform(device, [1, 0, 0, 1]);
    const green = uniform(device, [0, 1, 0, 1]);
    const half = (vertices: RhiBuffer, colour: RhiBuffer) => (pass: RhiRenderPass) => {
      pass.setPipeline(pipeline);
      pass.setVertexBuffer(0, vertices);
      pass.setBindGroup(0, bind(device, layout, { buffer: colour }));
      pass.draw(3);
    };
    const got = await renderFrame(
      device,
      { size: [4, 4], clear: [0, 0, 0, 1] },
      half(first, red),
      half(second, green),
    );
    const reds = new Set(['0,0', '1,0', '0,1']);
    const want = image(4, 4, (x, y) =>
      reds.has(`${x},${y}`)
        ? [255, 0, 0, 255]
        : x === 1 && y === 1
          ? [0, 255, 0, 255]
          : [0, 0, 0, 255],
    );
    return { got, want };
  },
};
