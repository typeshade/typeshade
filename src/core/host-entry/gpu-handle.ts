import type { Checked, DrawBinding } from '../host-entry.js';
import { isGuard } from './binding-kinds.js';

const ADDRESS = {
  clamp: 'clamp-to-edge',
  repeat: 'repeat',
  mirror: 'mirror-repeat',
} as const;

const TEXTURE_USAGE = { COPY_DST: 2, TEXTURE_BINDING: 4, RENDER_ATTACHMENT: 16 } as const;

export interface HandleDevice {
  createTexture(d: object): { createView(): unknown; destroy(): void };
  createSampler(d: object): unknown;
  readonly queue: {
    writeTexture(dst: object, data: ArrayBufferView, layout: object, size: object): void;
    copyExternalImageToTexture(src: object, dst: object, size: object): void;
  };
}

export function gpuHandle(
  d: HandleDevice,
  b: DrawBinding,
  c: Checked,
  owned: { destroy(): void }[],
): unknown {
  if (isGuard(b)) {
    const texture = d.createTexture({
      size: [1, 1],
      format: 'rgba8unorm',
      usage: TEXTURE_USAGE.TEXTURE_BINDING | TEXTURE_USAGE.COPY_DST,
    });
    d.queue.writeTexture(
      { texture },
      new Uint8Array([255, 255, 255, 255]),
      { bytesPerRow: 4 },
      [1, 1],
    );
    owned.push(texture);
    return texture.createView();
  }
  if (b.space === 'storage-texture') return c.images.get(b.name)!.view!;
  if (b.space === 'texture') {
    const img = c.images.get(b.name)!;
    if (img.view !== undefined) return img.view;
    const texture = d.createTexture({
      size: [img.width, img.height],
      format: 'rgba8unorm',
      usage:
        TEXTURE_USAGE.TEXTURE_BINDING | TEXTURE_USAGE.COPY_DST | TEXTURE_USAGE.RENDER_ATTACHMENT,
    });
    if (img.data !== undefined)
      d.queue.writeTexture(
        { texture },
        img.data,
        { bytesPerRow: 4 * img.width, rowsPerImage: img.height },
        [img.width, img.height],
      );
    else
      d.queue.copyExternalImageToTexture({ source: img.source }, { texture }, [
        img.width,
        img.height,
      ]);
    owned.push(texture);
    return texture.createView();
  }
  const s = c.samplers.get(b.name)!;
  return d.createSampler({
    magFilter: s.filter,
    minFilter: s.filter,
    addressModeU: ADDRESS[s.address],
    addressModeV: ADDRESS[s.address],
  });
}
