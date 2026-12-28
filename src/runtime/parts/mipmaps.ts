import { kernelQueue } from '../../core/resident.js';
import { checkMipmaps, recordMipmaps } from '../../rhi/mipmaps/generate.js';
import type { RhiDevice, RhiTexture } from '../../rhi/rhi.js';
import { parts } from '../parts.js';

function generateMipmapsNow(
  device: RhiDevice,
  texture: () => RhiTexture,
  fail: (error: unknown) => void,
): void {
  checkMipmaps(device, texture());
  const run = async (): Promise<void> => {
    device.pushValidationScope();
    let submitted: Promise<void> | undefined;
    try {
      const encoder = device.createCommandEncoder();
      recordMipmaps(device, encoder, texture());
      submitted = device.submit([encoder]);
    } catch (error) {
      fail(error);
    }
    const scope = device.popValidationScope();
    try {
      await submitted;
    } catch (error) {
      fail(error);
    }
    const message = await scope;
    if (message !== null) fail(new Error(`generateMipmaps() did not validate: ${message}`));
  };
  if (kernelQueue.busy()) void kernelQueue.run(run);
  else void run();
}

export function install(): void {
  parts.mipmaps = { now: generateMipmapsNow, record: recordMipmaps, check: checkMipmaps };
}
