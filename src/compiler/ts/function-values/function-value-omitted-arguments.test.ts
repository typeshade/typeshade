// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
function sq(a: f32): f32 { return a * a; }
function opt(a: f32, b?: f32): f32 { return b === undefined ? a : a + b; }
function dflt(a: f32, b: f32 = 10.): f32 { return a + b; }
function none(): f32 { return 7.; }
function sum2(a: f32, b: f32): f32 { return a + b; }
function id(a: f32): f32 { return a; }
type Op = (a: f32, b?: f32) => f32;
type Rest = (...xs: f32[]) => f32;
`;

function agrees(source: string, expected: number[]) {
  const { result } = bothTake(`${head}${source}`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a written function type with an optional parameter (0162, D2a)', () => {
  it('a named function that takes fewer, the same or defaulted parameters is handed to it', () => {
    agrees(
      `function apply(g: (a: f32, b?: f32) => f32, x: f32): f32 { return g(x) + g(x, 1.); }
@fragment export function fs(): vec4 {
  return vec4(apply(sq, 3.), apply(opt, 3.), apply(dflt, 3.), apply(none, 3.));
}`,
      [18, 7, 17, 14],
    );
  });
  it('an arrow function written in the call may name the optional parameter or not', () => {
    agrees(
      `function apply(g: Op, x: f32): f32 { return g(x) + g(x, 1.); }
@fragment export function fs(): vec4 {
  return vec4(apply((a: f32, b?: f32) => a, 3.), apply((a) => a * 2., 3.), apply((a, b) => a + (b ?? 0.), 3.), 1.);
}`,
      [6, 12, 7, 1],
    );
  });
  it('a held value of that type is chosen, called with and without the argument', () => {
    agrees(
      `function go(c: f32): f32 {
  const g: Op = c > 1. ? sq : c > 0. ? opt : dflt;
  return g(3.) + g(3., 1.);
}
@fragment export function fs(): vec4 { return vec4(go(2.), go(1.), go(0.), 1.); }`,
      [18, 7, 17, 1],
    );
  });
  it('the type is held in a field, an element and a return', () => {
    agrees(
      `class Box { f: Op = sq; }
function mk(k: f32): Op { return (a, b) => a * k + (b ?? 0.); }
function go(c: f32): f32 {
  const h = mk(c);
  const t: array<Op, 2> = [sq, (a: f32, b?: f32): f32 => a - (b ?? 5.)];
  const bx = new Box();
  bx.f = c > 0. ? sq : h;
  return h(1.) + h(1., 2.) + t[1](10.) + t[0](3.) + bx.f(2.) + t[1](10., 1.);
}
@fragment export function fs(): vec4 { return vec4(go(2.), go(0.), 0., 1.); }`,
      [33, 25, 0, 1],
    );
  });
  it('an argument that a function does not take is dropped, and a name is not run', () => {
    agrees(
      `function go(x: f32): f32 { const g: Op = sq; return g(x, x + 1.) + g(x, 2. * x); }
@fragment export function fs(): vec4 { return vec4(go(2.), 0., 0., 1.); }`,
      [8, 0, 0, 1],
    );
  });
  it('an optional value reaches a default parameter', () => {
    agrees(
      `function lift(k: f32, c: f32 | undefined): f32 { const g: Op = dflt; return g(k, c); }
