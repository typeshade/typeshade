import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import { compileModule } from '../../oracle.js';
import { grad, type GradOptions } from '../grad.js';
import type { ModuleDecl } from '../../ir/nodes.js';

const MODES = ['forward', 'reverse'] as const;

function moduleOf(source: string): ModuleDecl {
  const { module, diagnostics } = compile(`"use typeshade";\n${source}`);
  expect(diagnostics).toEqual([]);
  return module!;
}

function derivative(source: string, at: number, options: GradOptions): unknown {
  const made = grad(moduleOf(source), 'f', 'x', options);
  const run = compileModule(made.module).fns[made.name]!;
  const got = options.mode === 'reverse' ? run(at, 1) : run(at);
  return options.mode === 'reverse' ? (got as { x: number }).x : got;
}

function refusal(source: string, options: GradOptions): string {
  try {
    derivative(source, 1, options);
  } catch (e) {
    return (e as Error).message.split('\n')[0]!;
  }
  return 'taken';
}

const HELPERS = `let kept: f64 = 0.;
class Sum {
  a: f64 = 0.;
  b: f32 = 0.;
  static last: f64 = 0.;
  static put(v: f64): void { Sum.last = v; }
  add(v: f64): void { this.a += v; }
  twice(v: f64): void { this.add(v); this.add(v); }
  grown(v: f64): bool { this.a += v; return v < 0.; }
  note(v: f64): void { this.b = f32(v); }
}
function square(a: f64): f64 { return a * a; }
function narrowed(a: f64): f32 { return f32(a) * 2.; }
function inside(a: f32): f32 { return f32(exp(f64(a))); }
function store(v: f64): void { kept = v; }
function stored(): f32 { return f32(kept); }
function second(a: f64, b: f64): f64 { return b; }
function chosen(a: f64, b: f32): f32 { return a > 1. ? b * b : b; }
`;
const NEW_SUM = 'const p = new Sum();';

const lost = (fn: string, from: string, to: string): string =>
  `typeshade [SD0118]: grad cannot differentiate this function — "${fn}" converts a value that ` +
  `depends on the parameter from ${from} to ${to}; grad carries a derivative through f32, ` +
  `float-vector and float-matrix values only`;

const LOST = lost('f', 'f64', 'f32');

const TWICE = 'const d = f32(f64(x) * 2.);';

