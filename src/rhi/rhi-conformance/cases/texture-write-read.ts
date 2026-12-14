import { image } from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const textureWriteRead: ConformanceCase = {
  name: 'an rgba8unorm and an r32float texture written and read back, row 0 first',
  covers: ['createTexture', 'writeTexture', 'readTexture', 'destroyTexture'],
  async run(device) {
    const colour = device.createTexture({
      size: [4, 3, 1],
      format: 'rgba8unorm',
      usage: ['sampled', 'copy-src', 'copy-dst'],
    });
    const bytes = image(4, 3, (x, y) => [x * 40, y * 80, (x + y) * 20, 255]);
    device.writeTexture(colour, new Uint8Array(bytes), { bytesPerRow: 16, width: 4, height: 3 });
    const floats = device.createTexture({
      size: [3, 2, 1],
      format: 'r32float',
      usage: ['render', 'sampled', 'copy-src', 'copy-dst'],
    });
    const values = [0.5, -2, 1024.25, 3e-3, -0, 7];
    device.writeTexture(floats, new Float32Array(values), { bytesPerRow: 12, width: 3, height: 2 });
    const a = [...(await device.readTexture(colour, 4))];
    const b = [...new Float32Array((await device.readTexture(floats, 4)).buffer)];
    device.destroyTexture(colour);
    device.destroyTexture(floats);
    return { got: [...a, ...b], want: [...bytes, ...Float32Array.from(values)] };
  },
};
