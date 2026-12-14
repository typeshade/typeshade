import { describe, expect, it } from 'vitest';
import { compile, type CompileOptions } from '../compile.js';

const SOURCE = `"use typeshade";
declare const tex: texture_2d<f32>;
declare const smooth: sampler;
interface Out { color: location<0, vec4> }
@fragment export function fs(p: builtin<"position">): Out {
  const d = textureSample(tex, smooth, vec2(p.x, p.y));
  return { color: d };
}
`;

type Resources = NonNullable<CompileOptions['resources']>;

const outcome = (resources: Resources): unknown => {
  const r = compile(SOURCE, { resources });
  return {
    wgsl: r.wgsl,
    errors: r.diagnostics
      .filter((d) => d.category === 'error')
      .map((d) => `${d.code} ${d.message}`),
  };
};

describe('a resource member that is present with the value undefined reads as absent', () => {
  it('a sampler with undefined members gives the outcome of the sampler without them', () => {
    const absent: Resources = { tex: { format: 'rgba8unorm' }, smooth: { minFilter: 'linear' } };
    const given: Resources = {
      tex: { format: 'rgba8unorm' },
      smooth: {
        minFilter: 'linear',
        magFilter: undefined,
        compare: undefined,
        maxAnisotropy: undefined,
      },
    };
    expect(outcome(given)).toEqual(outcome(absent));
  });

  it('anisotropy merges the defaults under an undefined filter, and names it', () => {
    const absent: Resources = {
      tex: { format: 'rgba8unorm' },
      smooth: { maxAnisotropy: 4, minFilter: 'linear', mipmapFilter: 'linear' },
    };
    const given: Resources = {
      tex: { format: 'rgba8unorm' },
      smooth: {
        maxAnisotropy: 4,
        minFilter: 'linear',
        mipmapFilter: 'linear',
        magFilter: undefined,
      },
    };
    const result = outcome(given) as { errors: string[] };
    expect(result.errors.join('\n')).toContain("'magFilter' is not");
    expect(result).toEqual(outcome(absent));
  });

  it('a texture with an undefined format gives the outcome of the texture without it', () => {
    const given: Resources = { tex: { format: undefined }, smooth: {} };
    expect(outcome(given)).toEqual(outcome({ tex: {}, smooth: {} }));
  });
});