describe.each(MODES)('grad (%s): a derivative that an f64 would lose is refused', (mode) => {
  it.each([
    ['a conversion', 'return f32(f64(x) * x);', LOST],
    ['an f32 widened beside a double', 'const a: f64 = 2.; return f32(a * x);', LOST],
    ['a math function', 'return f32(exp(f64(x)));', LOST],
    [
      'a variable that a loop reads before it writes it',
      'let s: f64 = 0.; let y = 0.; for (let i = 0; i < 3; i++) { y += f32(s); s += f64(x); } return y;',
      LOST,
    ],
    ['a lane', 'let v = vec2f64(0.); v.x = f64(x) * x; return f32(v.x);', LOST],
    ['a vector', 'return vec3(vec3f64(vec3(x)) * 2.).x;', lost('f', 'vec3<f64>', 'vec3<f32>')],
    [
      'a matrix',
      'return mat2(mat2<f64>(mat2(x, 0., 0., x)))[0].x;',
      lost('f', 'mat2x2<f64>', 'mat2x2<f32>'),
    ],
    ['the result of a helper', 'return f32(square(f64(x)));', LOST],
    ['a helper that takes a double', 'return narrowed(f64(x));', lost('narrowed', 'f64', 'f32')],
    ['a helper that takes an f32', 'return x + inside(x);', lost('inside', 'f64', 'f32')],
    ['a method that writes a field', `${NEW_SUM} p.add(f64(x) * x); return f32(p.a);`, LOST],
    ['a method that calls it', `${NEW_SUM} p.twice(f64(x) * x); return f32(p.a);`, LOST],
    [
      'a method that writes and gives back a flag',
      `${NEW_SUM} const small = p.grown(f64(x) * x); return small ? 0. : f32(p.a);`,
      LOST,
    ],
    [
      'an f32 field that a method converts',
      `${NEW_SUM} p.note(f64(x) * x); return p.b;`,
      lost('Sum_note', 'f64', 'f32'),
    ],
    [
      'a variable that a closure writes',
      'let s: f64 = 0.; const add = (v: f64): void => { s += v; }; add(f64(x) * x); return f32(s);',
      LOST,
    ],
    [
      'a variable that a callback writes',
      'let s: f64 = 0.; const xs: array<f64, 2> = [f64(x), f64(x) * x]; xs.forEach((y) => { s += y; }); return f32(s);',
      LOST,
    ],
    ['a module variable that a helper writes', 'store(f64(x) * x); return f32(kept);', LOST],
    [
      'a module variable that a helper reads',
      'kept = f64(x) * x; return stored();',
      lost('stored', 'f64', 'f32'),
    ],
    [
      'a module variable that two helpers share',
      'store(f64(x) * x); return stored();',
      lost('stored', 'f64', 'f32'),
    ],
    ['a static field', 'Sum.put(f64(x) * x); return f32(Sum.last);', LOST],
  ])('%s: %s', (_what, body, message) => {
    expect(refusal(`${HELPERS}export function f(x: f32): f32 { ${body} }`, { mode })).toBe(message);
  });

  it.each([
    ['a double that no parameter reaches', 'const k: f64 = 0.1; return x * f32(k * 2.);', 3, 0.2],
    ['a comparison', 'return f64(x) * 2. > 1. ? x * x : x;', 3, 6],
    [
      'a comparison of a variable',
      'const d = f64(x) * 2.; if (d > 1.) { return x * x; } return x;',
      3,
      6,
    ],
    ['a comparison in a helper', 'return chosen(f64(x), x);', 3, 6],
    ['a step function', 'return x * f32(floor(f64(x)));', 3.5, 3],
    ['an integer', 'return x * f32(i32(f64(x)));', 3.5, 3],
    ['a converted value that only a comparison reads', `${TWICE} return d > 1. ? x * x : x;`, 3, 6],
    ['a converted value that only an integer reads', `${TWICE} return x * f32(i32(d));`, 3.2, 6],
    ['a converted value that only a step function reads', `${TWICE} return x * floor(d);`, 3.2, 6],
    ['a converted value that nothing reads', `${TWICE} return x * x;`, 3, 6],
    ['an argument that the helper leaves out', 'return x * f32(second(f64(x), f64(2.)));', 3, 2],
    ['a method whose field the result does not read', `${NEW_SUM} p.note(f64(x)); return x;`, 3, 1],
  ])('differentiates beside %s: %s', (_what, body, at, want) => {
    const source = `${HELPERS}export function f(x: f32): f32 { ${body} }`;
    expect(derivative(source, at, { mode })).toBeCloseTo(want, 12);
  });
});

it('grad (forward) differentiates beside a module variable that the result does not read', () => {
  const source = `${HELPERS}export function f(x: f32): f32 { store(f64(x)); return x * x; }`;
  expect(derivative(source, 3, { mode: 'forward' })).toBe(6);
});

describe('grad (reverse): an adjoint of the author', () => {
  const source = (body: string): string => `interface Adjoint { a: f32; }
function g(a: f32): f32 { return f32(f64(a) * a); }
function back(a: f32, dy: f32): Adjoint { return { a: 2. * a * dy }; }
export function f(x: f32): f32 { ${body} }`;
  const options: GradOptions = { mode: 'reverse', custom: { g: 'back' } };

  it('stands for a function that computes in doubles', () => {
    expect(derivative(source('return g(x);'), 3, options)).toBe(6);
  });

  it('does not carry a derivative that a double lost before it', () => {
    expect(refusal(source('return g(f32(f64(x) * 2.));'), options)).toBe(LOST);
  });

  it('does not carry one through a double that its function takes', () => {
    const wide = `interface Adjoint { a: f64; }
function g(a: f64): f32 { return f32(a * a); }
function back(a: f64, dy: f32): Adjoint { return { a: 2. * a * dy }; }
export function f(x: f32): f32 { return g(f64(x)); }`;
    expect(refusal(wide, options)).toBe(LOST);
  });
});
