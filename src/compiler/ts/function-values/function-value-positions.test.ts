// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
function sq(a: f32): f32 { return a * a; }
function neg(a: f32): f32 { return -a; }
function inc(a: f32): f32 { return a + 1.; }
function pick(k: f32): (a: f32) => f32 { return k > 1. ? sq : neg; }
function ap(g: (a: f32) => f32, x: f32): f32 { return g(x); }
`;

function agrees(body: string, expected: number[]) {
  const { result } = bothTake(`${head}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a function value in every position of proposal 0162, item 4', () => {
  it('is returned and called at once', () => {
    agrees('return vec4(pick(2.)(3.), pick(0.)(3.), 0., 1.);', [9, -3, 0, 1]);
  });
  it('is returned through a variable', () => {
    agrees('const g = pick(2.); return vec4(g(3.), 0., 0., 1.);', [9, 0, 0, 1]);
  });
  it('is handed to a parameter of function type from a local', () => {
    agrees('const g = pick(0.); return vec4(ap(g, 3.), 0., 0., 1.);', [-3, 0, 0, 1]);
  });
  it('is handed to a parameter of function type as a choice at run time', () => {
    agrees(
      'const k = 2.; return vec4(ap(k > 1. ? sq : neg, 3.), ap(sq, 2.), 0., 1.);',
      [9, 4, 0, 1],
    );
  });
  it('is returned by a function from its parameter', () => {
    const { result } = bothTake(
      `${head}function id(g: (a: f32) => f32): (a: f32) => f32 { return g; }
@fragment export function fs(): vec4 { return vec4(id(sq)(3.), id(pick(0.))(3.), 0., 1.); }`,
    );
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!()).toEqual([9, -3, 0, 1]);
  });
  it('is held by a parameter of function type that calls it and hands it on', () => {
    const { result } = bothTake(
      `${head}function twice(g: (a: f32) => f32, x: f32): f32 { return ap(g, g(x)); }
@fragment export function fs(): vec4 { const h = pick(2.); return vec4(twice(h, 2.), twice(neg, 2.), 0., 1.); }`,
    );
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!()).toEqual([16, 2, 0, 1]);
  });
  it('is written with a type annotation', () => {
    agrees('const g: (a: f32) => f32 = sq; return vec4(g(3.), 0., 0., 1.);', [9, 0, 0, 1]);
  });
  it('is stored in a field of an interface', () => {
    const { result } = bothTake(
      `${head}interface Op { f: (a: f32) => f32; w: f32 }
@fragment export function fs(): vec4 { const o: Op = { f: sq, w: 1. }; return vec4(o.f(3.), o.w, 0., 1.); }`,
    );
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!()).toEqual([9, 1, 0, 1]);
  });
  it('is stored in a field of a class and called by a method', () => {
    const { result } = bothTake(
      `${head}class Op { f: (a: f32) => f32 = sq; run(x: f32): f32 { return this.f(x); } }
@fragment export function fs(): vec4 { const o = new Op(); return vec4(o.run(3.), 0., 0., 1.); }`,
    );
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!()).toEqual([9, 0, 0, 1]);
  });
  it('is assigned to a field after it is made', () => {
    const { result } = bothTake(
      `${head}interface Op { f: (a: f32) => f32 }
@fragment export function fs(): vec4 { const o: Op = { f: sq }; o.f = neg; return vec4(o.f(3.), 0., 0., 1.); }`,
    );
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!()).toEqual([-3, 0, 0, 1]);
  });
  it('is an element of an array with a size, read at an index known at run time', () => {
    agrees(
      'const t: array<(a: f32) => f32, 3> = [sq, neg, inc]; let i = 2; i = i - 1; return vec4(t[0](3.), t[i](3.), t[2](3.), 1.);',
      [9, -3, 4, 1],
    );
  });
  it('is written into an element of an array', () => {
    agrees(
      'const t: array<(a: f32) => f32, 2> = [sq, neg]; t[0] = inc; return vec4(t[0](3.), t[1](3.), 0., 1.);',
      [4, -3, 0, 1],
    );
  });
  it('is an arrow function written where a function value is expected', () => {
    const { result } = bothTake(
      `${head}interface Op { f: (a: f32) => f32 }
function mk(): (a: f32) => f32 { return (a) => a + 10.; }
@fragment export function fs(): vec4 {
  const t: array<(a: f32) => f32, 2> = [sq, (a) => a - 1.];
  const o: Op = { f: (a) => a * 7. };
  return vec4(mk()(1.), t[1](3.), o.f(2.), 1.);
}`,
    );
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!()).toEqual([11, 2, 14, 1]);
  });
  it('emits a struct and a switch on every target', () => {
    const result = agrees('return vec4(pick(2.)(3.), 0., 0., 1.);', [9, 0, 0, 1]);
    expect(result.wgsl).toContain('switch');
    expect(result.glsl?.fragment).toContain('switch (');
  });
});

describe('a written function type that stays refused (proposal 0162, D3)', () => {
  it('refuses a function type that returns nothing', () => {
    bothRefuse(
      `${head}function noop(): void {}
function mk(): () => void { return noop; }
@fragment export function fs(): vec4 { return vec4(0.); }`,
      'TS8002',
      '"() => void" is a function type, and a function value returns a value: this is not supported yet (change 0162).',
    );
  });
});
