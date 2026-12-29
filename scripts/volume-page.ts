import { runGlCompute } from '../src/core/gl-compute.js';
import { array, createDevice, type Device, type Texture } from '../src/runtime.js';
import {
  DRAWN,
  FILL_WORKGROUPS,
  SIZE,
  type VolumeInput,
  type VolumePair,
  type VolumeReport,
  type VolumeTier,
} from './volume-cases.js';

const [W, H, D] = SIZE;
const TEXELS = W * H * D;

function seeded(): Float32Array {
  return new Float32Array(TEXELS * 4).map((_, i) => {
    const texel = Math.floor(i / 4);
    const x = texel % W;
    const y = Math.floor(texel / W) % H;
    const z = Math.floor(texel / (W * H));
    return x + 8 * y + 64 * z + (i % 4);
  });
}

const half = (n: number): number => {
  if (n === 0) return 0;
  const e = Math.floor(Math.log2(n));
  return ((e + 15) << 10) | ((n / 2 ** e - 1) * 1024);
};

interface NativeDevice {
  pushErrorScope(kind: 'validation'): void;
  popErrorScope(): Promise<{ message: string } | null>;
  queue: { writeTexture(d: object, data: ArrayBufferView, l: object, s: readonly number[]): void };
}

function seed(rt: Device, texture: Texture): void {
  const texels = seeded();
  if (rt.tier === 'webgpu') {
    const native = rt.native as unknown as NativeDevice;
    native.queue.writeTexture(
      { texture: texture.texture },
      new Uint16Array([...texels].map(half)),
      { bytesPerRow: W * 8, rowsPerImage: H },
      [...SIZE],
    );
    return;
  }
  const gl = rt.native as WebGL2RenderingContext;
  gl.bindTexture(gl.TEXTURE_3D, texture.texture as WebGLTexture);
  gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, W, H, D, gl.RGBA, gl.FLOAT, texels);
  gl.bindTexture(gl.TEXTURE_3D, null);
}

async function onRuntime(input: VolumeInput, tier: 'webgpu' | 'webgl2'): Promise<VolumeTier> {
  const rt = await createDevice({ prefer: [tier] });
  if (rt.tier !== tier) throw new Error(`the runtime runs on ${rt.tier}, not ${tier}`);
  const gl = tier === 'webgl2' ? (rt.native as WebGL2RenderingContext) : undefined;
  const native = tier === 'webgpu' ? (rt.native as unknown as NativeDevice) : undefined;
  native?.pushErrorScope('validation');
  const volume = () =>
    rt.texture({ size: [...SIZE], dimension: '3d', format: 'rgba16float', storage: true });
  const [c, v, l] = [volume(), volume(), volume()];
  seed(rt, c);
  const fill = await rt.load(input.fill).compute('fill');
  const first = rt.frame();
  first.dispatch(fill, { c, v, l }, [...FILL_WORKGROUPS]);
  await first.submit();
  const out = array(new Float32Array((2 * TEXELS + 1) * 4));
  const probe = await rt.load(input.probe).compute('probe');
  const second = rt.frame();
  const linear = rt.sampler({ filter: 'linear' });
  second.dispatch(probe, { written: v, sizes: l, linear, out }, 1);
  await second.submit();
  const values = Array.from((await out.read()) as Float32Array);
  const draw = await rt.load(input.draw).render({ targets: ['rgba16float'] });
  const target = rt.texture({ size: [...DRAWN], format: 'rgba16float' });
  const third = rt.frame();
  third.pass({ color: [{ target, clear: [0, 0, 0, 0] }] }, (p) =>
    p.draw(draw, { written: v, linear }, { count: 3 }),
  );
  await third.submit();
  const drawn = Array.from(await target.readFloats());
  const slice = Array.from(await v.readFloats());
  const error = await native?.popErrorScope();
  const code = gl?.getError() ?? 0;
  const drawWith = async (written: unknown): Promise<number[]> => {
    const frame = rt.frame();
    frame.pass({ color: [{ target, clear: [0, 0, 0, 0] }] }, (p) =>
      p.draw(draw, { written, linear }, { count: 3 }),
    );
    await frame.submit();
    return Array.from(await target.readFloats());
  };
  const host = gl && (await onHostTextures(gl, values.slice(0, TEXELS * 4), drawWith));
  return {
    ...host,
    written: values.slice(0, TEXELS * 4),
    sizes: values.slice(TEXELS * 4, TEXELS * 8),
    sampled: values.slice(TEXELS * 8),
    first: slice,
    drawn,
    errors: [
      ...(error == null ? [] : [error.message]),
      ...(code === 0 ? [] : [`gl.getError() 0x${code.toString(16)}`]),
    ],
  };
}

