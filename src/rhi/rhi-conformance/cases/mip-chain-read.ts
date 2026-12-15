import type { ConformanceCase } from '../types.js';

const LEVELS = [
  { width: 5, height: 3, value: 11 },
  { width: 2, height: 1, value: 22 },
  { width: 1, height: 1, value: 33 },
] as const;

export const mipChainRead: ConformanceCase = {
  name: 'a 5x3 texture of three levels, each level written and read back on its own',
  covers: ['createTexture', 'writeTexture', 'readTexture', 'destroyTexture'],
  async run(device) {
    const tex = device.createTexture({
      size: [5, 3, 1],
      format: 'rgba8unorm',
      usage: ['sampled', 'copy-src', 'copy-dst'],
      mipLevelCount: 3,
    });
    const got: number[] = [tex.mipLevelCount];
    const want: number[] = [3];
    LEVELS.forEach((l, level) => {
      const texels = Array.from({ length: l.width * l.height }, (_, i) => [
        l.value,
        l.value + i,
        l.width,
        255,
      ]).flat();
      device.writeTexture(tex, new Uint8Array(texels), {
        bytesPerRow: l.width * 4,
        width: l.width,
        height: l.height,
        mipLevel: level,
      });
      want.push(...texels);
    });
    for (let level = 0; level < LEVELS.length; level++)
      got.push(...(await device.readTexture(tex, 4, { mipLevel: level })));
    device.destroyTexture(tex);
    return { got, want };
  },
};
