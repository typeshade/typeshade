import { refuseTextureOfOtherDevice } from '../core/device-mismatch.js';
import { oneMip } from '../core/one-mip.js';
import type { PackBinding } from '../core/manifest-types.js';
import type { RhiBindResource, RhiDevice } from '../rhi/rhi.js';
import { SamplerImpl, TextureImpl } from './resources.js';
import { TextureViewImpl, foreignView } from './texture-view.js';

export function boundResource(
  v: unknown,
  where: string,
  binding: PackBinding,
  device?: RhiDevice,
): RhiBindResource | undefined {
  const storage = binding.resource.storageFormat !== undefined;
  const checkDimension = (texture: TextureImpl): void => {
    const wanted = binding.resource.textureDim ?? '2d';
    if (storage && texture.viewDimension !== wanted)
      throw new TypeError(
        `${where} takes a ${wanted} texture; this one is ${texture.viewDimension}.`,
      );
  };
  if (v instanceof TextureImpl) {
    refuseTextureOfOtherDevice(where, v, device?.native);
    checkDimension(v);
    return oneMip(where, storage ? v : undefined, { view: v.rhiView() });
  }
  if (v instanceof TextureViewImpl) {
    foreignView(
      v,
      (t) => t instanceof TextureImpl && (device === undefined || t.rhi === device),
      where,
    );
    const texture = v.texture as TextureImpl;
    checkDimension(texture);
    return oneMip(where, storage ? v : undefined, {
      view: texture.rhiView({ baseMipLevel: v.baseMipLevel, mipLevelCount: v.mipLevelCount }),
    });
  }
  if (v instanceof SamplerImpl) return { sampler: v.handle };
  return undefined;
}
