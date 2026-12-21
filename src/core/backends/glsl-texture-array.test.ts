import { describe, it, expect } from 'bun:test';
import { emitGlslModule, emitModule } from 'typeshade';
import {
  vec4fT,
  vec2fT,
  texture2dfT,
  texture2dArrayfT,
  samplerT,
  fn,
  module as dslModule,
  vec4,
  toF32,
  ioStruct,
  builtin,
  location,
  resource,
  textureSample,
  textureSampleLevel,
  textureLoad,
  textureDimensions,
  textureNumLayers,
  vec2i,
  u32,
} from 'typeshade/core/ir';

describe('glsl-es300 / wgsl — 2d-array texture reads (X-GIS #1651)', () => {
  const ArrOut = ioStruct('ArrOut', { pos: builtin('position', vec4fT), uv: location(0, vec2fT) });
  const arrTex = resource('arr_tex', texture2dArrayfT, { group: 0, binding: 0 });
  const arrSmp = resource('arr_smp', samplerT, { group: 0, binding: 1 });
  const arrVs = fn(
    'arr_vs',
    { uv: location(0, vec2fT) },
    ({ uv }) => {
      const o = ArrOut.var('out');
      o.pos.assign(vec4(uv.x, uv.y, textureSampleLevel(arrTex.node, arrSmp.node, uv, 1, 0).x, 1));
      o.uv.assign(uv);
      return o;
    },
    { stage: 'vertex' },
  );
  const arrFs = fn(
    'arr_fs',
    { inp: ArrOut },
    ({ inp }) => textureSample(arrTex.node, arrSmp.node, inp.uv, 1),
    { stage: 'fragment', retAttr: location(0, vec4fT) },
  );
  const arrMod = dslModule({ uses: [ArrOut, arrTex, arrSmp], funcs: [arrVs, arrFs] });

  const plainVs = fn(
    'arr_plain_vs',
    { uv: location(0, vec2fT) },
    ({ uv }) => {
      const o = ArrOut.var('out');
      o.pos.assign(vec4(uv.x, uv.y, 0, 1));
      o.uv.assign(uv);
      return o;
    },
    { stage: 'vertex' },
  );
  const tex2d = resource('prec_tex', texture2dfT, { group: 0, binding: 0 });
  const smp2d = resource('prec_smp', samplerT, { group: 0, binding: 1 });
  const fs2d = fn(
    'prec_fs',
    { inp: ArrOut },
    ({ inp }) => textureSample(tex2d.node, smp2d.node, inp.uv),
    { stage: 'fragment', retAttr: location(0, vec4fT) },
  );

  it('WGSL spells the array type + keeps the layer as its own argument', () => {
    const w = emitModule(arrMod);
    expect(w).toContain('var arr_tex: texture_2d_array<f32>;');
    expect(w).toContain('textureSample(arr_tex, arr_smp, inp.uv, 1)');
    expect(w).toContain('textureSampleLevel(arr_tex, arr_smp, uv, 1, 0.0)');
  });

  it('declares `precision highp sampler2DArray;` — and ONLY when the stage has one', () => {
    expect(emitGlslModule(arrMod, 'fragment')).toContain('precision highp sampler2DArray;');
    expect(emitGlslModule(arrMod, 'vertex')).toContain('precision highp sampler2DArray;');
    const plainMod = dslModule({ uses: [ArrOut, tex2d, smp2d], funcs: [plainVs, fs2d] });
    const plainFsG = emitGlslModule(plainMod, 'fragment');
    expect(plainFsG).toContain('uniform sampler2D prec_tex;');
    expect(plainFsG).not.toContain('sampler2DArray');
  });

  it('the precision line is PER-STAGE: array reaching only the fragment stage keeps the vertex header clean', () => {
    const m = dslModule({ uses: [ArrOut, arrTex, arrSmp], funcs: [plainVs, arrFs] });
    expect(emitGlslModule(m, 'fragment')).toContain('precision highp sampler2DArray;');
    const vsG = emitGlslModule(m, 'vertex');
    expect(vsG).not.toContain('sampler2DArray');
    expect(vsG).not.toContain('arr_tex');
  });

  it('GLSL declares a sampler2DArray and folds the layer into a vec3 coordinate', () => {
    const fsG = emitGlslModule(arrMod, 'fragment');
    expect(fsG).toContain('uniform sampler2DArray arr_tex;');
    expect(fsG).toContain('texture(arr_tex, vec3(uv, float(1)))');
    expect(fsG).not.toContain('arr_smp');
    const vsG = emitGlslModule(arrMod, 'vertex');
    expect(vsG).toMatch(/textureLod\(arr_tex, vec3\(\w+, float\(1\)\), 0\.0\)/);
    expect(vsG).toContain('uniform sampler2DArray arr_tex;');
  });

  it('textureLoad folds the layer into an ivec3 fetch; textureDimensions is unchanged', () => {
    const loadFs = fn(
      'arr_load_fs',
      { inp: ArrOut },
      () =>
        textureLoad(arrTex.node, vec2i(0, 0), 1, u32(0)).add(
          toF32(textureDimensions(arrTex.node).x),
        ),
      { stage: 'fragment', retAttr: location(0, vec4fT) },
    );
    const m = dslModule({ uses: [ArrOut, arrTex, arrSmp], funcs: [arrVs, loadFs] });
    const fsG = emitGlslModule(m, 'fragment');
    expect(fsG).toContain('texelFetch(arr_tex, ivec3(ivec2(0, 0), int(1)), int(0u))');
    expect(fsG).toContain('uvec2(textureSize(arr_tex, 0))');
    const w = emitModule(m);
    expect(w).toContain('textureLoad(arr_tex, vec2<i32>(0, 0), 1, 0u)');
  });

  it('textureNumLayers (X-GIS #1658) reads the .z textureDimensions drops', () => {
    const layersFs = fn(
      'arr_layers_fs',
      { inp: ArrOut },
      () => vec4(toF32(textureNumLayers(arrTex.node)), 0, 0, 1),
      { stage: 'fragment', retAttr: location(0, vec4fT) },
    );
    const m = dslModule({ uses: [ArrOut, arrTex, arrSmp], funcs: [arrVs, layersFs] });
    expect(emitGlslModule(m, 'fragment')).toContain('uint(textureSize(arr_tex, 0).z)');
    expect(emitModule(m)).toContain('textureNumLayers(arr_tex)');
  });
});
