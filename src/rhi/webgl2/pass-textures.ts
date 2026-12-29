import type { GL } from './types.js';
import type { GlView } from './handles.js';
import { refuseCompressedTarget } from '../compressed/blocks.js';

export function bindTexture(
  gl: GL,
  unit: number,
  tex: WebGLTexture,
  sampler: WebGLSampler,
  volume = false,
): void {
  gl.activeTexture(gl.TEXTURE0 + unit);
  const target = volume ? gl.TEXTURE_3D : gl.TEXTURE_2D;
  gl.bindTexture(target, null);
  gl.bindTexture(target, tex);
  gl.bindSampler(unit, sampler);
}

export interface PartialRange {
  readonly unit: number;
  readonly view: GlView;
}

export function bindView(
  gl: GL,
  unit: number,
  view: GlView,
  sampler: WebGLSampler,
  volume?: boolean,
): PartialRange[] {
  const t = view.texture;
  bindTexture(gl, unit, t.native!, sampler, volume);
  if (t.fmt === undefined || t.mipLevelCount < 2) return [];
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, view.baseMipLevel);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, view.baseMipLevel + view.mipLevelCount - 1);
  return view.baseMipLevel === 0 && view.mipLevelCount === t.mipLevelCount ? [] : [{ unit, view }];
}

export function restoreRanges(gl: GL, bound: readonly PartialRange[]): void {
  for (const { unit, view } of bound) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, view.texture.native!);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, view.texture.mipLevelCount - 1);
  }
}

export function attachedLevel(view: GlView, role: string): number {
  refuseCompressedTarget(view.texture.format);
  if (view.texture.mipLevelCount > 1 && view.mipLevelCount !== 1)
    throw new TypeError(
      `A ${role} attachment of ${String(view.mipLevelCount)} mip levels is not supported yet on the WebGL2 tier: it renders into one level. Make the view with view({ baseMipLevel, mipLevelCount: 1 }).`,
    );
  return view.baseMipLevel;
}
