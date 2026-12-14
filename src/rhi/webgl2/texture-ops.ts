import { pixelState } from '../../core/gl-default-state.js';
import type {
  RhiBuffer,
  RhiSampler,
  RhiSamplerDesc,
  RhiTexture,
  RhiTextureDesc,
  RhiTextureView,
} from '../rhi.js';
import type { GL } from './types.js';
import { formatOf } from './format.js';
import type { GlState } from './state.js';
import { compareOf } from './draw-state.js';
import { readTexels } from './texel-readback.js';
import { swappedRedBlue, texelView } from './texel-view.js';
import { GlTexture, GlView, GlSampler } from './handles.js';

type Handles = WeakMap<object, RhiBuffer | RhiTexture | RhiSampler>;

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
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, fmt.internal, w, h);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const handle = new GlTexture(t, w, h, desc.format, fmt);
  handles.set(t, handle);
  return handle;
}

export function writeGlTexture(
  gl: GL,
  texture: RhiTexture,
  data: ArrayBufferView,
  bytesPerRow: number,
  width: number,
  height: number,
): void {
  const t = texture as GlTexture;
  const fmt = t.fmt;
  if (fmt === undefined || t.native === undefined)
    throw new TypeError('writeTexture on WebGL2 writes a texture the device made.');
  const raw = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const bytes = fmt.bgra === true ? swappedRedBlue(raw) : raw;
  const texel = (bytesPerRow / width) | 0;
  gl.bindTexture(gl.TEXTURE_2D, t.native);
  pixelState(gl, 1);
  if (texel * width !== bytesPerRow) gl.pixelStorei(gl.UNPACK_ROW_LENGTH, bytesPerRow / texel);
  gl.texSubImage2D(
    gl.TEXTURE_2D,
    0,
    0,
    0,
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
): Promise<Uint8Array> {
  try {
    const t = texture as GlTexture;
    if (t.fmt === undefined || t.native === undefined)
      throw new TypeError('readTexture on WebGL2 reads a texture the device made.');
    return readTexels(state(), t.native, t.format, t.fmt, t.width, t.height, bytesPerTexel);
  } catch (err) {
    return Promise.reject(err as Error);
  }
}

export function destroyGlTexture(gl: GL, texture: RhiTexture): void {
  const t = texture as GlTexture;
  if (t.native !== undefined && t.fmt !== undefined) gl.deleteTexture(t.native);
}

export function glViewOf(views: WeakMap<GlTexture, GlView>, texture: RhiTexture): RhiTextureView {
  const t = texture as GlTexture;
  let v = views.get(t);
  if (v === undefined) views.set(t, (v = new GlView(t)));
  return v;
}

export function createGlSampler(gl: GL, handles: Handles, desc: RhiSamplerDesc): RhiSampler {
  const s = gl.createSampler()!;
  const filter = (f: string): number => (f === 'nearest' ? gl.NEAREST : gl.LINEAR);
  const wrap = (a: string): number =>
    a === 'repeat' ? gl.REPEAT : a === 'mirror-repeat' ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
  gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, filter(desc.minFilter));
  gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, filter(desc.magFilter));
  gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, wrap(desc.addressModeU));
  gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, wrap(desc.addressModeV));
  gl.samplerParameteri(s, gl.TEXTURE_WRAP_R, wrap(desc.addressModeW));
  if (desc.compare !== undefined) {
    gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.samplerParameteri(s, gl.TEXTURE_COMPARE_FUNC, compareOf(gl, desc.compare));
  }
  const handle = new GlSampler(s);
  handles.set(s, handle);
  return handle;
}
