// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { packModule } from '../compiler/ts/pack.js';
import { GLSL_WRITER_GLOBALS } from './reserved-words.js';
import type { PackGlDraw, PackGlVertex } from './manifest-types.js';

const HEADER = '"use typeshade";\ndeclare const st: storage<f32[]>;\n';
const OUT = 'interface O { p: builtin<"position">; q: location<0, f32>; }\n';
const FRAGMENT = '@fragment export function f(q: location<0, f32>): vec4 { return vec4(q); }\n';
const INDEX = 'i: builtin<"vertex_index">';

const shapes = {
  bare: (w: string) =>
    `${OUT}@vertex export function v(${INDEX}, ${w}: location<0, f32>): O { return { p: vec4(0., 0., 0., 1.), q: ${w} + st[0] }; }\n${FRAGMENT}`,
  bareImpl: (w: string) =>
    `${OUT}@vertex export function v(${INDEX}, ${w}: location<0, f32>): O { if (${w} > 1.) { return { p: vec4(0.), q: st[0] }; } return { p: vec4(0., 0., 0., 1.), q: ${w} }; }\n${FRAGMENT}`,
  builtin: (w: string) =>
    `${OUT}@vertex export function v(${w}: builtin<"vertex_index">): O { return { p: vec4(0., 0., 0., 1.), q: st[0] + f32(${w}) }; }\n${FRAGMENT}`,
  structParam: (w: string) =>
    `interface I { a: location<0, f32>; }\n${OUT}@vertex export function v(${INDEX}, ${w}: I): O { let t = ${w}; if (t.a > 1.) { return { p: vec4(0.), q: st[0] }; } return { p: vec4(0., 0., 0., 1.), q: t.a + st[0] }; }\n${FRAGMENT}`,
  structField: (w: string) =>
    `interface I { ${w}: location<0, f32>; }\n${OUT}@vertex export function v(${INDEX}, a: I): O { return { p: vec4(0., 0., 0., 1.), q: a.${w} + st[0] }; }\n${FRAGMENT}`,
  fragmentBare: (w: string) =>
    `interface O { p: builtin<"position">; ${w}: location<0, f32>; }\n@vertex export function v(${INDEX}): O { return { p: vec4(0., 0., 0., 1.), ${w}: 1. }; }\n@fragment export function f(${w}: location<0, f32>): vec4 { return vec4(${w} + st[0]); }\n`,
  fragmentBuiltin: (w: string) =>
    `${OUT}@vertex export function v(${INDEX}): O { return { p: vec4(0., 0., 0., 1.), q: 1. }; }\n@fragment export function f(q: location<0, f32>, ${w}: builtin<"front_facing">): vec4 { return vec4(q + st[0] + (${w} ? 1. : 0.)); }\n`,
};

const glslOf = (source: string): string[] => {
  const { result } = bothTake(HEADER + source);
  const pack = packModule(result.module, { console: false });
  const text = (s: PackGlVertex | PackGlDraw | { readonly none: string }): string => {
    if ('vertex' in s) return s.vertex;
    if ('fragment' in s) return s.fragment;
    throw new Error(s.none);
  };
  return [...Object.values(pack.gl!.vertices!), ...Object.values(pack.gl!.draws!)].map(text);
};

const declaresLocalOrParam = (glsl: string, w: string): boolean =>
  new RegExp(`(^|[(,]\\s*|\\n\\s*)(float|uint|bool|I) ${w}\\b(?!\\()`, 'u').test(
    glsl.replace(new RegExp(`\\n\\w+ ${w}\\(`, 'gu'), '\n'),
  );

describe('an entry parameter named like a name the GLSL writer declares, read beside storage (#2132)', () => {
  for (const [shape, make] of Object.entries(shapes))
    it.each([...GLSL_WRITER_GLOBALS])(
      `${shape}: %s is no local, parameter or input of a stage`,
      (w) => {
        for (const glsl of glslOf(make(w))) {
          expect(glsl).not.toMatch(new RegExp(`\\b(in|out) \\w+ ${w};`, 'u'));
          expect(declaresLocalOrParam(glsl, w)).toBe(false);
        }
      },
    );

  it('the vertex copy takes one fresh spelling, and the helper stays callable', () => {
    const [vertex] = glslOf(shapes.bare('_sfetch'));
    expect(vertex).toContain('layout(location = 0) in float a0_sfetch_;');
    expect(vertex).toContain('float _sfetch_ = a0_sfetch_;');
    expect(vertex).toContain('q = (_sfetch_ + _sfetch(st, int(0)));');
  });

  it('a helper that takes the parameter by value is not hidden either', () => {
    const [vertex] = glslOf(shapes.bareImpl('_sfetch'));
    expect(vertex).toContain('O v_impl(uint i, float _sfetch_) {');
    expect(vertex).toContain('_sfetch(st, int(0))');
  });

  it('a builtin-typed parameter takes a fresh spelling', () => {
    const [vertex] = glslOf(shapes.builtin('_f2u'));
    expect(vertex).toContain('uint _f2u_ = uint(gl_VertexID);');
  });

  it('keeps the authored name in WGSL, the manifest and the CPU oracle', () => {
    const source = `${OUT}@vertex export function v(${INDEX}, _sfetch: location<0, f32>): O { return { p: vec4(0., 0., 0., 1.), q: _sfetch }; }\n${FRAGMENT}`;
    const { result } = bothTake(`"use typeshade";\n${source}`);
    expect(result.wgsl).toContain('_sfetch: f32');
    expect(result.wgsl).not.toContain('_sfetch_');
    const pack = packModule(result.module, { console: false });
    expect(pack.entries.find((e) => e.name === 'v')!.inputs!.map((io) => io.name)).toContain(
      '_sfetch',
    );
    expect(result.eval('v', [0, 0.5])).toEqual({ p: [0, 0, 0, 1], q: 0.5 });
  });

  it('leaves a parameter that no writer name touches as it was', () => {
    const [vertex] = glslOf(shapes.bare('y'));
    expect(vertex).toContain('layout(location = 0) in float a_y;');
    expect(vertex).toContain('float y = a_y;');
    expect(vertex).toContain('q = (y + _sfetch(st, int(0)));');
  });
});
