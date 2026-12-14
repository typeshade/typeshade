import {
  pipelineOf,
  bind,
  uniform,
  image,
  unorm8,
  UNIFORM_COLOUR,
  UNIFORM_ENTRY,
} from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const mipRenderLevel: ConformanceCase = {
  name: 'a render pass into a view of level 1 leaves level 0 as written',
  covers: ['createView', 'beginRenderPass', 'end', 'readTexture'],
  async run(device) {
    const tex = device.createTexture({
      size: [4, 4, 1],
      format: 'rgba8unorm',
      usage: ['render', 'sampled', 'copy-src', 'copy-dst'],
      mipLevelCount: 2,
    });
    const written = image(4, 4, (x, y) => [x * 10, y * 10, 7, 255]);
    device.writeTexture(tex, new Uint8Array(written), { bytesPerRow: 16, width: 4, height: 4 });
    const { pipeline, layout } = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY]);
    const colour = [0.2, 0.6, 1, 0.4];
    const group = bind(device, layout, { buffer: uniform(device, colour) });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: device.createView(tex, { baseMipLevel: 1, mipLevelCount: 1 }),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 1],
        },
      ],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.draw(3);
    pass.end();
    await device.submit([encoder]);
    const level1 = [...(await device.readTexture(tex, 4, { mipLevel: 1 }))];
    const level0 = [...(await device.readTexture(tex, 4, { mipLevel: 0 }))];
    device.destroyTexture(tex);
    return {
      got: [...level1, ...level0],
      want: [...image(2, 2, () => colour.map(unorm8)), ...written],
    };
  },
};
