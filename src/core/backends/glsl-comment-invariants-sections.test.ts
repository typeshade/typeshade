import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { emitGlslFragment, emitGlslModule } from './glsl.js';
import { keepBranches } from '../testing/keep-branches.js';
import { keepHelpers } from '../testing/keep-helpers.js';
import { keepVars } from '../testing/keep-vars.js';
import { f32T, mat4x4fT, vec2fT, vec4fT } from '../ir/index.js';
import { hostUniform } from '../sot.js';
import type { Expr, ModuleDecl, ShaderType } from '../ir/index.js';

const preserved = <T>(run: () => T): T => keepBranches(keepVars(keepHelpers(run)))();
const USE = '"use typeshade"\n';
const moduleOf = (source: string, clean = true): ModuleDecl => {
  const compiled = compile(USE + source);
  if (clean) expect(compiled.diagnostics.map((d) => d.message)).toEqual([]);
  return compiled.module;
};
const messageOf = (run: () => unknown): string => {
  try {
    run();
  } catch (e) {
    return (e as Error).message;
  }
  return '';
};

describe('the whole-module form keeps every helper, a stage keeps what its entries reach', () => {
  const m = moduleOf(`class Out { pos: builtin<"position">; uv: location<0, vec2> }
function unused(): f32 { return 7. }
@vertex export function vs(vi: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(vi)), uv: vec2(0.) }
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(uv, 0., 1.) }`);
  it('emits an unreached helper only when no stage is named', () => {
    expect(preserved(() => emitGlslModule(m))).toContain('float unused() {');
    expect(preserved(() => emitGlslModule(m, 'vertex'))).not.toContain('float unused() {');
  });
  it('joins two entries of the whole-module form with a blank line', () => {
    expect(preserved(() => emitGlslModule(m))).toContain(
      '}\n\nin vec2 uv;\nlayout(location = 0) out vec4 _ret;',
    );
  });
});

describe('a texture sampled with two samplers is refused where the emitted artifact runs it', () => {
  const sampled = (entries: string): string => `declare const tex: texture_2d<f32>;
declare const s1: sampler;
declare const s2: sampler;
function both(uv: vec2): vec4 { return textureSampleLevel(tex, s1, uv, 0.) + textureSampleLevel(tex, s2, uv, 0.) }
${entries}`;
  it('refuses the helpers of a library that has no entry, in whatever stage is named', () => {
    const library = moduleOf(sampled(''));
    expect(messageOf(() => emitGlslModule(library))).toContain(
      'it samples "tex" with "s1" and "s2"',
    );
    expect(messageOf(() => emitGlslModule(library, 'fragment'))).toContain('"s1" and "s2"');
  });
  it('checks only the entries of a stage the module has, and nothing for a stage it lacks', () => {
    const vertexOnly = moduleOf(
      sampled(`class Out { pos: builtin<"position"> }
@vertex export function vs(vi: builtin<"vertex_index">): Out { return { pos: both(vec2(f32(vi))) } }`),
      false,
    );
    expect(messageOf(() => preserved(() => emitGlslModule(vertexOnly, 'vertex')))).toContain(
      '"s1" and "s2"',
    );
    expect(messageOf(() => preserved(() => emitGlslModule(vertexOnly, 'fragment')))).toBe('');
  });
});

describe('a binding keeps the precision it declares', () => {
  it('writes the precision of a depth texture and of a host uniform of each kind', () => {
    const depth = { kind: 'depth-texture', dim: '2d' } as ShaderType;
    const uniforms = [
      hostUniform('u_gain', f32T, { group: 0, binding: 1 }, { precision: 'mediump' }),
      hostUniform('u_size', vec2fT, { group: 0, binding: 2 }, { precision: 'lowp' }),
      hostUniform('u_view', mat4x4fT, { group: 0, binding: 3 }, { precision: 'highp' }),
      hostUniform('u_bare', f32T, { group: 0, binding: 4 }),
    ].map((r) => r.binding);
    const m: ModuleDecl = {
      consts: [],
      structs: [],
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'shadow',
          space: 'uniform',
          type: depth,
          precision: 'mediump',
        },
        ...uniforms,
      ],
      funcs: [],
    };
    const text = emitGlslModule(m);
    expect(text).toContain('uniform mediump sampler2DShadow shadow;');
    expect(text).toContain('uniform mediump float u_gain;');
    expect(text).toContain('uniform lowp vec2 u_size;');
    expect(text).toContain('uniform highp mat4 u_view;');
    expect(text).toContain('uniform float u_bare;');
  });
});

