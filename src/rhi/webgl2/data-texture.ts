import { pixelState } from '../../core/gl-default-state.js';
import { dataTextureSize } from '../../core/gl-texture-size.js';
import type { GlBuffer } from './handles.js';
import type { GL } from './types.js';

export const STORAGE_BUFFER = 'A storage buffer';

export function dataTexture(gl: GL, elem: 'f32' | 'i32' | 'u32', bytes: Uint8Array): WebGLTexture {
  const { w, h } = dataTextureSize(gl, Math.ceil(bytes.byteLength / 4), STORAGE_BUFFER);
  const data = new Uint8Array(w * h * 4);
  data.set(bytes);
  const [internal, fmt, type, view] =
    elem === 'u32'
      ? [gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT, new Uint32Array(data.buffer)]
      : elem === 'i32'
        ? [gl.R32I, gl.RED_INTEGER, gl.INT, new Int32Array(data.buffer)]
        : [gl.R32F, gl.RED, gl.FLOAT, new Float32Array(data.buffer)];
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
  pixelState(gl);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, fmt, type, view);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return t;
}

export function dropDataTextures(gl: GL, b: GlBuffer): void {
  for (const t of b.textures.values()) gl.deleteTexture(t);
  b.textures.clear();
}

export function boundDataTexture(gl: GL, b: GlBuffer, size: number | undefined): WebGLTexture {
  const length = Math.min(size ?? b.size, b.size);
  if (b.staleTexture) {
    dropDataTextures(gl, b);
    b.staleTexture = false;
  }
  let texture = b.textures.get(length);
  if (texture === undefined) {
    texture = dataTexture(gl, b.elem, b.bytes!.subarray(0, length));
    b.textures.set(length, texture);
  }
  return texture;
}
