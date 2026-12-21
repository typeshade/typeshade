// Verifies: Rule 12.6, Rule 12.7 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const fragment = (tex: string, call: string): string => `"use typeshade"
declare const tex: ${tex}
declare const smp: sampler
declare const cmp: sampler_comparison
@fragment export function fs(p: builtin<"position">): vec4 {
  return ${call}
}
`;

const wrongSampler = (id: string, got: string): string =>
  `${id} reads through an ordinary sampler; got ${got}. ` +
  `Write ${id}(tex, smp, coords...) with a "sampler" binding second.`;

const comparison = (id: string): string =>
  `${id} filters a texel through an ordinary sampler; a sampler_comparison compares a ` +
  `reference depth against the texel instead, and reads a texture_depth_2d with ` +
  `textureSampleCompare. Declare this sampler "sampler" to sample with it.`;

const v3 = 'vec3(0., 0., 0.)';

describe('the sampler of a sampled read', () => {
  const refused: readonly (readonly [string, string])[] = [
    ['textureSample', `textureSample(tex, vec2(0., 0.), ${v3})`],
    ['textureSampleLevel', `textureSampleLevel(tex, vec2(0., 0.), ${v3}, 0.)`],
    ['textureSampleBias', `textureSampleBias(tex, vec2(0., 0.), ${v3}, 0.)`],
    ['textureSampleGrad', `textureSampleGrad(tex, vec2(0., 0.), ${v3}, ${v3}, ${v3})`],
  ];
  for (const [id, call] of refused) {
    it(`${id} refuses a vec2 where the sampler belongs`, () => {
      bothRefuse(fragment('texture_cube<f32>', call), 'TS8003', wrongSampler(id, 'vec2'));
    });
  }

  it('refuses a number and a texture where the sampler belongs', () => {
    bothRefuse(
      fragment('texture_2d<f32>', 'textureSample(tex, 1., p.xy)'),
      'TS8003',
      wrongSampler('textureSample', 'f32'),
    );
    bothRefuse(
      fragment('texture_2d<f32>', 'textureSample(tex, tex, p.xy)'),
      'TS8003',
      wrongSampler('textureSample', 'texture_2d<f32>'),
    );
  });

  it('refuses a sampler_comparison in all four functions', () => {
    const calls: readonly (readonly [string, string])[] = [
      ['textureSample', 'textureSample(tex, cmp, p.xy)'],
      ['textureSampleLevel', 'textureSampleLevel(tex, cmp, p.xy, 0.)'],
      ['textureSampleBias', 'textureSampleBias(tex, cmp, p.xy, 0.)'],
      ['textureSampleGrad', 'textureSampleGrad(tex, cmp, p.xy, p.xy, p.xy)'],
    ];
    for (const [id, call] of calls) {
      bothRefuse(fragment('texture_2d<f32>', call), 'TS8003', comparison(id));
    }
  });

  it('keeps the emit of a real sampler on a 2d, cube and array texture', () => {
    const cases: readonly (readonly [string, string, string])[] = [
      ['texture_2d<f32>', 'textureSample(tex, smp, p.xy)', 'textureSample(tex, smp, p.xy)'],
      [
        'texture_cube<f32>',
        `textureSampleLevel(tex, smp, ${v3}, 0.)`,
        'textureSampleLevel(tex, smp, vec3<f32>(0.0, 0.0, 0.0), 0.0)',
      ],
      [
        'texture_2d_array<f32>',
        'textureSampleBias(tex, smp, p.xy, 1, 0.)',
        'textureSampleBias(tex, smp, p.xy, 1, 0.0)',
      ],
      [
        'texture_2d<f32>',
        'textureSampleGrad(tex, smp, p.xy, p.xy, p.xy)',
        'textureSampleGrad(tex, smp, p.xy, p.xy, p.xy)',
      ],
    ];
    for (const [tex, call, wgsl] of cases) {
      expect(bothTake(fragment(tex, call)).result.wgsl).toContain(wgsl);
    }
  });
});
