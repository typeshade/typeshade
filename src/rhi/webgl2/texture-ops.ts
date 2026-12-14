import { pixelState } from '../../core/gl-default-state.js';
import type {
  RhiBuffer,
  RhiSampler,
  RhiTexture,
  RhiTextureDesc,
  RhiTextureTarget,
  RhiTextureWrite,
  RhiTextureView,
  RhiTextureViewDesc,
} from '../rhi.js';
import type { GL } from './types.js';
import { formatOf } from './format.js';
import type { GlState } from './state.js';
import { readTexels } from './texel-readback.js';
import { swappedRedBlue, texelView } from './texel-view.js';
import { GlTexture, GlView } from './handles.js';

type Handles = WeakMap<object, RhiBuffer | RhiTexture | RhiSampler>;

export type GlViews = WeakMap<GlTexture, Map<string, GlView>>;

export const levelSize = (size: number, level: number): number => Math.max(1, size >> level);

function checkedLevel(t: GlTexture, level: number, who: string): void {
  if (!Number.isInteger(level) || level < 0 || level >= t.mipLevelCount)
    throw new TypeError(
      `${who}: mip level ${String(level)} is not one of the ${String(t.mipLevelCount)} levels of this texture.`,
    );
}

function checkedLayer(t: GlTexture, layer: number, who: string): void {
  if (!Number.isInteger(layer) || layer < 0 || layer >= t.layers)
    throw new TypeError(
      `${who}: layer ${String(layer)} is not one of the ${String(t.layers)} layers of this texture.`,
    );
}

function checkedRegion(
  t: GlTexture,
  level: number,
  [x, y]: readonly [number, number],
  w: number,
  h: number,
  who: string,
): void {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0)
    throw new TypeError(
      `${who}: the origin ${String(x)}, ${String(y)} is not a pair of whole numbers of 0 or more.`,
    );
  if (!(w >= 1) || !(h >= 1))
    throw new TypeError(
      `${who}: a ${String(w)}x${String(h)} region has no texels: each side is 1 or more.`,
    );
  const lw = levelSize(t.width, level);
  const lh = levelSize(t.height, level);
  if (x + w > lw || y + h > lh)
    throw new TypeError(
      `${who}: the region ${String(x)}, ${String(y)}, ${String(w)}x${String(h)} is outside level ${String(level)}, which is ${String(lw)}x${String(lh)}.`,
    );
}

export function createGlTexture(gl: GL, handles: Handles, desc: RhiTextureDesc): RhiTexture {
  if ((desc.dimension ?? '2d') !== '2d' || desc.size[2] !== 1)
    throw new TypeError('A 3D or layered texture is not supported yet on the WebGL2 tier.');
  if ((desc.sampleCount ?? 1) !== 1)
    throw new TypeError(
      'A multisampled texture is not supported yet on the WebGL2 tier (Rule 10.5, Rule 11.11).',
    );
  const fmt = formatOf(gl, desc.format);
  if (fmt === undefined) throw new TypeError(`${desc.format} is not supported yet on WebGL2.`);
  const [w, h] = desc.size;
  if (!(w >= 1) || !(h >= 1))
    throw new TypeError(
      `A ${String(w)}x${String(h)} texture has no texels: each side is 1 or more.`,
    );
  const levels = desc.mipLevelCount ?? 1;
  const most = Math.floor(Math.log2(Math.max(w, h))) + 1;
  if (!Number.isInteger(levels) || levels < 1 || levels > most)
    throw new TypeError(
      `A ${String(w)}x${String(h)} texture has 1 to ${String(most)} mip levels, not ${String(levels)}.`,
    );
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, levels, fmt.internal, w, h);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const handle = new GlTexture(t, w, h, desc.format, fmt, false, levels);
  handles.set(t, handle);
  return handle;
}

export function writeGlTexture(
  gl: GL,
  texture: RhiTexture,
  data: ArrayBufferView,
  region: RhiTextureWrite,
): void {
  const { bytesPerRow, width, height, mipLevel: level = 0, layer = 0, origin = [0, 0] } = region;
  const t = texture as GlTexture;
  const fmt = t.fmt;
  if (fmt === undefined || t.native === undefined)
    throw new TypeError('writeTexture on WebGL2 writes a texture the device made.');
  checkedLevel(t, level, 'writeTexture');
  checkedLayer(t, layer, 'writeTexture');
  checkedRegion(t, level, origin, width, height, 'writeTexture');
  const raw = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const bytes = fmt.bgra === true ? swappedRedBlue(raw) : raw;
  const texel = (bytesPerRow / width) | 0;
  gl.bindTexture(gl.TEXTURE_2D, t.native);
  pixelState(gl, 1);
  if (texel * width !== bytesPerRow) gl.pixelStorei(gl.UNPACK_ROW_LENGTH, bytesPerRow / texel);
  gl.texSubImage2D(
    gl.TEXTURE_2D,
    level,
    origin[0],
    origin[1],
    width,
    height,
    fmt.format,
    fmt.type,
    texelView(gl, fmt.type, bytes),
  );
  if (texel * width !== bytesPerRow) gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
  gl.bindTexture(gl.TEXTURE_2D, null);
}

export function readGlTexture(
  state: () => GlState,
  texture: RhiTexture,
  bytesPerTexel: number,
  target: RhiTextureTarget = {},
): Promise<Uint8Array> {
  try {
    const { mipLevel: level = 0, layer = 0 } = target;
    const t = texture as GlTexture;
    if (t.fmt === undefined || t.native === undefined)
      throw new TypeError('readTexture on WebGL2 reads a texture the device made.');
    checkedLevel(t, level, 'readTexture');
    checkedLayer(t, layer, 'readTexture');
    return readTexels(
      state(),
      { tex: t.native, level, levels: t.mipLevelCount },
      t.format,
      t.fmt,
      levelSize(t.width, level),
      levelSize(t.height, level),
      bytesPerTexel,
    );
  } catch (err) {
    return Promise.reject(err as Error);
  }
}

export function destroyGlTexture(gl: GL, texture: RhiTexture): void {
  const t = texture as GlTexture;
  if (t.native !== undefined && t.fmt !== undefined) gl.deleteTexture(t.native);
}

export function glViewOf(
  views: GlViews,
  texture: RhiTexture,
  desc: RhiTextureViewDesc = {},
): RhiTextureView {
  const t = texture as GlTexture;
  const base = desc.baseMipLevel ?? 0;
  const count = desc.mipLevelCount ?? t.mipLevelCount - base;
  if (
    !Number.isInteger(base) ||
    !Number.isInteger(count) ||
    base < 0 ||
    count < 1 ||
    base + count > t.mipLevelCount
  )
    throw new TypeError(
      `A view of ${String(count)} mip levels from level ${String(base)} is outside the ${String(t.mipLevelCount)} levels of this texture.`,
    );
  let ranges = views.get(t);
  if (ranges === undefined) views.set(t, (ranges = new Map()));
  const key = `${String(base)} ${String(count)}`;
  let v = ranges.get(key);
  if (v === undefined) ranges.set(key, (v = new GlView(t, base, count)));
  return v;
}
