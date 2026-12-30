// Verifies: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
let n: f32 = 0.;
function f(): f32 { n = n + 1.; return n; }
function sq(a: f32): f32 { return a * a; }
function pa(): f32 { n = n * 10. + 1.; return 0.; }
type Op = (a: f32, b?: f32) => f32;
`;

function agrees(body: string, expected: number[]) {
  const { result } = bothTake(`${head}@fragment export function fs(): vec4 {
  const g: Op = sq;
${body}
}`);
  expect(result.wgsl).toBeDefined();
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
}

const overtaken = (moved: string, call: string, ahead: string) =>
  `"${moved}" runs in a statement of its own before "${call}", and "${ahead}" is written before it in the same expression, so it would run late: that is not supported yet (change 0162). Take "${ahead}" in a const first.`;

describe('a dropped argument with an effect in a loop test (0162, D2a)', () => {
  it('runs once for each test of a while', () => {
    agrees(
      `let s = 0.; while (g(s, f()) < 4.) { s = s + 1.; } return vec4(s, n, 0., 1.);`,
      [2, 3, 0, 1],
    );
  });
  it('runs once for each test when the body continues', () => {
    agrees(
      `let s = 0.; while (g(s, f()) < 4.) { s = s + 1.; continue; } return vec4(s, n, 0., 1.);`,
      [2, 3, 0, 1],
    );
  });
  it('runs once for each test of a for, also when the body continues', () => {
    agrees(
      `let k = 0.; for (let s = 0.; g(s, f()) < 4.; s += 1.) { if (s > 0.) { continue; } k += 1.; } return vec4(k, n, 0., 1.);`,
      [1, 3, 0, 1],
    );
  });
  it('runs only where the left side of && or || lets the call run', () => {
    agrees(
      `let k = 0.; for (let s = 0.; s < 2. && g(s, f()) < 4.; s += 1.) { k += 1.; } return vec4(k, n, 0., 1.);`,
      [2, 2, 0, 1],
    );
    agrees(
      `let k = 0.; for (let s = 0.; s < 1. || g(s, f()) < 4.; s += 1.) { k += 1.; } return vec4(k, n, 0., 1.);`,
      [2, 2, 0, 1],
    );
  });
  it('runs in the arm of a conditional that is taken', () => {
    agrees(
      `let k = 0.; while (k < 3. && (k < 1. ? g(1., f()) : g(2., f())) > 0.) { k += 1.; } return vec4(k, n, 0., 1.);`,
      [3, 3, 0, 1],
    );
  });
  it('is refused where a call written before it would run late', () => {
    bothRefuse(
      `${head}@fragment export function fs(): vec4 {
  const g: Op = sq;
  let s = 0.;
  while (pa() < g(s, f())) { s = s + 1.; }
  return vec4(s, n, 0., 1.);
}`,
      'TS8099',
      overtaken('f()', 'g(s, f())', 'pa()'),
    );
  });
  it('is refused where a variable read before it would be read late', () => {
    bothRefuse(
      `${head}@fragment export function fs(): vec4 {
  const g: Op = sq;
  let s = 0.;
  while (n < g(s, f())) { s = s + 1.; }
  return vec4(s, n, 0., 1.);
}`,
      'TS8099',
      overtaken('f()', 'g(s, f())', 'n'),
    );
  });
  it('is refused where the callee or a member could be read late', () => {
    bothRefuse(
      `${head}class C { static v: f32 = 0.; static bump(): f32 { C.v += 1.; return C.v; } }
@fragment export function fs(): vec4 {
  const g: Op = sq;
  let s = 0.;
  while (C.v < g(s, C.bump())) { s += 1.; }
  return vec4(s, n, 0., 1.);
}`,
      'TS8099',
      overtaken('C.bump()', 'g(s, C.bump())', 'C.v'),
    );
    bothRefuse(
      `${head}@fragment export function fs(): vec4 {
  let h: Op = sq;
  const swap = (): f32 => { h = sq; return 0.; };
  let k = 0.;
  while (h(0., swap()) < 1. && k < 1.) { k += 1.; }
  return vec4(k, n, 0., 1.);
}`,
      'TS8099',
      overtaken('swap()', 'h(0., swap())', 'h'),
    );
  });
  it.each([
    ['a const object that the function writes', 'const', 'p.x += 1.; return p.x;', [2, 4, 3, 1]],
    ['an object of a let that the function reads', 'let', 'return p.x;', [3, 1, 4, 1]],
  ])('passes %s by reference', (_form, keyword, body, expected) => {
    const { result } = bothTake(`${head}class P { x: f32 = 1.; }
function member(p: P): f32 { ${body} }
type OpP = (p: P, b?: f32) => f32;
@fragment export function fs(): vec4 {
  const g: OpP = member;
  ${keyword} p = new P();
  let k = 0.;
  while (g(p, f()) < 4. && k < 3.) { k += 1.; }
  return vec4(k, p.x, n, 1.);
}`);
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  });
  it('refuses a vector that is not a const', () => {
    bothRefuse(
      `${head}function read(v: vec2): f32 { return v.x; }
type OpV = (v: vec2, b?: f32) => f32;
@fragment export function fs(): vec4 {
  const g: OpV = read;
  let v = vec2(1., 2.);
  let k = 0.;
  while (g(v, f()) < 4. && k < 3.) { k += 1.; }
  return vec4(k, v.x, n, 1.);
}`,
      'TS8099',
      '"v" passes an object to "g(v, f())", whose dropped argument runs first: in a loop\'s test that is supported only for a const so far (change 0162). Take the call out of the test.',
    );
  });
});
