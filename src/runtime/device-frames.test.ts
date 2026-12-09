// Verifies: Rule 8.24, Rule 11.8, Rule 11.11, Rule 11.17.

import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compile } from '../compiler/ts/compile.js';
import { hostFace } from '../compiler/ts/host-face.js';
import { packModule } from '../compiler/ts/pack.js';
import type { Pack } from '../core/manifest-types.js';
import { CPU_PROGRAM } from '../rhi/cpu-program.js';
import { cpuProgramOf } from '../testing/cpu-program.js';
import { array } from '../runtime.js';
import { createDevice } from './device.js';
import { fakeDevice } from './testing/fake-device.js';

const RUNTIME = resolve(__dirname, '../runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const SCALE = `"use typeshade";
class Params { scale: f32; }
declare const params: uniform<Params>;
declare const xs: storage<array<f32>>;
declare const out: storage<array<f32>, "read_write">;
@compute([64]) export function main(gid: builtin<"global_invocation_id">) {
  const i = gid.x;
  if (i >= xs.length) { return; }
  out[i] = xs[i] * params.scale;
}
`;

const FILL = `"use typeshade";
class Tint { c: vec4; }
declare const tint: uniform<Tint>;
@vertex export function vs(q: location<0, vec2>): builtin<"position"> { return vec4(q, 0., 1.); }
@fragment export function fs(): vec4 { return tint.c; }
`;

const INVERT = `"use typeshade";
export function invert(
  src: texture_2d<f32>,
  dst: texture_storage_2d<"rgba8unorm", "write">,
  w: u32,
  h: u32,
) {
  for (let i: u32 = 0; i < w * h; i++) {
    const c = textureLoad(src, vec2u(i % w, i / w), 0);
    textureStore(dst, vec2u(i % w, i / w), vec4(1.0 - c.rgb, c.a));
  }
}
`;

function manifest(source: string, withCpu = false, console = false): Pack {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const pack = packModule(r.module, { console });
  if (withCpu) Object.defineProperty(pack, CPU_PROGRAM, { value: cpuProgramOf(source) });
  return pack;
}

async function loadInvert(): Promise<(...a: unknown[]) => Promise<unknown>> {
  const face = hostFace(INVERT, { fileName: '/app/invert.shade.ts', runtime: RUNTIME });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-device-frames-'));
  dirs.push(dir);
  const file = join(dir, 'invert.shade.mjs');
  writeFileSync(file, face.code!);
  const m = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as {
    invert: (...a: unknown[]) => Promise<unknown>;
  };
  return m.invert;
}

describe('a Device on the WebGPU tier holds the frame layer (change 0174)', () => {
  it('native is the GPUDevice, and load, texture, sampler and frame run on it', async () => {
    const fake = fakeDevice();
    Object.assign(fake.device, { lost: new Promise(() => undefined) });
    const dev = await createDevice({ device: fake.device });
    expect(dev.native).toBe(fake.device);
    const pipeline = await dev.load(manifest(SCALE)).compute();
    expect(fake.made.pipeline).toBe(1);
    dev.texture({ size: [4, 4], format: 'rgba8unorm' });
    dev.sampler({ filter: 'nearest' });
    expect([fake.made.texture, fake.made.sampler]).toEqual([1, 1]);
    const frame = dev.frame();
    frame.dispatch(
      pipeline,
      { params: { scale: 2 }, xs: new Float32Array(4), out: new Float32Array(4) },
      1,
    );
    await frame.submit();
    expect(fake.commands).toContain('dispatch 1 1 1');
    await dev.dispose();
  });

  it('a frame binds a Buffer of the default owner and a Buffer of the Device', async () => {
    const fake = fakeDevice();
    Object.assign(fake.device, { lost: new Promise(() => undefined) });
    const dev = await createDevice({ device: fake.device });
    const pipeline = await dev.load(manifest(SCALE)).compute();
    const own = dev.array(new Float32Array(4));
    for (const xs of [array(new Float32Array(4)), own]) {
      const frame = dev.frame();
      frame.dispatch(pipeline, { params: { scale: 2 }, xs, out: own }, 1);
      await frame.submit();
    }
    expect(fake.commands.filter((c) => c === 'dispatch 1 1 1')).toHaveLength(2);
    await dev.dispose();
  });

  it('texture takes a size of three numbers, a dimension and a sampleCount (behaviour a)', async () => {
    const fake = fakeDevice();
    Object.assign(fake.device, { lost: new Promise(() => undefined) });
    const dev = await createDevice({ device: fake.device });
    const layers = dev.texture({ size: [4, 4, 3], format: 'rgba8unorm' });
    expect([layers.width, layers.height]).toEqual([4, 4]);
    dev.texture({ size: [4, 4, 4], format: 'rgba8unorm', dimension: '3d' });
    dev.texture({ size: [4, 4], format: 'rgba8unorm', sampleCount: 4 });
    expect(fake.made.texture).toBe(3);
    const at = `${(dev as unknown as { label: string }).label}.texture()`;
    expect(() => dev.texture({ size: [4, 4, 0], format: 'rgba8unorm' })).toThrow(
      `${at}: size takes [width, height] or [width, height, layers], whole numbers of 1 or more.`,
    );
    expect(() =>
      dev.texture({ size: [4, 4], format: 'rgba8unorm', dimension: '1d' } as never),
    ).toThrow(`${at}: dimension takes "2d" or "3d".`);
    expect(() => dev.texture({ size: [4, 4], format: 'rgba8unorm', sampleCount: 2 })).toThrow(
      `${at}: sampleCount takes 1 or 4.`,
    );
    await dev.dispose();
  });

  it('dispose() releases the frame layer, and a use after it is a TypeError (behaviour c)', async () => {
    const fake = fakeDevice();
    Object.assign(fake.device, { lost: new Promise(() => undefined) });
    const dev = await createDevice({ device: fake.device });
    const program = dev.load(manifest(SCALE));
    const pipeline = await program.compute();
    const frame = dev.frame();
    const encoder = fake.device.createCommandEncoder();
    await dev.dispose();
    const gone = 'this Device was disposed. Make a new one with createDevice().';
    expect(() => dev.load(manifest(SCALE))).toThrow(gone);
    expect(() => dev.texture({ size: [1, 1], format: 'rgba8unorm' })).toThrow(gone);
    expect(() => dev.sampler()).toThrow(gone);
    expect(() => dev.frame()).toThrow(gone);
    await expect(dev.submit(encoder)).rejects.toThrow(gone);
    expect(() => program.compute()).toThrow('was made by a Device that was disposed');
    expect(() => frame.dispatch(pipeline, {}, 1)).toThrow('was made by a Device that was disposed');
    await expect(frame.submit()).rejects.toThrow('was made by a Device that was disposed');
  });

  it('dispose() waits for a frame whose submit has not settled', async () => {
    const fake = fakeDevice();
    Object.assign(fake.device, { lost: new Promise(() => undefined) });
    const dev = await createDevice({ device: fake.device });
    const pipeline = await dev.load(manifest(SCALE)).compute();
    const frame = dev.frame();
    frame.dispatch(
      pipeline,
      { params: { scale: 2 }, xs: new Float32Array(4), out: new Float32Array(4) },
      1,
    );
    const submitted = frame.submit();
    let settled = false;
    void submitted.then(() => (settled = true));
    await dev.dispose();
    expect(settled).toBe(true);
  });

  it('wait() fences the queue after a frame submitted through the Device (measured on the fake)', async () => {
    const fake = fakeDevice();
    Object.assign(fake.device, { lost: new Promise(() => undefined) });
    fake.device.queue.onSubmittedWorkDone = async () => void fake.commands.push('fence');
    const dev = await createDevice({ device: fake.device });
    const pipeline = await dev.load(manifest(SCALE)).compute();
    const frame = dev.frame();
    frame.dispatch(
      pipeline,
      { params: { scale: 2 }, xs: new Float32Array(4), out: new Float32Array(4) },
      1,
    );
    void frame.submit();
    await dev.wait();
    expect(fake.commands.slice(-3)).toEqual(['submit', 'fence', 'fence']);
    await dev.dispose();
  });

  it('one texture serves a kernel call and a frame (C6)', async () => {
    const invert = await loadInvert();
    const fake = fakeDevice();
    Object.assign(fake.device, { lost: new Promise(() => undefined) });
    Object.assign(fake.device, {
      createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
      createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
      createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
    });
    const dev = await createDevice({ device: fake.device });
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const pipeline = await dev.load(manifest(FILL)).render({ targets: [{ format: 'rgba8unorm' }] });
    const frame = dev.frame();
    frame.pass({ color: [{ target: src }] }, (p) =>
      p.draw(
        pipeline,
        { tint: { c: [1, 0, 0, 1] } },
        { vertices: new Float32Array([-1, -1, 3, -1, -1, 3]), count: 3 },
      ),
    );
    await frame.submit();
    await invert(src, dst, 2, 2);
    await dev.wait();
    expect(fake.commands).toContain('draw 3');
    expect(fake.commands.filter((c) => c.startsWith('dispatch'))).not.toEqual([]);
    await dev.dispose();
  });

  it('dispose() waits for a kernel call that uses the textures before it destroys them', async () => {
    const invert = await loadInvert();
    const fake = fakeDevice();
    const createTexture = fake.device.createTexture;
    Object.assign(fake.device, {
      lost: new Promise(() => undefined),
      createTexture: (d: { size: number[]; format: string }) => ({
        ...createTexture(d),
        destroy: () => void fake.commands.push('destroyTexture'),
      }),
      createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
      createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
      createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
    });
    const dev = await createDevice({ device: fake.device });
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const call = invert(src, dst, 2, 2);
    const disposed = dev.dispose();
    await Promise.all([call, disposed]);
    const at = (name: string): number => fake.commands.findIndex((c) => c.startsWith(name));
    expect(at('dispatch')).toBeGreaterThanOrEqual(0);
    expect(at('destroyTexture')).toBeGreaterThan(
      fake.commands.map((c) => c.startsWith('dispatch')).lastIndexOf(true),
    );
  });

  it('a kernel call refuses a texture that was destroyed, and one destroyed after the call is issued runs', async () => {
    const invert = await loadInvert();
    const fake = fakeDevice();
    Object.assign(fake.device, {
      lost: new Promise(() => undefined),
      createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }),
      createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
      createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
    });
    const dev = await createDevice({ device: fake.device });
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const call = invert(src, dst, 2, 2);
    src.destroy();
    await expect(call).resolves.toBeUndefined();
    await expect(invert(src, dst, 2, 2)).rejects.toThrow(
      'invert(): parameter "src" is a texture that was destroyed; make a new one with device.texture().',
    );
    await dev.dispose();
  });

  it('submit() hands the host encoders to the queue', async () => {
    const fake = fakeDevice();
    Object.assign(fake.device, { lost: new Promise(() => undefined) });
    const dev = await createDevice({ device: fake.device });
    const encoder = fake.device.createCommandEncoder();
    await dev.submit(encoder);
    expect(fake.commands).toContain('submit');
    await expect(dev.submit()).rejects.toThrow('submit() takes the GPUCommandEncoders to submit.');
    await dev.dispose();
  });
});

describe('the options of the frame layer (change 0174)', () => {
  it('programs add their features and limits to the requested device, the adapter capping each', async () => {
    const wide = SCALE.replace('@compute([64])', '@compute([512])');
    const ask = async (supports: number, limits?: Record<string, number>) => {
      const fake = fakeDevice();
      Object.assign(fake.device, { lost: new Promise(() => undefined) });
      const asked: { requiredFeatures?: string[]; requiredLimits?: Record<string, number> }[] = [];
      vi.stubGlobal('navigator', {
        gpu: {
          requestAdapter: async () => ({
            features: new Set(['shader-f16']),
            limits: { maxComputeInvocationsPerWorkgroup: supports },
            requestDevice: async (d: (typeof asked)[number]) => (asked.push(d), fake.device),
          }),
        },
      });
      const program = { ...manifest(wide), features: ['shader-f16'] } as Pack;
      const dev = await createDevice({
        prefer: ['webgpu'],
        programs: [program],
        ...(limits === undefined ? {} : { limits }),
      });
      await dev.dispose();
      return asked[0]!;
    };
    const roomy = await ask(1024);
    expect(roomy.requiredFeatures).toContain('shader-f16');
    expect(roomy.requiredLimits).toEqual({ maxComputeInvocationsPerWorkgroup: 512 });
    expect((await ask(128)).requiredLimits).toEqual({ maxComputeInvocationsPerWorkgroup: 128 });
  });

  it('refuses an option that has no meaning, with its sentence (OD-13)', async () => {
    const refused = (options: object): Promise<unknown> =>
      createDevice(options as never).then(
        () => undefined,
        (e: Error) => e.message,
      );
    expect(await refused({ prefer: ['cpu'], programs: 3 })).toBe(
      'createDevice({ programs }): programs takes a list of manifests.',
    );
    expect(await refused({ prefer: ['cpu'], console: 'quiet' })).toBe(
      "createDevice({ console }): console takes 'print' or a sink function.",
    );
    expect(await refused({ prefer: ['cpu'], consoleBytes: 0 })).toBe(
      'createDevice({ consoleBytes }): consoleBytes takes a whole number of bytes, 1 or more.',
    );
    expect(await refused({ prefer: ['cpu'], emit: 'repack' })).toBe(
      'createDevice({ emit }): emit takes the load-time emitter, repack.',
    );
    expect(await refused({ device: { getParameter() {}, createTransformFeedback() {} } })).toBe(
      'createDevice({ device }): a WebGL2 context is not supported yet (change 0174, milestone 2); pass a GPUDevice, or omit device.',
    );
  });

  it('console and consoleBytes govern the frames of the Device', async () => {
    const fake = fakeDevice();
    Object.assign(fake.device, { lost: new Promise(() => undefined) });
    const events: unknown[] = [];
    const dev = await createDevice({
      device: fake.device,
      console: (e) => void events.push(e),
      consoleBytes: 256,
    });
    const logged = SCALE.replace('  out[i] =', '  console.log("i", i);\n  out[i] =');
    const pipeline = await dev.load(manifest(logged, false, true)).compute();
    fake.setConsole(Uint32Array.of(5, 0, 0, 0, 0, 0, 0));
    const frame = dev.frame();
    frame.dispatch(
      pipeline,
      { params: { scale: 2 }, xs: new Float32Array(4), out: new Float32Array(4) },
      1,
    );
    const result = await frame.submit();
    expect(result.console).toEqual([{ entry: 'main', lines: 1, dropped: 0 }]);
    expect(events).toHaveLength(1);
    await dev.dispose();
  });
});

describe('a Device on the CPU tier records into the CPU backend (change 0174, decision 2)', () => {
  it('native is null; a frame draws into a texture of the Device, and read() reads it', async () => {
    const dev = await createDevice({ prefer: ['cpu'] });
    expect(dev.native).toBeNull();
    expect(dev.tier).toBe('cpu');
    const pipeline = await dev.load(manifest(FILL, true)).render({
      targets: [{ format: 'rgba8unorm' }],
    });
    const target = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const frame = dev.frame();
    frame.pass({ color: [{ target, clear: [0, 0, 0, 1] }] }, (p) =>
      p.draw(
        pipeline,
        { tint: { c: [0, 1, 0, 1] } },
        { vertices: new Float32Array([-1, -1, 3, -1, -1, 3]), count: 3 },
      ),
    );
    await frame.submit();
    expect([...(await target.read())]).toEqual(
      Array.from({ length: 4 }, () => [0, 255, 0, 255]).flat(),
    );
    await dev.dispose();
  });

  it('one texture serves a kernel call and a frame (C6)', async () => {
    const invert = await loadInvert();
    const dev = await createDevice({ prefer: ['cpu'] });
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const pipeline = await dev.load(manifest(FILL, true)).render({
      targets: [{ format: 'rgba8unorm' }],
    });
    const frame = dev.frame();
    frame.pass({ color: [{ target: src, clear: [0, 0, 0, 1] }] }, (p) =>
      p.draw(
        pipeline,
        { tint: { c: [1, 0, 0, 1] } },
        { vertices: new Float32Array([-1, -1, 3, -1, -1, 3]), count: 3 },
      ),
    );
    await frame.submit();
    await invert(src, dst, 2, 2);
    expect([...(await dst.read())]).toEqual(
      Array.from({ length: 4 }, () => [0, 255, 255, 255]).flat(),
    );
    await dev.dispose();
  });

  it('texture takes a size of three numbers on the CPU backend (behaviour a)', async () => {
    const dev = await createDevice({ prefer: ['cpu'] });
    const layers = dev.texture({ size: [2, 2, 3], format: 'rgba8unorm' });
    expect([layers.width, layers.height]).toEqual([2, 2]);
    expect(() => dev.texture({ size: [2, 2], format: 'rgba8unorm', sampleCount: 4 })).toThrow(
      'A multisampled texture is not supported yet on the CPU tier (Rule 11.7).',
    );
    await dev.dispose();
  });

  it('a format only the call layer holds stays a texture of kernel calls', async () => {
    const dev = await createDevice({ prefer: ['cpu'] });
    const memory = dev.texture({ size: [2, 2], format: 'rgba8snorm' });
    expect([memory.width, memory.format]).toEqual([2, 'rgba8snorm']);
    expect(() => dev.texture({ size: [2, 2, 2], format: 'rgba8snorm' })).toThrow(
      'a layered, 3D or multisampled texture is not supported yet on the cpu tier.',
    );
    await dev.dispose();
  });

  it('refuses a manifest with no CPU program with the sentence that exists (C7)', async () => {
    const dev = await createDevice({ prefer: ['cpu'] });
    expect(() => dev.load(manifest(FILL))).toThrow("the CPU tier runs a module's CPU program");
    await dev.dispose();
  });

  it('lists what the CPU backend does not run yet, each with a "not supported yet" sentence', async () => {
    const dev = await createDevice({ prefer: ['cpu'] });
    const pipeline = await dev.load(manifest(SCALE, true)).compute();
    const frame = dev.frame();
    expect(() =>
      frame.dispatch(
        pipeline,
        { params: { scale: 2 }, xs: dev.array(new Float32Array(4)), out: new Float32Array(4) },
        1,
      ),
    ).toThrow(
      'a Buffer, which the CPU tier of a program runtime does not support yet; pass its host value (Rule 11.7).',
    );
    await dev.dispose();
  });

  it('refuses a texture binding and a colour target the backend does not hold, each as "not supported yet"', async () => {
    const dev = await createDevice({ prefer: ['cpu'] });
    const sampled = `"use typeshade";
declare const photo: texture_2d<f32>;
declare const smp: sampler;
@vertex export function vs(q: location<0, vec2>): builtin<"position"> { return vec4(q, 0., 1.); }
@fragment export function fs(p: builtin<"position">): vec4 { return textureSample(photo, smp, p.xy); }
`;
    const photo = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const smp = dev.sampler();
    const textured = dev
      .load(manifest(sampled, true))
      .render({ targets: [{ format: 'rgba8unorm' }] });
    await expect(textured).rejects.toThrow(
      'which the CPU tier does not support yet (Rule 8.24, Rule 11.7)',
    );
    expect([photo, smp]).toHaveLength(2);
    dev.texture({ size: [2, 2], format: 'rgba16float' });
    await expect(
      dev.load(manifest(FILL, true)).render({ targets: [{ format: 'rgba16float' }] }),
    ).rejects.toThrow(
      'The CPU tier does not support a "rgba16float" colour target yet in the render pipeline (Rule 11.7).',
    );
    await dev.dispose();
  });

  it('a kernel call that runs while dispose() starts finishes before the textures go', async () => {
    const invert = await loadInvert();
    const dev = await createDevice({ prefer: ['cpu'] });
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const call = invert(src, dst, 2, 2);
    const disposed = dev.dispose();
    await expect(call).resolves.toBeUndefined();
    await disposed;
  });

  it('a texture destroyed after the call was issued does not fail the call', async () => {
    const invert = await loadInvert();
    const dev = await createDevice({ prefer: ['cpu'] });
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const call = invert(src, dst, 2, 2);
    src.destroy();
    await expect(call).resolves.toBeUndefined();
    await dev.dispose();
  });

  it('a kernel call refuses a texture that was destroyed', async () => {
    const invert = await loadInvert();
    const dev = await createDevice({ prefer: ['cpu'] });
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    src.destroy();
    await expect(invert(src, dst, 2, 2)).rejects.toThrow(
      'invert(): parameter "src" is a texture that was destroyed; make a new one with device.texture().',
    );
    await dev.dispose();
  });

  it('dispose() makes a use after it a TypeError', async () => {
    const dev = await createDevice({ prefer: ['cpu'] });
    await dev.dispose();
    expect(() => dev.frame()).toThrow('this Device was disposed');
    expect(() => dev.load(manifest(FILL, true))).toThrow('this Device was disposed');
  });
});
