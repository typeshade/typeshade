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

export const blendConstant: ConformanceCase = {
  name: 'the blend constant: a target blended as the constant alone',
  covers: ['setBlendConstant'],
  refusedOnCpu: 'blending',
  async run(device) {
    const { pipeline, layout } = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY], {
      blend: {
        color: { srcFactor: 'constant', dstFactor: 'zero', operation: 'add' },
        alpha: { srcFactor: 'constant', dstFactor: 'zero', operation: 'add' },
      },
    });
    const u = uniform(device, [1, 1, 1, 1]);
    const got = await renderFrame(device, { size: [4, 4], clear: [0, 0, 0, 0] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout, { buffer: u }));
      pass.setBlendConstant([0.2, 0.4, 0.6, 0.8]);
      pass.draw(3);
    });
    return { got, want: image(4, 4, () => [51, 102, 153, 204]) };
  },
};
