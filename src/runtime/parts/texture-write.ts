import { kernelQueue } from '../../core/resident.js';
import { planWrite } from '../../core/texture-write.js';
import { parts, type TextureWrite } from '../parts.js';

function queued(
  write: TextureWrite,
  plan = planWrite(write.shape, write.data, write.options),
): void {
  const { device, texture } = write;
  const copy = plan.bytes.slice();
  void kernelQueue.run(async () => {
    try {
      device.writeTexture(texture, copy, plan.region);
    } catch (err) {
      write.fail(err);
    }
  });
}

function now(write: TextureWrite): void {
  const plan = planWrite(write.shape, write.data, write.options);
  if (kernelQueue.busy()) queued(write, plan);
  else write.device.writeTexture(write.texture, plan.bytes, plan.region);
}

export function install(): void {
  parts.textureWrite = { now, queued };
}
