// Verifies: Rule 11.11, Rule 12.5.

import { describe, expect, it } from 'bun:test';
import { downsample } from '../core/mip-filter.js';
import { fakeGl } from '../rhi/webgl2-fake-gl.js';
import { createDevice } from './device.js';
import type { Texture } from './resources.js';
import { fakeDevice } from './testing/fake-device.js';

const noop = () => undefined;
const LEVEL = (n: number) => ({ baseMipLevel: n, mipLevelCount: 1 });

const pattern = (n: number): Uint8Array =>
  Uint8Array.from({ length: n }, (_, i) => (i * 53 + 17) % 256);

async function chain(t: Texture, levels: number): Promise<number[][]> {
  return Promise.all(
    Array.from({ length: levels }, async (_, l) => Array.from(await t.read({ mipLevel: l }))),
  );
}

function reference(base: Uint8Array, w: number, h: number, channels: number, levels: number) {
  const out = [Array.from(base)];
  let src: ArrayLike<number> = base;
  let [sw, sh] = [w, h];
  for (let l = 1; l < levels; l++) {
    const next = downsample(src, sw, sh, channels, 'unorm');
    out.push(Array.from(next.texels));
    [src, sw, sh] = [next.texels, next.width, next.height];
  }
  return out;
}

describe('generateMipmaps on the CPU tier, the reference of the other two', () => {
  it('fills the levels of a texture of 5 x 3 by the filter rule, as texture.generateMipmaps()', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ size: [5, 3], format: 'rgba8unorm', mipLevelCount: 3 });
      const base = pattern(5 * 3 * 4);
      t.write(base);
      t.generateMipmaps();
      expect(await chain(t, 3)).toEqual(reference(base, 5, 3, 4, 3));
    } finally {
      await device.dispose();
    }
  });

  it('gives 85 for the texels 0, 0, 255 of r8unorm 3 x 1', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ size: [3, 1], format: 'r8unorm', mipLevelCount: 2 });
      t.write(Uint8Array.of(0, 0, 255));
      t.generateMipmaps();
      expect(Array.from(await t.read({ mipLevel: 1 }))).toEqual([85]);
    } finally {
      await device.dispose();
    }
  });

  it('takes the float mean of an r32float texture', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ size: [3, 1], format: 'r32float', mipLevelCount: 2 });
      t.write(Float32Array.of(0.5, 0.25, 1));
      t.generateMipmaps();
      expect(Array.from(await t.readFloats({ mipLevel: 1 }))).toEqual([Math.fround(1.75 / 3)]);
    } finally {
      await device.dispose();
    }
  });

  it('is ordered with the passes of a frame: a pass before it is seen, and a pass after it wins', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ size: [4, 4], format: 'rgba8unorm', mipLevelCount: 3 });
      const frame = device.frame();
      frame.pass({ color: [{ target: t.view(LEVEL(0)), clear: [1, 0, 0, 1] }] }, noop);
      frame.generateMipmaps(t);
      frame.pass({ color: [{ target: t.view(LEVEL(1)), clear: [0, 1, 0, 1] }] }, noop);
      await frame.submit();
      expect(Array.from(await t.read({ mipLevel: 2 }))).toEqual([255, 0, 0, 255]);
      expect(Array.from(await t.read({ mipLevel: 1 })).slice(0, 4)).toEqual([0, 255, 0, 255]);
    } finally {
      await device.dispose();
    }
  });

  it('does nothing for a texture of one level', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ size: [4, 4], format: 'rgba8unorm' });
      t.write(pattern(64));
      t.generateMipmaps();
      device.frame().generateMipmaps(t);
      expect(Array.from(await t.read())).toEqual(Array.from(pattern(64)));
    } finally {
      await device.dispose();
    }
  });

  it.each([
    [
      'rgba8snorm',
      'generateMipmaps(): a rgba8snorm texture is not supported (Rule 11.11): an snorm format is not colour-renderable on every tier, and the blit that fills each level draws into it.',
    ],
    [
      'rgba8uint',
      'generateMipmaps(): a rgba8uint texture is not supported (Rule 11.11): an integer format has no filter, and the mean of integers has no single meaning on every tier.',
    ],
    [
      'rgba16float',
      'generateMipmaps(): a rgba16float texture is not supported yet on the CPU tier (Rule 11.7).',
    ],
  ])('refuses %s with its reason', async (format, text) => {
    const device = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ size: [4, 4], format, mipLevelCount: 2 });
      expect(() => t.generateMipmaps()).toThrow(new TypeError(text));
      expect(() => device.frame().generateMipmaps(t)).toThrow(new TypeError(text));
    } finally {
      await device.dispose();
    }
  });

  it('refuses a destroyed texture and a texture of another device', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    const other = await createDevice({ prefer: ['cpu'] });
    try {
      const t = device.texture({ size: [4, 4], format: 'rgba8unorm', mipLevelCount: 2 });
      const theirs = other.texture({ size: [4, 4], format: 'rgba8unorm', mipLevelCount: 2 });
      expect(() => device.frame().generateMipmaps(theirs)).toThrow(
        /^generateMipmaps\(\) takes a Texture that this device made with device\.texture\(\); got /,
      );
      const taken =
        'generateMipmaps() takes a Texture that this device made with device.texture(); got ';
      expect(() => device.frame().generateMipmaps(t.view() as never)).toThrow(
        new TypeError(`${taken}an object.`),
      );
      expect(() => device.frame().generateMipmaps({} as never)).toThrow(
        new TypeError(`${taken}an object.`),
      );
      t.destroy();
      expect(() => t.generateMipmaps()).toThrow(
        new TypeError(
          'generateMipmaps(): the texture was destroyed; make a new one with device.texture().',
        ),
      );
      expect(() => device.frame().generateMipmaps(t)).toThrow(
        new TypeError(
          'generateMipmaps(): the texture was destroyed; make a new one with device.texture().',
        ),
      );
    } finally {
      await device.dispose();
      await other.dispose();
    }
  });
});

