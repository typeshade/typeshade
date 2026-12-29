import { compile, gpuDone } from '../../core/gl-compute.js';
import type { GlFormat } from './format.js';
import { pixelState } from '../../core/gl-default-state.js';
import type { GlState } from './state.js';
import { texelBytes as bytesOfTexel } from './texel-bytes.js';
import { BLIT_VS } from './blit-vertex.js';

const DEPTH_FS = `#version 300 es
precision highp float;
uniform highp sampler2D d;
layout(location = 0) out vec4 o;
void main() {
  o = vec4(texelFetch(d, ivec2(gl_FragCoord.xy), 0).r, 0.0, 0.0, 1.0);
}
`;

export interface ReadSource {
  readonly tex: WebGLTexture;
  readonly level: number;
  readonly levels: number;
  readonly slice?: number;
}

function depthToColour(s: GlState, src: ReadSource, w: number, h: number): WebGLTexture {
  const gl = s.gl;
  const tex = src.tex;
  const out = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, out);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, w, h);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const program = compile(gl, BLIT_VS, DEPTH_FS, 'the depth read-back');
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, s.blitFbo);
  gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
  gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, null, 0);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
  gl.viewport(0, 0, w, h);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.SCISSOR_TEST);
  pixelState(gl);
  gl.colorMask(true, true, true, true);
  gl.useProgram(program);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.bindSampler(0, s.nearest);
  gl.uniform1i(gl.getUniformLocation(program, 'd'), 0);
  gl.bindVertexArray(null);
  if (src.levels > 1) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, src.level);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, src.level);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (src.levels > 1) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, src.levels - 1);
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  return out;
}

export async function readTexels(
  s: GlState,
  from: ReadSource,
  format: string,
  fmt: GlFormat,
  w: number,
  h: number,
  bytes: number,
): Promise<Uint8Array> {
  const expected = bytesOfTexel(format, fmt);
  if (bytes !== expected)
    throw new TypeError(`readTexture: a "${format}" texel is ${expected} bytes, not ${bytes}.`);
  const gl = s.gl;
  let source = from.tex;
  let level = from.level;
  let scratch: WebGLTexture | undefined;
  if (fmt.kind === 'depth') {
    // Why: WebGL2 reads no depth back, so a pass copies it into an r32float texture first.
    scratch = depthToColour(s, from, w, h);
    source = scratch;
    level = 0;
  }
  const cls: 'bytes' | 'float' | 'uint' | 'sint' | 'packed' =
    fmt.kind === 'depth'
      ? 'float'
      : fmt.kind === 'uint'
        ? 'uint'
        : fmt.kind === 'sint'
          ? 'sint'
          : format === 'rgb10a2unorm'
            ? 'packed'
            : fmt.type === gl.UNSIGNED_BYTE
              ? 'bytes'
              : 'float';
  const texels = w * h;
  const lanes = cls === 'packed' ? 1 : 4;
  const size = texels * lanes * (cls === 'bytes' ? 1 : 4);
  pixelState(gl);
  const buffer = gl.createBuffer()!;
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.blitFbo);
  if (from.slice === undefined)
    gl.framebufferTexture2D(
      gl.READ_FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      source,
      level,
    );
  else
    gl.framebufferTextureLayer(
      gl.READ_FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      source,
      level,
      from.slice,
    );
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
  const [f, t] =
    cls === 'bytes'
      ? [gl.RGBA, gl.UNSIGNED_BYTE]
      : cls === 'float'
        ? [gl.RGBA, gl.FLOAT]
        : cls === 'uint'
          ? [gl.RGBA_INTEGER, gl.UNSIGNED_INT]
          : cls === 'sint'
            ? [gl.RGBA_INTEGER, gl.INT]
            : [gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV];
  gl.readPixels(0, 0, w, h, f, t, 0);
  gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  if (scratch !== undefined) gl.deleteTexture(scratch);
  await gpuDone(gl);
  pixelState(gl);
  const raw = new ArrayBuffer(size);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, new Uint8Array(raw));
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.deleteBuffer(buffer);
  return texelBytes(raw, cls, format, fmt, texels, bytes);
}

function texelBytes(
  raw: ArrayBuffer,
  cls: 'bytes' | 'float' | 'uint' | 'sint' | 'packed',
  format: string,
  fmt: GlFormat,
  texels: number,
  bytes: number,
): Uint8Array {
  const out = new Uint8Array(texels * bytes);
  if (cls === 'packed') {
    out.set(new Uint8Array(raw));
    return out;
  }
  const c = fmt.channels;
  const order = fmt.bgra === true ? [2, 1, 0, 3] : [0, 1, 2, 3];
  if (cls === 'bytes') {
    const src = new Uint8Array(raw);
    for (let i = 0; i < texels; i++)
      for (let k = 0; k < c; k++) out[i * c + k] = src[i * 4 + order[k]!]!;
    return out;
  }
  if (format === 'rgb10a2uint') {
    const src = new Uint32Array(raw);
    const words = new Uint32Array(out.buffer);
    for (let i = 0; i < texels; i++)
      words[i] =
        (src[i * 4]! |
          (src[i * 4 + 1]! << 10) |
          (src[i * 4 + 2]! << 20) |
          (src[i * 4 + 3]! << 30)) >>>
        0;
    return out;
  }
  if (format === 'rg11b10ufloat') {
    const src = new Float32Array(raw);
    const words = new Uint32Array(out.buffer);
    for (let i = 0; i < texels; i++)
      words[i] =
        (smallBits(src[i * 4]!, 6) |
          (smallBits(src[i * 4 + 1]!, 6) << 11) |
          (smallBits(src[i * 4 + 2]!, 5) << 22)) >>>
        0;
    return out;
  }
  const per = bytes / c;
  const view = new DataView(out.buffer);
  const src =
    cls === 'float'
      ? new Float32Array(raw)
      : cls === 'uint'
        ? new Uint32Array(raw)
        : new Int32Array(raw);
  for (let i = 0; i < texels; i++)
    for (let k = 0; k < c; k++) {
      const v = src[i * 4 + order[k]!]!;
      const at = (i * c + k) * per;
      if (cls === 'float') {
        if (per === 4) view.setFloat32(at, v, true);
        else view.setUint16(at, halfBits(v), true);
      } else if (per === 4) view.setUint32(at, v >>> 0, true);
      else if (per === 2) view.setUint16(at, v & 0xffff, true);
      else view.setUint8(at, v & 0xff);
    }
  return out;
}

function halfBits(v: number): number {
  const sign = Object.is(v, -0) || v < 0 ? 0x8000 : 0;
  return sign | smallBits(Math.abs(v), 10);
}

function smallBits(v: number, m: number): number {
  if (Number.isNaN(v)) return (31 << m) | 1;
  if (v === Infinity) return 31 << m;
  if (v <= 0) return 0;
  let e = Math.floor(Math.log2(v));
  if (e < -14) return Math.round(v / 2 ** (-14 - m));
  let f = Math.round((v / 2 ** e - 1) * 2 ** m);
  if (f === 2 ** m) {
    f = 0;
    e++;
  }
  return ((e + 15) << m) | f;
}
