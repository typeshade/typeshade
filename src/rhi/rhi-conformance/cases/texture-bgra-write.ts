import type { ConformanceCase } from '../types.js';

export const textureBgraWrite: ConformanceCase = {
  name: 'bgra8unorm bytes written as b, g, r, a read back in the same order',
  covers: ['createTexture', 'writeTexture', 'readTexture', 'destroyTexture'],
  async run(device) {
    const tex = device.createTexture({
      size: [2, 1, 1],
      format: 'bgra8unorm',
      usage: ['sampled', 'copy-src', 'copy-dst'],
    });
    const bytes = [10, 20, 30, 255, 40, 50, 60, 128];
    device.writeTexture(tex, new Uint8Array(bytes), { bytesPerRow: 8, width: 2, height: 1 });
    const got = [...(await device.readTexture(tex, 4))];
    device.destroyTexture(tex);
    return { got, want: bytes };
  },
};
