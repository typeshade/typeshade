// Verifies: Rule 11.11.
import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import { createTypeshadeLanguageService } from '../language-service/index.js';
import { fakeGl, type FakeGlOptions } from '../rhi/webgl2-fake-gl.js';
import { CPU_MEMORY } from '../core/cpu-texture.js';
import { GlRuntimeImpl } from './gl.js';
import type { Texture, TextureOptions } from './resources.js';

const SIZE = [5, 3, 4] as const;
const VOLUME: TextureOptions = { size: SIZE, dimension: '3d', format: 'rgba8unorm' };

const DRAW = `"use typeshade";
declare const solid: texture_3d<f32>;
declare const smp: sampler;
@vertex export function vs(vi: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(vi), 0., 0., 1.);
}
@fragment export function fs(): location<0, vec4> {
  return textureSample(solid, smp, vec3(0.5));
}
`;

const FLAT_DRAW = DRAW.replace('texture_3d<f32>', 'texture_2d<f32>').replace(
  'vec3(0.5)',
  'vec2(0.5)',
);

function packed(source: string) {
  const fileName = 'volume.shade.ts';
  const result = compile(source, { fileName });
  const service = createTypeshadeLanguageService();
  service.openDocument(fileName, source);
  expect([...result.diagnostics, ...service.getDiagnostics(fileName)]).toEqual([]);
  return packModule(result.module!);
}

function open(options: FakeGlOptions = {}) {
  const fake = fakeGl(options);
  return { ...fake, rt: new GlRuntimeImpl(fake.gl) };
}

describe('a 3D texture of the WebGL2 program runtime (change 0226)', () => {
  it('is made at the three sides, and resize() keeps the depth', () => {
    const { rt, of } = open();
    const t = rt.texture(VOLUME);
    t.resize(7, 6);
    expect(of('texStorage3D')).toEqual([
      'texStorage3D(TEXTURE_3D,1,RGBA8,5,3,4)',
      'texStorage3D(TEXTURE_3D,1,RGBA8,7,6,4)',
    ]);
    expect([t.width, t.height, t.mipLevelCount]).toEqual([7, 6, 1]);
  });

  it('has a depth of 1 where the size gives two sides', () => {
    const { rt, of } = open();
    rt.texture({ size: [2, 2], dimension: '3d', format: 'rgba8unorm' });
    expect(of('texStorage3D')).toEqual(['texStorage3D(TEXTURE_3D,1,RGBA8,2,2,1)']);
  });

  it('is refused with more than one mip level, and an array texture is refused', () => {
    const { rt } = open();
    expect(() => rt.texture({ ...VOLUME, mipLevelCount: 2 })).toThrow(
      'mipLevelCount 2 on a layered or 3D texture is not supported yet (Rule 11.11)',
    );
    const array =
      'texture(): an array or a 1D texture is not supported yet on the WebGL2 tier (Rule 11.11); it makes a 2D texture of one layer or a 3D texture.';
    expect(() => rt.texture({ size: SIZE, format: 'rgba8unorm' })).toThrow(array);
    expect(() => rt.texture({ size: SIZE, dimension: '1d' as never, format: 'r8unorm' })).toThrow(
      array,
    );
  });

  it('refuses write() in the words WebGPU gives', () => {
    const { rt } = open();
    expect(() => rt.texture(VOLUME).write(new Uint8Array(60))).toThrow(
      'write(): a 3D texture is not supported yet. A layer of a 3D texture is a depth slice, which this slice does not write.',
    );
  });

  it('reads the first slice, and refuses a layer past it', async () => {
    const { rt, of } = open();
    const t = rt.texture(VOLUME);
    expect((await t.read()).length).toBe(5 * 3 * 4);
    expect(of('framebufferTextureLayer')).toEqual([
      expect.stringMatching(
        /^framebufferTextureLayer\(READ_FRAMEBUFFER,COLOR_ATTACHMENT0,.*,0,0\)$/,
      ),
    ]);
    await expect(t.read({ layer: 1 })).rejects.toThrow(
      'read(): a layer of a 3D texture is not supported yet.',
    );
  });

  it('is no 2D texture of a kernel call', async () => {
    const { rt } = open();
    const t = rt.texture(VOLUME) as Texture & { [CPU_MEMORY](): Promise<unknown> };
    await expect(t[CPU_MEMORY]()).rejects.toThrow(
      "A 3D texture is not supported yet as a kernel function's texture, which is 2D (Rule 8.23).",
    );
  });

  it('is no target of a pass', () => {
    const { rt } = open();
    const target = rt.texture(VOLUME);
    for (const given of [target, target.view()])
      expect(() => rt.frame().pass({ color: [given] }, () => undefined)).toThrow(
        'pass(): colour target 0 is a 3D texture; a pass into a slice of one is not supported yet on the WebGL2 tier (Rule 11.11).',
      );
  });

  it('has no mip level for generateMipmaps() to fill, as on the other tiers', () => {
    const { rt, of } = open();
    const t = rt.texture(VOLUME);
    const before = of('bindTexture', 'texStorage2D', 'texStorage3D', 'drawArrays').length;
    t.generateMipmaps();
    rt.frame().generateMipmaps(t);
    expect(of('bindTexture', 'texStorage2D', 'texStorage3D', 'drawArrays')).toHaveLength(before);
  });
});

describe('a draw and a 3D texture on the WebGL2 program runtime (change 0226)', () => {
  const render = async (source: string) => {
    const made = open();
    const manifest = packed(source);
    expect(manifest.gl?.draws?.['fs']).not.toHaveProperty('none');
    const pipeline = await made.rt.load(manifest).render({ targets: ['rgba8unorm'] });
    const target = made.rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    const smp = made.rt.sampler({ filter: 'linear' });
    const draw = async (solid: unknown): Promise<void> => {
      const f = made.rt.frame();
      f.pass({ color: [target] }, (p) => p.draw(pipeline, { solid, smp } as never, { count: 3 }));
      await f.submit();
    };
    return { ...made, draw };
  };

  it('binds it as TEXTURE_3D', async () => {
    const { rt, calls, draw } = await render(DRAW);
    const solid = rt.texture(VOLUME);
    calls.length = 0;
    await draw(solid);
    expect(calls.filter((c) => c.startsWith('bindTexture('))).toEqual([
      expect.stringMatching(/^bindTexture\(TEXTURE_3D,/),
    ]);
  });

  it('is refused on a 2D binding, and a 2D one is refused on a 3D binding', async () => {
    const volume = await render(DRAW);
    await expect(
      volume.draw(volume.rt.texture({ size: [2, 2], format: 'rgba8unorm' })),
    ).rejects.toThrow('takes a 3d texture; this one is 2d.');
    const flat = await render(FLAT_DRAW);
    await expect(flat.draw(flat.rt.texture(VOLUME))).rejects.toThrow(
      'takes a 2d texture; this one is 3d.',
    );
  });
});
