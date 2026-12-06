import { image } from './helpers.js';
import type { ConformanceCase } from './types.js';

export const RESOURCE_CASES: readonly ConformanceCase[] = [
  {
    name: 'a buffer written whole and in part, copied, and read back',
    covers: [
      'createBuffer',
      'writeBuffer',
      'createCommandEncoder',
      'copyBufferToBuffer',
      'submit',
      'readBuffer',
      'destroyBuffer',
    ],
    async run(device) {
      const src = device.createBuffer({ size: 32, usage: ['copy-src', 'copy-dst'] });
      const dst = device.createBuffer({ size: 32, usage: ['map-read', 'copy-dst'] });
      const words = Uint32Array.from({ length: 8 }, (_, i) => 0x01020304 * (i + 1));
      device.writeBuffer(src, 0, words);
      device.writeBuffer(src, 8, new Uint32Array([0xdeadbeef, 0x12345678]));
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(src, 4, dst, 0, 28);
      await device.submit([encoder]);
      const got = [...new Uint32Array(await device.readBuffer(dst))];
      device.destroyBuffer(src);
      device.destroyBuffer(dst);
      const want = [...words];
      want[2] = 0xdeadbeef;
      want[3] = 0x12345678;
      return { got, want: [...want.slice(1), 0] };
    },
  },
  {
    name: 'an rgba8unorm and an r32float texture written and read back, row 0 first',
    covers: ['createTexture', 'writeTexture', 'readTexture', 'destroyTexture'],
    async run(device) {
      const colour = device.createTexture({
        size: [4, 3, 1],
        format: 'rgba8unorm',
        usage: ['sampled', 'copy-src', 'copy-dst'],
      });
      const bytes = image(4, 3, (x, y) => [x * 40, y * 80, (x + y) * 20, 255]);
      device.writeTexture(colour, new Uint8Array(bytes), 16, 4, 3);
      const floats = device.createTexture({
        size: [3, 2, 1],
        format: 'r32float',
        usage: ['render', 'sampled', 'copy-src', 'copy-dst'],
      });
      const values = [0.5, -2, 1024.25, 3e-3, -0, 7];
      device.writeTexture(floats, new Float32Array(values), 12, 3, 2);
      const a = [...(await device.readTexture(colour, 4))];
      const b = [...new Float32Array((await device.readTexture(floats, 4)).buffer)];
      device.destroyTexture(colour);
      device.destroyTexture(floats);
      return { got: [...a, ...b], want: [...bytes, ...Float32Array.from(values)] };
    },
  },
];
