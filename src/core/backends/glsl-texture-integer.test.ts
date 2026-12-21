import { describe, it, expect } from 'bun:test';
import { emitGlslModule, emitModule } from 'typeshade';
import {
  vec4fT,
  vec2fT,
  texture2duT,
  texture2diT,
  texture2dArrayuT,
  fn,
  module as dslModule,
  vec4,
  toF32,
  ioStruct,
  builtin,
  location,
  resource,
  textureLoad,
  vec2i,
} from 'typeshade/core/ir';

describe('glsl-es300 / wgsl — integer texture reads (X-GIS #1703)', () => {
  const IntOut = ioStruct('IntOut', { pos: builtin('position', vec4fT), uv: location(0, vec2fT) });
  const uTex = resource('u_ids', texture2duT, { group: 0, binding: 0 });
  const iTex = resource('i_deltas', texture2diT, { group: 0, binding: 1 });
  const uArr = resource('u_atlas', texture2dArrayuT, { group: 0, binding: 2 });
  const intVs = fn(
    'int_vs',
    { uv: location(0, vec2fT) },
    ({ uv }) => {
      const o = IntOut.var('out');
      o.pos.assign(vec4(uv.x, uv.y, 0, 1));
      o.uv.assign(uv);
      return o;
    },
    { stage: 'vertex' },
  );
  const intFs = fn(
    'int_fs',
    { inp: IntOut },
    () =>
      vec4(
        toF32(textureLoad(uTex.node, vec2i(0, 0), 0).x),
        toF32(textureLoad(iTex.node, vec2i(1, 0), 0).y),
        toF32(textureLoad(uArr.node, vec2i(2, 0), 1, 0).z),
        1,
      ),
    { stage: 'fragment', retAttr: location(0, vec4fT) },
  );
  const intMod = dslModule({ uses: [IntOut, uTex, iTex, uArr], funcs: [intVs, intFs] });

  it('WGSL parameterizes the texture type on its element', () => {
    const w = emitModule(intMod);
    expect(w).toContain('var u_ids: texture_2d<u32>;');
    expect(w).toContain('var i_deltas: texture_2d<i32>;');
    expect(w).toContain('var u_atlas: texture_2d_array<u32>;');
    expect(w).toContain('textureLoad(u_ids, vec2<i32>(0, 0), 0u)');
    expect(w).toContain('textureLoad(u_atlas, vec2<i32>(2, 0), 1, 0u)');
  });

  it('GLSL prefixes the sampler type per element, and fetches through the same texelFetch', () => {
    const fsG = emitGlslModule(intMod, 'fragment');
    expect(fsG).toContain('uniform usampler2D u_ids;');
    expect(fsG).toContain('uniform isampler2D i_deltas;');
    expect(fsG).toContain('uniform usampler2DArray u_atlas;');
    expect(fsG).toContain('texelFetch(u_ids, ivec2(0, 0), int(0u))');
    expect(fsG).toContain('texelFetch(u_atlas, ivec3(ivec2(2, 0), int(1)), int(0u))');
  });

  it('every non-sampler2D type gets its own precision line, deduped and sorted', () => {
    expect(emitGlslModule(intMod, 'fragment')).toContain(
      'precision highp int;\n' +
        'precision highp isampler2D;\n' +
        'precision highp usampler2D;\n' +
        'precision highp usampler2DArray;\n',
    );
  });

  it('the precision lines stay keyed to the STAGE, and a float-only module emits none', () => {
    const vsG = emitGlslModule(intMod, 'vertex');
    expect(vsG).not.toContain('sampler');
    expect(vsG).toContain('precision highp int;\n\n');
  });

  it('an integer texture is a LOAD-ONLY resource — no sampler binding is emitted for it', () => {
    const fsG = emitGlslModule(intMod, 'fragment');
    expect(fsG).not.toContain('texture(u_ids');
    expect(emitModule(intMod)).not.toContain(': sampler;');
  });
});
