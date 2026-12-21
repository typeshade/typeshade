// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
function sq(a: f32): f32 { return a * a; }
function cube(a: f32): f32 { return a * a * a; }
class Lens { k: f32 = 2.; m(x: f32): f32 { return x * this.k; } focus = (x: f32): f32 => x * this.k; }
class Runner { run(g: (a: f32) => f32, x: f32): f32 { return g(x); } }
`;

function agrees(source: string, expected: number[]) {
  const { result } = bothTake(`${head}${source}`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
}

describe('a function value written in the call is taken as a held one is (0162, D2a)', () => {
  it('a method value is handed to a method of a class', () => {
    agrees(
      `@fragment export function fs(): vec4 { const l = new Lens(); const r = new Runner(); return vec4(r.run(l.m, 1.), r.run(l.focus, 1.), 0., 1.); }`,
      [2, 2, 0, 1],
    );
  });
  it('the held form gives the same result', () => {
    agrees(
      `@fragment export function fs(): vec4 { const l = new Lens(); const r = new Runner(); const g = l.m; const h = l.focus; return vec4(r.run(g, 1.), r.run(h, 1.), 0., 1.); }`,
      [2, 2, 0, 1],
    );
  });
  it('a choice is handed to an array method', () => {
    agrees(
      `@fragment export function fs(): vec4 {
  const xs: array<f32, 2> = [2., 3.]; const k = 2.;
  const ys = xs.map(k > 1. ? sq : cube); const zs = xs.map(k > 5. ? sq : cube);
  return vec4(ys[0], ys[1], zs[0], zs[1]);
}`,
      [4, 9, 8, 27],
    );
  });
  it('a choice is handed to the some and findIndex of an array', () => {
    agrees(
      `function pos(a: f32): bool { return a > 1.; }
function neg(a: f32): bool { return a < 1.; }
@fragment export function fs(): vec4 {
  const xs: array<f32, 3> = [0., 2., 3.]; const k = 2.;
  return vec4(xs.some(k > 5. ? pos : neg) ? 1. : 0., f32(xs.findIndex(k > 1. ? pos : neg)), f32(xs.findIndex(k > 5. ? pos : neg)), 1.);
}`,
      [1, 1, 0, 1],
    );
  });
  it('a choice is handed to a function and a method', () => {
    agrees(
      `function apply(g: (a: f32) => f32, x: f32): f32 { return g(x); }
@fragment export function fs(): vec4 { const r = new Runner(); const k = 2.; return vec4(apply(k > 1. ? sq : cube, 2.), r.run(k > 1. ? cube : sq, 2.), 0., 1.); }`,
      [4, 8, 0, 1],
    );
  });
});
