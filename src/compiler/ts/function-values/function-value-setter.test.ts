// Verifies: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
let n: f32 = 0.;
function sq(a: f32): f32 { return a * a; }
function dbl(a: f32): f32 { return a * 2.; }
function mk(k: f32): (a: f32) => f32 { return (a) => a + k; }
class B { g: (a: f32) => f32 = sq; set h(v: (a: f32) => f32) { this.g = v; } }
`;

function agrees(source: string, expected: number[]) {
  const { result } = bothTake(`${head}${source}`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  expect(result.wgsl).toBeDefined();
}

describe('a setter that takes a function (0162, D2a)', () => {
  it('takes an arrow function, a named function and a value that captures', () => {
    agrees(
      `@fragment export function fs(): vec4 {
  const k = 5.;
  const b = new B();
  b.h = (a: f32) => a * 2.;
  const x = b.g(3.);
  b.h = sq;
  const y = b.g(3.);
  b.h = (a) => a * k;
  return vec4(x, y, b.g(3.), 1.);
}`,
      [6, 9, 15, 1],
    );
  });
  it('takes a held value, a choice and a returned value', () => {
    agrees(
      `@fragment export function fs(): vec4 {
  const b = new B();
  const q: (a: f32) => f32 = dbl;
  b.h = q;
  const x = b.g(3.);
  b.h = x > 1. ? sq : dbl;
  const y = b.g(3.);
  b.h = mk(2.);
  return vec4(x, y, b.g(3.), 1.);
}`,
      [6, 9, 5, 1],
    );
  });
  it('a static setter calls the function it is given', () => {
    agrees(
      `class S { static set s(v: (a: f32) => f32) { n = v(2.); } }
@fragment export function fs(): vec4 {
  S.s = sq;
  const x = n;
  S.s = (a: f32) => a * 10.;
  return vec4(x, n, 0., 1.);
}`,
      [4, 20, 0, 1],
    );
  });
  it('a getter with the same name, an inherited setter and an interface setter', () => {
    agrees(
      `class G { g: (a: f32) => f32 = sq; get h(): (a: f32) => f32 { return this.g; } set h(v) { this.g = v; } }
class D extends B { set h(v: (a: f32) => f32) { super.h = v; } }
interface I { set h(v: (a: f32) => f32); }
class C implements I { g: (a: f32) => f32 = sq; set h(v: (a: f32) => f32) { this.g = v; } }
@fragment export function fs(): vec4 {
  const a = new G();
  a.h = (p) => p * 2.;
  const d = new D();
  d.h = (p: f32) => p - 1.;
  const c = new C();
  c.h = (p: f32) => p + 4.;
  return vec4(a.h(3.), d.g(3.), c.g(3.), 1.);
}`,
      [6, 2, 7, 1],
    );
  });
});
