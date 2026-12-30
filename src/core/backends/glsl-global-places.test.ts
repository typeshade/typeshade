// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';
import { emitGlslModule } from './glsl.js';

const program = (declaration: string, body: string, result: string): string => `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
let R: array<P, 3>;
${declaration}
function g(p: P, n: i32): f32 {
  ${body}
  let s = 0.0;
  for (let j = 0; j < 2; j++) { s += bump(p); }
  return ${result};
}
export function t(x: f32, y: f32): f32 {
  R = [new P(), new P(), new P()];
  let k = 1;
  if (x > 5) { k = 2; }
  const r = g(R[k], 5);
  return r + R[1].a * 1000;
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x, uv.y)); }
`;

const glslOf = (source: string): { glsl: string; value: number } => {
  const { module } = bothTake(source).result;
  return {
    glsl: emitGlslModule(module, 'fragment'),
    value: compileModule(module).fns['t']!(3, -1.5) as number,
  };
};

describe('the index parameter of a module place takes a free name (#2701)', () => {
  it('beside a local of the function', () => {
    const { glsl, value } = glslOf(program('', 'let at0 = n; at0 += 1;', 's + f32(at0) * 100'));
    expect(glsl).toContain('float g_R_at(int at1_0, int n)');
    expect(value).toBe(3605);
  });

  it('beside a module variable that the function reads', () => {
    const { glsl, value } = glslOf(program('let at0: i32 = 7;', '', 's + f32(at0) * 100'));
    expect(glsl).toContain('float g_R_at(int at1_0, int n)');
    expect(glsl).toContain('int at0 = 7;');
    expect(value).toBe(3705);
  });

  it('keeps at0 where no name of the function takes it', () => {
    const { glsl } = glslOf(program('', 'let atlas = n;', 's + f32(atlas) * 100'));
    expect(glsl).toContain('float g_R_at(int at0, int n)');
  });
});

describe('a value parameter stays a copy where the callee writes the same place', () => {
  const held = (type: string, one: string, shown: string, callee: string, call: string): string =>
    `"use typeshade";
type T = ${type};
class C { r: T = 1.; }
function rd(u: T): f32 { return ${shown}; }
${callee}
export function t(x: f32, y: f32): f32 {
  const h = new C();
  h.r = ${one};
  return ${call} + 9. * rd(h.r);
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x, uv.y)); }
`;
  const TYPES = [
    ['boolean | f32', "typeof u === 'number' ? u : 70."],
    ['f32 | undefined', 'u === undefined ? 70. : u'],
    ['f32 | null', 'u === null ? 70. : u'],
  ] as const;
  const CALLEES = [
    [
      'before the object',
      'function m(a: T, c: C): f32 { c.r = 5.; return rd(a); }',
      'm(h.r, h)',
      ['float m_t_h(', ' a) {'],
      48,
    ],
    [
      'after the object',
      'function m(c: C, a: T): f32 { c.r = 5.; return rd(a); }',
      'm(h, h.r)',
      ['float m_t_h(', ' a) {'],
      48,
    ],
    [
      'of a function whose callee writes the object',
      'function n(c: C): void { c.r = 5.; }\nfunction m(a: T, c: C): f32 { n(c); return rd(a); }',
      'm(h.r, h)',
      ['float m_t_h(', ' a) {'],
      48,
    ],
    [
      'that the callee hands on',
      'function n(c: C, b: T): f32 { c.r = 5.; return rd(b); }\nfunction m(a: T, c: C): f32 { return n(c, a) + 2. * rd(a); }',
      'm(h.r, h)',
      ['float n_t_h(', ' b) {'],
      54,
    ],
  ] as const;
  for (const [type, shown] of TYPES)
    it.each(CALLEES)(`${type}: a parameter %s`, (_, callee, call, [name, parameter], want) => {
      const { glsl, value } = glslOf(held(type, 'x', shown, callee, call));
      const line = glsl.split('\n').find((l) => l.startsWith(name));
      expect(line).toEndWith(parameter);
      expect(value).toBe(want);
    });

  it('stays a copy where a literal index and a run-time index may be one', () => {
    const { glsl, value } = glslOf(`"use typeshade";
type T = boolean | f32;
class C { r: T = 1.; }
function rd(u: T): f32 { return typeof u === 'number' ? u : 70.; }
function m(a: T, c: C): f32 { c.r = 5.; return rd(a); }
export function t(x: f32, y: f32): f32 {
  const l: array<C, 2> = [new C(), new C()];
  l[1].r = x;
  const i = i32(x) - 2;
  return m(l[1].r, l[i]) + 9. * rd(l[1].r);
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x, uv.y)); }
`);
    expect(value).toBe(48);
    expect(glsl).toMatch(
      /float m_t_l_at\(int at0, _union_bool_f32_ a\)|float m_t_l_at\(_union_bool_f32_ a, int at0\)/,
    );
  });

  it('is read by its name where the callee writes another object', () => {
    const callee =
      'function m(a: T, c: C): f32 { c.r = 5.; return rd(a); }\nfunction k(a: T): f32 { const g = new C(); return m(a, g) + rd(g.r); }';
    const { glsl, value } = glslOf(
      held('boolean | f32', 'x', "typeof u === 'number' ? u : 70.", callee, 'k(h.r)'),
    );
    expect(value).toBe(35);
    expect(glsl).toContain('float m_fs_gv0_k_g() {');
  });
});
