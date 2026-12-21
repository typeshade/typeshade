import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';
import { compileModuleJs } from '../cpu-codegen.js';
import { emitModule } from '../backends/wgsl.js';
import { grad } from './grad.js';

const source = `"use typeshade";
class P { a: f32; constructor(a: f32) { this.a = a; } }
export function f(p: P, k: f32): f32 {
  p.a = p.a + 1.;
  return p.a * k;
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
    const src = `"use typeshade";
class P { a: f32; constructor(a: f32) { this.a = a; } }
function g(p: P, k: f32): f32 {
  p.a = p.a + 1.;
  return p.a * k;
}
export function h(p: P, k: f32): f32 {
  return g(p, k) * k;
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

describe('grad copies no entry attribute onto a parameter', () => {
  const src = `"use typeshade";
@fragment export function fs(p: builtin<"position">, k: location<0, f32>): vec4 { return vec4(k * p.x); }
`;
  const m = bothTake(src).result.module;
  const d = grad(m, 'fs', 'k');
  const df = d.module.funcs.find((f) => f.name === d.name)!;

  it('the derivative parameters carry name and type only', () => {
    expect(df.params.map((p) => Object.keys(p).sort())).toEqual(
      df.params.map(() => ['name', 'type']),
    );
  });

  it('the emitted derivative has no attribute on a parameter', () => {
    const wgsl = emitModule(d.module);
    const line = wgsl.split('\n').find((l) => l.includes(`fn ${d.name}(`))!;
    expect(line).not.toMatch(/@builtin|@location/);
  });
});
