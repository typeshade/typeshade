import type { ConformanceCase } from '../types.js';

export const textureRegionWrite: ConformanceCase = {
  name: 'a 2x2 region written at [1, 1] of a 4x4 texture leaves the other texels zero',
  covers: ['createTexture', 'writeTexture', 'readTexture', 'destroyTexture'],
  async run(device) {
    const tex = device.createTexture({
      size: [4, 4, 1],
      format: 'rgba8unorm',
      usage: ['sampled', 'copy-src', 'copy-dst'],
    });
    const region = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
    device.writeTexture(tex, new Uint8Array(region), {
      bytesPerRow: 8,
      width: 2,
      height: 2,
      origin: [1, 1],
    });
    const want = new Array<number>(64).fill(0);
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 2; x++)
        for (let c = 0; c < 4; c++)
          want[((y + 1) * 4 + x + 1) * 4 + c] = region[(y * 2 + x) * 4 + c]!;
    const got = [...(await device.readTexture(tex, 4))];
    device.destroyTexture(tex);
    return { got, want };
  },
};
