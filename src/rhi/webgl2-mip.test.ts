import { describe, expect, it } from 'bun:test';
import type { RhiBindLayoutEntry, RhiDevice, RhiRenderPipeline } from './rhi.js';
import { webgl2Device } from './webgl2.js';
import { colourPass, fakeGl, pipelineOf, type FakeGlOptions } from './webgl2-fake-gl.js';

function setup(options?: FakeGlOptions) {
  const fake = fakeGl(options);
  return { ...fake, device: webgl2Device(fake.gl) };
}

const texture = (
  device: RhiDevice,
  size: [number, number],
  mipLevelCount?: number,
  format = 'rgba8unorm',
) =>
  device.createTexture({
    size: [size[0], size[1], 1],
    format,
    usage: [],
    ...(mipLevelCount === undefined ? {} : { mipLevelCount }),
  });

const samplerOf = (device: RhiDevice) =>
  device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
  });

const entries: RhiBindLayoutEntry[] = [
  {
    binding: 0,
    name: 't',
    visibility: 2,
    samplerBinding: 1,
    texture: { sampleType: 'float', viewDimension: '2d', multisampled: false },
  } as RhiBindLayoutEntry,
  { binding: 1, visibility: 2, sampler: { type: 'filtering' } } as RhiBindLayoutEntry,
];

async function draw(
  device: RhiDevice,
  pipeline: RhiRenderPipeline,
  view: object,
  sampler: object,
): Promise<void> {
  const group = device.createBindGroup(device.createBindGroupLayout(entries), [
    { binding: 0, resource: { view } as never },
    { binding: 1, resource: { sampler } as never },
  ]);
  colourPass(device, {}, (p) => {
    p.setPipeline(pipeline);
    p.setBindGroup(0, group);
    p.draw(3);
  });
}

describe('the mip levels of a WebGL2 texture', () => {
  it('allocates the levels with texStorage2D and reports the count, 1 when none is asked', () => {
    const { device, calls } = setup();
    expect(texture(device, [100, 37], 7).mipLevelCount).toBe(7);
    expect(texture(device, [4, 4]).mipLevelCount).toBe(1);
    expect(calls.filter((c) => c.startsWith('texStorage2D('))).toEqual([
      'texStorage2D(TEXTURE_2D,7,RGBA8,100,37)',
      'texStorage2D(TEXTURE_2D,1,RGBA8,4,4)',
    ]);
  });

  it.each([0, 4, 1.5])('refuses %s levels of a 5x3 texture', (count) => {
    const { device, calls } = setup();
    expect(() => texture(device, [5, 3], count)).toThrow(
      new TypeError(`A 5x3 texture has 1 to 3 mip levels, not ${String(count)}.`),
    );
    expect(calls.filter((c) => c.startsWith('texStorage2D('))).toEqual([]);
  });

  it('refuses a texture with no texels, and a region larger than its level', () => {
    const { device, calls } = setup();
    expect(() => texture(device, [0, 4])).toThrow(
      new TypeError('A 0x4 texture has no texels: each side is a whole number of 1 or more.'),
    );
    expect(calls.filter((c) => c.startsWith('texStorage2D('))).toEqual([]);
    const t = texture(device, [4, 4], 3);
    expect(() =>
      device.writeTexture(t, new Uint8Array(64), {
        bytesPerRow: 16,
        width: 4,
        height: 4,
        mipLevel: 1,
      }),
    ).toThrow(
      new TypeError('writeTexture: the region 0, 0, 4x4 is outside level 1, which is 2x2.'),
    );
    expect(calls.filter((c) => c.startsWith('texSubImage2D('))).toEqual([]);
  });

  it('refuses a layered or multisampled texture with levels', () => {
    const { device } = setup();
    expect(() =>
      device.createTexture({ size: [4, 4, 2], format: 'rgba8unorm', usage: [], mipLevelCount: 2 }),
    ).toThrow('not supported yet on the WebGL2 tier');
    expect(() =>
      device.createTexture({
        size: [4, 4, 1],
        format: 'rgba8unorm',
        usage: [],
        sampleCount: 4,
        mipLevelCount: 2,
      }),
    ).toThrow('not supported yet on the WebGL2 tier');
  });

  it('writes into the level that is named, and refuses a level past the count', () => {
    const { device, calls } = setup();
    const t = texture(device, [8, 4], 3);
    device.writeTexture(t, new Uint8Array(2 * 1 * 4), {
      bytesPerRow: 8,
      width: 2,
      height: 1,
      mipLevel: 2,
    });
    const sub = calls.filter((c) => c.startsWith('texSubImage2D('));
    expect(sub).toHaveLength(1);
    expect(sub[0]!.startsWith('texSubImage2D(TEXTURE_2D,2,0,0,2,1,')).toBe(true);
    expect(() =>
      device.writeTexture(t, new Uint8Array(4), {
        bytesPerRow: 4,
        width: 1,
        height: 1,
        mipLevel: 3,
      }),
    ).toThrow(
      new TypeError('writeTexture: mip level 3 is not one of the 3 levels of this texture.'),
    );
  });

  it('reads a level at its own size, attached by framebufferTexture2D', async () => {
    const { device, calls } = setup();
    const t = texture(device, [8, 4], 3);
    await device.readTexture(t, 4, { mipLevel: 2 });
    expect(calls.filter((c) => c.startsWith('framebufferTexture2D(READ_FRAMEBUFFER'))[0]).toMatch(
      /^framebufferTexture2D\(READ_FRAMEBUFFER,COLOR_ATTACHMENT0,TEXTURE_2D,texture\d+,2\)$/,
    );
    expect(calls.filter((c) => c.startsWith('readPixels('))).toEqual([
      'readPixels(0,0,2,1,RGBA,UNSIGNED_BYTE,0)',
    ]);
    await expect(device.readTexture(t, 4, { mipLevel: 5 })).rejects.toThrow(
      'readTexture: mip level 5 is not one of the 3 levels of this texture.',
    );
  });

  it('reads the level of a depth texture through a base level that it sets and restores', async () => {
    const { device, calls } = setup();
    const t = texture(device, [4, 4], 3, 'depth32float');
    await device.readTexture(t, 4, { mipLevel: 1 });
    const set = calls.filter((c) => c.startsWith('texParameteri('));
    expect(set).toEqual([
      'texParameteri(TEXTURE_2D,TEXTURE_BASE_LEVEL,1)',
      'texParameteri(TEXTURE_2D,TEXTURE_MAX_LEVEL,1)',
      'texParameteri(TEXTURE_2D,TEXTURE_BASE_LEVEL,0)',
      'texParameteri(TEXTURE_2D,TEXTURE_MAX_LEVEL,2)',
    ]);
    expect(calls.filter((c) => c.startsWith('readPixels('))).toEqual([
      'readPixels(0,0,2,2,RGBA,FLOAT,0)',
    ]);
  });

  it('sets no level state for a depth texture of one level', async () => {
    const { device, calls } = setup();
    await device.readTexture(texture(device, [4, 4], 1, 'depth32float'), 4);
    expect(calls.some((c) => c.startsWith('texParameteri('))).toBe(false);
  });
});

