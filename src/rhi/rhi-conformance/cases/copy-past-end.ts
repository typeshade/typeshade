import type { RhiDevice } from '../../rhi.js';
import type { ConformanceCase } from '../types.js';

async function copyAndRead(device: RhiDevice, srcOffset: number, dstOffset: number) {
  const src = device.createBuffer({ size: 8, usage: ['copy-src', 'copy-dst'] });
  const dst = device.createBuffer({ size: 8, usage: ['map-read', 'copy-dst'] });
  device.writeBuffer(src, 0, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
  device.writeBuffer(dst, 0, new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80]));
  device.pushValidationScope();
  try {
    const encoder = device.createCommandEncoder();
    encoder.copyBufferToBuffer(src, srcOffset, dst, dstOffset, 8);
    await device.submit([encoder]);
  } catch {
    await Promise.resolve();
  }
  const error = await device.popValidationScope();
  const bytes = new Uint8Array(await device.readBuffer(dst));
  device.destroyBuffer(src);
  device.destroyBuffer(dst);
  return [error === null ? 0 : 1, ...bytes];
}

export const copyPastEnd: ConformanceCase = {
  name: 'a buffer copy past the source or past the destination is reported in the validation scope and copies no byte',
  covers: [
    'createBuffer',
    'writeBuffer',
    'createCommandEncoder',
    'copyBufferToBuffer',
    'submit',
    'readBuffer',
    'pushValidationScope',
    'popValidationScope',
    'destroyBuffer',
  ],
  async run(device) {
    const unchanged = [10, 20, 30, 40, 50, 60, 70, 80];
    return {
      got: [...(await copyAndRead(device, 4, 0)), ...(await copyAndRead(device, 0, 4))],
      want: [1, ...unchanged, 1, ...unchanged],
    };
  },
};
