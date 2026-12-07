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

export const stencilReference: ConformanceCase = {
  name: 'a stencil reference: written where a draw passes, then tested equal',
  covers: ['setStencilReference'],
  refusedOnCpu: 'a depth or stencil test',
  async run(device) {
    const write = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY], {
      stencil: { compare: 'always', passOp: 'replace' },
    });
    const test = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY], {
      stencil: { compare: 'equal', passOp: 'keep' },
    });
    const black = uniform(device, [0, 0, 0, 1]);
    const white = uniform(device, [1, 1, 1, 1]);
    const frame = { size: [4, 4], clear: [0, 0, 0, 1], depth: 'depth24plus-stencil8' } as const;
    const got = await renderFrame(device, frame, (pass) => {
      pass.setPipeline(write.pipeline);
      pass.setBindGroup(0, bind(device, write.layout, { buffer: black }));
      pass.setStencilReference(5);
      pass.setScissorRect(0, 0, 4, 1);
      pass.draw(3);
      pass.setScissorRect(0, 0, 4, 4);
      pass.setPipeline(test.pipeline);
      pass.setBindGroup(0, bind(device, test.layout, { buffer: white }));
      pass.draw(3);
    });
    return {
      got,
      want: image(4, 4, (_x, y) => (y === 0 ? [255, 255, 255, 255] : [0, 0, 0, 255])),
    };
  },
};