describe('the views of a WebGL2 texture', () => {
  it('gives one view for each range, and the full range by default', () => {
    const { device } = setup();
    const t = texture(device, [8, 8], 4);
    const full = device.createView(t);
    expect(device.createView(t, { baseMipLevel: 0, mipLevelCount: 4 })).toBe(full);
    const one = device.createView(t, { baseMipLevel: 2, mipLevelCount: 1 });
    expect(one).not.toBe(full);
    expect(device.createView(t, { baseMipLevel: 2, mipLevelCount: 1 })).toBe(one);
    expect(device.createView(t, { baseMipLevel: 2 })).not.toBe(one);
    expect(one).toMatchObject({ baseMipLevel: 2, mipLevelCount: 1 });
    expect(full).toMatchObject({ baseMipLevel: 0, mipLevelCount: 4 });
  });

  it.each([
    [{ baseMipLevel: 4 }, 0, 4],
    [{ baseMipLevel: 2, mipLevelCount: 3 }, 3, 2],
    [{ mipLevelCount: 0 }, 0, 0],
  ])('refuses the range %j', (desc, count, base) => {
    const { device } = setup();
    const t = texture(device, [8, 8], 4);
    expect(() => device.createView(t, desc)).toThrow(
      new TypeError(
        `A view of ${String(count)} mip levels from level ${String(base)} is outside the 4 levels of this texture.`,
      ),
    );
  });
});

