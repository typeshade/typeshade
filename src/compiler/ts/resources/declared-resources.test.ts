import { describe, expect, it } from 'bun:test';
import { compile, type CompileOptions } from '../compile.js';
import { reflect } from '../../../core/reflect.js';
import { packModule } from '../pack.js';
import { bothTake } from '../../../testing/both-halves.js';

const REPRO = `"use typeshade";
declare const distances: texture_2d_array<f32>;
declare const bits: texture_2d_array<u32>;
declare const smooth: sampler;
interface Out { color: location<0, vec4> }
@fragment export function fs(p: builtin<"position">): Out {
  const uv = vec2(p.x, p.y);
  const d = textureSample(distances, smooth, uv, 0);
  const b = textureLoad(bits, vec2i(0), 0, 0);
  return { color: vec4(d.x, f32(b.x), 0., 1.) };
}
`;

const LINEAR = {
  magFilter: 'linear',
  minFilter: 'linear',
  addressModeU: 'clamp-to-edge',
  addressModeV: 'clamp-to-edge',
  addressModeW: 'clamp-to-edge',
} as const;

const GOOD: NonNullable<CompileOptions['resources']> = {
  distances: { format: 'rgba8unorm' },
  bits: { format: 'r32uint' },
  smooth: LINEAR,
};

const messages = (resources: NonNullable<CompileOptions['resources']>, source = REPRO): string[] =>
  compile(source, { resources })
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code}: ${d.message}`);

describe('a resource declaration (change 0181)', () => {
  it('leaves the source valid in the editor and the compiler', () => {
    bothTake(REPRO);
  });

  it('is reported by reflect() on the texture and the sampler', () => {
    const r = compile(REPRO, { resources: GOOD });
    expect(r.diagnostics).toEqual([]);
    const entries = Object.fromEntries(
      reflect(r.module).bindGroups[0]!.entries.map((e) => [e.name, e]),
    );
    expect(entries.distances).toMatchObject({ sampleType: 'float', textureFormat: 'rgba8unorm' });
    expect(entries.bits).toMatchObject({ sampleType: 'uint', textureFormat: 'r32uint' });
    expect(entries.smooth!.samplerState).toEqual({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'nearest',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      addressModeW: 'clamp-to-edge',
      lodMinClamp: 0,
      lodMaxClamp: 32,
      maxAnisotropy: 1,
    });
    expect(entries.smooth).not.toHaveProperty('textureFormat');
  });

  it('reports nothing new for a module with no declaration', () => {
    const r = compile(REPRO);
    for (const e of reflect(r.module).bindGroups[0]!.entries) {
      expect(e).not.toHaveProperty('textureFormat');
      expect(e).not.toHaveProperty('samplerState');
    }
  });

  it('leaves the emitted WGSL and GLSL as they are', () => {
    const plain = compile(REPRO);
    const declared = compile(REPRO, { resources: GOOD });
    expect(declared.wgsl).toBe(plain.wgsl);
    expect(declared.glsl).toEqual(plain.glsl);
  });

  it('reaches the manifest, which keeps its bytes when repacked', () => {
    const r = compile(REPRO, { resources: GOOD });
    const pack = packModule(r.module, { ir: true });
    const byName = Object.fromEntries(pack.bindings.map((b) => [b.name, b.resource]));
    expect(byName.distances).toMatchObject({ textureFormat: 'rgba8unorm' });
    expect(byName.smooth!.samplerState).toMatchObject({ magFilter: 'linear', lodMaxClamp: 32 });
    expect(JSON.stringify(packModule(r.module, { ir: true }))).toBe(JSON.stringify(pack));
    expect(JSON.stringify(pack)).toContain('"declaration"');
  });

  it('refuses a name that is no binding', () => {
    expect(messages({ ...GOOD, nowhere: { format: 'r8unorm' } })).toEqual([
      "TS8022: resources names 'nowhere', which is no binding of this module. The textures and samplers are: 'distances', 'bits', 'smooth'.",
    ]);
  });

  it('refuses a declaration of the wrong kind', () => {
    expect(messages({ smooth: { format: 'rgba8unorm' } })).toEqual([
      "TS8003: resources declares 'format' on the sampler 'smooth', which takes only 'magFilter', 'minFilter', 'mipmapFilter', 'addressModeU', 'addressModeV', 'addressModeW', 'lodMinClamp', 'lodMaxClamp', 'maxAnisotropy', 'compare'.",
    ]);
    expect(messages({ distances: { magFilter: 'linear' } })).toEqual([
      "TS8003: resources declares 'magFilter' on the texture 'distances', which takes only 'format'.",
    ]);
  });

  it('refuses a declaration of a buffer and of a storage texture', () => {
    const source = `"use typeshade";
