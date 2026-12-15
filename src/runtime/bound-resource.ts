import { oneMip } from '../core/one-mip.js';
import type { PackBinding } from '../core/manifest-types.js';
import type { RhiBindResource } from '../rhi/rhi.js';
import { SamplerImpl, TextureImpl } from './resources.js';
import { TextureViewImpl, foreignView } from './texture-view.js';

export function boundResource(
  v: unknown,
  where: string,
  binding: PackBinding,
): RhiBindResource | undefined {
  const storage = binding.resource.storageFormat !== undefined;
  if (v instanceof TextureImpl)
    return oneMip(where, storage ? v : undefined, { view: v.rhiView() });
  if (v instanceof TextureViewImpl) {
    foreignView(v, (t) => t instanceof TextureImpl, where);
    const texture = v.texture as TextureImpl;
    return oneMip(where, storage ? v : undefined, {
      view: texture.rhiView({ baseMipLevel: v.baseMipLevel, mipLevelCount: v.mipLevelCount }),
    });
  }
  if (v instanceof SamplerImpl) return { sampler: v.handle };
  return undefined;
}
