import type { ConformanceCase } from '../types.js';

export const readDestroyed: ConformanceCase = {
  name: 'a buffer read after it is destroyed is rejected',
  covers: ['createBuffer', 'writeBuffer', 'readBuffer', 'destroyBuffer'],
  async run(device) {
    const buffer = device.createBuffer({ size: 8, usage: ['map-read', 'copy-dst'] });
    device.writeBuffer(buffer, 0, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
    const got = [...new Uint8Array(await device.readBuffer(buffer))];
    device.destroyBuffer(buffer);
    device.pushValidationScope();
    const refused = await device.readBuffer(buffer).then(
      () => 0,
      () => 1,
    );
    await device.popValidationScope();
    return { got: [...got, refused], want: [1, 2, 3, 4, 5, 6, 7, 8, 1] };
  },
};
