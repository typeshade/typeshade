import { mipPipeline } from '../mip-frame.js';
import { bind, image } from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const mipSampleWhileRendering: ConformanceCase = {
  name: 'a pass renders into level 1 of a texture while it samples a view of level 0 of it',
  covers: ['createView', 'createSampler', 'beginRenderPass', 'readTexture'],
  refusedOnCpu: 'which the CPU tier does not support yet (Rule 8.24, Rule 11.7)',
  async run(device) {
    const tex = device.createTexture({
      size: [2, 2, 1],
      format: 'rgba8unorm',
      usage: ['render', 'sampled', 'copy-src', 'copy-dst'],
      mipLevelCount: 2,
    });
    const written = image(2, 2, () => [200, 100, 50, 255]);
    device.writeTexture(tex, new Uint8Array(written), { bytesPerRow: 8, width: 2, height: 2 });
    const sampler = device.createSampler({
      magFilter: 'nearest',
      minFilter: 'nearest',
      mipmapFilter: 'nearest',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      addressModeW: 'clamp-to-edge',
    });
    const { pipeline, layout } = await mipPipeline(device, 1, 0);
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: device.createView(tex, { baseMipLevel: 1, mipLevelCount: 1 }),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 0],
        },
      ],
    });
    pass.setPipeline(pipeline);
    const view = device.createView(tex, { baseMipLevel: 0, mipLevelCount: 1 });
    pass.setBindGroup(0, bind(device, layout, { view }, { sampler }));
    pass.draw(3);
    pass.end();
    await device.submit([encoder]);
    const level1 = [...(await device.readTexture(tex, 4, { mipLevel: 1 }))];
    const level0 = [...(await device.readTexture(tex, 4, { mipLevel: 0 }))];
    device.destroyTexture(tex);
    return { got: [...level1, ...level0], want: [200, 100, 50, 255, ...written] };
  },
};
