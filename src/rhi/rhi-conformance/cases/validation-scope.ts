import type { ConformanceCase } from '../types.js';

export const validationScope: ConformanceCase = {
  name: 'a validation scope around the suite so far reports no error',
  covers: ['pushValidationScope', 'popValidationScope'],
  async run(device) {
    device.pushValidationScope();
    const b = device.createBuffer({ size: 16, usage: ['uniform', 'copy-dst'] });
    device.writeBuffer(b, 0, new Float32Array(4));
    device.destroyBuffer(b);
    const error = await device.popValidationScope();
    return { got: [error === null ? 0 : 1], want: [0] };
  },
};
