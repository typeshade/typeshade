// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
function seven(a: f32) { return 7; }
function nine(a: f32) { return 9; }
function ap_u(f: (a: f32) => u32): u32 { return f(1.); }
function ap_i(f: (a: f32) => i32): i32 { return f(1.); }
function ap_f(f: (a: f32) => f32): f32 { return f(1.); }
function pick_u(k: f32): (a: f32) => u32 { return k > 1. ? seven : nine; }
interface Op { f: (a: f32) => u32 }
`;

function agrees(body: string, expected: number[], prelude = head) {
  const { result } = bothTake(`${prelude}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a function whose result its callers infer is a function value (proposal 0162, D7)', () => {
  it('is chosen at run time and called for a u32', () => {
    agrees(
      'const k = 2.; const g = k > 1. ? seven : nine; const h = k < 1. ? seven : nine; const y: u32 = g(1.); const z: u32 = h(1.); return vec4(f32(y), f32(z), 0., 1.);',
      [7, 9, 0, 1],
    );
  });
  it('is chosen at run time and called for an i32', () => {
    agrees(
      'const k = 2.; const g = k > 1. ? seven : nine; const y: i32 = g(1.); return vec4(f32(y), 0., 0., 1.);',
      [7, 0, 0, 1],
    );
  });
  it('is chosen at run time and called for an f32', () => {
    agrees(
      'const k = 0.; const g = k > 1. ? seven : nine; const y: f32 = g(1.); return vec4(y, 0., 0., 1.);',
      [9, 0, 0, 1],
    );
  });
  it('is called for two result types through one value', () => {
    agrees(
      'const k = 2.; const g = k > 1. ? seven : nine; const y: u32 = g(1.); const z: f32 = g(2.); return vec4(f32(y), z, 0., 1.);',
      [7, 7, 0, 1],
    );
  });
  it('is held by a type written with the result the caller asks', () => {
    agrees(
      'const g: (a: f32) => u32 = seven; const y = g(1.); return vec4(f32(y), 0., 0., 1.);',
      [7, 0, 0, 1],
    );
  });
  it('is chosen at run time under a written type', () => {
    agrees(
      'const k = 0.; const g: (a: f32) => u32 = k > 1. ? seven : nine; return vec4(f32(g(1.)), 0., 0., 1.);',
      [9, 0, 0, 1],
    );
  });
  it('is held under a written type while another call asks f32', () => {
    agrees(
      'const g: (a: f32) => u32 = seven; const z: f32 = seven(1.); return vec4(f32(g(1.)), z, 0., 1.);',
      [7, 7, 0, 1],
    );
  });
  it('is handed by its name to a parameter of function type', () => {
    agrees('return vec4(f32(ap_u(seven)), f32(ap_i(nine)), ap_f(seven), 1.);', [7, 9, 7, 1]);
  });
  it('is chosen at run time and handed', () => {
    agrees(
      'const k = 2.; return vec4(f32(ap_i(k > 1. ? seven : nine)), f32(ap_u(k < 1. ? seven : nine)), 0., 1.);',
      [7, 9, 0, 1],
    );
  });
  it('is returned under the type of the function that returns it', () => {
    agrees('return vec4(f32(pick_u(2.)(1.)), f32(pick_u(0.)(1.)), 0., 1.);', [7, 9, 0, 1]);
  });
  it('is the field of an object', () => {
    agrees('const o: Op = { f: seven }; return vec4(f32(o.f(1.)), 0., 0., 1.);', [7, 0, 0, 1]);
  });
  it('is an arrow function bound to a name', () => {
    agrees(
      'const k = 2.; const g = k > 1. ? three : nine; const y: u32 = g(1.); return vec4(f32(y), 0., 0., 1.);',
      [3, 0, 0, 1],
      `${head}const three = (a: f32) => 3;\n`,
    );
  });
  it('is exported and still held for the result the caller asks', () => {
    agrees(
      'const g: (a: f32) => u32 = seven; return vec4(f32(g(1.)), seven(1.), 0., 1.);',
      [7, 7, 0, 1],
      head.replace('function seven', 'export function seven'),
    );
  });
});

describe('a generic function a type names is the instance for that signature (Rule 8.9)', () => {
  const generic = `"use typeshade";
function twice(a) { return a * 2.; }
function one(a) { return 1; }
function ap_f(f: (a: f32) => f32): f32 { return f(3.); }
function ap_u(f: (a: f32) => u32): u32 { return f(3.); }
function pick_f(k: f32): (a: f32) => f32 { return twice; }
`;
  it('is held under a written type', () => {
    agrees(
      'const g: (a: f32) => f32 = twice; return vec4(g(2.), 0., 0., 1.);',
      [4, 0, 0, 1],
      generic,
    );
  });
  it('is chosen at run time under a written type', () => {
    agrees(
      'const k = 0.; const g: (a: f32) => f32 = k > 1. ? twice : (a: f32) => a + 1.; return vec4(g(2.), 0., 0., 1.);',
      [3, 0, 0, 1],
      generic,
    );
  });
  it('is handed to a parameter of function type', () => {
    agrees('return vec4(ap_f(twice), 0., 0., 1.);', [6, 0, 0, 1], generic);
  });
  it('is returned under the type of the function that returns it', () => {
    agrees('return vec4(pick_f(1.)(5.), 0., 0., 1.);', [10, 0, 0, 1], generic);
  });
  it('is the instance of a result its callers infer', () => {
    agrees('return vec4(f32(ap_u(one)), 0., 0., 1.);', [1, 0, 0, 1], generic);
  });
  it('is the instance of a result its callers infer, held under a written type', () => {
    agrees(
      'const g: (a: f32) => u32 = one; return vec4(f32(g(1.)), 0., 0., 1.);',
      [1, 0, 0, 1],
      generic,
    );
  });
  it('stays refused where no type names the parameters', () => {
    bothRefuse(
      `${generic}@fragment export function fs(): vec4 { const g = twice; return vec4(g(2.)); }`,
      'TS8099',
      `"twice" is a function, and a shader has no function values: nothing at run time can hold one, return one or choose between two. Call it where its value is needed, "twice(...)", or hand it to a parameter that takes a function (Rule 8.18).`,
    );
  });
});

describe('a function that writes its result keeps its refusal', () => {
  it('is refused where the type asks another result', () => {
    bothRefuse(
      `"use typeshade";
function plain(a: f32): f32 { return a; }
function ap_u(f: (a: f32) => u32): u32 { return f(1.); }
@fragment export function fs(): vec4 { return vec4(f32(ap_u(plain))); }`,
      'TS8003',
      `"plain" returns f32, where "(a: f32) => u32" returns u32, so it cannot be "f" of "ap_u".`,
    );
  });
});
