import type { RhiDevice } from '../../src/rhi/rhi.js';
import { webgl2Device } from '../../src/rhi/webgl2.js';
import { webgpuDevice } from '../../src/rhi/webgpu.js';

type Rgba = readonly [number, number, number, number];

interface Case {
  readonly name: string;
  readonly format: string;
  readonly extension: string;
  readonly feature: string;
  readonly blocks: readonly Uint8Array[];
  readonly expect: readonly { readonly at: readonly [number, number]; readonly rgba: Rgba }[];
}

export interface Outcome {
  readonly name: string;
  readonly status: 'pass' | 'skip' | 'fail';
  readonly detail: string;
}

const RED: Rgba = [255, 0, 0, 255];
const GREEN: Rgba = [0, 255, 0, 255];
const BLUE: Rgba = [0, 0, 255, 255];
const WHITE: Rgba = [255, 255, 255, 255];

const bc1 = (c0: number, c1: number, rows: readonly number[]): Uint8Array =>
  new Uint8Array([c0 & 255, c0 >> 8, c1 & 255, c1 >> 8, ...rows]);

const solid = (c: number): Uint8Array => bc1(c, c, [0, 0, 0, 0]);

const astcVoid = (r: number, g: number, b: number): Uint8Array => {
  const out = new Uint8Array(16);
  out.set([0xfc, 0xfd, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
  new DataView(out.buffer).setUint16(8, r * 257, true);
  new DataView(out.buffer).setUint16(10, g * 257, true);
  new DataView(out.buffer).setUint16(12, b * 257, true);
  new DataView(out.buffer).setUint16(14, 65535, true);
  return out;
};

const CASES: readonly Case[] = [
  {
    name: 'bc1-rgba-unorm 8 x 8: block order and the rows inside a block',
    format: 'bc1-rgba-unorm',
    extension: 'WEBGL_compressed_texture_s3tc',
    feature: 'texture-compression-bc',
    blocks: [
      bc1(0xf800, 0x001f, [0x00, 0x55, 0x00, 0x55]),
      solid(0x07e0),
      solid(0x001f),
      solid(0xffff),
    ],
    expect: [
      { at: [1, 0], rgba: RED },
      { at: [1, 1], rgba: BLUE },
      { at: [1, 2], rgba: RED },
      { at: [1, 3], rgba: BLUE },
      { at: [5, 0], rgba: GREEN },
      { at: [5, 3], rgba: GREEN },
      { at: [1, 4], rgba: BLUE },
      { at: [5, 7], rgba: WHITE },
    ],
  },
  {
    name: 'astc-4x4-unorm 8 x 8: block order',
    format: 'astc-4x4-unorm',
    extension: 'WEBGL_compressed_texture_astc',
    feature: 'texture-compression-astc',
    blocks: [
      astcVoid(255, 0, 0),
      astcVoid(0, 255, 0),
      astcVoid(0, 0, 255),
      astcVoid(255, 255, 255),
    ],
    expect: [
      { at: [1, 0], rgba: RED },
      { at: [1, 3], rgba: RED },
      { at: [5, 0], rgba: GREEN },
      { at: [1, 4], rgba: BLUE },
      { at: [5, 7], rgba: WHITE },
    ],
  },
];

const VS = `#version 300 es
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D t;
out vec4 o;
void main() { o = texelFetch(t, ivec2(gl_FragCoord.xy), 0); }`;

function program(gl: WebGL2RenderingContext): WebGLProgram {
  const make = (type: number, source: string): WebGLShader => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, make(gl.VERTEX_SHADER, VS));
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link');
  return p;
}

const GRID: readonly (readonly [number, number])[] = [
  [0, 0],
  [4, 0],
  [0, 4],
  [4, 4],
];

type Mode = 'block by block' | 'one write of 2 blocks per row';

function write(
  device: RhiDevice,
  texture: ReturnType<RhiDevice['createTexture']>,
  c: Case,
  mode: Mode,
): void {
  if (mode === 'block by block') {
    c.blocks.forEach((block, k) =>
      device.writeTexture(texture, block, {
        bytesPerRow: block.byteLength,
        width: 4,
        height: 4,
        origin: GRID[k]!,
      }),
    );
    return;
  }
  const bytes = c.blocks[0]!.byteLength;
  const all = new Uint8Array(bytes * 4);
  c.blocks.forEach((block, k) => all.set(block, k * bytes));
  device.writeTexture(texture, all, { bytesPerRow: bytes * 2, width: 8, height: 8 });
}

function verdict(name: string, pixels: Uint8Array, errors: string, c: Case): Outcome {
  const wrong = c.expect.flatMap(({ at: [x, y], rgba }) => {
    const got = Array.from(pixels.subarray((y * 8 + x) * 4, (y * 8 + x) * 4 + 4));
    const off = got.some((v, i) => Math.abs(v - rgba[i]!) > 8);
    return off ? [`(${x}, ${y}) is ${got.join(',')}, expected ${rgba.join(',')}`] : [];
  });
  if (errors !== '' || wrong.length > 0)
    return { name, status: 'fail', detail: [errors, ...wrong].filter((e) => e !== '').join('; ') };
  return { name, status: 'pass', detail: `${c.expect.length} texels read back as written` };
}

function runGl(gl: WebGL2RenderingContext, device: RhiDevice, c: Case, mode: Mode): Outcome {
  const name = `WebGL2 ${c.name}, ${mode}`;
  if (!device.caps.hasFeature(c.extension))
    return { name, status: 'skip', detail: `this context lacks ${c.extension}` };
  const texture = device.createTexture({
    size: [8, 8, 1],
    format: c.format,
    usage: ['sampled', 'copy-dst'],
  });
  write(device, texture, c, mode);
  const target = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, target);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 8, 8);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, device.toNative(texture) as WebGLTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const p = program(gl);
  gl.useProgram(p);
  gl.uniform1i(gl.getUniformLocation(p, 't'), 0);
  gl.viewport(0, 0, 8, 8);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const pixels = new Uint8Array(8 * 8 * 4);
  gl.readPixels(0, 0, 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  const error = gl.getError();
  return verdict(name, pixels, error === gl.NO_ERROR ? '' : `getError ${error}`, c);
}

