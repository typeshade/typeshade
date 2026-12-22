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

describe('a choice with an arrow function written in an arm is a function value (0162, D2a)', () => {
  it('a function of the file takes it, with a typed, an untyped and a capturing arrow', () => {
    agrees(
      `function go(k: f32): f32 {
  const m = 10.;
  return apply(k > 1. ? (a: f32) => a + 1. : sq, 3.) + apply(k > 1. ? (a) => a * m : neg, 2.);
}
@fragment export function fs(): vec4 { return vec4(go(0.), go(2.), apply(0. > 1. ? (a) => a : (a) => a - 1., 5.), 1.); }`,
      [9 - 2, 4 + 20, 4, 1],
    );
  });
  it('a method, a static method, a constructor and a local function take it', () => {
    agrees(
      `class K {
  v: f32;
  constructor(g: (a: f32) => f32, k: f32) { this.v = g(k); }
  ap(g: (a: f32) => f32, x: f32): f32 { return g(x); }
  static st(g: (a: f32) => f32, x: f32): f32 { return g(x); }
}
function go(k: f32): f32 {
  function loc(g: (a: f32) => f32, x: f32): f32 { return g(x); }
  const o = new K(k > 1. ? (a: f32) => a + 1. : sq, 3.);
  return o.v + o.ap(k > 1. ? (a) => a + 2. : neg, 3.) + K.st(k > 1. ? (a) => a + 3. : sq, 3.) + loc(k > 1. ? (a) => a + 4. : neg, 3.);
}
@fragment export function fs(): vec4 { return vec4(go(0.), go(2.), 0., 1.); }`,
      [12, 22, 0, 1],
    );
  });
  it('an array method takes it: map, some and reduce', () => {
    agrees(
      `function go(k: f32): f32 {
  const m = 5.;
  const xs: array<f32, 3> = [1., -2., 3.];
  const a = xs.map(k > 1. ? (v: f32) => v + m : sq);
  const c = xs.reduce(k > 1. ? (acc: f32, v: f32) => acc + v : (acc: f32, v: f32) => acc * v, 1.);
  return a[0] + a[1] + a[2] + (xs.some(k > 1. ? (v) => v > 2. : (v) => v > 5.) ? 100. : 0.) + c;
}
@fragment export function fs(): vec4 { return vec4(go(0.), go(2.), 0., 1.); }`,
      [8, 120, 0, 1],
    );
  });
  it('a nested choice, and a choice of a named function, a held value and an arrow function', () => {
    agrees(
      `function go(k: f32): f32 {
  const h = k > 0. ? neg : sq;
  const xs: array<f32, 2> = [2., 3.];
  const a = xs.map(k > 1. ? (v: f32) => v + 1. : k > 0. ? h : (v: f32) => v * 10.);
  return a[0] + a[1] + apply(k > 1. ? h : (v: f32) => v * 10., 1.);
}
@fragment export function fs(): vec4 { return vec4(go(0.), go(1.), go(2.), 1.); }`,
      [60, 5, 6, 1],
    );
  });
  it('a form that is no choice of functions says what it reads one from', () => {
    bothRefuse(
      `${head}@fragment export function fs(): vec4 { const xs: array<f32, 2> = [1., 2.]; const r = xs.map((xs.length, sq)); return vec4(r[0], 0., 0., 1.); }`,
      'TS8099',
      '"f" of "xs.map" takes a function, and "(xs.length, sq)" is no form it reads one from: hand over a name, an arrow function written there, a function value that a variable, a field, an element or a call holds, or a choice among those.',
    );
  });

  it('a choice whose arms return two types is the ternary that refuses them', () => {
    const go = (choice: string): string => `"use typeshade";
function one(a: f32): i32 { return 1; }
function go(k: f32): f32 {
  const xs: array<f32, 2> = [2., 3.];
  const a = xs.map(${choice});
  return a[0];
}
@fragment export function fs(): vec4 { return vec4(go(0.), 0., 0., 1.); }`;
    for (const choice of [
      'k > 1. ? (v: f32) => v * 2. : one',
      'k > 1. ? (v: f32) => v + 1. : (v: f32) => i32(v)',
    ]) {
      const { result } = bothRefuse(go(choice), 'TS8003', 'Ternary arm type mismatch: f32 vs i32.');
      const at = result.diagnostics[0]!;
      expect(go(choice).slice(at.start!, at.start! + at.length!)).toBe(choice);
    }
  });
  it('a choice of void arrow functions runs the arm that the condition takes', () => {
    const { result } = bothTake(`"use typeshade";
function go(k: f32): f32 {
  const xs: array<f32, 2> = [2., 3.];
  let s = 0.;
  xs.forEach(k > 1. ? (v: f32) => { s += v; } : (v: f32) => { s -= v * 2.; });
  return s;
}
@fragment export function fs(): vec4 { return vec4(go(0.), go(2.), 0., 1.); }`);
    expect(result.wgsl).toMatch(
      /if \(callback_choice_0\) \{\n\s+go_f_function\(s, callback_arg_0\);\n\s+\} else \{\n\s+go_f_function_1\(s, callback_arg_0\);/,
    );
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([-10, 5, 0, 1]);
  });

  it('a nested choice whose arms disagree is refused at the outer conditional', () => {
    const cases = [
      [
        'const a = xs.map(',
        'k > 1. ? (v: f32) => 1 : k > 2. ? (v: f32) => 2 : (v: f32) => i32(v)',
        '); return f32(a[0]);',
      ],
      [
        'xs.forEach(',
        'k > 1. ? (v: f32) => v : k > 2. ? (v: f32) => v * 2. : (v: f32) => i32(v)',
        '); return 0.;',
      ],
    ] as const;
    for (const [before, choice, after] of cases) {
      const source = `"use typeshade";
function go(k: f32): f32 { const xs: array<f32, 2> = [2., 3.]; ${before}${choice}${after} }
@fragment export function fs(): vec4 { return vec4(go(0.), 0., 0., 1.); }`;
      const { result } = bothRefuse(source, 'TS8003', 'Ternary arm type mismatch: f32 vs i32.');
      const at = result.diagnostics[0]!;
      expect(source.slice(at.start!, at.start! + at.length!)).toBe(choice);
    }
  });
});
