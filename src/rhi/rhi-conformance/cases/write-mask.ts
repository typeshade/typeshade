import type { RhiDevice } from '../../rhi.js';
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

const MASKS = [1, 2, 4, 8, 15] as const;

const CLEARED = [51, 102, 153, 204] as const;

async function maskedFrame(device: RhiDevice, writeMask: number): Promise<number[]> {
  const { pipeline, layout } = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY], {
    writeMask,
  });
  const white = uniform(device, [1, 1, 1, 1]);
  return renderFrame(device, { size: [2, 2], clear: [0.2, 0.4, 0.6, 0.8] }, (pass) => {
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bind(device, layout, { buffer: white }));
    pass.draw(3);
  });
}

export const writeMask: ConformanceCase = {
  name: 'the write mask: red, green, blue, alpha and all, each over a cleared target',
  covers: ['createRenderPipeline'],
  async run(device) {
    const got: number[] = [];
    for (const m of MASKS) got.push(...(await maskedFrame(device, m)));
    const want = MASKS.flatMap((m) =>
      image(2, 2, () => CLEARED.map((c, k) => (((m >> k) & 1) === 1 ? 255 : c))),
    );
    return { got, want };
  },
};
