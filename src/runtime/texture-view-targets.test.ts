import { describe, expect, it } from 'bun:test';
import { recordingRhi } from '../rhi/recording-rhi.js';
import { fakeGl } from '../rhi/webgl2-fake-gl.js';
import { createDevice } from './device.js';
import { boundResource } from './bound-resource.js';
import { viewOf, textureOf } from './gl-draw/draw-handles.js';
import { GlDrawing } from './gl-draw/drawing.js';
import { GlTextureImpl } from './gl-draw/texture.js';
import { recordPass } from './gl-draw/record-pass.js';
import { storageOf } from './gl/binding-values.js';
import { TextureImpl, type Texture } from './resources.js';
import { fakeDevice } from './testing/fake-device.js';

const BASE = { size: [8, 8], format: 'rgba8unorm', mipLevelCount: 4 } as const;
const LEVEL = (n: number) => ({ baseMipLevel: n, mipLevelCount: 1 });
const noop = () => undefined;

const TWO_LEVELS = (where: string) =>
  `${where} takes a view of one mip level; this TextureView has 2 mip levels. Make it with view({ baseMipLevel, mipLevelCount: 1 }) (Rule 11.11).`;
const FOREIGN = (where: string) =>
  `${where} takes a TextureView of a Texture that this device made.`;

const webgpu = async () => {
  const fake = fakeDevice();
  Object.assign(fake.device, {
    createTexture: (d: { size: number[]; format: string; mipLevelCount?: number }) => ({
      width: d.size[0],
      height: d.size[1],
      format: d.format,
      mipLevelCount: d.mipLevelCount ?? 1,
      createView: (desc?: object) => ({ desc }),
      destroy() {},
    }),
  });
  return { fake, device: await createDevice({ device: fake.device }) };
};

type Attachments = {
  colorAttachments: { view: { desc?: object } }[];
  depthStencilAttachment?: { view: { desc?: object } };
};

describe('a TextureView as a pass target on the WebGPU tier', () => {
  it('is one level of the texture, as a colour target and as a depth target', async () => {
    const { fake, device } = await webgpu();
    try {
      const t = device.texture(BASE);
      const depth = device.texture({ ...BASE, format: 'depth24plus' });
      const frame = device.frame();
      frame.pass({ color: [t.view(LEVEL(1))] }, noop);
      frame.pass({ color: [{ target: t.view(LEVEL(2)), clear: [1, 0, 0, 1] }] }, noop);
      frame.pass({ color: [t.view(LEVEL(1))], depth: depth.view(LEVEL(1)) }, noop);
      frame.pass({ color: [], depth: { target: depth.view(LEVEL(3)), clear: 0.5 } }, noop);
      const [a, b, c, d] = fake.passes as unknown as Attachments[];
      expect(a!.colorAttachments[0]!.view.desc).toEqual(LEVEL(1));
      expect(b!.colorAttachments[0]!.view.desc).toEqual(LEVEL(2));
      expect(c!.depthStencilAttachment!.view.desc).toEqual(LEVEL(1));
      expect(d!.depthStencilAttachment!.view.desc).toEqual(LEVEL(3));
    } finally {
      await device.dispose();
    }
  });

  it('gives the pass the size of the level, so a scissor is clamped to it', async () => {
    const { fake, device } = await webgpu();
    try {
      const t = device.texture(BASE);
      const frame = device.frame();
      frame.pass({ color: [t.view(LEVEL(1))] }, (pass) => pass.setScissorRect(0, 0, 8, 8));
      frame.pass({ color: [t.view(LEVEL(0))] }, (pass) => pass.setScissorRect(0, 0, 8, 8));
      expect(fake.commands.filter((c) => c.startsWith('setScissorRect'))).toEqual([
        'setScissorRect 0 0 4 4',
        'setScissorRect 0 0 8 8',
      ]);
    } finally {
      await device.dispose();
    }
  });

  it('refuses a view of more than one level, and a view of another device texture', async () => {
    const { device } = await webgpu();
    const other = await createDevice({ device: fakeGl().gl });
    try {
      const t = device.texture(BASE);
      const frame = device.frame();
      const two = t.view({ mipLevelCount: 2 });
      expect(() => frame.pass({ color: [two] }, noop)).toThrow(
        new TypeError(TWO_LEVELS('pass(): colour target 0')),
      );
      expect(() => frame.pass({ color: [{ target: two }] }, noop)).toThrow(
        new TypeError(TWO_LEVELS('pass(): colour target 0')),
      );
      expect(() => frame.pass({ color: [], depth: two }, noop)).toThrow(
        new TypeError(TWO_LEVELS('pass(): the depth target')),
      );
      const foreign = other.texture(BASE).view(LEVEL(1));
      expect(() => frame.pass({ color: [foreign] }, noop)).toThrow(
        new TypeError(FOREIGN('pass(): colour target 0')),
      );
      expect(() => frame.pass({ color: [t.view({ baseMipLevel: 3 })] }, noop)).not.toThrow();
    } finally {
      await device.dispose();
      await other.dispose();
    }
  });
});