const webgpu = async (features: string[] = []) => {
  const fake = fakeDevice(features);
  Object.assign(fake.device, {
    createTexture: (d: { size: number[]; format: string; mipLevelCount?: number }) => ({
      width: d.size[0],
      height: d.size[1],
      format: d.format,
      mipLevelCount: d.mipLevelCount ?? 1,
      createView: (desc?: object) => ({ desc }),
      destroy() {},
    }),
    createRenderPipeline: (d: object) => (
      fake.pipelines.push({ kind: 'render', descriptor: d }),
      { d }
    ),
  });
  return { fake, device: await createDevice({ device: fake.device }) };
};

type Pass = { colorAttachments: { view: { desc: object }; loadOp: string }[] };

describe('generateMipmaps on the WebGPU tier', () => {
  it('draws one pass for each level 1 and up, each reading the level before through textureLoad', async () => {
    const { fake, device } = await webgpu();
    try {
      const t = device.texture({ size: [8, 8], format: 'rgba8unorm', mipLevelCount: 4 });
      const frame = device.frame();
      frame.generateMipmaps(t);
      const passes = fake.passes as unknown as Pass[];
      expect(passes.map((p) => p.colorAttachments[0]!.view.desc)).toEqual([
        LEVEL(1),
        LEVEL(2),
        LEVEL(3),
      ]);
      expect(fake.groups.map((g) => (g.entries[0]!.resource as { desc: object }).desc)).toEqual([
        LEVEL(0),
        LEVEL(1),
        LEVEL(2),
      ]);
      expect(fake.commands.filter((c) => c === 'draw 3')).toHaveLength(3);
      expect(fake.pipelines).toHaveLength(1);
      expect(fake.modules[0]).toContain('textureLoad(src');
      expect(fake.modules[0]).not.toContain('sampler');
      expect(fake.modules[0]).toContain('round(');
    } finally {
      await device.dispose();
    }
  });

  it('makes one pipeline for each format and caches it for the device', async () => {
    const { fake, device } = await webgpu();
    try {
      const frame = device.frame();
      for (const format of ['rgba8unorm', 'rgba8unorm', 'r32float', 'rgba8unorm', 'r32float'])
        frame.generateMipmaps(device.texture({ size: [4, 4], format, mipLevelCount: 2 }));
      expect(fake.pipelines).toHaveLength(2);
      const float = fake.modules.find((m) => !m.includes('round('))!;
      expect(float).toContain('total / f32(d)');
    } finally {
      await device.dispose();
    }
  });

  it('submits its own frame for texture.generateMipmaps()', async () => {
    const { fake, device } = await webgpu();
    try {
      const t = device.texture({ size: [4, 4], format: 'rgba8unorm', mipLevelCount: 3 });
      t.generateMipmaps();
      expect(fake.passes).toHaveLength(2);
      expect(fake.commands).toContain('submit');
      device.texture({ size: [4, 4], format: 'rgba8unorm' }).generateMipmaps();
      expect(fake.passes).toHaveLength(2);
    } finally {
      await device.dispose();
    }
  });

  it('refuses rg11b10ufloat without its feature, and takes it with the feature', async () => {
    const without = await webgpu();
    const withFeature = await webgpu(['rg11b10ufloat-renderable']);
    try {
      const text =
        'generateMipmaps(): a rg11b10ufloat texture is not supported (Rule 11.11): this WebGPU device lacks the feature rg11b10ufloat-renderable, so the blit that fills each level cannot draw into it.';
      const options = { size: [4, 4], format: 'rg11b10ufloat', mipLevelCount: 2 } as const;
      expect(() => without.device.texture(options).generateMipmaps()).toThrow(new TypeError(text));
      expect(() =>
        withFeature.device.frame().generateMipmaps(withFeature.device.texture(options)),
      ).not.toThrow();
    } finally {
      await without.device.dispose();
      await withFeature.device.dispose();
    }
  });
});

