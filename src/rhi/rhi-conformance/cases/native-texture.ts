import type { ConformanceCase } from '../types.js';

export const nativeTexture: ConformanceCase = {
  name: "a texture's native object taken back with fromNative reads as the texture",
  covers: ['toNative', 'fromNative'],
  async run(device) {
    const tex = device.createTexture({
      size: [2, 1, 1],
      format: 'rgba8unorm',
      usage: ['sampled', 'copy-src', 'copy-dst'],
    });
    const bytes = [1, 2, 3, 4, 250, 251, 252, 253];
    device.writeTexture(tex, new Uint8Array(bytes), { bytesPerRow: 8, width: 2, height: 1 });
    const again = device.fromNative('texture', device.toNative(tex));
    if (again === undefined) return { got: [], want: bytes };
    return { got: [...(await device.readTexture(again, 4))], want: bytes };
  },
};
