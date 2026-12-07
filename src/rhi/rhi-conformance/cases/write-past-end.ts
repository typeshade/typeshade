import type { ConformanceCase } from '../types.js';

export const writePastEnd: ConformanceCase = {
  name: 'a write past the end of a buffer is reported in the validation scope and changes no byte',
  covers: [
    'createBuffer',
    'writeBuffer',
    'readBuffer',
    'pushValidationScope',
    'popValidationScope',
    'destroyBuffer',
  ],
  async run(device) {
    const buffer = device.createBuffer({ size: 8, usage: ['map-read', 'copy-dst'] });
    device.writeBuffer(buffer, 0, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
    device.pushValidationScope();
    try {
      device.writeBuffer(buffer, 4, new Uint8Array(8).fill(9));
    } catch {
      await Promise.resolve();
    }
    const error = await device.popValidationScope();
    const got = [error === null ? 0 : 1, ...new Uint8Array(await device.readBuffer(buffer))];
    device.destroyBuffer(buffer);
    return { got, want: [1, 1, 2, 3, 4, 5, 6, 7, 8] };
  },
};