const calls = (fake: ReturnType<typeof fakeGl>, ...names: string[]): string[] =>
  fake.calls.filter((c) => names.some((n) => c.startsWith(`${n}(`)));

async function webgl2(extensions: Record<string, object> = {}) {
  const fake = fakeGl({ extensions });
  return { fake, device: await createDevice({ device: fake.gl }) };
}

describe('the validation scope of texture.generateMipmaps() on the WebGPU tier', () => {
  it('holds each call to its own scope, so two calls in a row keep their own errors', async () => {
    const { fake, device } = await webgpu();
    const scopes: (string | null)[] = [];
    let submits = 0;
    Object.assign(fake.device, {
      pushErrorScope: () => scopes.push(null),
      popErrorScope: async () => {
        const message = scopes.pop();
        return message === null || message === undefined ? null : { message };
      },
    });
    const submit = fake.device.queue.submit;
    fake.device.queue.submit = (buffers) => {
      submits += 1;
      scopes[scopes.length - 1] = `bad submit ${submits}`;
      submit(buffers);
    };
    try {
      const options = { size: [4, 4], format: 'rgba8unorm', mipLevelCount: 2 } as const;
      const a = device.texture(options);
      const b = device.texture(options);
      a.generateMipmaps();
      b.generateMipmaps();
      await new Promise((resolve) => setTimeout(resolve));
      await expect(a.read()).rejects.toThrow('generateMipmaps() did not validate: bad submit 1');
      await expect(b.read()).rejects.toThrow('generateMipmaps() did not validate: bad submit 2');
    } finally {
      await device.dispose();
    }
  });
});

