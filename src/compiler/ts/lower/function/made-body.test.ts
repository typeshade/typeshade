import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { compileModule } from '../../../../core/oracle.js';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';

const classes = `"use typeshade";
class P {
  k: f32;
  constructor(k: f32) { this.k = k; }
  scale(v: f32): f32 { return v * this.k; }
  static twice(v: f32): f32 { return v * 2.; }
}
class C {
  s: f32;
  constructor() { this.s = 0.; }
  add(v: f32): void { this.s += v; }
}
`;

describe('a made function is lowered from its value, with no syntax tree of its own', () => {
  it('a method, a static method and a mutating method handed to an array method', () => {
    const { result } = bothTake(`${classes}
function go(k: f32): f32 {
  const xs: array<f32, 2> = [2., 3.];
  const p = new P(k);
  const a = xs.map(p.scale);
  const b = xs.map(P.twice);
  const c = new C();
  xs.forEach(c.add);
  return a[0] + a[1] + b[0] + b[1] + c.s;
}
@fragment export function fs(): vec4 { return vec4(go(1.), go(2.), 0., 1.); }`);
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([20, 25, 0, 1]);
  });
  it('a choice between a method and an arrow function calls the arm the condition takes', () => {
    const { result } = bothTake(`${classes}
function go(k: f32): f32 {
  const xs: array<f32, 2> = [2., 3.];
  const p = new P(3.);
  const a = xs.map(k > 1. ? (v: f32) => v + 1. : P.twice);
  return a[0] + a[1] + p.k;
}
@fragment export function fs(): vec4 { return vec4(go(0.), go(2.), 0., 1.); }`);
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([13, 10, 0, 1]);
  });
  it('a choice of a function and an arrow function that disagree is refused at the choice', () => {
    bothRefuse(
      `"use typeshade";
function one(a: f32): i32 { return 1; }
function go(k: f32): f32 {
  const xs: array<f32, 2> = [2., 3.];
  const a = xs.map(k > 1. ? one : (v: f32) => v);
  return a[0];
}
@fragment export function fs(): vec4 { return vec4(go(0.), 0., 0., 1.); }`,
      'TS8003',
      'Ternary arm type mismatch: i32 vs f32.',
    );
  });
});