@fragment export function fs(): vec4 { return vec4(lift(1., undefined), lift(1., 3.), 0., 1.); }`,
      [11, 4, 0, 1],
    );
  });
  it('an argument that a function does not take is run once, in written order, and dropped', () => {
    agrees(
      `function apply(g: Op, x: f32): f32 {
  let n = 0.;
  const tick = (): f32 => { n += 1.; return n * 100.; };
  const r = g(x, tick());
  return r + n;
}
function held(c: f32): f32 {
  let n = 0.;
  const tick = (): f32 => { n += 1.; return n * 100.; };
  const g: Op = c > 0. ? sq : opt;
  const r = g(2., tick());
  return r + n * 1000.;
}
function short(c: f32): f32 {
  let n = 0.;
  const tick = (): f32 => { n += 1.; return n; };
  const g: Op = sq;
  const r = c > 0. && g(2., tick()) > 1. ? 1. : 0.;
  return r + n * 10.;
}
@fragment export function fs(): vec4 {
  return vec4(apply(sq, 3.) + apply(opt, 3.), held(1.) + held(0.), short(1.) + short(0.) * 100., 1.);
}`,
      [114, 2106, 11, 1],
    );
  });
  it('an argument with an effect that a loop test would run is refused as not supported yet', () => {
    bothRefuse(
      `${head}function go(c: f32): f32 {
  let n = 0.;
  const tick = (): f32 => { n += 1.; return n; };
  const g: Op = sq;
  let s = 0.;
  while (g(c, tick()) < 20. && s < 5.) { s += 1.; }
  return s + n * 10.;
}
@fragment export function fs(): vec4 { return vec4(go(2.), 0., 0., 1.); }`,
      'TS8099',
      '"tick()" has a call or a write in it, and "g" does not take it, so it runs first and its value is dropped: that is not supported yet (change 0162) where this call stands, in a loop\'s test. Run it in a statement before the call.',
    );
  });
});

describe('a written function type with a rest parameter (0162, D2a)', () => {
  it('functions of any count of parameters are held, chosen and handed under it', () => {
    agrees(
      `function apply(g: Rest, x: f32): f32 { return g(x, x); }
function go(c: f32): f32 {
  const g: Rest = c > 0. ? sum2 : (a: f32, b: f32): f32 => a - b;
  return g(1., 2.) + apply(sum2, 2.) + apply(id, 1.);
}
@fragment export function fs(): vec4 { return vec4(go(2.), go(0.), 0., 1.); }`,
      [8, 4, 0, 1],
    );
  });
  it('a rest parameter after a fixed one names the fixed type', () => {
    agrees(
      `function apply(g: (k: f32, ...xs: f32[]) => f32): f32 { return g(1., 2., 3.); }
@fragment export function fs(): vec4 { return vec4(apply(sq), apply((a, b, c) => a + b + c), 0., 1.); }`,
      [1, 6, 0, 1],
    );
  });
  it('a call that passes fewer arguments than a function it may hold needs is refused', () => {
    bothRefuse(
      `${head}function go(c: f32): f32 {
  const g: Rest = c > 0. ? sum2 : id;
  return g(1.);
}
@fragment export function fs(): vec4 { return vec4(go(2.), 0., 0., 1.); }`,
      'TS8019',
      'This call passes 1 argument(s), and the value it calls may hold "sum2", which needs 2. A rest parameter fixes no count, and a shader has no undefined to fill the rest: pass every argument that a function held under the type needs.',
    );
  });
});

describe('a method read as a value, with a default or optional parameter (0162, D4)', () => {
  it('is a function value with the parameter optional, and is handed to such a type', () => {
    agrees(
      `class K { k: f32 = 1.; m(a: f32, b: f32 = 2.): f32 { return a * b + this.k; } n(a: f32, b?: f32): f32 { return b === undefined ? a : a - b; } }
function apply(g: Op, x: f32): f32 { return g(x) + g(x, 1.); }
@fragment export function fs(): vec4 {
  const o = new K();
  const g = o.m;
  const h = o.n;
  return vec4(g(3.), g(3., 4.), h(3.) + h(3., 1.), apply(o.m, 1.) + apply(o.n, 1.));
}`,
      [7, 13, 5, 6],
    );
  });
  it('is the callback of an array method, which passes the index', () => {
    agrees(
      `class K { k: f32 = 1.; m(a: f32, b: i32 = 2): f32 { return a * f32(b) + this.k; } n(a: f32, b?: i32): f32 { return a; } p(a: f32, c: f32 = 4.): f32 { return a + c; } }
@fragment export function fs(): vec4 {
  const o = new K();
  const xs: array<f32, 3> = [1., 2., 3.];
  const u = xs.map(o.m);
  const w = xs.map(o.n);
  return vec4(u[0] + u[1] + u[2], w[2], xs.reduce(o.p, 0.), 1.);
}`,
      [11, 3, 6, 1],
    );
  });
});
