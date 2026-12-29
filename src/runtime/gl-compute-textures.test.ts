// Verifies: Rule 11.11.
import { beforeEach, describe, expect, it, vi } from 'bun:test';
import { mock } from 'bun:test';
import * as glComputeModule from '../core/gl-compute.js';
import { dispatched, lastArgs, setup } from './gl-compute-host-harness.js';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';

const compiled = (source: string) => {
  const r = compile(source);
  if (r.diagnostics.some((d) => d.category === 'error')) throw new Error('does not compile');
  return packModule(r.module!, { console: false });
};

const SAMPLED = compiled(`"use typeshade";
declare const photo: texture_2d<f32>;
declare const smp: sampler;
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  out[gid.x] = textureSampleLevel(photo, smp, vec2f(0.5), 0.).y;
}
`);
const LOADED = compiled(`"use typeshade";
declare const photo: texture_2d<f32>;
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  out[gid.x] = textureLoad(photo, vec2i(0), 0).x;
}
`);
const STORED = compiled(`"use typeshade";
declare const img: texture_storage_2d<"r32float", "write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  textureStore(img, vec2i(0), vec4f(1.));
}
`);
const VOLUME = compiled(`"use typeshade";
declare const photo: texture_3d<f32>;
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  out[gid.x] = textureLoad(photo, vec3i(0), 0).x;
}
`);
const STORED_3D = compiled(`"use typeshade";
declare const img: texture_storage_3d<"r32float", "write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  textureStore(img, vec3i(0), vec4f(1.));
}
`);
const CUBE = compiled(`"use typeshade";
declare const photo: texture_cube<f32>;
declare const smp: sampler;
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  out[gid.x] = textureSampleLevel(photo, smp, vec3f(0.5), 0.).x;
}
`);

const glComputeReal = { ...glComputeModule };
mock.module('../core/gl-compute.js', () => ({
  ...glComputeReal,
  runGlCompute: dispatched,
}));

const sampledArgs = () => {
  const textures = lastArgs().textures;
  if (textures === undefined) throw new Error('the dispatch passed no sampled textures');
  return textures;
};
const storedArgs = () => {
  const textures = lastArgs().storageTextures;
  if (textures === undefined) throw new Error('the dispatch passed no storage textures');
  return textures;
};

beforeEach(() => dispatched.mockClear());

describe('a texture of a dispatch on the WebGL2 tier', () => {
  it('is read through the sampler its call passes, else through the nearest clamped one', async () => {
    const sampled = await setup(SAMPLED);
    const photo = sampled.rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    const linear = sampled.rt.sampler({ filter: 'linear' });
    const out = new Float32Array(1);
    const f = sampled.rt.frame();
    f.dispatch(sampled.pipeline, { photo, smp: linear, out }, 1);
    await f.submit();
    expect(sampledArgs()['photo']!.sampler).toBe(sampled.rt.rhi.toNative(linear.sampler as never));
    const loaded = await setup(LOADED);
    const g = loaded.rt.frame();
    g.dispatch(
      loaded.pipeline,
      { photo: loaded.rt.texture({ size: [2, 2], format: 'rgba8unorm' }), out },
      1,
    );
    await g.submit();
    expect(sampledArgs()['photo']!.sampler).toBe(loaded.rt.rhi.toNative(loaded.rt.nearest));
    expect(loaded.rt.nearest).toBe(loaded.rt.nearest);
  });

  it('is made nearest, clamped to the edge on every axis', async () => {
    const { rt, calls } = await setup(SAMPLED);
    void rt.nearest;
    const set = calls.filter((c) => c.startsWith('samplerParameteri('));
    expect(set).toEqual([
      'samplerParameteri(*,TEXTURE_MIN_FILTER,NEAREST)',
      'samplerParameteri(*,TEXTURE_MAG_FILTER,NEAREST)',
      'samplerParameteri(*,TEXTURE_WRAP_S,CLAMP_TO_EDGE)',
      'samplerParameteri(*,TEXTURE_WRAP_T,CLAMP_TO_EDGE)',
      'samplerParameteri(*,TEXTURE_WRAP_R,CLAMP_TO_EDGE)',
    ]);
  });
});