describe('a TextureView as a binding on the WebGPU tier', () => {
  const sampled = { resource: {} } as never;
  const storage = { resource: { storageFormat: 'rgba8unorm' } } as never;
  const texture = () => new TextureImpl(recordingRhi().rhi, { ...BASE, storage: true });

  it('is sampled over any range of levels', () => {
    const t = texture();
    const whole = boundResource(t.view(), 'Binding tex', sampled) as { view: { desc?: object } };
    const range = boundResource(t.view({ baseMipLevel: 1, mipLevelCount: 2 }), 'b', sampled);
    expect(whole.view).toBe((boundResource(t, 'b', sampled) as { view: object }).view);
    expect((range as { view: { desc?: object } }).view.desc).toEqual({
      baseMipLevel: 1,
      mipLevelCount: 2,
    });
  });

  it('is a storage texture of exactly one level', () => {
    const t = texture();
    expect(
      (boundResource(t.view(LEVEL(2)), 'Binding dst', storage) as { view: { desc?: object } }).view
        .desc,
    ).toEqual(LEVEL(2));
    expect(() => boundResource(t.view({ mipLevelCount: 2 }), 'Binding dst', storage)).toThrow(
      new TypeError(TWO_LEVELS('Binding dst')),
    );
  });

  it('is refused when it is a view of a texture that this device did not make', () => {
    const view = { texture: {}, baseMipLevel: 0, mipLevelCount: 1 };
    Object.setPrototypeOf(view, Object.getPrototypeOf(texture().view()));
    expect(() => boundResource(view, 'Binding tex', sampled)).toThrow(
      new TypeError(FOREIGN('Binding tex')),
    );
  });

  it('keeps the same view for the same range', () => {
    const t = texture();
    const a = boundResource(t.view(LEVEL(1)), 'b', sampled);
    const b = boundResource(t.view(LEVEL(1)), 'b', sampled);
    expect(a).toEqual(b);
    expect((a as { view: object }).view).toBe((b as { view: object }).view);
  });
});

describe('a TextureView as a pass target on the WebGL2 tier', () => {
  const setup = () => {
    const rec = recordingRhi();
    const d = new GlDrawing(rec.rhi);
    const colour = new GlTextureImpl(d, BASE);
    const depth = new GlTextureImpl(d, { ...BASE, format: 'depth24plus' });
    return { rec, d, colour, depth };
  };
  const run = (d: GlDrawing, targets: object) => recordPass(d, targets as never, noop)();

  it('attaches the level of a colour view and of a depth view', async () => {
    const { rec, d, colour, depth } = setup();
    await run(d, { color: [colour.view(LEVEL(1))], depth: depth.view(LEVEL(1)) });
    const desc = rec.passDescs[0]!;
    expect((desc.colorAttachments[0]!.view as unknown as { desc: object }).desc).toEqual(LEVEL(1));
    expect((desc.depthStencilAttachment!.view as unknown as { desc: object }).desc).toEqual(
      LEVEL(1),
    );
    await run(d, {
      color: [{ target: colour.view(LEVEL(3)) }],
      depth: { target: depth.view(LEVEL(3)) },
    });
    expect(
      (rec.passDescs[1]!.colorAttachments[0]!.view as unknown as { desc: object }).desc,
    ).toEqual(LEVEL(3));
  });

  it('has the size of the level, so a view of level 1 and a texture of level 0 differ in size', () => {
    const { d, colour, depth } = setup();
    expect(() =>
      run(d, { color: [colour.view(LEVEL(1))], depth: depth.view(LEVEL(1)) }),
    ).not.toThrow();
    const full = new GlTextureImpl(d, { size: [4, 4], format: 'depth24plus' });
    expect(() => run(d, { color: [colour.view(LEVEL(1))], depth: full })).not.toThrow();
    expect(() => run(d, { color: [colour.view(LEVEL(1))], depth: depth.view(LEVEL(0)) })).toThrow(
      new TypeError('pass(): every attachment of a pass has one size.'),
    );
  });

  it('refuses a view of more than one level and a view of a texture of another device', () => {
    const { d, colour, depth } = setup();
    const two = colour.view({ mipLevelCount: 2 });
    expect(() => run(d, { color: [two] })).toThrow(
      new TypeError(TWO_LEVELS('pass(): colour target 0')),
    );
    expect(() => run(d, { color: [], depth: depth.view({ mipLevelCount: 2 }) })).toThrow(
      new TypeError(TWO_LEVELS('pass(): the depth target')),
    );
    const foreign = new TextureImpl(recordingRhi().rhi, BASE).view(LEVEL(1));
    expect(() => run(d, { color: [foreign] })).toThrow(
      new TypeError(FOREIGN('pass(): colour target 0')),
    );
  });
});

