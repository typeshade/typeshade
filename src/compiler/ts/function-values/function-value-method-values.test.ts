// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
function sq(a: f32): f32 { return a * a; }
function neg(a: f32): f32 { return -a; }
function apply(g: (a: f32) => f32, x: f32): f32 { return g(x); }
`;

function agrees(source: string, expected: number[]) {
  const { result } = bothTake(`${head}${source}`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a static method and a method with a rich signature are function values (0162, D4)', () => {
  it('a static method is held, handed, stored and chosen', () => {
    agrees(
      `class K { static s(a: f32): f32 { return a * 3.; } }
function go(k: f32): f32 {
  const g = K.s;
  const xs: array<f32, 2> = [1., 2.];
  const t: array<(a: f32) => f32, 2> = [K.s, sq];
  const c = k > 1. ? K.s : neg;
  return g(2.) + apply(K.s, 3.) + xs.map(K.s)[1] + t[1](4.) + c(1.);
}
@fragment export function fs(): vec4 { return vec4(go(0.), go(2.), 0., 1.); }`,
      [6 + 9 + 6 + 16 - 1, 6 + 9 + 6 + 16 + 3, 0, 1],
    );
  });
  it('a static method with an inferred result is a function value', () => {
    agrees(
      `class K { static s(a: f32) { return a * 3.; } }
@fragment export function fs(): vec4 { const g = K.s; return vec4(g(2.), apply(K.s, 3.), 0., 1.); }`,
      [6, 9, 0, 1],
    );
  });
  it('a method with an inferred result is a function value', () => {
    agrees(
      `class K { k: f32 = 1.; m(a: f32) { return a + this.k; } }
@fragment export function fs(): vec4 { const o = new K(); const h = o.m; return vec4(h(2.), apply(o.m, 3.), 0., 1.); }`,
      [3, 4, 0, 1],
    );
  });
  it('a method with a default parameter is a function value under a function type that omits it', () => {
    agrees(
      `class K { m(a: f32, b: f32 = 2.): f32 { return a * b; } }
@fragment export function fs(): vec4 {
  const o = new K();
  const g: (a: f32) => f32 = o.m;
  const h: (a: f32, b: f32) => f32 = o.m;
  return vec4(g(2.), apply(o.m, 3.), h(2., 5.), 1.);
}`,
      [4, 6, 10, 1],
    );
  });
  it('a method with a parameter of function type is a function value', () => {
    agrees(
      `class K { m(g: (a: f32) => f32, x: f32): f32 { return g(x); } }
@fragment export function fs(): vec4 { const o = new K(); const h = o.m; return vec4(h(sq, 2.), h(neg, 3.), 0., 1.); }`,
      [4, -3, 0, 1],
    );
  });
  it('a getter that returns a function is read as a function value', () => {
    agrees(
      `class K { get f(): (a: f32) => f32 { return sq; } static get s(): (a: f32) => f32 { return neg; } }
@fragment export function fs(): vec4 {
  const o = new K();
  const g = o.f;
  return vec4(g(2.), apply(o.f, 3.), apply(K.s, 4.), 1.);
}`,
      [4, 9, -4, 1],
    );
  });
  it('a method with a default parameter, read where no function type is written, says so', () => {
    bothRefuse(
      `${head}class K { m(a: f32, b: f32 = 2.): f32 { return a * b; } }
@fragment export function fs(): vec4 { const o = new K(); const g = o.m; return vec4(g(2.), 0., 0., 1.); }`,
      'TS8099',
      '"o.m" has an optional, default or rest parameter, so its function type has one, and that type is not supported yet (change 0162): hand it where a function type that names the parameters it is called with is written, such as "(a: f32) => f32".',
    );
  });
});
