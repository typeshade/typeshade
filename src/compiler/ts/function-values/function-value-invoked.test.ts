// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
function sq(a: f32): f32 { return a * a; }
function ap(g: (a: f32) => f32, x: f32): f32 { return g(x); }
class K { k: f32 = 2.; m(a: f32): f32 { return a * this.k; } }
`;

function agrees(source: string, expected: number[]) {
  const { result } = bothTake(`${head}${source}`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('an immediately invoked function and a method value are function values (0162, D4)', () => {
  it('an arrow function is called where it is written', () => {
    agrees(
      `@fragment export function fs(): vec4 {
  const k = 3.;
  return vec4((() => 1.)(), ((a: f32) => a * 2.)(3.), (function (a: f32): f32 { return a + k; })(1.), 1.);
}`,
      [1, 6, 4, 1],
    );
  });
  it('an arrow function called where it is written writes a variable it reads', () => {
    agrees(
      `@fragment export function fs(): vec4 {
  let n = 1.;
  (() => { n = n + 4.; })();
  return vec4(n, 0., 0., 1.);
}`,
      [5, 0, 0, 1],
    );
  });
  it('a method is held and called', () => {
    agrees(
      `@fragment export function fs(): vec4 { const o = new K(); const g = o.m; return vec4(g(3.), 0., 0., 1.); }`,
      [6, 0, 0, 1],
    );
  });
  it('a method is handed on, chosen with a function and stored in an array', () => {
    agrees(
      `@fragment export function fs(): vec4 {
  const o = new K(); const c = 5.; const g = c > 1. ? o.m : sq;
  const t: array<(a: f32) => f32, 2> = [sq, o.m];
  return vec4(ap(o.m, 3.), g(3.), t[1](4.), 1.);
}`,
      [6, 6, 8, 1],
    );
  });
});
