// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, it, expect } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const HEAD = `"use typeshade";
type F = (a: f32) => f32; function sq(a: f32): f32 { return a * a; }
`;
const TAIL = `
@fragment export function fs(): vec4 { return vec4(main(), 0., 0., 1.); }`;
const D5 = '(change 0162, deviation D5: the cell of a by-reference capture)';

function gives(source: string, expected: number) {
  const { result } = bothTake(`${HEAD}${source}${TAIL}`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual([expected, 0, 0, 1]);
  return result;
}

function twice(source: string, callee: string) {
  bothRefuse(
    `${HEAD}${source}${TAIL}`,
    'TS8099',
    `A function value holds a variable or an object in a cell, and a call passes it to "${callee}" while code that "${callee}" runs reads or writes the cell: one object reached two ways in one call is not supported yet ${D5}. Read what the call needs from it before the call, and pass that value.`,
  );
}

const C = (methods: string) =>
  `class C { k: f32 = 3.; mk(): F { return (a: f32) => { this.k += 1.; return this.k + a; }; } ${methods} }\n`;

describe('an object a call reaches two ways is refused (proposal 0162, D5)', () => {
  it('refuses a method that runs a value which writes its object', () => {
    twice(
      `${C('run(g: F): f32 { g(0.); return this.k; }')}function main(): f32 { const c = new C(); const g = c.mk(); return c.run(g); }`,
      'C_run_1',
    );
  });
  it('refuses a function that takes the object and a value which writes it', () => {
    twice(
      `function mk(x: array<f32, 2>): F { return (a: f32) => { x[0] += 1.; return a; }; }
function w(x: array<f32, 2>, g: F): f32 { g(0.); return x[0]; }
function main(): f32 { const x: array<f32, 2> = [3., 4.]; const g = mk(x); return w(x, g); }`,
      'w',
    );
  });
  it('takes a method that writes its object while no value reaches it', () => {
    gives(
      `${C('bump(): void { this.k += 10.; }')}function main(): f32 { const c = new C(); const g = c.mk(); c.bump(); return g(0.) + c.k; }`,
      28,
    );
  });
});

describe('a function value in a field of the object it reads (D5)', () => {
  it('holds the object in a cell, and not the object in its own slot', () => {
    gives(
      `class C { k: f32 = 1.; cb: F = sq; run(): f32 { const v = (a: f32) => a + this.k; return this.cb(v(2.)); } }
function main(): f32 { const c = new C(); return c.run(); }`,
      9,
    );
    gives(
      `interface H { k: f32; g: F }
function mk(h: H): F { return (a: f32) => a + h.k; }
function main(): f32 { const h: H = { k: 1., g: sq }; const g = mk(h); return g(2.); }`,
      3,
    );
  });
  it('refuses a write in a constructor after the value exists, which it cannot show', () => {
    bothRefuse(
      `${HEAD}function mk(c: C): F { return (a: f32) => a + c.k; }
class C { k: f32 = 3.; n: f32 = 0.; constructor() { const g = mk(this); this.k = 7.; this.n = g(0.); } }
function main(): f32 { const c = new C(); return c.n; }${TAIL}`,
      'TS8099',
      `"mk_value" is a function value, and it reads "c", which changes or may change after the value exists, so the value must hold that same variable or object, and the object of "this" is also stored, returned or given a second name. That is not supported yet ${D5}. Pass "c" as an argument, or call "mk_value" where its value is needed.`,
    );
  });
});

describe('a cell of an array (D5)', () => {
  it('is a struct in the emit, since GLSL ES 3.00 has no array of arrays', () => {
    const result = gives(
      `function main(): f32 { const xs: array<f32, 2> = [3., 4.]; let g: F = sq; g = (a: f32) => a + xs[0]; xs[0] = 7.; return g(2.); }`,
      9,
    );
    expect(result.glsl!.fragment).toContain('cell_box_array_f32_2');
  });
});
