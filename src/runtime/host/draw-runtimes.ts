import type { Sampling } from '../../core/host-entry.js';
import type { RhiDevice, RhiTexture } from '../../rhi/rhi.js';
import { GL_IMAGE, type GlImage } from '../../core/gl-image.js';
import { keptContext, refuseLostContext } from '../../core/gl-lost-context.js';
import { webgpuDevice } from '../../rhi/webgpu.js';
import { RuntimeImpl } from '../runtime.js';
import type { Sampler } from '../resources.js';
import type { GlRuntimeImpl } from '../gl.js';

export interface CompilationInfo {
  getCompilationInfo?(): Promise<{
    messages: readonly { type: string; lineNum: number; linePos: number; message: string }[];
  }>;
}

export type DrawRuntime =
  | { readonly tier: 'webgpu' | 'cpu'; readonly rt: RuntimeImpl }
  | { readonly tier: 'webgl2'; readonly rt: GlRuntimeImpl };

export const LINEAR_CLAMP: Sampling = { filter: 'linear', address: 'clamp' };

const samplers = new WeakMap<object, Map<string, Sampler>>();
export function samplerOn(rt: RuntimeImpl | GlRuntimeImpl, s: Sampling): Sampler {
  let byKey = samplers.get(rt);
  if (byKey === undefined) samplers.set(rt, (byKey = new Map()));
  const key = `${s.filter}:${s.address}`;
  let sampler = byKey.get(key);
  if (sampler === undefined) byKey.set(key, (sampler = rt.sampler(s)));
  return sampler;
}

interface GlImageWrite extends GlImage {
  texSubImage2D(
    t: number,
    level: number,
    x: number,
    y: number,
    format: number,
    type: number,
    source: object,
  ): void;
}

export function glImageTexture(
  rhi: RhiDevice,
  img: { readonly source: object; readonly width: number; readonly height: number },
): RhiTexture {
  const texture = rhi.createTexture({
    size: [img.width, img.height, 1],
    format: 'rgba8unorm',
    usage: ['sampled', 'copy-dst'],
  });
  const gl = rhi.native as unknown as GlImageWrite;
  gl.activeTexture(GL_IMAGE.TEXTURE0);
  gl.bindTexture(GL_IMAGE.TEXTURE_2D, rhi.toNative(texture));
  gl.pixelStorei(GL_IMAGE.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(GL_IMAGE.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texSubImage2D(GL_IMAGE.TEXTURE_2D, 0, 0, 0, GL_IMAGE.RGBA, GL_IMAGE.UNSIGNED_BYTE, img.source);
  gl.bindTexture(GL_IMAGE.TEXTURE_2D, null);
  return texture;
}

export function wordsOf(bytes: ArrayBuffer): Uint32Array {
  if (bytes.byteLength % 4 === 0) return new Uint32Array(bytes);
  const padded = new Uint8Array(Math.ceil(bytes.byteLength / 4) * 4);
  padded.set(new Uint8Array(bytes));
  return new Uint32Array(padded.buffer);
}

const runtimes = new WeakMap<object, RuntimeImpl>();

const cpuTier: { runtime?: RuntimeImpl } = {};

export function webgpuRuntimeOf(device: object): RuntimeImpl {
  let rt = runtimes.get(device);
  if (rt === undefined)
    runtimes.set(device, (rt = new RuntimeImpl(webgpuDevice(device as never), {}, false)));
  return rt;
}

const glRuntimes = new WeakMap<
  WebGL2RenderingContext,
  { readonly rt: Promise<GlRuntimeImpl>; readonly kept: () => boolean }
>();

export async function glRuntimeOf(gl: WebGL2RenderingContext, who: string): Promise<GlRuntimeImpl> {
  refuseLostContext(gl, who);
  let of = glRuntimes.get(gl);
  if (of === undefined || !of.kept()) {
    const rt = import('../gl.js').then(({ GlRuntimeImpl }) => new GlRuntimeImpl(gl));
    glRuntimes.set(gl, (of = { rt, kept: keptContext(gl) }));
  }
  return of.rt;
}

export async function cpuRuntimeOf(): Promise<RuntimeImpl> {
  const [{ cpuDevice }, { CpuMemoryTexture }] = await Promise.all([
    import('../../rhi/cpu.js'),
    import('../runtime/cpu-memory-texture.js'),
  ]);
  return (cpuTier.runtime ??= new RuntimeImpl(cpuDevice(), {}, true, {}, false, CpuMemoryTexture));
}
