import {
  pipelineOf,
  renderFrame,
  bind,
  uniform,
  image,
  unorm8,
  UNIFORM_COLOUR,
  UNIFORM_ENTRY,
} from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const uniformTriangle: ConformanceCase = {
  name: 'a full-screen triangle that reads a uniform buffer',
  covers: [
    'createBindGroupLayout',
    'createShaderModule',
    'createRenderPipeline',
    'createBindGroup',
    'setPipeline',
    'setBindGroup',
    'draw',
  ],
  async run(device) {
    const { pipeline, layout } = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY]);
    const colour = [0.2, 0.6, 1, 0.4];
    const u = uniform(device, colour);
    const got = await renderFrame(device, { size: [8, 8], clear: [0, 0, 0, 1] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout, { buffer: u }));
      pass.draw(3);
    });
    return { got, want: image(8, 8, () => colour.map(unorm8)) };
  },
};
