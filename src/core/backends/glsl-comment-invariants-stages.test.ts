import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { emitGlslEntries, emitGlslFragment, emitGlslModule, emitGlslStages } from './glsl.js';
import { keepBranches } from '../testing/keep-branches.js';
import { keepHelpers } from '../testing/keep-helpers.js';
import { keepVars } from '../testing/keep-vars.js';

const preserved = <T>(run: () => T): T => keepBranches(keepVars(keepHelpers(run)))();
const messageOf = (run: () => unknown): string => {
  try {
    run();
  } catch (e) {
    return (e as Error).message;
  }
  return '';
};

const TWO_ENTRIES = `"use typeshade";
declare const tex: texture_2d<f32>;
declare const s1: sampler;
declare const s2: sampler;
class Out { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs1(vi: builtin<"vertex_index">): Out {
  return { pos: textureSampleLevel(tex, s1, vec2(f32(vi)), 0.), uv: vec2(0.) };
}
@vertex export function vs2(vi: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(vi)), uv: vec2(1.) };
}
@fragment export function fa(v: Out): vec4 { return textureSampleLevel(tex, s1, v.uv, 0.); }
@fragment export function fb(v: Out): vec4 { return textureSampleLevel(tex, s2, v.uv, 0.); }
`;
const two = compile(TWO_ENTRIES).module;

describe('a stage with several entries names the one that becomes main()', () => {
  it('refuses a stage with two entries and no name, listing them', () => {
    const message = messageOf(() => emitGlslModule(two, 'vertex'));
    expect(message).toContain('the vertex stage has 2 entries (vs1, vs2)');
    expect(message).toContain("name the one to emit with emitGlslStages's vertexEntry option");
  });
  it('takes the named entry and leaves the others out', () => {
    const { vertex, fragment } = emitGlslStages(two, { vertexEntry: 'vs2', fragmentEntry: 'fa' });
    expect(vertex).toContain('gl_Position = vec4(float(vi));');
    expect(vertex).not.toContain('texture(');
    expect(fragment).toContain('textureLod(tex, uv, 0.0)');
  });
  it('declares no entry of a declarations-only fragment, so two of them do not clash', () => {
    const sameSampler = compile(TWO_ENTRIES.replace('tex, s2', 'tex, s1')).module;
    const fragment = emitGlslFragment(sameSampler, 'fragment', { entryPoints: false });
    expect(fragment.declares.entryPoints).toEqual(['fa', 'fb']);
    expect(fragment.source).not.toContain('void main');
  });
  it('gives each requested entry its own program, an Error where its stage is ambiguous', () => {
    const result = emitGlslEntries(two, [
      { stage: 'vertex', name: 'vs1' },
      { stage: 'vertex' },
      { stage: 'fragment', name: 'fa' },
    ]);
    expect(result.lowered).toBe(true);
    const [first, ambiguous, third] = result.programs;
    expect(first).toContain('void main()');
    expect(ambiguous).toBeInstanceOf(Error);
    expect((ambiguous as Error).message).toContain('the vertex stage has 2 entries');
    expect(third).toContain('void main()');
  });
  it('gives every program the Error of a lowering the writer refuses', () => {
    const storage = compile(`"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@fragment export function fs(i: location<0, u32, { interpolate: "flat" }>): vec4 {
  out[i] = 1.;
  return vec4(0.);
}`).module;
    const result = emitGlslEntries(storage, [
      { stage: 'fragment' },
      { stage: 'fragment', name: 'fs' },
    ]);
    expect(result.lowered).toBe(false);
    expect(result.programs.every((p) => p instanceof Error)).toBe(true);
  });
});

describe('a texture is sampled with one sampler across the entries a program links', () => {
  it('counts only the selected entry of each stage', () => {
    const emit = (vertexEntry: string, fragmentEntry: string) => () =>
      emitGlslStages(two, { vertexEntry, fragmentEntry });
    expect(emit('vs2', 'fa')).not.toThrow();
    expect(emit('vs1', 'fa')).not.toThrow();
    expect(emit('vs2', 'fb')).not.toThrow();
    expect(messageOf(emit('vs1', 'fb'))).toContain('it samples "tex" with "s1" and "s2"');
  });
  it('names a binding by the name its author wrote, not the one GLSL spells', () => {
    const buffer = compile(`"use typeshade";
declare const buffer: texture_2d<f32>;
declare const s1: sampler;
declare const s2: sampler;
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return textureSampleLevel(buffer, s1, uv, 0.) + textureSampleLevel(buffer, s2, uv, 0.);
}`).module;
    expect(messageOf(() => emitGlslModule(buffer, 'fragment'))).toContain(
      '"buffer" with "s1" and "s2"',
    );
    expect(messageOf(() => emitGlslStages(buffer))).toContain('"buffer" with "s1" and "s2"');
  });
});

