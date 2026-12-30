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
