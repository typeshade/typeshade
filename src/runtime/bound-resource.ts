import { oneMip } from '../core/one-mip.js';
import type { PackBinding } from '../core/manifest-types.js';
import type { RhiBindResource } from '../rhi/rhi.js';
import { SamplerImpl, TextureImpl } from './resources.js';
import { refuseTextureView } from './texture-view.js';

export function boundResource(
  v: unknown,
  where: string,
  binding: PackBinding,
): RhiBindResource | undefined {
  if (v instanceof TextureImpl)
    return oneMip(where, binding.resource.storageFormat === undefined ? undefined : v, {
      view: v.rhiView(),
    });
  if (v instanceof SamplerImpl) return { sampler: v.handle };
  refuseTextureView(v, where);
  return undefined;
}
