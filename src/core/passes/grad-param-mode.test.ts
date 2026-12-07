import { describe, expect, it } from 'vitest';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';
import { compileModuleJs } from '../cpu-codegen.js';
import { emitModule } from '../backends/wgsl.js';
import { grad } from './grad.js';

const source = `"use typeshade"
class P { a: f32; constructor(a: f32) { this.a = a; } }
export function f(p: P, k: f32): f32 {
  p.a = p.a + 1.
  return p.a * k
}
`;

describe('grad keeps the qualifiers of the parameters it copies', () => {
  const m = bothTake(source).result.module;

  it('the source function writes its parameter', () => {
    expect(m.funcs.find((f) => f.name === 'f')!.params[0]!.mode).toBe('inout');
  });

  it('the derivative keeps mode inout on p', () => {
    const d = grad(m, 'f', 'k');
    const df = d.module.funcs.find((f) => f.name === d.name)!;
    expect(df.params.map((p) => p.mode)).toEqual(['inout', undefined]);
  });

  it('the derivative returns p.a + 1 and writes the caller object', () => {
    const d = grad(m, 'f', 'k');
    for (const make of [compileModule, compileModuleJs]) {
      const fn = make(d.module).fns[d.name] as (p: { a: number }, k: number) => number;
      const p = { a: 2 };
      expect(fn(p, 5)).toBeCloseTo(3);
      expect(p.a).toBe(3);
    }
  });

  it('the derivative emits WGSL with a pointer parameter', () => {
    const d = grad(m, 'f', 'k');
    expect(emitModule(d.module)).toMatch(new RegExp(`fn ${d.name}\\(p: ptr<function`));
  });

  it('the jvp of a callee keeps mode inout on p', () => {
    const src = `"use typeshade"
class P { a: f32; constructor(a: f32) { this.a = a; } }
function g(p: P, k: f32): f32 {
  p.a = p.a + 1.
  return p.a * k
}
export function h(p: P, k: f32): f32 {
  return g(p, k) * k
}
`;
    const mm = bothTake(src).result.module;
    const d = grad(mm, 'h', 'k');
    const jvp = d.module.funcs.find((f) => f.name === 'g_jvp')!;
    expect(jvp.params.map((p) => [p.name, p.mode])).toEqual([
      ['p', 'inout'],
      ['k', undefined],
      ['d_k', undefined],
    ]);
  });
});