interface P { k: f32 }
const params = uniform<P>();
declare const out: texture_storage_2d<"rgba8unorm", "write">;
@compute([1]) export function main() { textureStore(out, vec2u(0), vec4(params.k)); }
`;
    bothTake(source);
    expect(messages({ params: { format: 'r8unorm' } }, source)).toEqual([
      "TS8003: resources declares 'params', which is a buffer. Only a sampled texture takes a format and only a sampler takes sampler state: remove the entry.",
    ]);
    expect(messages({ out: { format: 'rgba8unorm' } }, source)).toEqual([
      "TS8003: resources declares 'out', a storage texture. Its format is part of its type, so a declaration adds nothing: remove the entry.",
    ]);
  });

  it('refuses a format that is no GPUTextureFormat', () => {
    expect(messages({ distances: { format: 'rgba9unorm' } })).toEqual([
      "TS8003: The format 'rgba9unorm' of the texture 'distances' is no GPUTextureFormat. Spell the format as WebGPU does, for example 'rgba8unorm'.",
    ]);
  });

  it('refuses a format that needs an optional device feature', () => {
    expect(messages({ distances: { format: 'bc1-rgba-unorm' } })).toEqual([
      "TS8003: The format 'bc1-rgba-unorm' of the texture 'distances' needs the optional device feature 'texture-compression-bc'. A declaration cannot request a feature yet: use a format that needs none.",
    ]);
  });

  it('refuses a format that does not fit the element', () => {
    expect(messages({ distances: { format: 'r32uint' } })).toEqual([
      "TS8003: The format 'r32uint' does not fit the texture 'distances', which a bind group layout takes as sampleType 'float'. Declare a format that holds floating-point or normalized texels.",
    ]);
    expect(messages({ bits: { format: 'rgba8unorm' } })).toEqual([
      "TS8003: The format 'rgba8unorm' does not fit the texture 'bits', which a bind group layout takes as sampleType 'uint'. Declare a format that holds unsigned integers.",
    ]);
  });

  it('refuses an unfilterable format on a texture a sampler reads', () => {
    bothTake(REPRO);
    expect(messages({ distances: { format: 'rgba32float' } })).toEqual([
      "TS8003: The format 'rgba32float' of the texture 'distances' cannot be filtered, and a bind group layout takes the texture as sampleType 'float'. Declare a filterable format. A texture that no sampler reads takes an unfilterable one.",
    ]);
  });

  it('refuses an unfilterable format whatever the sampler is', () => {
    const r = messages({
      distances: { format: 'rgba32float' },
      smooth: { magFilter: 'nearest', minFilter: 'nearest', mipmapFilter: 'nearest' },
    });
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('cannot be filtered');
  });

  it('refuses a depth format on a texture_2d<f32>', () => {
    expect(messages({ distances: { format: 'depth32float' } })).toEqual([
      "TS8003: The format 'depth32float' of the texture 'distances' is a depth format. Declare the binding as a texture_depth type, or declare a color format.",
    ]);
  });

  it('takes an unfilterable format on a texture that only textureLoad reads', () => {
    const source = `"use typeshade";
declare const field: texture_2d<f32>;
interface Out { color: location<0, vec4> }
@fragment export function fs(p: builtin<"position">): Out {
  return { color: textureLoad(field, vec2i(0), 0) };
}
`;
    const r = compile(source, { resources: { field: { format: 'rgba32float' } } });
    expect(r.diagnostics).toEqual([]);
    expect(reflect(r.module).bindGroups[0]!.entries[0]).toMatchObject({
      sampleType: 'unfilterable-float',
      textureFormat: 'rgba32float',
    });
  });

  it('does not offer float32Filterable as a way out', () => {
    expect(messages({ distances: { format: 'r32float' } })[0]).not.toContain('float32Filterable');
  });

  it('refuses a format name that is a property of Object.prototype', () => {
    for (const format of ['toString', 'constructor', '__proto__', 'hasOwnProperty'])
      expect(messages({ distances: { format } })).toEqual([
        `TS8003: The format '${format}' of the texture 'distances' is no GPUTextureFormat. Spell the format as WebGPU does, for example 'rgba8unorm'.`,
      ]);
  });

  it('refuses a declaration that is no object', () => {
    for (const bad of [null, 5, 'rgba8unorm', []])
      expect(messages({ distances: bad as never })).toHaveLength(1);
    expect(messages({ distances: null as never })).toEqual([
      "TS8003: resources declares 'distances' as null. A declaration is an object, for example { format: 'rgba8unorm' }.",
    ]);
    expect(messages(null as never)).toEqual([
      'TS8003: resources is null. It is an object that maps a binding name to its declaration.',
    ]);
  });

  it('refuses a depth or stencil format on a 3d texture', () => {
    const source = `"use typeshade";
declare const volume: texture_3d<f32>;
declare const s: sampler;
interface Out { color: location<0, vec4> }
@fragment export function fs(p: builtin<"position">): Out {
  return { color: textureSample(volume, s, vec3(0.5)) };
}
`;
    bothTake(source, { allowedWarnings: [''] });
    expect(messages({ volume: { format: 'depth24plus' } }, source)).toEqual([
      "TS8003: The format 'depth24plus' of the texture 'volume' is a depth or stencil format, and a '3d' texture cannot take one. Declare a color format.",
    ]);
    expect(messages({ volume: { format: 'rgba8unorm' } }, source)).toEqual([]);
  });

  it('refuses a format that cannot be multisampled on a multisampled texture', () => {
    const source = `"use typeshade";