describe('a TextureView as a binding on the WebGL2 tier', () => {
  const setup = () => {
    const rec = recordingRhi();
    const t = new GlTextureImpl(new GlDrawing(rec.rhi), { ...BASE, storage: true });
    return { rec, t };
  };

  it('is the texture handle, and a sampled view carries its range', () => {
    const { rec, t } = setup();
    expect(textureOf(rec.rhi, t.view(LEVEL(2)), 'Binding tex')).toBe(t.handle);
    expect(viewOf(rec.rhi, t.view({ baseMipLevel: 1, mipLevelCount: 2 }), 'Binding tex')).toEqual(
      expect.objectContaining({ desc: { baseMipLevel: 1, mipLevelCount: 2 } }),
    );
    expect(viewOf(rec.rhi, t, 'Binding tex')).toEqual(expect.objectContaining({ of: t.handle }));
  });

  it('is a storage texture of one level, with the size of that level', () => {
    const { t } = setup();
    const binding = { resource: { textureDim: '2d', storageFormat: 'rgba8unorm' } } as never;
    expect(storageOf(t.view(LEVEL(2)), binding, 'Binding dst')).toMatchObject({
      width: 2,
      height: 2,
      level: 2,
      levels: 4,
    });
    expect(() => storageOf(t.view({ mipLevelCount: 2 }), binding, 'Binding dst')).toThrow(
      new TypeError(TWO_LEVELS('Binding dst')),
    );
    const foreign = new TextureImpl(recordingRhi().rhi, BASE).view(LEVEL(1));
    expect(() => storageOf(foreign, binding, 'Binding dst')).toThrow(
      new TypeError(FOREIGN('Binding dst')),
    );
  });

  it('takes a texture of the WebGL2 runtime on its own device', async () => {
    const { gl } = fakeGl();
    const device = await createDevice({ device: gl });
    try {
      const t: Texture = device.texture(BASE);
      expect(() => device.frame().pass({ color: [t.view(LEVEL(1))] }, noop)).not.toThrow();
    } finally {
      await device.dispose();
    }
  });
});

