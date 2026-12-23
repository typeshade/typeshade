// Verifies: Rule 6.3, Rule 8.17 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { compile } from '../../compile.js';
import { compileModule } from '../../../../core/oracle.js';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
type Op = (a: f32, b: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function ap(g: F, x: f32): f32 { return g(x); }
`;

const program = (decl: string, value: string): string =>
  `${head}${decl}\n@fragment export function fs(): vec4 { return ${value}; }`;

function gives(decl: string, value: string, expected: number[]) {
  const { result } = bothTake(program(decl, value));
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

function emitsAs(decl: string, long: string, value: string, expected: number[]) {
  const typed = gives(decl, value, expected);
  const written = compile(program(long, value), { fileName: 'a.shade.ts' });
  expect(typed.wgsl).toBe(written.wgsl);
  expect(typed.glsl).toEqual(written.glsl);
}

describe('a function written on a module constant with a function type (change 0214, P1)', () => {
  it.each([
    ['const g: F = (a) => a * 2.;', 'const g = (a: f32): f32 => a * 2.;'],
    [
      'export const g: F = function (a) { return a * 2.; };',
      'export const g = (a: f32): f32 => a * 2.;',
    ],
    ['const g = ((a) => a * 2.) satisfies F;', 'const g = (a: f32): f32 => a * 2.;'],
  ])('emits the long form for %s', (decl, long) => {
    emitsAs(decl, long, 'vec4(g(3.), 0., 0., 1.)', [6, 0, 0, 1]);
  });
  it('calls itself at the top of a file', () => {
    emitsAs(
      'const g: F = (n) => n <= 0. ? 0. : n + g(n - 1.);',
      'const g = (n: f32): f32 => n <= 0. ? 0. : n + g(n - 1.);',
      'vec4(g(3.), 0., 0., 1.)',
      [6, 0, 0, 1],
    );
  });
  it('calls itself inside a function and reads a local', () => {
    const { result } = bothTake(
      `${head}@fragment export function fs(): vec4 {
        let k = 1.; const g: F = (n) => n <= 0. ? k : n + g(n - 1.); return vec4(g(3.), 0., 0., 1.); }`,
    );
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([7, 0, 0, 1]);
  });
  it('is a function of a namespace', () => {
    gives(
      'namespace N { export const g: F = (a) => a * 2.; }',
      'vec4(N.g(3.), 0., 0., 1.)',
      [6, 0, 0, 1],
    );
  });
  it('takes fewer and optional parameters', () => {
    gives(
      'const g: Op = (a) => a * 3.;',
      'vec4(g(2., 9.), ap((x) => g(x, x), 1.), 0., 1.)',
      [6, 3, 0, 1],
    );
    gives(
      'const g: (a: f32, b?: f32) => f32 = (a, b) => a + (b ?? 10.);',
      'vec4(g(1.), g(1., 2.), 0., 1.)',
      [11, 3, 0, 1],
    );
    gives(
      'const g: (...x: f32[]) => f32 = (a, b) => a + b;',
      'vec4(g(1., 2., 3.), 0., 0., 1.)',
      [3, 0, 0, 1],
    );
  });
  it('runs an extra argument once, in written order', () => {
    const { result } = bothTake(`${head}
      let n: f32 = 0.;
      function next(): f32 { n += 1.; return n; }
      const g: Op = (a) => a;
      @fragment export function fs(): vec4 { const x = g(next(), next()); return vec4(x, n, 0., 1.); }`);
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!(), run.name).toEqual([1, 2, 0, 1]);
  });
  it('is handed over as a value', () => {
    gives('const g: F = (a) => a * 3.;', 'vec4(ap(g, 2.), 0., 0., 1.)', [6, 0, 0, 1]);
  });
});

describe('a function that does not fit the type on its module constant', () => {
  it.each([
    [
      'const g: F = (y: vec2) => y.x;',
      'TS8003',
      '"y" is written vec2, and "(p1: f32) => f32" passes f32.',
    ],
    [
      'const g: F = (y, z: f32) => y;',
      'TS8019',
      'This function takes 2 parameter(s), and "(p1: f32) => f32" passes 1.',
    ],
    [
      'const g: f32 = (y: f32) => y;',
      'TS8020',
      '"g" holds a function, and "f32" is no function type: write one on the const, such as "(a: f32) => f32", or leave the type off.',
    ],
  ])('says one sentence for %s', (decl, code, sentence) => {
    const halves = bothHalves(program(decl, 'vec4(1.)'));
    expect(halves.compiler).toEqual([`typeshade ${code}: ${sentence}`]);
    expect(halves.editor).toContain(halves.compiler[0]);
  });
  it('is said to the editor too', () => {
    const halves = bothRefuse(
      program('const g: <T extends f32>(a: T) => T = (a) => a;', 'vec4(1.)'),
      'TS8020',
      '"g" is a function; its types are written on its own parameters and after them, not as a type on the const.',
    );
    expect(halves.result.module).toBeDefined();
  });
});