declare const ms: texture_multisampled_2d<f32>;
interface Out { color: location<0, vec4> }
@fragment export function fs(p: builtin<"position">): Out {
  return { color: textureLoad(ms, vec2i(0), 0) };
}
`;
    bothTake(source, { allowedWarnings: [''] });
    for (const format of ['rgba8snorm', 'rgba32float', 'rg32float'])
      expect(messages({ ms: { format } }, source)).toEqual([
        `TS8003: The format '${format}' of the texture 'ms' cannot be multisampled in WebGPU. Declare a format that can, for example 'rgba8unorm'.`,
      ]);
    for (const format of ['rgba8unorm', 'r32float', 'rgba16float'])
      expect(messages({ ms: { format } }, source)).toEqual([]);
    const uints = source
      .replace('<f32>', '<u32>')
      .replace('textureLoad(ms, vec2i(0), 0)', 'vec4(f32(textureLoad(ms, vec2i(0), 0).x))');
    bothTake(uints, { allowedWarnings: [''] });
    expect(messages({ ms: { format: 'r32uint' } }, uints)).toEqual([
      "TS8003: The format 'r32uint' of the texture 'ms' cannot be multisampled in WebGPU. Declare a format that can, for example 'rgba8unorm'.",
    ]);
  });

  it('prints NaN and Infinity as they are', () => {
    expect(messages({ smooth: { lodMaxClamp: NaN } })).toEqual([
      "TS8003: The member 'lodMaxClamp' of the sampler 'smooth' is NaN. It takes a finite number.",
    ]);
    expect(messages({ smooth: { maxAnisotropy: Infinity } })).toEqual([
      "TS8003: The member 'maxAnisotropy' of the sampler 'smooth' is Infinity. It takes a finite number.",
    ]);
  });

  it('refuses compare on a plain sampler', () => {
    expect(messages({ smooth: { compare: 'less' } })).toEqual([
      "TS8003: The sampler 'smooth' is a plain sampler, and 'compare' makes a comparison sampler. Declare the binding as sampler_comparison, or remove 'compare'.",
    ]);
  });

  it('refuses a comparison sampler with no compare', () => {
    const source = `"use typeshade";
declare const shadow: texture_depth_2d;
declare const cmp: sampler_comparison;
interface Out { color: location<0, vec4> }
@fragment export function fs(p: builtin<"position">): Out {
  return { color: vec4(textureSampleCompare(shadow, cmp, vec2(p.x, p.y), 0.5)) };
}
`;
    expect(compile(source).diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    bothTake(source);
    expect(messages({ cmp: { magFilter: 'linear' } }, source)).toEqual([
      "TS8003: The sampler 'cmp' is a sampler_comparison, so its declaration needs 'compare', for example 'less'.",
    ]);
    const ok = compile(source, {
      resources: { cmp: { compare: 'less' }, shadow: { format: 'depth32float' } },
    });
    expect(ok.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const e = reflect(ok.module).bindGroups[0]!.entries;
    expect(e.find((x) => x.name === 'cmp')!.samplerState).toMatchObject({ compare: 'less' });
    expect(e.find((x) => x.name === 'shadow')).toMatchObject({ textureFormat: 'depth32float' });
  });

  it('refuses anisotropy with a filter that is not linear', () => {
    expect(messages({ smooth: { maxAnisotropy: 4, magFilter: 'linear' } })).toEqual([
      "TS8003: The 'maxAnisotropy' of the sampler 'smooth' is 4, and WebGPU needs 'magFilter', 'minFilter' and 'mipmapFilter' all 'linear' for a value above 1. 'minFilter', 'mipmapFilter' are not.",
    ]);
  });

  it('refuses a lod clamp WebGPU refuses', () => {
    expect(messages({ smooth: { lodMinClamp: -1 } })).toEqual([
      "TS8003: The 'lodMinClamp' of the sampler 'smooth' is -1. It must be 0 or more.",
    ]);
    expect(messages({ smooth: { lodMinClamp: 4, lodMaxClamp: 2 } })).toEqual([
      "TS8003: The 'lodMaxClamp' of the sampler 'smooth' is 2, below its 'lodMinClamp' 4.",
    ]);
    expect(messages({ smooth: { maxAnisotropy: 0 } })).toEqual([
      "TS8003: The 'maxAnisotropy' of the sampler 'smooth' is 0. It must be a whole number, 1 or more.",
    ]);
  });

  it('refuses a member value WebGPU does not take', () => {
    expect(messages({ smooth: { magFilter: 'cubic' as 'linear' } })).toEqual([
      "TS8003: The member 'magFilter' of the sampler 'smooth' is \"cubic\". WebGPU takes 'nearest', 'linear'.",
    ]);
  });

  it('gives no wgsl when a declaration is refused, and points at the binding', () => {
    const r = compile(REPRO, { resources: { distances: { format: 'r32uint' } } });
    expect(r.wgsl).toBeUndefined();
    const d = r.diagnostics.find((x) => x.code === 'TS8003')!;
    expect(REPRO.slice(d.start, d.start + d.length)).toBe('distances: texture_2d_array<f32>');
  });
});