describe('generateMipmaps on the WebGL2 tier', () => {
  it('draws into each level 1 and up through the framebuffer, reading the level before it', async () => {
    const { fake, device } = await webgl2();
    try {
      const t = device.texture({ size: [8, 8], format: 'rgba8unorm', mipLevelCount: 4 });
      const frame = device.frame();
      frame.generateMipmaps(t);
      expect(calls(fake, 'drawArraysInstanced')).toHaveLength(0);
      await frame.submit();
      expect(
        calls(fake, 'framebufferTexture2D')
          .filter((c) => !c.endsWith(',null,0)'))
          .map((c) => c.slice(-2, -1)),
      ).toEqual(['1', '2', '3']);
      expect(calls(fake, 'drawArraysInstanced')).toHaveLength(3);
      expect(
        calls(fake, 'texParameteri').filter((c) => /BASE|33084/.test(c)).length,
      ).toBeGreaterThan(0);
    } finally {
      await device.dispose();
    }
  });

  it('restores the level range of the source texture after each pass', async () => {
    const { fake, device } = await webgl2();
    try {
      const t = device.texture({ size: [4, 4], format: 'rgba8unorm', mipLevelCount: 3 });
      t.generateMipmaps();
      const params = calls(fake, 'texParameteri');
      const last = params.slice(-2);
      expect(last[0]).toMatch(/,0\)$/);
      expect(last[1]).toMatch(/,2\)$/);
    } finally {
      await device.dispose();
    }
  });

  it('does nothing for a texture of one level', async () => {
    const { fake, device } = await webgl2();
    try {
      device.texture({ size: [4, 4], format: 'rgba8unorm' }).generateMipmaps();
      expect(calls(fake, 'drawArraysInstanced')).toHaveLength(0);
    } finally {
      await device.dispose();
    }
  });

  it('refuses a 32-bit float format without EXT_color_buffer_float, and a 16-bit one with neither extension', async () => {
    const none = await webgl2();
    const half = await webgl2({ EXT_color_buffer_half_float: {} });
    const full = await webgl2({ EXT_color_buffer_float: {} });
    try {
      const f32 = { size: [4, 4], format: 'rgba32float', mipLevelCount: 2 } as const;
      const f16 = { ...f32, format: 'rgba16float' } as const;
      expect(() => none.device.texture(f32).generateMipmaps()).toThrow(
        new TypeError(
          'generateMipmaps(): a rgba32float texture is not supported (Rule 11.11): this WebGL2 context lacks EXT_color_buffer_float, so the blit that fills each level cannot draw into it.',
        ),
      );
      expect(() => none.device.texture(f16).generateMipmaps()).toThrow(
        new TypeError(
          'generateMipmaps(): a rgba16float texture is not supported (Rule 11.11): this WebGL2 context has neither EXT_color_buffer_float nor EXT_color_buffer_half_float, so the blit that fills each level cannot draw into it.',
        ),
      );
      expect(() => half.device.texture(f32).generateMipmaps()).toThrow(
        /lacks EXT_color_buffer_float/,
      );
      expect(() => half.device.texture(f16).generateMipmaps()).not.toThrow();
      expect(() => full.device.texture(f32).generateMipmaps()).not.toThrow();
    } finally {
      await none.device.dispose();
      await half.device.dispose();
      await full.device.dispose();
    }
  });

  it('refuses an snorm texture, and a texture of another context', async () => {
    const mine = await webgl2();
    const other = await webgl2();
    try {
      const snorm = mine.device.texture({ size: [4, 4], format: 'rgba8snorm', mipLevelCount: 2 });
      expect(() => snorm.generateMipmaps()).toThrow(
        /^generateMipmaps\(\): a rgba8snorm texture is not supported/,
      );
      const theirs = other.device.texture({ size: [4, 4], format: 'rgba8unorm', mipLevelCount: 2 });
      expect(() => mine.device.frame().generateMipmaps(theirs)).toThrow(
        /^generateMipmaps\(\) takes a Texture that this device made/,
      );
    } finally {
      await mine.device.dispose();
      await other.device.dispose();
    }
  });
});
