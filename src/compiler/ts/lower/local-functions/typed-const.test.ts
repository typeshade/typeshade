// Verifies: Rule 8.17 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { compileModule } from '../../../../core/oracle.js';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
type Op = (a: f32, b: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function ap(g: F, x: f32): f32 { return g(x); }
`;

function agrees(body: string, expected: number[]) {
  const { result } = bothTake(`${head}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a const inside a function with a function type on it (change 0162, part 2g)', () => {
  it('holds an arrow function', () => {
    const result = agrees(
      'const g: F = (a: f32) => a * 2.; return vec4(g(3.), 0., 0., 1.);',
      [6, 0, 0, 1],
    );
    expect(result.wgsl).toContain('_fn_f32_f32_');
    expect(result.glsl?.fragment).toBeDefined();
  });
  it('gives the parameters their types from the type on the const', () => {
    agrees(
      `const g: F = (a) => a * 2.; const h: F = function (a) { return a + 1.; };
      return vec4(g(3.), h(3.), 0., 1.);`,
      [6, 4, 0, 1],
    );
  });
  it('reads a variable that changes after the value exists', () => {
    agrees(
      'let k = 2.; const g: F = (a) => a * k; k = 5.; return vec4(g(3.), 0., 0., 1.);',
      [15, 0, 0, 1],
    );
    agrees(
      'let s = 0.; for (let i = 0; i < 3; i++) { const g: F = (a) => a + f32(i); s += g(1.); } return vec4(s, 0., 0., 1.);',
      [6, 0, 0, 1],
    );
  });
  it('is handed over, mapped and takes fewer or optional parameters', () => {
    agrees('const g: F = (a) => a * 3.; return vec4(ap(g, 2.), 0., 0., 1.);', [6, 0, 0, 1]);
    agrees(
      'const g: F = (a) => a * 3.; const xs: array<f32, 2> = [1., 2.]; const ys = xs.map(g); return vec4(ys[0], ys[1], 0., 1.);',
      [3, 6, 0, 1],
    );
    agrees('const g: Op = (a) => a * 3.; return vec4(g(2., 9.), 0., 0., 1.);', [6, 0, 0, 1]);
    agrees(
      'const g: (a: f32, b?: f32) => f32 = (a, b) => a + (b ?? 10.); return vec4(g(1.), g(1., 2.), 0., 1.);',
      [11, 3, 0, 1],
    );
  });
  it('is a "let" that another function is assigned to', () => {
    agrees('let g: F = (a) => a; g = sq; return vec4(g(3.), 0., 0., 1.);', [9, 0, 0, 1]);
  });
  it('stays refused where the function reads the const itself', () => {
    bothRefuse(
      `${head}@fragment export function fs(): vec4 { const g: F = (a) => a > 0. ? g(a - 1.) : 7.; return vec4(g(2.)); }`,
      'TS8020',
      '"g" calls itself, and a const written with a function type holds a value that cannot read itself yet (change 0162): leave the type off the const and write the types on the function.',
    );
  });
  it('stays refused at the top of a module', () => {
    bothRefuse(
      `${head}const g: F = (a) => a; @fragment export function fs(): vec4 { return vec4(g(1.)); }`,
      'TS8020',
      '"g" is a function; its types are written on its own parameters and after them, not as a type on the const.',
    );
  });
});

describe('an arrow function whose parameters do not fit the type on its const', () => {
  it.each([
    ['(y: vec2) => y.x', 'TS8003', '"y" is written vec2, and "(p1: f32) => f32" passes f32.'],
    [
      '(y: f32, z: f32) => y',
      'TS8019',
      'This function takes 2 parameter(s), and "(p1: f32) => f32" passes 1.',
    ],
  ])('says one sentence for %s', (arrow, code, sentence) => {
    const halves = bothHalves(
      `${head}@fragment export function fs(): vec4 { const g: F = ${arrow}; return vec4(1.); }`,
    );
    expect(halves.compiler).toEqual([`typeshade ${code}: ${sentence}`]);
    expect(halves.editor).toContain(halves.compiler[0]);
  });
});
