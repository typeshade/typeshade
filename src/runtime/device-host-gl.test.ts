// Verifies: Rule 11.8, Rule 11.11.

import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { mock } from 'bun:test';
import * as glContextModule from '../core/gl-context.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from '../compiler/ts/host-face.js';
import { configure } from '../runtime.js';
import { fakeGl, type FakeGl } from '../rhi/webgl2-fake-gl.js';
import { createDevice, type Device } from './device.js';
import { hostGl } from './device/host-gl.js';
import { dataTexture } from '../rhi/webgl2/data-texture.js';
import { GlEncoder } from '../rhi/webgl2/encoder.js';

const own = vi.hoisted(() => ({ context: null as unknown }));
const glContextReal = { ...glContextModule };
mock.module('../core/gl-context.js', () => ({
  ...glContextReal,
  glContext: () => own.context,
}));

afterEach(() => {
  own.context = null;
  configure({});
});

const RUNTIME = resolve(__dirname, '../runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const SOURCE = `"use typeshade";
export function ramp(size: u32): f32[] {
  const out = new Float32Array(size * size);
  for (let i: u32 = 0; i < size * size; i++) {
    out[i] = f32(i) * 0.5;
  }
  return out;
}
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

type Call = (...a: unknown[]) => Promise<unknown>;

async function load(): Promise<Record<'ramp' | 'invert', Call>> {
  const face = hostFace(SOURCE, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-device-host-gl-'));
  dirs.push(dir);
  const file = join(dir, 'm.shade.mjs');
  writeFileSync(file, face.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<
    'ramp' | 'invert',
    Call
  >;
}

function context(): FakeGl {
  const fake: FakeGl = fakeGl({
    returns: { checkFramebufferStatus: () => fake.constant('FRAMEBUFFER_COMPLETE') },
  });
  return fake;
}

const draws = (f: FakeGl): number => f.of('drawArrays').length;
const created = (f: FakeGl): number => f.of('createProgram').length;
const destroyed = (f: FakeGl): boolean =>
  f.calls.some((c) => c.startsWith('getExtension("WEBGL_lose_context")'));

async function on(fake: FakeGl, use: (dev: Device) => Promise<void>): Promise<Device> {
  const dev = await createDevice({ device: fake.gl });
  const scope = dev.use();
  try {
    await use(dev);
  } finally {
    scope.dispose();
  }
  return dev;
}

describe('createDevice({ device }) takes a WebGL2 context (change 0174, milestone 2)', () => {
  it('opens a webgl2 Device on the host context, and the call layer context is not used', async () => {
    const host = context();
    own.context = context().gl;
    const dev = await createDevice({ device: host.gl });
    expect(dev.tier).toBe('webgl2');
    expect(dev.native).toBe(host.gl);
    expect(dev.limits).toEqual({});
    const texture = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    expect([texture.width, texture.height]).toEqual([2, 2]);
    await dev.frame().submit();
    expect(host.calls.length).toBeGreaterThan(0);
    await dev.dispose();
  });

  it('runs a kernel call on the host context and not on the call layer context', async () => {
    const m = await load();
    const host = context();
    const ownFake = context();
    own.context = ownFake.gl;
    const dev = await on(host, async () => void (await m.ramp(4)));
    expect(draws(host)).toBe(1);
    expect(draws(ownFake)).toBe(0);
    await dev.dispose();
  });

  it('keeps a call with no Device on the call layer context', async () => {
    const m = await load();
    const host = context();
    const ownFake = context();
    own.context = ownFake.gl;
    configure({ prefer: ['webgl2'] });
    const dev = await createDevice({ device: host.gl });
    await m.ramp(4);
    expect(draws(ownFake)).toBe(1);
    expect(draws(host)).toBe(0);
    await dev.dispose();
  });

  it('keeps two Devices on two contexts apart, one program for each context', async () => {
    const m = await load();
    const a = context();
    const b = context();
    own.context = context().gl;
    const devA = await on(a, async () => void (await m.ramp(4)));
    const devB = await on(b, async () => void (await m.ramp(4)));
    expect([draws(a), draws(b)]).toEqual([1, 1]);
    expect([created(a), created(b)]).toEqual([1, 1]);
    await devA.dispose();
    await devB.dispose();
  });

  it('disposing one Device leaves the queued call of the other to finish on its own context', async () => {
    const m = await load();
    const a = context();
    const b = context();
    own.context = context().gl;
    const devA = await createDevice({ device: a.gl });
    const devB = await createDevice({ device: b.gl });
    const scopeB = devB.use();
    const call = m.ramp(4);
    await devA.dispose();
    await expect(call).resolves.toBeDefined();
    scopeB.dispose();
    expect(draws(b)).toBe(1);
    expect(draws(a)).toBe(0);
    await devB.dispose();
  });

  it('never destroys the host context, and removes its listener at dispose()', async () => {
    const host = context();
    const dev = await createDevice({ device: host.gl });
    dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    expect(host.listening()).toBe(1);
    await dev.dispose();
    expect(host.listening()).toBe(0);
    expect(destroyed(host)).toBe(false);
    expect(host.calls.some((c) => c.startsWith('deleteTexture('))).toBe(true);
  });

  it('a call issued while dispose() starts finishes first, and the textures go after it', async () => {
    const m = await load();
    const host = context();
    const dev = await createDevice({ device: host.gl });
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const use = dev.use();
    const call = m.invert(src, dst, 2, 2);
    const disposed = dev.dispose();
    await expect(call).resolves.toBeUndefined();
    use.dispose();
    await disposed;
    const at = (prefix: string): number => host.calls.findIndex((c) => c.startsWith(prefix));
    expect(at('readPixels(')).toBeGreaterThanOrEqual(0);
    expect(at('deleteTexture(')).toBeGreaterThan(at('texSubImage2D('));
  });

  it('refuses a destroyed texture when the call is issued, and not a texture destroyed after', async () => {
    const m = await load();
    const host = context();
    const dev = await createDevice({ device: host.gl });
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const issued = m.invert(src, dst, 2, 2);
    src.destroy();
    await expect(issued).resolves.toBeUndefined();
    await expect(m.invert(src, dst, 2, 2)).rejects.toThrow(
      'invert(): parameter "src" is a texture that was destroyed; make a new one with device.texture().',
    );
    await dev.dispose();
  });

  it('resolves lost with the loss of the host context, and later kernel calls take the CPU tier', async () => {
    const m = await load();
    const host = context();
    own.context = context().gl;
    const dev = await createDevice({ device: host.gl });
    host.lose();
    await expect(dev.lost).resolves.toEqual({
      reason: 'unknown',
      message: 'the WebGL2 context was lost',
    });
    const use = dev.use();
    await m.ramp(4);
    use.dispose();
    expect(draws(host)).toBe(0);
    await dev.dispose();
  });

  it('a lost Device stays lost after the context is restored (B1)', async () => {
    const m = await load();
    const host = context();
    own.context = context().gl;
    const dev = await createDevice({ device: host.gl });
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    host.lose();
    await dev.lost;
    host.restore();
    const use = dev.use();
    await m.ramp(4);
    use.dispose();
    expect(draws(host)).toBe(0);
    const stays = 'the WebGL2 context of this Device was lost, and a lost Device stays lost.';
    expect(() => dev.texture({ size: [2, 2], format: 'rgba8unorm' })).toThrow(stays);
    expect(() => dev.sampler()).toThrow(stays);
    expect(() => dev.frame()).toThrow(stays);
    await expect(dev.submit()).rejects.toThrow(stays);
    await expect(m.invert(src, dst, 2, 2)).rejects.toThrow(
      'invert(): parameter "src" is a texture of a Device whose WebGL2 context was lost; make a new Device with createDevice({ device }) on the restored context.',
    );
    await dev.dispose();
  });

  it('resolves lost at once for a context that is lost before the listener is added (N3)', async () => {
    const host = context();
    host.lose();
    const watch = hostGl(host.gl);
    await expect(watch.lost).resolves.toEqual({
      reason: 'unknown',
      message: 'the WebGL2 context was lost',
    });
    watch.stop();
  });

  it('removes the loss listener first when dispose() starts (N4)', async () => {
    const host = context();
    const dev = await createDevice({ device: host.gl });
    const disposing = dev.dispose();
    expect(host.listening()).toBe(0);
    await disposing;
  });

  it('puts the state a kernel call depends on to its default before it draws (B2)', async () => {
    const m = await load();
    const host = context();
    const dev = await on(host, async () => void (await m.ramp(4)));
    const at = (prefix: string): number => host.calls.findIndex((c) => c.startsWith(prefix));
    const draw = at('drawArrays(');
    for (const state of [
      'disable(SCISSOR_TEST)',
      'disable(RASTERIZER_DISCARD)',
      'colorMask(true,true,true,true)',
      'bindBuffer(PIXEL_UNPACK_BUFFER,null)',
      'bindBuffer(PIXEL_PACK_BUFFER,null)',
    ])
      expect(at(state), state).toBeGreaterThanOrEqual(0);
    for (const state of [
      'getError(',
      'bindSampler(0,null)',
      'pixelStorei(UNPACK_FLIP_Y_WEBGL,false)',
      'pixelStorei(UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)',
    ])
      expect(at(state), state).toBeGreaterThanOrEqual(0);
    for (const state of ['getError(', 'disable(SCISSOR_TEST)', 'bindSampler(0,null)'])
      expect(at(state), state).toBeLessThan(draw);
    await dev.dispose();
  });

  it('refuses what a WebGL2 context cannot take, and a context that is lost', async () => {
    const host = context();
    await expect(createDevice({ device: host.gl, limits: { maxBindGroups: 4 } })).rejects.toThrow(
      'createDevice({ limits }): a WebGL2 context has no limits to request; omit limits, or pass a GPUDevice.',
    );
    await expect(createDevice({ device: host.gl, features: ['subgroups'] })).rejects.toThrow(
      'createDevice({ features }): a WebGL2 context has no features to request; omit features, or pass a GPUDevice.',
    );
    await expect(createDevice({ device: host.gl, console: 'print' })).rejects.toThrow(
      'createDevice({ console }): recording console calls is not supported yet on the WebGL2 tier of a Device (Rule 11.9)',
    );
    host.lose();
    await expect(createDevice({ device: host.gl })).rejects.toThrow(
      'createDevice({ device }): the WebGL2 context is lost; pass a context that is live.',
    );
    expect(host.listening()).toBe(0);
  });
});

describe('every path of a Device on a host context sets the pixel state it depends on (K3)', () => {
  const PIXEL = [
    'disable(RASTERIZER_DISCARD)',
    'bindBuffer(PIXEL_UNPACK_BUFFER,null)',
    'bindBuffer(PIXEL_PACK_BUFFER,null)',
    'pixelStorei(PACK_ROW_LENGTH,0)',
    'pixelStorei(UNPACK_FLIP_Y_WEBGL,false)',
  ];
  const before = (f: FakeGl, call: string, state: string): void => {
    const at = f.calls.findIndex((c) => c.startsWith(call));
    expect(at, call).toBeGreaterThanOrEqual(0);
    expect(f.calls.slice(0, at), state).toContain(state);
  };

  it('texture.read() sets it before the read-back', async () => {
    const host = context();
    const dev = await createDevice({ device: host.gl });
    const texture = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    host.calls.length = 0;
    await texture.read();
    for (const state of PIXEL) before(host, 'readPixels(', state);
    await dev.dispose();
  });

  it('a texture upload sets it before the upload', async () => {
    const host = context();
    dataTexture(host.gl as never, 'f32', new Uint8Array(16));
    for (const state of PIXEL) before(host, 'texSubImage2D(', state);
  });

  it('a render pass sets it before it begins', async () => {
    const host = context();
    const encoder = new GlEncoder({ state: () => ({ gl: host.gl }) } as never);
    try {
      encoder.beginRenderPass({ colorAttachments: [] } as never);
    } catch {
      expect(host.calls.length).toBeGreaterThan(0);
    }
    for (const state of PIXEL) expect(host.calls, state).toContain(state);
  });
});

describe('a compute entry call on a host context sets the state it depends on (E1)', () => {
  it('onGl sets the kernel state before it builds a texture or runs a pass', async () => {
    const { onGl } = await import('../core/host-compute/gl-run.js');
    const host = context();
    const checked = { values: {}, images: new Map(), samplers: new Map() };
    try {
      await onGl(
        host.gl,
        { bindings: [], name: 'main' } as never,
        {} as never,
        checked as never,
        [1, 1, 1],
      );
    } catch {
      expect(host.calls.length).toBeGreaterThan(0);
    }
    for (const state of [
      'getError(',
      'disable(SCISSOR_TEST)',
      'colorMask(true,true,true,true)',
      'bindSampler(7,null)',
      'bindBuffer(PIXEL_UNPACK_BUFFER,null)',
      'pixelStorei(UNPACK_FLIP_Y_WEBGL,false)',
    ])
      expect(host.calls[host.calls.findIndex((c) => c.startsWith(state))], state).toBeDefined();
    expect(host.calls.findIndex((c) => c.startsWith('bindSampler(7,null)'))).toBeLessThan(
      host.calls.findIndex((c) => c.startsWith('createTexture(')) >>> 0,
    );
  });
});

describe('the stretches of a compute entry call that follow an await set their state (F1, F2)', () => {
  it('readBack sets the pixel state again after the fence, before it reads the buffer', async () => {
    const { readBack } = await import('../core/gl-compute/read-back.js');
    const host = context();
    await readBack(host.gl, {} as never, { buffer: {}, bytes: 0 } as never, [
      { tex: {}, layer: 0, x: 0, w: 1, h: 1 } as never,
    ]);
    const wait = host.calls.findIndex((c) => c.startsWith('clientWaitSync('));
    const read = host.calls.findIndex((c) => c.startsWith('getBufferSubData('));
    const after = host.calls.slice(wait, read);
    expect(wait).toBeGreaterThanOrEqual(0);
    for (const state of [
      'pixelStorei(PACK_ROW_LENGTH,0)',
      'bindBuffer(PIXEL_PACK_BUFFER,null)',
      'disable(RASTERIZER_DISCARD)',
    ])
      expect(after, state).toContain(state);
  });

  it('readMemory resumes before it reads a root', async () => {
    const { readMemory } = await import('../core/gl-compute/memory-io.js');
    const host = context();
    const resumed = vi.fn(() => void host.calls.push('resume()'));
    await readMemory(
      {
        gl: host.gl,
        W: 1,
        memory: [{ tex: {}, h: 1, layers: 1 }],
        words: [new Uint32Array(1)],
        readFbo: {},
        packBuffer: { buffer: {}, bytes: 0 },
        resume: resumed,
      } as never,
      0,
    );
    expect(resumed).toHaveBeenCalledOnce();
    expect(host.calls.indexOf('resume()')).toBeLessThan(
      host.calls.findIndex((c) => c.startsWith('readPixels(')),
    );
  });

  it('drawPass unbinds the sampler of every unit it binds, however many roots there are', async () => {
    const { drawPass } = await import('../core/gl-compute/draw-pass.js');
    const host = context();
    const roots = 10;
    drawPass(
      {
        gl: host.gl,
        p: { entry: 'main', slices: 1 },
        n: 1,
        LH: 1,
        pass: {},
        workgroups: [1, 1, 1],
        memory: Array.from({ length: roots }, () => ({ tex: {} })),
        invTex: {},
        guard: undefined,
        sampled: [],
        uniformBuffers: [],
        chunks: [],
        perBatch: 1,
        tfo: {},
        tfBuffers: [{}],
        ctl: {},
        lens: new Uint32Array(0),
      } as never,
      0,
    );
    for (let unit = 0; unit < roots + 2; unit++)
      expect(host.calls, `unit ${String(unit)}`).toContain(`bindSampler(${String(unit)},null)`);
  });
});

describe('the WebGL2 context of an entry call follows its owner (change 0174, milestone 2)', () => {
  const entry = { gl: {} } as never;
  const owner = (gl?: () => WebGL2RenderingContext | null | undefined) =>
    ({ label: 'owner', tiers: () => ['webgl2'], gl }) as never;

  it('takes the context of the owner, the call layer context where the owner has none', async () => {
    const { entryTierFit } = await import('../core/host-compute/tier-fit.js');
    const host = context().gl;
    const ownContext = context().gl;
    own.context = ownContext;
    expect(
      await entryTierFit(
        entry,
        owner(() => host),
        'webgl2',
      ),
    ).toMatchObject({ gl: host });
    expect(await entryTierFit(entry, owner(), 'webgl2')).toMatchObject({ gl: ownContext });
  });

  it('says there is no context where the context of the owner is lost', async () => {
    const { entryTierFit } = await import('../core/host-compute/tier-fit.js');
    own.context = context().gl;
    expect(
      await entryTierFit(
        entry,
        owner(() => null),
        'webgl2',
      ),
    ).toEqual({
      why: 'there is no WebGL2 context',
    });
  });
});
