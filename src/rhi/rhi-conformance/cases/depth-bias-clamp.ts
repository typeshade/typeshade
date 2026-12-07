import type { RhiDevice } from '../../rhi.js';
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

const BIAS_UNITS = 2 ** 23;

async function frame(device: RhiDevice, clamp: number): Promise<number[]> {
  const biased = await pipelineOf(device, Z_COLOUR, [UNIFORM_ENTRY], {
    depth: true,
    bias: { constant: BIAS_UNITS, slopeScale: 0, clamp },
  });
  const plain = await pipelineOf(device, Z_COLOUR, [UNIFORM_ENTRY], { depth: true });
  const red = bind(device, biased.layout, { buffer: uniform(device, [1, 0, 0, 1, 0.4, 0, 0, 0]) });
  const green = bind(device, plain.layout, { buffer: uniform(device, [0, 1, 0, 1, 0.6, 0, 0, 0]) });
  return renderFrame(
    device,
    { size: [4, 4], clear: [0, 0, 0, 1], depth: 'depth24plus' },
    (pass) => {
      pass.setPipeline(biased.pipeline);
      pass.setBindGroup(0, red);
      pass.draw(3);
      pass.setPipeline(plain.pipeline);
      pass.setBindGroup(0, green);
      pass.draw(3);
    },
  );
}

export const depthBiasClamp: ConformanceCase = {
  name: 'a depth bias clamp: a biased triangle at 0.4 keeps a triangle at 0.6 out only when the clamp holds the bias',
  covers: ['createRenderPipeline'],
  refusedOnCpu: 'a depth or stencil test',
  async run(device) {
    if (
      device.caps.shaderLanguage === 'glsl-es300' &&
      !device.caps.hasFeature('EXT_polygon_offset_clamp')
    )
      return { skipped: 'this WebGL2 context has no EXT_polygon_offset_clamp' };
    const got = [...(await frame(device, 0)), ...(await frame(device, 0.01))];
    return {
      got,
      want: [...image(4, 4, () => [0, 255, 0, 255]), ...image(4, 4, () => [255, 0, 0, 255])],
    };
  },
};
