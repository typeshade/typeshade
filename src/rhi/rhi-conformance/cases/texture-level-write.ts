import type { ConformanceCase } from '../types.js';

export const textureLevelWrite: ConformanceCase = {
  name: 'a region written into level 1 of a 4x4 texture of three levels leaves level 0 zero',
  covers: ['createTexture', 'writeTexture', 'readTexture', 'destroyTexture'],
  async run(device) {
    const tex = device.createTexture({
      size: [4, 4, 1],
      format: 'rgba8unorm',
      usage: ['sampled', 'copy-src', 'copy-dst'],
      mipLevelCount: 3,
    });
    device.writeTexture(tex, new Uint8Array([41, 42, 43, 44]), {
      bytesPerRow: 4,
      width: 1,
      height: 1,
      mipLevel: 1,
      origin: [1, 0],
    });
    const level1 = new Array<number>(16).fill(0);
    level1.splice(4, 4, 41, 42, 43, 44);
    const got = [
      ...(await device.readTexture(tex, 4, { mipLevel: 0 })),
      ...(await device.readTexture(tex, 4, { mipLevel: 1 })),
    ];
    device.destroyTexture(tex);
    return { got, want: [...new Array<number>(64).fill(0), ...level1] };
  },
};
