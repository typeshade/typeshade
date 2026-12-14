import type { RhiBindResource } from '../rhi/rhi.js';
import { SamplerImpl, TextureImpl } from './resources.js';
import { refuseTextureView } from './texture-view.js';

export function boundResource(v: unknown, where: string): RhiBindResource | undefined {
  if (v instanceof TextureImpl) return { view: v.rhiView() };
  if (v instanceof SamplerImpl) return { sampler: v.handle };
  refuseTextureView(v, where);
  return undefined;
}