describe('a TextureView as a pass target on the CPU tier, read back by level', () => {
  const pixels = (bytes: Uint8Array): number[] => Array.from(bytes.subarray(0, 4));

  it('renders into level 0 and level 1 by views, and read({ mipLevel }) reads each back', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ size: [4, 4], format: 'rgba8unorm', mipLevelCount: 3 });
      const frame = device.frame();
      frame.pass({ color: [{ target: t.view(LEVEL(0)), clear: [1, 0, 0, 1] }] }, noop);
      frame.pass({ color: [{ target: t.view(LEVEL(1)), clear: [0, 1, 0, 1] }] }, noop);
      await frame.submit();
      const level0 = await t.read({ mipLevel: 0 });
      const level1 = await t.read({ mipLevel: 1 });
      expect(level0.length).toBe(4 * 4 * 4);
      expect(level1.length).toBe(2 * 2 * 4);
      expect(pixels(level0)).toEqual([255, 0, 0, 255]);
      expect(pixels(level1)).toEqual([0, 255, 0, 255]);
      expect(Array.from(await t.read({ mipLevel: 2 }))).toEqual([0, 0, 0, 0]);
    } finally {
      await device.dispose();
    }
  });

  it('refuses a view of two levels and a Texture of several levels, and takes a texture of one', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ size: [4, 4], format: 'rgba8unorm', mipLevelCount: 3 });
      expect(() => device.frame().pass({ color: [t.view({ mipLevelCount: 2 })] }, noop)).toThrow(
        new TypeError(TWO_LEVELS('pass(): colour target 0')),
      );
      expect(() => device.frame().pass({ color: [t] }, noop)).toThrow(
        new TypeError(
          'pass(): colour target 0 takes one mip level; this Texture has 3 mip levels. Pass texture.view({ baseMipLevel, mipLevelCount: 1 }) for the level (Rule 11.11).',
        ),
      );
      const one = device.texture({ size: [4, 4], format: 'rgba8unorm' });
      expect(() => device.frame().pass({ color: [one] }, noop)).not.toThrow();
      expect(() => device.frame().pass({ color: [one.view()] }, noop)).not.toThrow();
    } finally {
      await device.dispose();
    }
  });
});

describe('a TextureView of a texture of another device of the same tier is refused', () => {
  it('on two WebGPU devices, as a pass target and as a binding', async () => {
    const mine = await webgpu();
    const other = await webgpu();
    try {
      const theirs = other.device.texture(BASE).view(LEVEL(1));
      expect(() => mine.device.frame().pass({ color: [theirs] }, noop)).toThrow(
        new TypeError(FOREIGN('pass(): colour target 0')),
      );
      const own = mine.device.texture(BASE).view(LEVEL(1));
      expect(() => mine.device.frame().pass({ color: [own] }, noop)).not.toThrow();
      const rhi = recordingRhi().rhi;
      const t = new TextureImpl(rhi, BASE);
      const view = t.view(LEVEL(1));
      const sampled = { resource: {} } as never;
      expect(() => boundResource(view, 'Binding tex', sampled, recordingRhi().rhi)).toThrow(
        new TypeError(FOREIGN('Binding tex')),
      );
      expect(boundResource(view, 'Binding tex', sampled, rhi)).toHaveProperty('view');
    } finally {
      await mine.device.dispose();
      await other.device.dispose();
    }
  });

  it('on two WebGL2 contexts, as a pass target, a texture and a storage texture', async () => {
    const mine = await createDevice({ device: fakeGl().gl });
    const other = await createDevice({ device: fakeGl().gl });
    try {
      const theirs = other.texture(BASE).view(LEVEL(1));
      expect(() => mine.frame().pass({ color: [theirs] }, noop)).toThrow(
        new TypeError(FOREIGN('pass(): colour target 0')),
      );
      expect(() =>
        mine.frame().pass({ color: [mine.texture(BASE).view(LEVEL(1))] }, noop),
      ).not.toThrow();
    } finally {
      await mine.dispose();
      await other.dispose();
    }
    const a = recordingRhi().rhi;
    const b = recordingRhi().rhi;
    const t = new GlTextureImpl(new GlDrawing(a), { ...BASE, storage: true });
    const view = t.view(LEVEL(1));
    const binding = { resource: { textureDim: '2d', storageFormat: 'rgba8unorm' } } as never;
    expect(() => textureOf(b, view, 'Binding tex')).toThrow(new TypeError(FOREIGN('Binding tex')));
    expect(textureOf(a, view, 'Binding tex')).toBe(t.handle);
    expect(() => storageOf(view, binding, 'Binding dst', b)).toThrow(
      new TypeError(FOREIGN('Binding dst')),
    );
    expect(storageOf(view, binding, 'Binding dst', a)).toMatchObject({ level: 1 });
  });
});

describe('a value that is no texture passes through boundResource', () => {
  it('is left to the caller', () => {
    const sampled = { resource: {} } as never;
    expect(boundResource({}, 'Binding tex', sampled)).toBeUndefined();
    expect(boundResource(7, 'Binding tex', sampled)).toBeUndefined();
  });
});
