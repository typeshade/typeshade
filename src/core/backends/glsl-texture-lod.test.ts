import { describe, it, expect } from 'bun:test';
import { emitGlslModule, emitModule } from 'typeshade';
import {
  vec4fT,
  vec2fT,
  texture2dfT,
  samplerT,
  fn,
  module as dslModule,
  vec4,
  ioStruct,
  builtin,
  location,
  resource,
  textureSampleLevel,
} from 'typeshade/core/ir';

describe('glsl-es300 / wgsl — textureSampleLevel explicit-LOD sample', () => {
  const LodOut = ioStruct('LodOut', { pos: builtin('position', vec4fT), uv: location(0, vec2fT) });
  const lodTex = resource('lod_tex', texture2dfT, { group: 0, binding: 0 });
  const lodSmp = resource('lod_smp', samplerT, { group: 0, binding: 1 });
  const lodVs = fn(
    'lod_vs',
    { uv: location(0, vec2fT) },
    ({ uv }) => {
      const o = LodOut.var('out');
      o.pos.assign(vec4(uv.x, uv.y, textureSampleLevel(lodTex.node, lodSmp.node, uv, 1).x, 1));
      o.uv.assign(uv);
      return o;
    },
    { stage: 'vertex' },
  );
  const lodFs = fn(
    'lod_fs',
    { inp: LodOut },
    ({ inp }) => textureSampleLevel(lodTex.node, lodSmp.node, inp.uv, 1),
    { stage: 'fragment', retAttr: location(0, vec4fT) },
  );
  const lodMod = dslModule({ uses: [LodOut, lodTex, lodSmp], funcs: [lodVs, lodFs] });

  it('WGSL keeps the sampler argument and the sampler binding', () => {
    const w = emitModule(lodMod);
    expect(w).toContain('textureSampleLevel(lod_tex, lod_smp, uv, 1.0)');
    expect(w).toContain('textureSampleLevel(lod_tex, lod_smp, inp.uv, 1.0)');
    expect(w).toContain('var lod_smp: sampler;');
  });

  it('GLSL spells textureLod with NO sampler arg and drops the standalone sampler binding', () => {
    const fsG = emitGlslModule(lodMod, 'fragment');
    expect(fsG).toContain('textureLod(lod_tex, uv, 1.0)');
    expect(fsG).toContain('uniform sampler2D lod_tex;');
    expect(fsG).not.toContain('lod_smp');
  });

  it('the VERTEX stage emits the same explicit-LOD sample (no derivatives needed)', () => {
    const vsG = emitGlslModule(lodMod, 'vertex');
    expect(vsG).toMatch(/textureLod\(lod_tex, \w+, 1\.0\)/);
    expect(vsG).toContain('uniform sampler2D lod_tex;');
    expect(vsG).not.toContain('lod_smp');
  });
});
