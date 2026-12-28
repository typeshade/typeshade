import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

function values(source: string): unknown[] {
  const { result } = bothTake(source);
  return [compileModule, compileModuleJs].map((make) => make(result.module).fns['f']!());
}

describe('a compiler-made name gives way to an authored one', () => {
  it('spares a parameter named as a wrapper argument (#3145)', () => {
    const source = `"use typeshade";
function l(callback_arg_1: f32): f32 { return callback_arg_1; }
function two(g: (y: f32, i: f32) => f32): f32 { return g(5., 1.); }
export function f(): f32 { return two(l); }
`;
    expect(values(source)).toEqual([5, 5]);
    expect(bothTake(source).result.wgsl).toContain('callback_arg_1_1');
  });

  it('counts past both callback_arg_0 and callback_arg_0_1', () => {
    const source = `"use typeshade";
const callback_arg_0_1: f32 = 100.;
function l(a: f32, b: f32): f32 { return a * 10. + b + callback_arg_0_1; }
function apply(callback_arg_0: f32, g: (x: f32, y: f32) => f32): f32 {
  return g(callback_arg_0, 2.);
}
function pick(callback_arg_0: boolean): f32 {
  const h = callback_arg_0 ? l : l;
  const xs: array<f32, 1> = [3.];
  return xs.reduce(h, 1.);
}
export function f(): f32 { return apply(5., l) + pick(true); }
`;
    expect(values(source)).toEqual([265, 265]);
  });

  it('spares a kernel array named as the start value of reduce (#3332)', () => {
    const source = `"use typeshade";
export function k(init: array<f32>, out: array<f32>): void {
  out[0] = init.reduce((p, v) => p + v, 1.);
}
`;
    const { result } = bothTake(source, { allowedWarnings: ['TS8070'] });
    for (const make of [compileModule, compileModuleJs]) {
      const out = [0];
      make(result.module).fns['k']!([3, 1, 2] as never, out as never);
      expect(out, make.name).toEqual([7]);
    }
  });

  it.each(['v', 'w', 'p'])('spares a module variable named as the inlined local %s_k', (name) => {
    const source = `"use typeshade";
let ${name}_k: f32 = 100.;
export function k(a: array<f32>, o: array<f32>): void {
  o[0] = a.reduce((p, w) => { const v = w; return p + v + ${name}_k; }, 0.);
}
`;
    const { result } = bothTake(source, { allowedWarnings: ['TS8070'] });
    for (const make of [compileModule, compileModuleJs]) {
      const out = [0];
      make(result.module).fns['k']!([1, 2] as never, out as never);
      expect(out, make.name).toEqual([203]);
    }
  });

  it('spares authored names in a method inside a method', () => {
    const source = `"use typeshade";
export function f(): f32 {
  const i: array<f32, 2> = [1., 2.];
  const acc: array<f32, 2> = [10., 20.];
  const out = i.map((v) => acc.reduce((init, w) => init + w * v, 0.));
  return out[0] + out[1];
}
`;
    expect(values(source)).toEqual([90, 90]);
  });

  it('spares a module variable named init', () => {
    const source = `"use typeshade";
let init: f32 = 100.;
export function f(): f32 {
  const xs: array<f32, 3> = [1., 2., 3.];
  return xs.reduce((a, x) => a + x + init, 0.);
}
`;
    expect(values(source)).toEqual([306, 306]);
  });

  it('spares module functions named as a counter and as a wrapper argument', () => {
    const source = `"use typeshade";
function i(x: f32): f32 { return x * 2.; }
function callback_arg_0(x: f32): f32 { return x + 1.; }
function call(g: (x: f32, y: f32) => f32): f32 { return g(4., 0.); }
export function f(): f32 {
  const xs: array<f32, 2> = [1., 2.];
  return xs.reduce((a, x) => a + i(x), 0.) + call(callback_arg_0);
}
`;
    expect(values(source)).toEqual([11, 11]);
  });

  it('names a made counter in a kernel warning as it did', () => {
    const source = `"use typeshade";
export function k(a: array<f32>, o: array<f32>): void { a.forEach((v) => { o[0] = v; }); }
`;
    const halves = bothTake(source, { allowedWarnings: ['TS8070'] });
    const sentence =
      'This loop runs on the CPU because line 2 writes "o[0]", an element two iterations can ' +
      'share. Write at an index made from the loop counter of a counted for.';
    expect(halves.result.diagnostics.map((d) => d.message)).toEqual([sentence]);
    expect(halves.editorWarnings).toEqual([`typeshade TS8070: ${sentence}`]);
  });

  it('shows no mark in a refusal of a made argument', () => {
    const source = `"use typeshade";
class C { n: f32 = 0.; }
function bump(c: C): void { c.n += 1.; }
export function f(): f32 {
  const cs: array<C, 1> = [new C()];
  const g = bump;
  cs.forEach(g);
  return cs[0].n;
}
`;
    bothRefuse(
      source,
      'TS8073',
      '"bump" writes its parameter "c", the caller\'s object (c: C), and an array method hands a ' +
        'copy of each element to a function that a name or a choice holds. Write a for loop that ' +
        'calls the function.',
    );
  });
});
