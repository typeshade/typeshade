import { describe } from '../../core/host-entry.js';
import type { RhiDevice, RhiSampler, RhiTexture, RhiTextureView } from '../../rhi/rhi.js';
import { TextureViewImpl, foreignView } from '../texture-view.js';
import { GlTextureImpl } from './texture.js';
import { GlSamplerImpl } from './sampler.js';

export function textureOf(rhi: RhiDevice, v: unknown, where: string): RhiTexture {
  if (v instanceof GlTextureImpl) return v.handle;
  if (v instanceof TextureViewImpl) {
    foreignView(v, (t) => t instanceof GlTextureImpl && t.rhi === rhi, where);
    return (v.texture as GlTextureImpl).handle;
  }
  const host = typeof v === 'object' && v !== null ? rhi.fromNative('texture', v) : undefined;
  if (host !== undefined) return host;
  throw new TypeError(
    `${where} takes a Texture of the runtime or a WebGLTexture; got ${describe(v)}.`,
  );
}

export const HOST_ONLY_TARGET: Readonly<Record<string, string>> = {
  '2d-array': 'TEXTURE_2D_ARRAY',
  cube: 'TEXTURE_CUBE_MAP',
};

export function checkTextureDimension(
  v: unknown,
  resolved: RhiTexture,
  wanted: string,
  where: string,
): void {
  const texture = v instanceof TextureViewImpl ? v.texture : v;
  const own = resolved.format === '' ? undefined : resolved.dimension;
  const made = texture instanceof GlTextureImpl ? texture.viewDimension : own;
  if (made === undefined) return;
  const target = made === '3d' ? HOST_ONLY_TARGET[wanted] : undefined;
  if (target !== undefined)
    throw new TypeError(
      `${where} takes a WebGLTexture made for ${target}: a Texture of the WebGL2 runtime is 2D or 3D.`,
    );
  if (made !== wanted && (made === '3d' || wanted === '3d'))
    throw new TypeError(`${where} takes a ${wanted} texture; this one is ${made}.`);
}

export function viewOf(rhi: RhiDevice, v: unknown, where: string): RhiTextureView {
  const texture = textureOf(rhi, v, where);
  return v instanceof TextureViewImpl
    ? rhi.createView(texture, { baseMipLevel: v.baseMipLevel, mipLevelCount: v.mipLevelCount })
    : rhi.createView(texture);
}

export function samplerOf(rhi: RhiDevice, v: unknown, where: string): RhiSampler {
  if (v instanceof GlSamplerImpl) return v.handle;
  const host = typeof v === 'object' && v !== null ? rhi.fromNative('sampler', v) : undefined;
  if (host !== undefined) return host;
  throw new TypeError(
    `${where} takes a Sampler of the runtime or a WebGLSampler; got ${describe(v)}.`,
  );
}
