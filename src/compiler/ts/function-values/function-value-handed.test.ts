// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
function sq(a: f32): f32 { return a * a; }
function neg(a: f32): f32 { return -a; }
function pick(k: f32): (a: f32) => f32 { return k > 1. ? sq : neg; }
`;

function agrees(source: string, expected: number[]) {
  const { result } = bothTake(`${head}${source}`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a function value is handed to a parameter of function type of every callee (0162, D2a)', () => {
  it('a method takes a held value, a named function and an arrow function', () => {
    agrees(
      `class K { k: f32 = 2.; ap(g: (a: f32) => f32, x: f32): f32 { return g(x) * this.k; } }
@fragment export function fs(): vec4 {
  const o = new K(); const h = pick(0.);
  return vec4(o.ap(h, 3.), o.ap(pick(2.), 3.), o.ap(sq, 2.) + o.ap((a) => a + 1., 1.), 1.);
}`,
      [-6, 18, 12, 1],
    );
  });
  it('a static method takes a held value', () => {
    agrees(
      `class K { static ap(g: (a: f32) => f32, x: f32): f32 { return g(x); } }
@fragment export function fs(): vec4 { const h = pick(2.); return vec4(K.ap(h, 3.), K.ap(neg, 3.), 0., 1.); }`,
      [9, -3, 0, 1],
    );
  });
  it('a constructor takes a held value', () => {
    agrees(
      `class K { v: f32; constructor(g: (a: f32) => f32) { this.v = g(3.); } }
@fragment export function fs(): vec4 { const h = pick(0.); const o = new K(h); const p = new K(sq); return vec4(o.v, p.v, 0., 1.); }`,
      [-3, 9, 0, 1],
    );
  });
  it('a local function takes a held value', () => {
    agrees(
      `@fragment export function fs(): vec4 {
  function ap(g: (a: f32) => f32, x: f32): f32 { return g(x); }
  const h = pick(0.); const m = 2.;
  return vec4(ap(h, 3.), ap(pick(2.), 3.), ap(sq, 2.) * m, 1.);
}`,
      [-3, 9, 8, 1],
    );
  });
  it('an array method takes a held value, a call result, a field and an element', () => {
    agrees(
      `function pos(a: f32): bool { return a > 0.; }
function add(a: f32, b: f32): f32 { return a + b; }
interface Op { f: (a: f32) => f32 }
@fragment export function fs(): vec4 {
  const xs: array<f32, 3> = [1., -2., 3.];
  const h = pick(0.); const p = pos; const s = add; const o: Op = { f: sq };
  const t: array<(a: f32) => f32, 2> = [sq, neg];
  const a = xs.map(h); const b = xs.map(pick(2.)); const c = xs.map(o.f); const d = xs.map(t[1]);
  return vec4(a[1] + b[1] + c[2] + d[2], xs.some(p) ? 1. : 0., xs.reduce(s, 0.), 3.);
}`.replace(', );', ');'),
      [2 + 4 + 9 - 3, 1, 2, 3],
    );
  });
});