describe('an entry is selected by the name its author wrote', () => {
  const renamed = compile(`"use typeshade";
class Out { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function main(vi: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(vi)), uv: vec2(0.) };
}
@vertex export function other(vi: builtin<"vertex_index">): Out {
  return { pos: vec4(1.), uv: vec2(0.) };
}
@fragment export function main_fs(v: Out): vec4 { return vec4(v.uv, 0., 1.); }
`).module;
  it('finds the entry GLSL renames off its own main', () => {
    const { vertex } = emitGlslStages(renamed, { vertexEntry: 'main' });
    expect(vertex).toContain('gl_Position = vec4(float(vi));');
    expect(vertex).not.toContain('gl_Position = vec4(1.0);');
    const [program] = emitGlslEntries(renamed, [{ stage: 'vertex', name: 'main' }]).programs;
    expect(program).toContain('gl_Position = vec4(float(vi));');
  });
});

describe('a gather local is minted off every module-scope name', () => {
  const entry = (
    use: string,
  ): string => `class Out { pos: builtin<"position">; seg_id: location<0, u32> }
@vertex export function vs(seg_id: builtin<"instance_index">): Out {
  return { pos: vec4(f32(seg_id) + ${use}), seg_id: seg_id }
}`;
  const declarations: Record<string, [string, string]> = {
    'a constant': ['const seg_id_in: f32 = 3.', 'seg_id_in'],
    'an override': ['const seg_id_in: override<f32> = 3.', 'seg_id_in'],
    'a module variable': ['let seg_id_in: f32', 'seg_id_in'],
    'a helper function': ['function seg_id_in(): f32 { return 1. }', 'seg_id_in()'],
    'a uniform binding': ['class F { k: f32 }\ndeclare const seg_id_in: uniform<F>', 'seg_id_in.k'],
  };
  for (const [kind, [declaration, use]] of Object.entries(declarations)) {
    it(`steers clear of ${kind}`, () => {
      const source = `"use typeshade"\n${declaration}\n${entry(use)}`;
      const compiled = compile(source);
      expect(compiled.diagnostics).toEqual([]);
      const { vertex } = preserved(() => emitGlslStages(compiled.module));
      expect(vertex).toContain(
        'uint seg_id_in0 = (uint(gl_InstanceID) + typeshade_first_instance);',
      );
      expect(vertex).toContain('seg_id = seg_id_in0;');
    });
  }
});

describe('a sampler type gets a precision line of its own, sorted, unless ES 3.00 predeclares it', () => {
  const head = (source: string): string => {
    const compiled = compile(`"use typeshade"\n${source}`);
    expect(compiled.diagnostics).toEqual([]);
    const text = preserved(() => emitGlslModule(compiled.module, 'fragment'));
    return text.slice(0, text.indexOf('in vec2 uv;'));
  };
  it('declares a shadow sampler for a depth texture and its comparison sampler', () => {
    expect(
      head(`declare const shadow: texture_depth_2d;
declare const cmp: sampler_comparison;
declare const shadowArr: texture_depth_2d_array;
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(textureSampleCompare(shadow, cmp, uv, 0.5) + textureSampleCompare(shadowArr, cmp, uv, 1, 0.5))
}`),
    ).toBe(
      [
        '#version 300 es',
        'precision highp float;',
        'precision highp int;',
        'precision highp sampler2DArrayShadow;',
        'precision highp sampler2DShadow;',
        '',
        'uniform sampler2DShadow shadow;',
        '',
        'uniform sampler2DArrayShadow shadowArr;',
        '',
      ].join('\n'),
    );
  });
  it('skips sampler2D and samplerCube, which have a default, and fuses the sampler', () => {
    expect(
      head(`declare const a: texture_2d<f32>;
declare const b: texture_2d<u32>;
declare const c: texture_cube<f32>;
declare const d: texture_3d<f32>;
declare const smp: sampler;
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return textureSample(a, smp, uv) + vec4(f32(textureLoad(b, vec2i(0, 0), 0).x)) + textureSample(c, smp, vec3(uv, 0.)) + textureSample(d, smp, vec3(uv, 0.))
}`),
    ).toBe(
      [
        '#version 300 es',
        'precision highp float;',
        'precision highp int;',
        'precision highp sampler3D;',
        'precision highp usampler2D;',
        '',
        'uniform sampler2D a;',
        '',
        'uniform usampler2D b;',
        '',
        'uniform samplerCube c;',
        '',
        'uniform sampler3D d;',
        '',
      ].join('\n'),
    );
  });
});
