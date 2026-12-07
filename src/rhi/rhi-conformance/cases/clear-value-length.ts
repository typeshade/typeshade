import { target } from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const clearValueLength: ConformanceCase = {
  name: 'a render pass whose clear value has three numbers is refused and leaves its target as it was',
  covers: ['createView', 'beginRenderPass', 'end', 'submit', 'readTexture'],
  async run(device) {
    const texture = target(device, 2, 2);
    const view = device.createView(texture);
    const encoder = device.createCommandEncoder();
    const attachment = (clearValue: number[]) =>
      ({ view, loadOp: 'clear', storeOp: 'store', clearValue }) as const;
    encoder.beginRenderPass({ colorAttachments: [attachment([0.2, 0.4, 0.6, 0.8])] }).end();
    let refused = 0;
    try {
      encoder.beginRenderPass({ colorAttachments: [attachment([1, 1, 1])] }).end();
    } catch {
      refused = 1;
    }
    await device.submit([encoder]);
    const texels = [...(await device.readTexture(texture, 4))];
    return {
      got: [refused, ...texels],
      want: [1, ...Array<number[]>(4).fill([51, 102, 153, 204]).flat()],
    };
  },
};