const WGSL = `
@group(0) @binding(0) var t: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return textureLoad(t, vec2i(p.xy), 0);
}`;

async function runGpu(gpu: GPUDevice, device: RhiDevice, c: Case, mode: Mode): Promise<Outcome> {
  const name = `WebGPU ${c.name}, ${mode}`;
  if (!gpu.features.has(c.feature))
    return { name, status: 'skip', detail: `this adapter lacks ${c.feature}` };
  const texture = device.createTexture({
    size: [8, 8, 1],
    format: c.format,
    usage: ['sampled', 'copy-dst'],
  });
  write(device, texture, c, mode);
  const target = gpu.createTexture({
    size: [8, 8],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  const module = gpu.createShaderModule({ code: WGSL });
  const pipeline = gpu.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
  });
  const group = gpu.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: (device.toNative(texture) as GPUTexture).createView() }],
  });
  const readback = gpu.createBuffer({
    size: 256 * 8,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const encoder = gpu.createCommandEncoder();
  const pass = encoder.beginRenderPass({
    colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store' }],
  });
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, group);
  pass.draw(3);
  pass.end();
  encoder.copyTextureToBuffer({ texture: target }, { buffer: readback, bytesPerRow: 256 }, [8, 8]);
  gpu.queue.submit([encoder.finish()]);
  await readback.mapAsync(GPUMapMode.READ);
  const mapped = new Uint8Array(readback.getMappedRange());
  const pixels = new Uint8Array(8 * 8 * 4);
  for (let y = 0; y < 8; y++) pixels.set(mapped.subarray(y * 256, y * 256 + 32), y * 32);
  readback.unmap();
  return verdict(name, pixels, '', c);
}

export async function runAll(): Promise<readonly Outcome[]> {
  const modes: readonly Mode[] = ['block by block', 'one write of 2 blocks per row'];
  const out: Outcome[] = [];
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  if (gl === null) out.push({ name: 'WebGL2', status: 'skip', detail: 'no WebGL2 context' });
  else {
    const device = webgl2Device(gl);
    for (const c of CASES) for (const m of modes) out.push(runGl(gl, device, c, m));
  }
  const adapter = await navigator.gpu?.requestAdapter();
  if (adapter === null || adapter === undefined)
    out.push({ name: 'WebGPU', status: 'skip', detail: 'no WebGPU adapter in this browser' });
  else {
    const wanted = [...adapter.features].filter((f) => f.startsWith('texture-compression-'));
    const gpu = await adapter.requestDevice({ requiredFeatures: wanted as GPUFeatureName[] });
    const device = webgpuDevice(gpu);
    for (const c of CASES) for (const m of modes) out.push(await runGpu(gpu, device, c, m));
  }
  return out;
}

(globalThis as unknown as { runAll: typeof runAll }).runAll = runAll;
