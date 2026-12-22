import { describe, expect, it } from 'bun:test';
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

const errors = (resources: Resources): string[] =>
  compile(SOURCE, { resources })
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code}: ${d.message}`);

describe('a declaration key that is present with the value undefined is not a strange key', () => {
  it('a texture with a sampler member set to undefined is the texture without it', () => {
    expect(errors({ tex: { format: 'rgba8unorm', magFilter: undefined }, smooth: {} })).toEqual(
      errors({ tex: { format: 'rgba8unorm' }, smooth: {} }),
    );
  });

  it('a sampler with a format set to undefined is the sampler without it', () => {
    expect(errors({ tex: { format: 'rgba8unorm' }, smooth: { format: undefined } })).toEqual(
      errors({ tex: { format: 'rgba8unorm' }, smooth: {} }),
    );
  });

  it('a key that is set still reaches the refusal, so the filter reads the value', () => {
    expect(
      errors({ tex: { format: 'rgba8unorm', magFilter: 'linear' }, smooth: {} }).join('\n'),
    ).toContain("declares 'magFilter' on the texture 'tex'");
  });
});