describe('the bind of a texture with levels on WebGL2', () => {
  const layout = [entries];

  it('binds the mip sampler and sets the level range of a view', async () => {
    const { device, calls } = setup();
    const pipeline = await pipelineOf(device, { layouts: layout });
    const sampler = samplerOf(device);
    const t = texture(device, [8, 8], 4);
    await draw(device, pipeline, device.createView(t), sampler);
    await draw(
      device,
      pipeline,
      device.createView(t, { baseMipLevel: 1, mipLevelCount: 2 }),
      sampler,
    );
    const plain = device.toNative(sampler);
    const bound = calls.filter((c) => c.startsWith('bindSampler('));
    expect(bound).toHaveLength(2);
    for (const b of bound) expect(b).not.toContain(String(plain));
    expect(calls.filter((c) => c.startsWith('texParameteri('))).toEqual([
      'texParameteri(TEXTURE_2D,TEXTURE_BASE_LEVEL,0)',
      'texParameteri(TEXTURE_2D,TEXTURE_MAX_LEVEL,3)',
      'texParameteri(TEXTURE_2D,TEXTURE_BASE_LEVEL,1)',
      'texParameteri(TEXTURE_2D,TEXTURE_MAX_LEVEL,2)',
      'texParameteri(TEXTURE_2D,TEXTURE_BASE_LEVEL,0)',
      'texParameteri(TEXTURE_2D,TEXTURE_MAX_LEVEL,3)',
    ]);
  });

  it('binds the plain sampler and sets no level state for a texture of one level', async () => {
    const { device, calls } = setup();
    const pipeline = await pipelineOf(device, { layouts: layout });
    const sampler = samplerOf(device);
    await draw(device, pipeline, device.createView(texture(device, [8, 8])), sampler);
    expect(calls.filter((c) => c.startsWith('bindSampler('))).toEqual([
      `bindSampler(0,${String((device.toNative(sampler) as { __name: string }).__name)})`,
    ]);
    expect(calls.some((c) => c.startsWith('texParameteri('))).toBe(false);
  });

  it('binds the plain sampler to a host texture and never writes its state', async () => {
    const holder = globalThis as unknown as Record<string, unknown>;
    const before = holder.WebGLTexture;
    holder.WebGLTexture = class {};
    try {
      const { device, calls } = setup();
      const pipeline = await pipelineOf(device, { layouts: layout });
      const sampler = samplerOf(device);
      const host = new (holder.WebGLTexture as new () => object)();
      const view = device.fromNative('view', host)!;
      await draw(device, pipeline, view, sampler);
      expect(calls.filter((c) => c.startsWith('bindSampler('))).toEqual([
        `bindSampler(0,${String((device.toNative(sampler) as { __name: string }).__name)})`,
      ]);
      expect(calls.some((c) => c.startsWith('texParameteri('))).toBe(false);
    } finally {
      holder.WebGLTexture = before;
    }
  });
});

describe('two level ranges of one texture in a draw on WebGL2', () => {
  const groupOf = (device: RhiDevice, view: object) =>
    device.createBindGroup(device.createBindGroupLayout(entries), [
      { binding: 0, resource: { view } as never },
      { binding: 1, resource: { sampler: samplerOf(device) } as never },
    ]);

  const drawTwo = async (rangeA: object, rangeB: object | undefined) => {
    const { device } = setup();
    const pipeline = await pipelineOf(device, { layouts: [entries, entries] });
    const t = texture(device, [8, 8], 4);
    const other = texture(device, [8, 8], 4);
    const a = device.createView(t, rangeA);
    const b = rangeB === undefined ? device.createView(other) : device.createView(t, rangeB);
    return () =>
      colourPass(device, {}, (p) => {
        p.setPipeline(pipeline);
        p.setBindGroup(0, groupOf(device, a));
        p.setBindGroup(1, groupOf(device, b));
        p.draw(3);
      });
  };

  it('refuses two different ranges, naming the reason', async () => {
    const run = await drawTwo({ baseMipLevel: 0, mipLevelCount: 2 }, { baseMipLevel: 2 });
    expect(run).toThrow(
      /not supported yet on the WebGL2 tier, because one texture has one level range/,
    );
  });

  it('takes the same range twice, and two textures with different ranges', async () => {
    const same = await drawTwo({ baseMipLevel: 1 }, { baseMipLevel: 1 });
    expect(same).not.toThrow();
    const two = await drawTwo({ baseMipLevel: 1 }, undefined);
    expect(two).not.toThrow();
  });
});

describe('a render pass into a level of a WebGL2 texture', () => {
  const into = (device: RhiDevice, view: object) =>
    device.createCommandEncoder().beginRenderPass({
      colorAttachments: [
        { view: view as never, loadOp: 'load', storeOp: 'store', clearValue: [0, 0, 0, 0] },
      ],
    });

  it('attaches the level of the view and sizes the viewport to it', () => {
    const { device, calls } = setup();
    const t = texture(device, [8, 4], 3);
    into(device, device.createView(t, { baseMipLevel: 1, mipLevelCount: 1 })).end();
    expect(
      calls.filter((c) => /^framebufferTexture2D\(FRAMEBUFFER,COLOR_ATTACHMENT0,/.test(c))[0],
    ).toMatch(/,TEXTURE_2D,texture\d+,1\)$/);
    expect(calls).toContain('viewport(0,0,4,2)');
  });

  it('refuses a view of more than one level as an attachment', () => {
    const { device } = setup();
    const t = texture(device, [8, 4], 3);
    expect(() => into(device, device.createView(t))).toThrow(
      /^A colour attachment of 3 mip levels is not supported yet on the WebGL2 tier/,
    );
  });

  it('refuses a draw that samples the attached level', async () => {
    const { device } = setup();
    const pipeline = await pipelineOf(device, { layouts: [entries] });
    const t = texture(device, [8, 8], 3);
    const group = device.createBindGroup(device.createBindGroupLayout(entries), [
      { binding: 0, resource: { view: device.createView(t) } as never },
      { binding: 1, resource: { sampler: samplerOf(device) } as never },
    ]);
    const pass = into(device, device.createView(t, { baseMipLevel: 1, mipLevelCount: 1 }));
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    expect(() => pass.draw(3)).toThrow(/samples level 1 of a texture that it renders into/);
  });
});
