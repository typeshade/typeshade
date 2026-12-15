import type { GL } from './types.js';
import type { GlView } from './handles.js';

export interface PartialRange {
  readonly unit: number;
  readonly view: GlView;
}

export function bindTexture(gl: GL, unit: number, tex: WebGLTexture, sampler: WebGLSampler): void {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.bindSampler(unit, sampler);
}

export function bindView(
  gl: GL,
  unit: number,
  view: GlView,
  sampler: WebGLSampler,
): PartialRange[] {
  bindTexture(gl, unit, view.texture.native!, sampler);
  const t = view.texture;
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