describe('a texture of the dispatch that is not sampled', () => {
  it('takes a storage texture of the runtime with its native texture and its width and height', async () => {
    const { rt, pipeline } = await setup(STORED);
    const img = rt.texture({ size: [3, 2], format: 'r32float', storage: true });
    const f = rt.frame();
    f.dispatch(pipeline, { img } as never, 1);
    await f.submit();
    expect(storedArgs()['img']).toMatchObject({
      texture: (img as unknown as { texture: object }).texture,
      width: 3,
      height: 2,
    });
  });

  it('takes the host own texture of a dimension other than 2D as it is', async () => {
    class HostTexture {}
    vi.stubGlobal('WebGLTexture', HostTexture);
    try {
      const { rt, pipeline } = await setup(VOLUME);
      const own = new HostTexture();
      const f = rt.frame();
      f.dispatch(pipeline, { photo: own, out: new Float32Array(1) } as never, 1);
      await f.submit();
      expect(sampledArgs()['photo']!.texture).toBe(own);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('names TEXTURE_CUBE_MAP for a cube texture given a texture of the runtime', async () => {
    const { rt, pipeline } = await setup(CUBE);
    const photo = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    const smp = rt.sampler({});
    expect(() =>
      rt.frame().dispatch(pipeline, { photo, smp, out: new Float32Array(1) } as never, 1),
    ).toThrow('takes a WebGLTexture made for TEXTURE_CUBE_MAP');
  });
});

describe('a texture of the runtime that does not fit the binding of a dispatch is refused', () => {
  it.each([['texture_2d_array<f32>', 'vec2i(0), 0', 'TEXTURE_2D_ARRAY']])(
    'names the target a %s is made for',
    async (type, at, target) => {
      const { rt, pipeline } = await setup(
        compiled(`"use typeshade";
declare const photo: ${type};
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  out[gid.x] = textureLoad(photo, ${at}, 0).x;
}
`),
      );
      const photo = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
      expect(() => rt.frame().dispatch(pipeline, { photo, out: new Float32Array(1) }, 1)).toThrow(
        `binding "photo" (${type}) takes a WebGLTexture made for ${target}: a Texture of the WebGL2 runtime is 2D or 3D.`,
      );
    },
  );

  it('refuses a storage texture array, which no Texture of the runtime is', async () => {
    const { rt, pipeline } = await setup(
      compiled(`"use typeshade";
declare const img: texture_storage_2d_array<"r32float", "write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  textureStore(img, vec2i(0), 0, vec4f(1.));
}
`),
    );
    const img = rt.texture({ size: [2, 2], format: 'r32float', storage: true });
    expect(() => rt.frame().dispatch(pipeline, { img } as never, 1)).toThrow(
      'is an array, and a Texture of the WebGL2 runtime is 2D or 3D: the WebGL2 tier binds a texture_storage_2d_array to no texture yet.',
    );
  });
});

describe('a TextureView of a dispatch on the WebGL2 tier (change 0177, M3)', () => {
  const LEVELS = { size: [8, 8], format: 'rgba8unorm', mipLevelCount: 4 } as const;
  const TWO = compiled(`"use typeshade";
declare const a: texture_2d<f32>;
declare const b: texture_2d<f32>;
declare const smp: sampler;
declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  out[gid.x] = textureSampleLevel(a, smp, vec2f(0.5), 0.).y + textureSampleLevel(b, smp, vec2f(0.5), 0.).y;
}
`);

  const submit = async (
    s: Awaited<ReturnType<typeof setup>>,
    bindings: Record<string, unknown>,
  ): Promise<void> => {
    const f = s.rt.frame();
    f.dispatch(s.pipeline, bindings as never, 1);
    await f.submit();
  };

  it('is sampled over its range, through the mip sampler of a sampler that has one', async () => {
    const s = await setup(SAMPLED);
    const photo = s.rt.texture(LEVELS);
    const smp = s.rt.sampler({ filter: 'linear', mipmapFilter: 'linear' });
    const out = new Float32Array(1);
    await submit(s, { photo: photo.view({ baseMipLevel: 1, mipLevelCount: 2 }), smp, out });
    const given = sampledArgs()['photo']!;
    expect(given.range).toEqual({ base: 1, count: 2 });
    expect(given.sampler).not.toBe(s.rt.rhi.toNative(smp.sampler as never));
    await submit(s, { photo, smp, out });
    expect(sampledArgs()['photo']!.range).toEqual({ base: 0, count: 4 });
  });

  it('gives a texture of one level the non-mip sampler and no range', async () => {
    const s = await setup(SAMPLED);
    const photo = s.rt.texture({ size: [8, 8], format: 'rgba8unorm' });
    const smp = s.rt.sampler({ filter: 'linear', mipmapFilter: 'linear' });
    await submit(s, { photo: photo.view(), smp, out: new Float32Array(1) });
    const given = sampledArgs()['photo']!;
    expect(given.range).toBeUndefined();
    expect(given.sampler).toBe(s.rt.rhi.toNative(smp.sampler as never));
  });

  it('refuses two different ranges of one texture, and takes the same range twice', async () => {
    const s = await setup(TWO);
    const t = s.rt.texture(LEVELS);
    const smp = s.rt.sampler({});
    const out = new Float32Array(1);
    const first = t.view({ baseMipLevel: 0, mipLevelCount: 2 });
    await submit(s, { a: first, b: t.view({ baseMipLevel: 0, mipLevelCount: 2 }), smp, out });
    await expect(
      submit(s, { a: first, b: t.view({ baseMipLevel: 2, mipLevelCount: 1 }), smp, out }),
    ).rejects.toThrow(
      'binds levels 0+2 and 2+1 of one texture: two different level ranges of one texture are not supported yet on the WebGL2 tier, because one texture has one level range.',
    );
    await submit(s, { a: first, b: s.rt.texture(LEVELS).view({ baseMipLevel: 2 }), smp, out });
  });

  it('is a storage texture of one level, with the size of that level', async () => {
    const s = await setup(STORED);
    const img = s.rt.texture({ ...LEVELS, format: 'r32float', storage: true });
    await submit(s, { img: img.view({ baseMipLevel: 2, mipLevelCount: 1 }) });
    expect(storedArgs()['img']).toMatchObject({ width: 2, height: 2, level: 2, levels: 4 });
    await submit(s, { img: s.rt.texture({ size: [3, 2], format: 'r32float', storage: true }) });
    expect(storedArgs()['img']).toMatchObject({ width: 3, height: 2, level: 0, levels: 1 });
    await expect(submit(s, { img: img.view({ mipLevelCount: 2 }) })).rejects.toThrow(
      'binding "img" (texture_storage_2d<r32float, write>) takes a view of one mip level; this TextureView has 2 mip levels. Make it with view({ baseMipLevel, mipLevelCount: 1 }) (Rule 11.11).',
    );
  });
});

describe('a 3D texture of the runtime in a dispatch (change 0226)', () => {
  const VOLUME_SIZE = { size: [5, 3, 4], dimension: '3d', format: 'r32float' } as const;
  const FLAT = { size: [5, 3], format: 'r32float', storage: true } as const;

  it('is a storage texture with its width, height and depth', async () => {
    const { rt, pipeline } = await setup(STORED_3D);
    const img = rt.texture({ ...VOLUME_SIZE, storage: true });
    const f = rt.frame();
    f.dispatch(pipeline, { img }, 1);
    await f.submit();
    expect(storedArgs()['img']).toMatchObject({
      texture: (img as unknown as { texture: object }).texture,
      width: 5,
      height: 3,
      layers: 4,
    });
  });

  it('is a sampled texture as it is, and through a view', async () => {
    const { rt, pipeline } = await setup(VOLUME);
    const photo = rt.texture(VOLUME_SIZE);
    for (const given of [photo, photo.view()]) {
      const f = rt.frame();
      f.dispatch(pipeline, { photo: given, out: new Float32Array(1) } as never, 1);
      await f.submit();
      expect(sampledArgs()['photo']!.texture).toBe(
        (photo as unknown as { texture: object }).texture,
      );
    }
  });

  it('is refused as its own .texture too, on the other dimension', async () => {
    const out = new Float32Array(1);
    const sampled3 = await setup(VOLUME);
    const picture = sampled3.rt.texture({ size: [5, 3], format: 'r32float' });
    expect(() =>
      sampled3.rt.frame().dispatch(sampled3.pipeline, { photo: picture.texture, out } as never, 1),
    ).toThrow('binding "photo" (texture_3d<f32>) takes a 3d texture; this one is 2d.');
    const sampled = await setup(LOADED);
    const solid = sampled.rt.texture(VOLUME_SIZE);
    expect(() =>
      sampled.rt.frame().dispatch(sampled.pipeline, { photo: solid.texture, out } as never, 1),
    ).toThrow('binding "photo" (texture_2d<f32>) takes a 2d texture; this one is 3d.');
  });

  it('is refused on a 2D binding, and a 2D one is refused on a 3D binding', async () => {
    const stored3 = await setup(STORED_3D);
    const flat = stored3.rt.texture(FLAT);
    for (const img of [flat, flat.view()])
      expect(() => stored3.rt.frame().dispatch(stored3.pipeline, { img } as never, 1)).toThrow(
        'binding "img" (texture_storage_3d<r32float, write>) takes a 3d texture; this one is 2d.',
      );
    const stored = await setup(STORED);
    const volume = stored.rt.texture({ ...VOLUME_SIZE, storage: true });
    for (const img of [volume, volume.view()])
      expect(() => stored.rt.frame().dispatch(stored.pipeline, { img } as never, 1)).toThrow(
        'binding "img" (texture_storage_2d<r32float, write>) takes a 2d texture; this one is 3d.',
      );
    const sampled3 = await setup(VOLUME);
    const picture = sampled3.rt.texture({ size: [5, 3], format: 'r32float' });
    expect(() =>
      sampled3.rt
        .frame()
        .dispatch(sampled3.pipeline, { photo: picture, out: new Float32Array(1) } as never, 1),
    ).toThrow('binding "photo" (texture_3d<f32>) takes a 3d texture; this one is 2d.');
    expect(() =>
      sampled3.rt
        .frame()
        .dispatch(
          sampled3.pipeline,
          { photo: picture.view(), out: new Float32Array(1) } as never,
          1,
        ),
    ).toThrow('takes a 3d texture; this one is 2d.');
    const sampled = await setup(LOADED);
    const solid = sampled.rt.texture(VOLUME_SIZE);
    expect(() =>
      sampled.rt
        .frame()
        .dispatch(sampled.pipeline, { photo: solid, out: new Float32Array(1) } as never, 1),
    ).toThrow('binding "photo" (texture_2d<f32>) takes a 2d texture; this one is 3d.');
    expect(() =>
      sampled.rt
        .frame()
        .dispatch(sampled.pipeline, { photo: solid.view(), out: new Float32Array(1) } as never, 1),
    ).toThrow('takes a 2d texture; this one is 3d.');
  });
});
