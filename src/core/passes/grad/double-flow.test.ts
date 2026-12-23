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

const lost = (fn: string, from: string, to: string): string =>
  `typeshade [SD0118]: grad cannot differentiate this function — "${fn}" converts a value that ` +
  `depends on the parameter from ${from} to ${to}; grad carries a derivative through f32, ` +
  `float-vector and float-matrix values only`;

describe.each(MODES)('grad (%s): a derivative that an f64 would lose is refused', (mode) => {
  it.each([
    ['a conversion', 'return f32(f64(x) * x);', lost('f', 'f64', 'f32')],
    [
      'an f32 widened beside a double',
      'const a: f64 = 2.; return f32(a * x);',
      lost('f', 'f64', 'f32'),
    ],
    ['a math function', 'return f32(exp(f64(x)));', lost('f', 'f64', 'f32')],
    [
      'a variable that a loop reads before it writes it',
      'let s: f64 = 0.; let y = 0.; for (let i = 0; i < 3; i++) { y += f32(s); s += f64(x); } return y;',
      lost('f', 'f64', 'f32'),
    ],
    ['a lane', 'let v = vec2f64(0.); v.x = f64(x) * x; return f32(v.x);', lost('f', 'f64', 'f32')],
    ['a vector', 'return vec3(vec3f64(vec3(x)) * 2.).x;', lost('f', 'vec3<f64>', 'vec3<f32>')],
    [
      'a matrix',
      'return mat2(mat2<f64>(mat2(x, 0., 0., x)))[0].x;',
      lost('f', 'mat2x2<f64>', 'mat2x2<f32>'),
    ],
    ['the result of a helper', 'return f32(square(f64(x)));', lost('f', 'f64', 'f32')],
    ['a helper that takes a double', 'return narrowed(f64(x));', lost('narrowed', 'f64', 'f32')],
    ['a helper that takes an f32', 'return x + inside(x);', lost('inside', 'f64', 'f32')],
  ])('%s: %s', (_what, body, message) => {
    const source = `function square(a: f64): f64 { return a * a; }
function narrowed(a: f64): f32 { return f32(a) * 2.; }
function inside(a: f32): f32 { return f32(exp(f64(a))); }
export function f(x: f32): f32 { ${body} }`;
    let text = '';
    try {
      derivative(source, 1, { mode });
    } catch (e) {
      text = (e as Error).message.split('\n')[0]!;
    }
    expect(text).toBe(message);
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
  ])('differentiates beside %s: %s', (_what, body, at, want) => {
    const source = `function chosen(a: f64, b: f32): f32 { return a > 1. ? b * b : b; }
export function f(x: f32): f32 { ${body} }`;
    expect(derivative(source, at, { mode })).toBeCloseTo(want, 12);
  });
});

describe('grad (reverse): an adjoint of the author', () => {
  it('stands for a function that computes in doubles', () => {
    const source = `interface Adjoint { a: f32; }
function g(a: f32): f32 { return f32(f64(a) * a); }
function back(a: f32, dy: f32): Adjoint { return { a: 2. * a * dy }; }
export function f(x: f32): f32 { return g(x); }`;
    expect(derivative(source, 3, { mode: 'reverse', custom: { g: 'back' } })).toBe(6);
  });
});
