import { pixelState } from '../../core/gl-default-state.js';
import { checkTextureSize, checkVolumeSize } from '../../core/gl-texture-size.js';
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
import { texelBytes } from './texel-bytes.js';
import {
  checkBlockWrite,
  checkCompressedDesc,
  refuseCompressedRead,
} from '../compressed/blocks.js';
import { compressedFormatOf } from '../compressed/formats.js';
import { glCompressedOf } from '../compressed/gl-internal-formats.js';
import { checkLayer, checkMipLevel, checkRegion, checkRows, levelSize } from '../texture-region.js';

type Handles = WeakMap<object, RhiBuffer | RhiTexture | RhiSampler>;

export type GlViews = WeakMap<GlTexture, Map<string, GlView>>;

export { levelSize };

function checkCompressedCreate(desc: RhiTextureDesc, extensions: ReadonlySet<string>): void {
  const block = compressedFormatOf(desc.format);
  const gl = glCompressedOf(desc.format);
  if (block === undefined || gl === undefined) return;
  if (!extensions.has(gl.extension))
    throw new TypeError(
      `createTexture: ${desc.format} is not supported yet on this WebGL2 context (Rule 11.11). It needs the ${gl.extension} extension.`,
    );
  checkCompressedDesc(block, desc);
}

export function createGlTexture(
  gl: GL,
  handles: Handles,
  desc: RhiTextureDesc,
  extensions: ReadonlySet<string>,
): RhiTexture {
  checkCompressedCreate(desc, extensions);
  const volume = desc.dimension === '3d';
  if (!volume && desc.size[2] !== 1)
    throw new TypeError('A layered texture is not supported yet on the WebGL2 tier.');
  if ((desc.sampleCount ?? 1) !== 1)
    throw new TypeError(
      'A multisampled texture is not supported yet on the WebGL2 tier (Rule 10.5, Rule 11.11).',
    );
  const fmt = formatOf(gl, desc.format);
  if (fmt === undefined) throw new TypeError(`${desc.format} is not supported yet on WebGL2.`);
  const [w, h, d] = desc.size;
  if (!(w >= 1) || !(h >= 1) || !(d >= 1))
    throw new TypeError(
      `A ${String(w)}x${String(h)}${volume ? `x${String(d)}` : ''} texture has no texels: each side is a whole number of 1 or more.`,
    );
  if (volume && fmt.kind === 'depth')
    throw new TypeError(
      `texture(): a ${desc.format} texture is 2D: no 3D texture holds a depth format. Give a colour format, or make the texture 2d.`,
    );
  if (volume) checkVolumeSize(gl, w, h, d, `A ${desc.format} texture`);
  else checkTextureSize(gl, w, h, `A ${desc.format} texture`);
  const levels = desc.mipLevelCount ?? 1;
  const most = Math.floor(Math.log2(Math.max(w, h))) + 1;
  if (!Number.isInteger(levels) || levels < 1 || levels > most)
    throw new TypeError(
      `A ${String(w)}x${String(h)} texture has 1 to ${String(most)} mip levels, not ${String(levels)}.`,
    );
  if (volume && levels > 1)
    throw new TypeError(
      'A 3D or layered texture with more than one mip level is not supported yet.',
    );
  const t = gl.createTexture()!;
  if (volume) {
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.texStorage3D(gl.TEXTURE_3D, levels, fmt.internal, w, h, d);
    gl.bindTexture(gl.TEXTURE_3D, null);
  } else {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, fmt.internal, w, h);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  const handle = new GlTexture(t, w, h, desc.format, fmt, false, levels, volume ? d : undefined);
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
  if (t.slices !== undefined)
    throw new TypeError('writeTexture: a 3D texture is not supported yet on the WebGL2 tier.');
  checkMipLevel(t.mipLevelCount, level, 'writeTexture');
  checkLayer(t.layers, layer, 'writeTexture');
  checkRegion(t, level, origin, width, height, 'writeTexture');
  const raw = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (fmt.block !== undefined) {
    checkBlockWrite(fmt.block, t, region, data.byteLength);
    gl.bindTexture(gl.TEXTURE_2D, t.native);
    pixelState(gl, 1);
    gl.compressedTexSubImage2D(
      gl.TEXTURE_2D,
      level,
      origin[0],
      origin[1],
      width,
      height,
      fmt.internal,
      raw,
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
    return;
  }
  const texel = texelBytes(t.format, fmt);
  checkRows(texel, bytesPerRow, width, height, data.byteLength, 'writeTexture');
  if (bytesPerRow % texel !== 0)
    throw new TypeError(
      `writeTexture: bytesPerRow ${String(bytesPerRow)} is not a multiple of the ${String(texel)}-byte texel.`,
    );
  const bytes = fmt.bgra === true ? swappedRedBlue(raw) : raw;
  const padded = bytesPerRow !== width * texel;
  gl.bindTexture(gl.TEXTURE_2D, t.native);
  pixelState(gl, 1);
  if (padded) gl.pixelStorei(gl.UNPACK_ROW_LENGTH, bytesPerRow / texel);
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
  if (padded) gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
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
    refuseCompressedRead(t.format);
    checkMipLevel(t.mipLevelCount, level, 'readTexture');
    checkLayer(t.layers, layer, 'readTexture');
    return readTexels(
      state(),
      {
        tex: t.native,
        level,
        levels: t.mipLevelCount,
        ...(t.slices === undefined ? {} : { slice: layer }),
      },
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
