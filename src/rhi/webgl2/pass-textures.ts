import type { GL } from './types.js';
import type { GlView } from './handles.js';
import { refuseCompressedTarget } from '../compressed/blocks.js';

export function bindTexture(gl: GL, unit: number, tex: WebGLTexture, sampler: WebGLSampler): void {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.bindSampler(unit, sampler);
}

export function bindView(gl: GL, unit: number, view: GlView, sampler: WebGLSampler): void {
  bindTexture(gl, unit, view.texture.native!, sampler);
  const t = view.texture;
  if (t.fmt === undefined || t.mipLevelCount < 2) return;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, view.baseMipLevel);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, view.baseMipLevel + view.mipLevelCount - 1);
}

export function attachedLevel(view: GlView, role: string): number {
  refuseCompressedTarget(view.texture.format);
  if (view.texture.mipLevelCount > 1 && view.mipLevelCount !== 1)
    throw new TypeError(
      `A ${role} attachment of ${String(view.mipLevelCount)} mip levels is not supported yet on the WebGL2 tier: it renders into one level. Make the view with view({ baseMipLevel, mipLevelCount: 1 }).`,
    );
  return view.baseMipLevel;
}
