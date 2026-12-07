import {
  pipelineOf,
  renderFrame,
  bind,
  uniform,
  image,
  Z_COLOUR,
  UNIFORM_ENTRY,
} from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const depthTest: ConformanceCase = {
  name: 'a depth test: depth 0 to 1, less, written; the nearest of three triangles stays',
  covers: ['beginRenderPass'],
  refusedOnCpu: 'a depth or stencil test',
  async run(device) {
    const { pipeline, layout } = await pipelineOf(device, Z_COLOUR, [UNIFORM_ENTRY], {
      depth: true,
    });
    const draws = [
      [1, 0, 0, 1, 0.75],
      [0, 1, 0, 1, 0.25],
      [0, 0, 1, 1, 0.5],
    ];
    const frame = { size: [4, 4], clear: [0, 0, 0, 1], depth: 'depth24plus' } as const;
    const got = await renderFrame(device, frame, (pass) => {
      pass.setPipeline(pipeline);
      for (const [r, g, b, a, z] of draws) {
        pass.setBindGroup(
          0,
          bind(device, layout, { buffer: uniform(device, [r!, g!, b!, a!, z!, 0, 0, 0]) }),
        );
        pass.draw(3);
      }
    });
    return { got, want: image(4, 4, () => [0, 255, 0, 255]) };
  },
};
