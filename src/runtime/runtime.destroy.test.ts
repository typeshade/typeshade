import { afterEach, describe, expect, it } from 'bun:test';
import { createRuntime, type Runtime, type RuntimeImpl } from './runtime.js';
import { createDevice, type Device } from './device.js';
import { TextureImpl } from './resources.js';
import type { RhiTextureView } from '../rhi/rhi.js';
import { kernelQueue } from '../core/resident.js';
import { poolDevice } from './program/testing/pool-device.js';

const OPTIONS = { size: [2, 2], format: 'rgba8unorm' };

let live: Device | undefined;
let liveRuntime: Runtime | undefined;

afterEach(async () => {
  await live?.dispose();
  liveRuntime?.destroy();
  live = undefined;
  liveRuntime = undefined;
});

const made = async () => {
  const fake = poolDevice();
  const device = await createDevice({ device: fake.device });
  live = device;
  return { fake, device };
};

const madeRuntime = async () => {
  const fake = poolDevice();
  const rt = await createRuntime({ device: fake.device });
  liveRuntime = rt;
  return { fake, rt };
};

describe('device.dispose() on a runtime over the device of the host', () => {
  it('destroys each texture that device.texture() made, once', async () => {
    const { fake, device } = await made();
    device.texture(OPTIONS);
    device.texture(OPTIONS);
    await device.dispose();
    await device.dispose();
    expect(fake.textures.map((t) => t.destroyed)).toEqual([1, 1]);
  });

  it('leaves the device of the host alone', async () => {
    const { fake, device } = await made();
    device.texture(OPTIONS);
    await device.dispose();
    expect(fake.destroyed()).toBe(0);
  });

  it('destroys the texture that resize() made after destroy(), once', async () => {
    const { fake, device } = await made();
    const texture = device.texture(OPTIONS);
    texture.destroy();
    texture.resize(4, 4);
    texture.destroy();
    await device.dispose();
    expect(fake.textures.map((t) => t.destroyed)).toEqual([1, 1]);
  });

  it('destroys at device.dispose() the texture that resize() made after destroy()', async () => {
    const { fake, device } = await made();
    const texture = device.texture(OPTIONS);
    texture.destroy();
    texture.resize(4, 4);
    await device.dispose();
    await device.dispose();
    expect(fake.textures.map((t) => t.destroyed)).toEqual([1, 1]);
  });

  it('does not track a texture that wraps one of the host, and tracks each one it owns', async () => {
    const { fake, rt } = await madeRuntime();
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
    const { fake, device } = await made();
    const host = Object.create(
      fake.device.createTexture({ size: [2, 2], format: 'rgba8unorm' }),
    ) as ReturnType<typeof fake.device.createTexture>;
    device.texture(host);
    await device.dispose();
    expect(host.destroyed).toBe(0);
  });

  it('does not destroy a second time a texture that the host destroyed', async () => {
    const { fake, device } = await made();
    const texture = device.texture(OPTIONS);
    texture.destroy();
    await device.dispose();
    expect(fake.textures.map((t) => t.destroyed)).toEqual([1]);
  });

  it('destroys the texture that resize() made, and the one it replaced once', async () => {
    const { fake, device } = await made();
    device.texture(OPTIONS).resize(4, 4);
    await device.dispose();
    expect(fake.textures.map((t) => t.destroyed)).toEqual([1, 1]);
  });

  it('destroys the guard texture of the _fp64 binding', async () => {
    const { fake, rt } = await madeRuntime();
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

describe('device.dispose() on a WebGL2 runtime over the context of the host', () => {
  it('deletes each texture that device.texture() made, once', async () => {
    const { gl, deleted } = deletingGl();
    const device = await createDevice({ device: gl });
    device.texture(OPTIONS);
    device.texture(OPTIONS);
    await device.dispose();
    await device.dispose();
    await kernelQueue.idle();
    expect(deleted).toHaveLength(2);
    expect(new Set(deleted).size).toBe(2);
  });

  it('does not delete a second time a texture that the host destroyed', async () => {
    const { gl, deleted } = deletingGl();
    const device = await createDevice({ device: gl });
    device.texture(OPTIONS).destroy();
    await device.dispose();
    await kernelQueue.idle();
    expect(deleted).toHaveLength(1);
  });
});

describe('device.dispose() on a WebGL2 runtime after a resize that followed destroy()', () => {
  it('deletes the texture that resize() made, and the old one once', async () => {
    const { gl, deleted } = deletingGl();
    const device = await createDevice({ device: gl });
    const texture = device.texture(OPTIONS);
    texture.destroy();
    texture.resize(4, 4);
    await device.dispose();
    await kernelQueue.idle();
    expect(deleted).toHaveLength(2);
    expect(new Set(deleted).size).toBe(2);
  });
});