describe('a uniform block spells the structs its members nest', () => {
  it('declares a nested struct ahead of the block that holds it', () => {
    const text = preserved(() =>
      emitGlslModule(
        moduleOf(`class Inner { k: f32 }
class Frame { inner: Inner; s: f32 }
declare const u: uniform<Frame>;
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(u.s) }`),
        'fragment',
      ),
    );
    expect(text).toContain('struct Inner {\n  float k;\n};');
    expect(text).toContain('struct Frame {\n  Inner inner;\n  float s;\n};');
    expect(text).toContain('layout(std140) uniform u_block_ {\n  Frame u;\n};');
    expect(text.indexOf('struct Inner')).toBeLessThan(text.indexOf('struct Frame'));
  });
  it('declares the structs a block reaches through its fields, innermost first', () => {
    const text = preserved(() =>
      emitGlslModule(
        moduleOf(`class C { v: f32 }
class B { c: C }
class A { b: B; s: f32 }
declare const u: uniform<A>;
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(u.s) }`),
        'fragment',
      ),
    );
    expect(text.match(/^struct (\w+) \{/gmu)).toEqual(['struct C {', 'struct B {', 'struct A {']);
    expect(text.indexOf('struct B')).toBeLessThan(text.indexOf('uniform u_block_'));
  });
  it('declares a struct that a field of a field holds', () => {
    const text = preserved(() =>
      emitGlslModule(
        moduleOf(`class C { v: f32 }
class B { c: C }
class A { b: B }
function read(a: A): f32 { return a.b.c.v }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(read({ b: { c: { v: uv.x } } })) }`),
        'fragment',
      ),
    );
    expect(text.match(/^struct (\w+) \{/gmu)).toEqual(['struct C {', 'struct B {', 'struct A {']);
  });
});

describe('the helper definitions follow the calls the module makes', () => {
  it('defines one overload for each integer type a bit builtin is called with', () => {
    const text = preserved(() =>
      emitGlslModule(
        moduleOf(`@fragment export function fs(uv: location<0, vec2>): vec4 {
  const u = u32(uv.x * 8.)
  const i = i32(uv.y * 8.)
  return vec4(f32(countOneBits(u)) + f32(countOneBits(i)))
}`),
        'fragment',
      ),
    );
    expect(text).toMatch(/uint _popcnt\(uint x\) \{[^}]*\}\n\nint _popcnt\(int x\) \{/u);
  });
  it('leaves a bit builtin alone when the module declares a function of its name', () => {
    const text = preserved(() =>
      emitGlslModule(
        moduleOf(`function countOneBits(x: u32): u32 { return x + 1 }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(f32(countOneBits(u32(uv.x)))) }`),
        'fragment',
      ),
    );
    expect(text).not.toContain('_popcnt');
  });
  it('defines the integer division helper for a compound assignment', () => {
    const text = preserved(() =>
      emitGlslModule(
        moduleOf(`@fragment export function fs(uv: location<0, vec2>): vec4 {
  let a: i32 = i32(uv.x * 8.)
  const n = i32(uv.y * 8.)
  a /= n
  return vec4(f32(a))
}`),
        'fragment',
      ),
    );
    expect(text).toContain('int _idiv(int a, int b) {');
    expect(text).toContain('a = _idiv(a, n);');
  });
});

describe('a fragment for a host lists what it keeps and what it needs', () => {
  const m = moduleOf(`class Out { pos: builtin<"position">; uv: location<0, vec2> }
const OutlineWidth: f32 = 1.
@vertex export function vs(vi: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(vi)), uv: vec2(0.) }
}
@fragment export function fs(v: Out): vec4 {
  return vec4(v.uv.x + OutlineWidth)
}`);
  it('declares every struct the stage reaches when the entry is withheld, and only what is spelled otherwise', () => {
    const withheld = preserved(() => emitGlslFragment(m, 'fragment'));
    expect(withheld.source).toContain('struct Out {');
    const whole = preserved(() => emitGlslModule(m, 'fragment'));
    expect(whole).not.toContain('struct Out {');
    expect(whole).toContain('const float OutlineWidth');
  });
  it('lists the extern functions the entry calls', () => {
    const entry = {
      name: 'fs',
      attrs: ['@fragment'],
      params: [],
      ret: vec4fT,
      retAttr: '@location(0)',
      body: [
        {
          s: 'return',
          expr: {
            op: 'construct',
            type: vec4fT,
            args: [{ op: 'call', type: f32T, fn: 'host_fade', args: [] } as Expr],
          },
        },
      ],
    } as const;
    const fragment = emitGlslFragment(
      { consts: [], structs: [], bindings: [], funcs: [entry] },
      'fragment',
    );
    expect(fragment.requires).toEqual(['host_fade']);
  });
});

describe('a subgroup is one invocation', () => {
  it('rewrites a subgroup function to the value of its one lane', () => {
    const text = preserved(() =>
      emitGlslModule(
        moduleOf(`@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(subgroupAdd(uv.x), subgroupBroadcastFirst(uv.y), 0., 1.)
}`),
        'fragment',
      ),
    );
    expect(text).toContain('_ret = vec4(uv.x, uv.y, 0.0, 1.0);');
    expect(text).not.toContain('subgroup');
  });
});
