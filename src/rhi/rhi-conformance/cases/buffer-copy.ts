import type { ConformanceCase } from '../types.js';

export const bufferCopy: ConformanceCase = {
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
};
