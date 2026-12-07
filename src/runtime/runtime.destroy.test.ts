import { afterEach, describe, expect, it } from 'vitest';
import { createRuntime, type Runtime, type RuntimeImpl } from './runtime.js';
import { TextureImpl } from './resources.js';
import type { RhiTextureView } from '../rhi/rhi.js';
import { kernelQueue } from '../core/resident.js';
import { poolDevice } from './program/testing/pool-device.js';

const OPTIONS = { size: [2, 2], format: 'rgba8unorm' };

let live: Runtime | undefined;

afterEach(() => {
  live?.destroy();
  live = undefined;
});

const made = async () => {
  const fake = poolDevice();
  const rt = await createRuntime({ device: fake.device });
  live = rt;
  return { fake, rt };
};

describe('rt.destroy() on a runtime over the device of the host', () => {
  it('destroys each texture that rt.texture() made, once', async () => {
    const { fake, rt } = await made();
    rt.texture(OPTIONS);
    rt.texture(OPTIONS);
    rt.destroy();
    rt.destroy();
    expect(fake.textures.map((t) => t.destroyed)).toEqual([1, 1]);
  });

  it('leaves the device of the host alone', async () => {
    const { fake, rt } = await made();
    rt.texture(OPTIONS);
    rt.destroy();
    expect(fake.destroyed()).toBe(0);
  });

  it('destroys the texture that resize() made after destroy(), once', async () => {
    const { fake, rt } = await made();
    const texture = rt.texture(OPTIONS);
    texture.destroy();
    texture.resize(4, 4);
    texture.destroy();
    rt.destroy();
    expect(fake.textures.map((t) => t.destroyed)).toEqual([1, 1]);
  });

  it('destroys at rt.destroy() the texture that resize() made after destroy()', async () => {
    const { fake, rt } = await made();
    const texture = rt.texture(OPTIONS);
    texture.destroy();
    texture.resize(4, 4);
    rt.destroy();
    rt.destroy();
    expect(fake.textures.map((t) => t.destroyed)).toEqual([1, 1]);
  });

  it('does not track a texture that wraps one of the host, and tracks each one it owns', async () => {
    const { fake, rt } = await made();
    const calls: boolean[] = [];
    const rhi = (rt as unknown as RuntimeImpl).rhi;
    const host = fake.device.createTexture({ size: [2, 2], format: 'rgba8unorm' });
    new TextureImpl(rhi, host, (_t, live) => calls.push(live));
    expect(calls).toEqual([]);
    const owned = new TextureImpl(rhi, OPTIONS, (_t, live) => calls.push(live));
    owned.destroy();
    owned.resize(4, 4);
    owned.destroy();
    expect(calls).toEqual([true, false, true, false]);
  });

  it('leaves a texture of the host alone', async () => {
    const { fake, rt } = await made();
    const host = fake.device.createTexture({ size: [2, 2], format: 'rgba8unorm' });
    rt.texture(host);
    rt.destroy();
    expect(host.destroyed).toBe(0);
  });

  it('does not destroy a second time a texture that the host destroyed', async () => {
    const { fake, rt } = await made();
    const texture = rt.texture(OPTIONS);
    texture.destroy();
    rt.destroy();
    expect(fake.textures.map((t) => t.destroyed)).toEqual([1]);
  });

  it('destroys the texture that resize() made, and the one it replaced once', async () => {
    const { fake, rt } = await made();
    rt.texture(OPTIONS).resize(4, 4);
    rt.destroy();
    expect(fake.textures.map((t) => t.destroyed)).toEqual([1, 1]);
  });

  it('destroys the guard texture of the _fp64 binding', async () => {
    const { fake, rt } = await made();
    (rt as unknown as { guardView(): RhiTextureView }).guardView();
    rt.destroy();
    expect(fake.textures.map((t) => t.destroyed)).toEqual([1]);
  });
});

const deletingGl = () => {
  const deleted: object[] = [];
  const host: Record<string, (...a: unknown[]) => unknown> = {
    createTexture: () => ({}),
    deleteTexture: (t) => deleted.push(t as object),
    getError: () => 0,
    getExtension: () => null,
    getParameter: () => 0,
  };
  const gl = new Proxy(
    {},
    {
      get: (_t, key) => {
        if (typeof key !== 'string') return undefined;
        if (/^[A-Z][A-Z0-9_]*$/.test(key)) return 1;
        return host[key] ?? (() => undefined);
      },
    },
  ) as unknown as WebGL2RenderingContext;
  return { gl, deleted };
};

describe('rt.destroy() on a WebGL2 runtime over the context of the host', () => {
  it('deletes each texture that rt.texture() made, once', async () => {
    const { gl, deleted } = deletingGl();
    const rt = await createRuntime({ device: gl });
    rt.texture(OPTIONS);
    rt.texture(OPTIONS);
    rt.destroy();
    rt.destroy();
    await kernelQueue.idle();
    expect(deleted).toHaveLength(2);
    expect(new Set(deleted).size).toBe(2);
  });

  it('does not delete a second time a texture that the host destroyed', async () => {
    const { gl, deleted } = deletingGl();
    const rt = await createRuntime({ device: gl });
    rt.texture(OPTIONS).destroy();
    rt.destroy();
    await kernelQueue.idle();
    expect(deleted).toHaveLength(1);
  });
});

describe('rt.destroy() on a WebGL2 runtime after a resize that followed destroy()', () => {
  it('deletes the texture that resize() made, and the old one once', async () => {
    const { gl, deleted } = deletingGl();
    const rt = await createRuntime({ device: gl });
    const texture = rt.texture(OPTIONS);
    texture.destroy();
    texture.resize(4, 4);
    rt.destroy();
    await kernelQueue.idle();
    expect(deleted).toHaveLength(2);
    expect(new Set(deleted).size).toBe(2);
  });
});
