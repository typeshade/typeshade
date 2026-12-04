// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
function sq(a: f32): f32 { return a * a; }
function scale(k: f32): (a: f32) => f32 {
  const mul = (a: f32): f32 => a * k;
  return mul;
}
function shift(k: f32, j: f32): (a: f32) => f32 {
  const add = (a: f32): f32 => a + k + j;
  return add;
}
function ap(g: (a: f32) => f32, x: f32): f32 { return g(x); }
`;

function agrees(body: string, expected: number[]) {
  const { result } = bothTake(`${head}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a function value holds what its function captures by value (proposal 0162, D1)', () => {
  it('returns a function that reads a parameter of its maker', () => {
    agrees('return vec4(scale(2.)(3.), scale(5.)(3.), 0., 1.);', [6, 15, 0, 1]);
  });
  it('holds the captured value in the value, not in the maker', () => {
    agrees(
      'const a = scale(2.); const b = scale(10.); return vec4(a(3.), b(3.), a(1.), 1.);',
      [6, 30, 2, 1],
    );
  });
  it('chooses between a function with a capture and one without', () => {
    agrees(
      'const k = 4.; const g = k > 1. ? scale(3.) : sq; const h = k < 1. ? scale(3.) : sq; return vec4(g(2.), h(2.), 0., 1.);',
      [6, 4, 0, 1],
    );
  });
  it('shares one struct among functions of one signature with different captures', () => {
    const result = agrees(
      'const k = 4.; const g = k > 9. ? scale(3.) : shift(1., 2.); return vec4(g(2.), scale(3.)(2.), 0., 1.);',
      [5, 6, 0, 1],
    );
    expect(result.wgsl).toContain('c0');
  });
  it('hands a function value that holds a capture to a parameter of function type', () => {
    agrees('return vec4(ap(scale(2.), 3.), ap(shift(1., 1.), 3.), 0., 1.);', [6, 5, 0, 1]);
  });
  it('reads a local of the enclosing body that nothing writes later', () => {
    agrees(
      'const k = 3.; const f = (a: f32): f32 => a + k; const g = f; return vec4(g(1.), 0., 0., 1.);',
      [4, 0, 0, 1],
    );
  });
  it('reads a local written before the function value exists', () => {
    agrees(
      'let k = 1.; k = 5.; const f = (a: f32): f32 => a * k; const g = f; return vec4(g(2.), 0., 0., 1.);',
      [10, 0, 0, 1],
    );
  });
  it('holds a captured vector', () => {
    const { result } = bothTake(
      `"use typeshade";
function dir(v: vec2): (a: f32) => f32 { const d = (a: f32): f32 => a * v.x + v.y; return d; }
@fragment export function fs(): vec4 { return vec4(dir(vec2(2., 1.))(3.), 0., 0., 1.); }`,
    );
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!()).toEqual([7, 0, 0, 1]);
  });
  it('holds a captured function value of another signature', () => {
    const { result } = bothTake(
      `"use typeshade";
function sq(a: f32): f32 { return a * a; }
function neg(a: f32): f32 { return -a; }
function after(k: f32): (a: f32, b: f32) => f32 { const g = k > 1. ? sq : neg; const h = (a: f32, b: f32): f32 => g(a) + b; return h; }
function plain(a: f32, b: f32): f32 { return a * b; }
@fragment export function fs(): vec4 { const m = 2. > 1. ? after(2.) : plain; return vec4(m(3., 2.), 0., 0., 1.); }`,
    );
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!()).toEqual([11, 0, 0, 1]);
    const structs = [...result.glsl!.fragment.matchAll(/struct (\w+) \{([^}]*)\}/g)];
    expect(structs.map((m) => m[2]!.includes('c0'))).toEqual([false, true]);
  });
});

describe('a capture a function value cannot hold yet is refused (proposal 0162, D5)', () => {
  it('refuses a function that writes the variable it reads', () => {
    const { compiler, editor } = bothRefuse(
      `"use typeshade";
function c(): f32 { let k = 1.; const add = (a: f32): f32 => { k += a; return k; }; const g = add; return g(1.); }
@fragment export function fs(): vec4 { return vec4(c(), 0., 0., 1.); }
`,
      'TS8099',
      '"add" is a function value, and it reads "k", which it or the code around it writes after the value exists: a function value that holds a changing variable is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Pass "k" as an argument, or call "add" where its value is needed.',
    );
    expect(compiler.length).toBe(1);
    expect(editor.length).toBe(1);
  });
  it('refuses a function whose variable the enclosing body writes after the value exists', () => {
    bothRefuse(
      `"use typeshade";
function w(): f32 { let k = 1.; const f = (a: f32): f32 => a * k; const g = f; k = 3.; return g(2.); }
@fragment export function fs(): vec4 { return vec4(w(), 0., 0., 1.); }
`,
      'TS8099',
      '"f" is a function value, and it reads "k", which it or the code around it writes after the value exists: a function value that holds a changing variable is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Pass "k" as an argument, or call "f" where its value is needed.',
    );
  });
  it('refuses a function that reads an object, which a value would hold by reference', () => {
    const { compiler } = bothRefuse(
      `"use typeshade";
interface P { x: f32 }
function w(p: P): (a: f32) => f32 { const f = (a: f32): f32 => a * p.x; return f; }
@fragment export function fs(): vec4 { const p: P = { x: 2. }; return vec4(w(p)(2.), 0., 0., 1.); }
`,
      'TS8099',
      '"f" is a function value, and it reads "p", an object that a function value would hold by reference: that is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Pass "p" as an argument, or call "f" where its value is needed.',
    );
    expect(compiler.length).toBe(1);
  });
  it('refuses a function value that would hold a function value of its own signature', () => {
    const { compiler } = bothRefuse(
      `"use typeshade";
function sq(a: f32): f32 { return a * a; }
function neg(a: f32): f32 { return -a; }
function after(k: f32): (a: f32) => f32 { const g = k > 1. ? sq : neg; const h = (a: f32): f32 => g(a) + k; return h; }
@fragment export function fs(): vec4 { return vec4(after(2.)(3.), 0., 0., 1.); }
`,
      'TS8099',
      '"h" is a function value, and it holds "g", a function value that can hold "h" in turn: that is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Pass "g" as an argument, or call "h" where its value is needed.',
    );
    expect(compiler.length).toBe(1);
  });
});
