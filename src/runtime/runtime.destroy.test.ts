import { afterEach, describe, expect, it } from 'vitest';
import { createRuntime, type Runtime } from './runtime.js';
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
