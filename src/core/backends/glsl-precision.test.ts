import { describe, it, expect } from 'bun:test';
import { emitGlslModule, type ShaderType, type ModuleDecl } from 'typeshade';
import {
  vec4fT,
  vec2fT,
  texture2dArrayfT,
  samplerT,
  fn,
  module as dslModule,
  vec4,
  ioStruct,
  builtin,
  location,
  resource,
  textureSample,
} from 'typeshade/core/ir';
import { module } from '../testing/glsl-uniform-module.js';

describe('glsl-es300 — GlslEmitOptions.floatPrecision (X-GIS #1673)', () => {
  const HIGHP_HEADER = '#version 300 es\nprecision highp float;\nprecision highp int;\n\n';
  const MEDIUMP_HEADER = '#version 300 es\nprecision mediump float;\nprecision highp int;\n\n';

  const header = (glsl: string, expected: string): string => glsl.slice(0, expected.length);

  it('DEFAULT (option absent) emits the pre-#1673 header byte-for-byte, in BOTH stages', () => {
    expect(header(emitGlslModule(module, 'vertex'), HIGHP_HEADER)).toBe(HIGHP_HEADER);
    expect(header(emitGlslModule(module, 'fragment'), HIGHP_HEADER)).toBe(HIGHP_HEADER);
  });

  it("explicit {floatPrecision:'highp'} is byte-identical to omitting it entirely", () => {
    for (const stage of ['vertex', 'fragment'] as const)
      expect(emitGlslModule(module, stage, { floatPrecision: 'highp' })).toBe(
        emitGlslModule(module, stage),
      );
  });

  it("{floatPrecision:'mediump'} flips EXACTLY the float line, in BOTH stages", () => {
    for (const stage of ['vertex', 'fragment'] as const) {
      const base = emitGlslModule(module, stage);
      const med = emitGlslModule(module, stage, { floatPrecision: 'mediump' });
      expect(med).toContain('\nprecision highp int;\n');
      expect(med).not.toContain('precision mediump int;');
      expect(header(med, MEDIUMP_HEADER)).toBe(MEDIUMP_HEADER);
      expect(med.replace('precision mediump float;', 'precision highp float;')).toBe(base);
    }
  });

  const PArrOut = ioStruct('PrecArrOut', {
    pos: builtin('position', vec4fT),
    uv: location(0, vec2fT),
  });
  const pArrTex = resource('prec_arr_tex', texture2dArrayfT, { group: 0, binding: 0 });
  const pArrSmp = resource('prec_arr_smp', samplerT, { group: 0, binding: 1 });
  const pArrVs = fn(
    'prec_arr_vs',
    { uv: location(0, vec2fT) },
    ({ uv }) => {
      const o = PArrOut.var('out');
      o.pos.assign(vec4(uv.x, uv.y, 0, 1));
      o.uv.assign(uv);
      return o;
    },
    { stage: 'vertex' },
  );
  const pArrFs = fn(
    'prec_arr_fs',
    { inp: PArrOut },
    ({ inp }) => textureSample(pArrTex.node, pArrSmp.node, inp.uv, 1),
    { stage: 'fragment', retAttr: location(0, vec4fT) },
  );
  const pArrMod = dslModule({ uses: [PArrOut, pArrTex, pArrSmp], funcs: [pArrVs, pArrFs] });

  it('the X-GIS #1651 sampler2DArray line stays highp under mediump (it is not part of the knob)', () => {
    const HIGHP_ARR =
      '#version 300 es\nprecision highp float;\nprecision highp int;\n' +
      'precision highp sampler2DArray;\n\n';
    const MEDIUMP_ARR =
      '#version 300 es\nprecision mediump float;\nprecision highp int;\n' +
      'precision highp sampler2DArray;\n\n';
    expect(header(emitGlslModule(pArrMod, 'fragment'), HIGHP_ARR)).toBe(HIGHP_ARR);
    const med = emitGlslModule(pArrMod, 'fragment', { floatPrecision: 'mediump' });
    expect(med).toContain('precision highp sampler2DArray;');
    expect(med).not.toContain('precision mediump sampler2DArray;');
    expect(header(med, MEDIUMP_ARR)).toBe(MEDIUMP_ARR);
  });
});

describe('every spellable sampler type gets exactly the precision line GLSL ES 3.00 lacks', () => {
  const PREDECLARED = new Set(['sampler2D', 'samplerCube']);

  const bindingOnly = (type: ShaderType, count = 1): ModuleDecl =>
    ({
      consts: [],
      structs: [],
      bindings: Array.from({ length: count }, (_unused, i) => ({
        group: 0,
        binding: i,
        name: `probe_tex${String(i)}`,
        space: 'uniform',
        type,
      })),
      funcs: [],
    }) as unknown as ModuleDecl;

  const SAMPLER_TYPES: readonly ShaderType[] = [
    ...(['f32', 'i32', 'u32'] as const).flatMap((elem) =>
      (['2d', '2d-array', '3d', 'cube'] as const).map(
        (dim) => ({ kind: 'texture', dim, elem }) as unknown as ShaderType,
      ),
    ),
    ...(['2d', '2d-array', 'cube'] as const).map(
      (dim) => ({ kind: 'depth-texture', dim }) as unknown as ShaderType,
    ),
  ];

  it('declares fifteen distinct sampler spellings, of which thirteen need a line', () => {
    const spellings = SAMPLER_TYPES.map(
      (t) => /uniform (\w+) probe_tex0;/.exec(emitGlslModule(bindingOnly(t), 'fragment'))?.[1],
    );
    expect(spellings.filter((s) => s !== undefined)).toHaveLength(15);
    expect(new Set(spellings).size).toBe(15);
    expect(spellings.filter((s) => s !== undefined && !PREDECLARED.has(s))).toHaveLength(13);
  });

  it('emits the line exactly once for a type GLSL ES 3.00 does not predeclare, and never for one it does', () => {
    const wrong: string[] = [];
    for (const type of SAMPLER_TYPES) {
      const text = emitGlslModule(bindingOnly(type), 'fragment');
      const spelling = /uniform (\w+) probe_tex0;/.exec(text)?.[1] ?? '<not declared>';
      const lines = [...text.matchAll(/precision highp (\w+);/g)].map((m) => m[1]);
      const seen = lines.filter((l) => l === spelling).length;
      const want = PREDECLARED.has(spelling) ? 0 : 1;
      if (seen !== want) wrong.push(`${spelling}: ${String(seen)} lines, expected ${String(want)}`);
    }
    expect(wrong).toEqual([]);
  });

  it('emits one line for two bindings of the same sampler type, not two', () => {
    const text = emitGlslModule(
      bindingOnly({ kind: 'texture', dim: '2d', elem: 'u32' } as unknown as ShaderType, 2),
      'fragment',
    );
    expect([...text.matchAll(/precision highp usampler2D;/g)]).toHaveLength(1);
  });
});