async function onHostTextures(
  gl: WebGL2RenderingContext,
  texels: readonly number[],
  drawWith: (written: unknown) => Promise<number[]>,
): Promise<{ hosted: number[]; misused: number[] }> {
  const volume = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_3D, volume);
  gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, W, H, D);
  gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, W, H, D, gl.RGBA, gl.FLOAT, new Float32Array(texels));
  gl.bindTexture(gl.TEXTURE_3D, null);
  const flat = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, flat);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, W, H);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const hosted = await drawWith(volume);
  const misused = await drawWith(flat);
  gl.getError();
  return { hosted, misused };
}

async function onWebGl2(input: VolumeInput): Promise<VolumeTier> {
  const gl = document.createElement('canvas').getContext('webgl2')!;
  gl.getExtension('EXT_color_buffer_float');
  const volume = (data: Float32Array | null): WebGLTexture => {
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, texture);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, W, H, D);
    if (data !== null)
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, W, H, D, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_3D, null);
    return texture;
  };
  const [c, v, l] = [volume(seeded()), volume(null), volume(null)];
  const program = input.fill.gl?.computes?.['fill'];
  if (program === undefined || 'none' in program)
    throw new Error(`the volume program has no pass program: ${program?.none ?? 'none'}`);
  const image = (texture: WebGLTexture) => ({ texture, width: W, height: H, layers: D });
  await runGlCompute(gl, program, {
    workgroups: [...FILL_WORKGROUPS],
    memory: {},
    storageTextures: { c: image(c), v: image(v), l: image(l) },
  });
  const framebuffer = gl.createFramebuffer();
  const read = (texture: WebGLTexture): number[] => {
    const texels: number[] = [];
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    for (let z = 0; z < D; z++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, z);
      const slice = new Float32Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, slice);
      texels.push(...slice);
    }
    return texels;
  };
  const written = read(v);
  const sizes = read(l);
  const error = gl.getError();
  return { written, sizes, errors: error === 0 ? [] : [`gl.getError() 0x${error.toString(16)}`] };
}

interface GpuDevice extends NativeDevice {
  createShaderModule(d: object): object;
  createComputePipelineAsync(d: object): Promise<{ getBindGroupLayout(i: number): object }>;
  createTexture(d: object): { createView(d: object): object; destroy(): void };
  createBindGroup(d: object): object;
  createBuffer(d: object): object;
}

async function pairsOn(pairs: readonly VolumePair[]): Promise<VolumeReport['pairs']> {
  const gpu = (navigator as unknown as { gpu: { requestAdapter(): Promise<object> } }).gpu;
  const adapter = (await gpu.requestAdapter()) as {
    features: { has(f: string): boolean };
    requestDevice(d: object): Promise<GpuDevice>;
  };
  const bgra = adapter.features.has('bgra8unorm-storage');
  const device = await adapter.requestDevice({
    requiredFeatures: bgra ? ['bgra8unorm-storage'] : [],
  });
  const results: VolumeReport['pairs'][number][] = [];
  for (const pair of pairs) {
    if (pair.format === 'bgra8unorm' && !bgra) {
      results.push({ name: pair.name, skipped: 'the adapter has no bgra8unorm-storage' });
      continue;
    }
    device.pushErrorScope('validation');
    let thrown: string | undefined;
    try {
      const pipeline = await device.createComputePipelineAsync({
        layout: 'auto',
        compute: { module: device.createShaderModule({ code: pair.wgsl }), entryPoint: 'main' },
      });
      if (pair.format !== 'rgba8snorm') {
        const texture = device.createTexture({
          size: [...SIZE],
          dimension: '3d',
          format: pair.format,
          usage: 0x8,
        });
        device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: texture.createView({ dimension: '3d' }) },
            ...(pair.loads
              ? [
                  {
                    binding: 1,
                    resource: { buffer: device.createBuffer({ size: 4, usage: 0x80 }) },
                  },
                ]
              : []),
          ],
        });
      }
    } catch (e) {
      thrown = String(e);
    }
    const scoped = (await device.popErrorScope())?.message;
    const error = thrown ?? scoped;
    results.push({ name: pair.name, ...(error === undefined ? {} : { error }) });
  }
  return results;
}

export async function runVolume(input: VolumeInput): Promise<VolumeReport> {
  return {
    webgpu: await onRuntime(input, 'webgpu'),
    webgl2: await onWebGl2(input),
    webgl2Runtime: await onRuntime(input, 'webgl2'),
    pairs: await pairsOn(input.pairs),
  };
}

(globalThis as Record<string, unknown>)['__runVolume'] = runVolume;
