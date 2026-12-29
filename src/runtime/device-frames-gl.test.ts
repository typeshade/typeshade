// Verifies: Rule 11.8, Rule 11.11.

import { afterAll, describe, expect, it } from 'bun:test';
import { mock } from 'bun:test';
import * as glContextModule from '../core/gl-context.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from '../compiler/ts/host-face.js';
import { CPU_MEMORY, type HasCpuMemory } from '../core/cpu-texture.js';
import { fakeGl } from '../rhi/webgl2-fake-gl.js';
import { createDevice } from './device.js';

const gl = { context: null as unknown };
const glContextReal = { ...glContextModule };
mock.module('../core/gl-context.js', () => ({
  ...glContextReal,
  glContext: () => gl.context,
}));

const RUNTIME = resolve(__dirname, '../runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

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

async function loadInvert(): Promise<(...a: unknown[]) => Promise<unknown>> {
  const face = hostFace(INVERT, { fileName: '/app/invert.shade.ts', runtime: RUNTIME });
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-device-frames-gl-'));
  dirs.push(dir);
  const file = join(dir, 'invert.shade.mjs');
  writeFileSync(file, face.code!);
  return ((await import(/* @vite-ignore */ pathToFileURL(file).href)) as { invert: never }).invert;
}

async function open() {
  const fake = fakeGl();
  gl.context = fake.gl;
  const dev = await createDevice({ prefer: ['webgl2', 'cpu'] });
  return { fake, dev };
}

describe('a Device on the webgl2 tier holds the frame layer (change 0174)', () => {
  it('native is the call layer context, and frames, textures and samplers run on it', async () => {
    const { fake, dev } = await open();
    expect(dev.tier).toBe('webgl2');
    expect(dev.native).toBe(fake.gl);
    const texture = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    expect([texture.width, texture.height]).toEqual([2, 2]);
    expect(dev.sampler({ filter: 'nearest' })).toBeDefined();
    await dev.frame().submit();
    await dev.dispose();
  });

  it('submit() rejects with the sentence of the WebGL2 runtime, which has no encoders', async () => {
    const { dev } = await open();
    await expect(dev.submit({})).rejects.toThrow('a WebGL2 device has no command encoders');
    await dev.dispose();
  });

  it('texture refuses a layered, 3D or multisampled texture with its reason', async () => {
    const { dev } = await open();
    expect(() => dev.texture({ size: [2, 2, 3], format: 'rgba8unorm' })).toThrow(
      'an array or a 1D texture is not supported yet on the WebGL2 tier (Rule 11.11); it makes a 2D texture of one layer or a 3D texture.',
    );
    expect(() => dev.texture({ size: [2, 2], format: 'rgba8unorm', sampleCount: 4 })).toThrow(
      'a multisampled texture is not supported yet on the WebGL2 tier',
    );
    await dev.dispose();
  });

  it('a texture the frames do not hold stays a texture of kernel calls', async () => {
    const { dev } = await open();
    expect(dev.texture({ size: [2, 2], format: 'rgba8sint' }).format).toBe('rgba8sint');
    await dev.dispose();
  });

  it('one texture serves a kernel call and a frame: the call reads it back and writes it again (C6)', async () => {
    const invert = await loadInvert();
    const { fake, dev } = await open();
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    expect(typeof (dst as unknown as HasCpuMemory)[CPU_MEMORY]).toBe('function');
    const before = fake.calls.length;
    await invert(src, dst, 2, 2);
    const during = fake.calls.slice(before);
    expect(during.some((c) => c.startsWith('readPixels('))).toBe(true);
    expect(during.filter((c) => c.startsWith('texSubImage2D(')).length).toBeGreaterThan(0);
    await dev.dispose();
  });

  it('a kernel call that runs while dispose() starts finishes before the textures go', async () => {
    const invert = await loadInvert();
    const { fake, dev } = await open();
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const call = invert(src, dst, 2, 2);
    const disposed = dev.dispose();
    await expect(call).resolves.toBeUndefined();
    await disposed;
    const at = (prefix: string): number => fake.calls.findIndex((c) => c.startsWith(prefix));
    expect(at('readPixels(')).toBeGreaterThanOrEqual(0);
    expect(at('deleteTexture(')).toBeGreaterThan(at('texSubImage2D('));
  });

  it('a texture destroyed after the call was issued does not fail the call', async () => {
    const invert = await loadInvert();
    const { dev } = await open();
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    const call = invert(src, dst, 2, 2);
    src.destroy();
    await expect(call).resolves.toBeUndefined();
    await dev.dispose();
  });

  it('a kernel call refuses a texture that was destroyed', async () => {
    const invert = await loadInvert();
    const { dev } = await open();
    const src = dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    const dst = dev.texture({ size: [2, 2], format: 'rgba8unorm', storage: true });
    src.destroy();
    await expect(invert(src, dst, 2, 2)).rejects.toThrow(
      'invert(): parameter "src" is a texture that was destroyed; make a new one with device.texture().',
    );
    await dev.dispose();
  });

  it('refuses the console options that a WebGL2 Device cannot record, and takes programs', async () => {
    gl.context = fakeGl().gl;
    for (const option of [{ console: 'print' }, { consoleBytes: 64 }, { emit: () => ({}) }]) {
      const name = Object.keys(option)[0]!;
      await expect(createDevice({ prefer: ['webgl2'], ...option } as never)).rejects.toThrow(
        `createDevice({ ${name} }): recording console calls is not supported yet on the WebGL2 tier of a Device (Rule 11.9)`,
      );
    }
    const dev = await createDevice({ prefer: ['webgl2'], programs: [] });
    await dev.dispose();
  });

  it('dispose() destroys the textures of the Device, and a use after it is a TypeError', async () => {
    const { fake, dev } = await open();
    dev.texture({ size: [2, 2], format: 'rgba8unorm' });
    await dev.dispose();
    await dev.wait().catch(() => undefined);
    expect(fake.calls.some((c) => c.startsWith('deleteTexture('))).toBe(true);
    const gone = 'this Device was disposed. Make a new one with createDevice().';
    expect(() => dev.frame()).toThrow(gone);
    expect(() => dev.texture({ size: [2, 2], format: 'rgba8unorm' })).toThrow(gone);
  });
});
