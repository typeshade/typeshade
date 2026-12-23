// Verifies: Rule 12.5 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

const fn = (params: string, ret: string, body: string): string => `"use typeshade"
export function f(${params}): ${ret} { return ${body} }
`;

const compilerOf = (src: string): string[] =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const editorOf = (src: string): string[] => {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', src);
  return service.getDiagnostics('a.ts').map((d) => `${String(d.code)} ${d.message}`);
};

const both = (src: string, expected: readonly string[]): void => {
  expect<unknown>(compilerOf(src), 'compile()').toEqual(expected);
  expect<unknown>(editorOf(src), 'the editor').toEqual(expected);
};

const M = TS_CODES.MATH_ARGUMENT;
const T = TS_CODES.TYPE_MISMATCH;

describe('the remedy of a builtin with no integer form names the float cast (#616)', () => {
  it('Math.pow(f32, i32) names f32(n), and that remedy compiles', () => {
    both(fn('x: f32, n: i32', 'f32', 'Math.pow(x, n)'), [
      `${M} Math.pow takes arguments of one type; the first is f32, this one i32. Cast this one: f32(n).`,
    ]);
    both(fn('x: f32, n: i32', 'f32', 'Math.pow(x, f32(n))'), []);
  });

  it('the old second remedy, Math.pow(i32(x), n), is still refused, and no sentence names it now', () => {
    both(fn('x: f32, n: i32', 'f32', 'Math.pow(i32(x), n)'), [
      `${M} Math.pow takes an f32, or a vector of them; got i32.`,
    ]);
  });

  it('an expression argument takes the same remedy, and so does a vector on **', () => {
    both(fn('x: f32, n: u32', 'f32', 'Math.pow(x, n + 1)'), [
      `${M} Math.pow takes arguments of one type; the first is f32, this one u32. Cast this one: f32(n + 1).`,
    ]);
    both(fn('x: f32, n: u32', 'f32', 'Math.pow(x, f32(n + 1))'), []);
    both(fn('v: vec2, k: vec2i', 'vec2', 'v ** k'), [
      `${T} Type mismatch: cannot ** vec2 and vec2i. ** is pow(a, b), which takes two values of one type; cast both, e.g. vec2(v) ** vec2(w).`,
    ]);
    both(fn('v: vec2, k: vec2i', 'vec2', 'v ** vec2(k)'), []);
  });

  it('a builtin with an integer form keeps both casts, and each compiles', () => {
    both(fn('x: f32, n: i32', 'f32', 'max(x, n)'), [
      `${M} max takes arguments of one type; the first is f32, this one i32. Cast one side: f32(x) or i32(x).`,
    ]);
    both(fn('x: f32, n: i32', 'f32', 'max(x, f32(n))'), []);
    both(fn('x: f32, n: i32', 'i32', 'max(i32(x), n)'), []);
  });
});

const program = (expression: string): string => `"use typeshade";
export function f(
  x: f32, n: i32, a: f64, u: vec2, v: vec3, k: vec3i, w: vec3f64, m: mat3<f64>, p: mat3,
): void {
  const r = ${expression};
}
`;

describe('the remedy of a ** whose sides differ fits the sides', () => {
  it.each([
    ['x ** n', 'f32 and i32', 'cast both, e.g. f32(a) ** f32(b)', 'f32(x) ** f32(n)'],
    ['a ** n', 'f64 and i32', 'cast both, e.g. f64(a) ** f64(b)', 'f64(a) ** f64(n)'],
    ['n ** x', 'i32 and f32', 'cast both, e.g. f32(a) ** f32(b)', 'f32(n) ** f32(x)'],
    ['v ** x', 'vec3 and f32', 'splat the exponent, e.g. v ** vec3(2.)', 'v ** vec3(x)'],
    ['w ** a', 'vec3f64 and f64', 'splat the exponent, e.g. v ** vec3f64(2.)', 'w ** vec3f64(a)'],
    ['x ** v', 'f32 and vec3', 'splat the base, e.g. vec3(2.) ** v', 'vec3(x) ** v'],
    ['a ** w', 'f64 and vec3f64', 'splat the base, e.g. vec3f64(2.) ** v', 'vec3f64(a) ** w'],
    [
      'v ** w',
      'vec3 and vec3f64',
      'cast both, e.g. vec3f64(v) ** vec3f64(w)',
      'vec3f64(v) ** vec3f64(w)',
    ],
    [
      'w ** k',
      'vec3f64 and vec3i',
      'cast both, e.g. vec3f64(v) ** vec3f64(w)',
      'vec3f64(w) ** vec3f64(k)',
    ],
    [
      'v ** a',
      'vec3 and f64',
      'cast both, e.g. vec3f64(v) ** vec3f64(x)',
      'vec3f64(v) ** vec3f64(a)',
    ],
    [
      'x ** w',
      'f32 and vec3f64',
      'splat the base, e.g. vec3f64(f64(x)) ** v',
      'vec3f64(f64(x)) ** w',
    ],
    [
      'w ** n',
      'vec3f64 and i32',
      'splat the exponent, e.g. v ** vec3f64(f64(x))',
      'w ** vec3f64(f64(n))',
    ],
    ['u ** x', 'vec2 and f32', 'splat the exponent, e.g. v ** vec2(2.)', 'u ** vec2(x)'],
    ['n ** v', 'i32 and vec3', 'splat the base, e.g. vec3(f32(x)) ** v', 'vec3(f32(n)) ** v'],
    ['x ** k', 'f32 and vec3i', 'cast both, e.g. vec3(x) ** vec3(w)', 'vec3(x) ** vec3(k)'],
    [
      'k ** n',
      'vec3i and i32',
      'cast both, e.g. vec3(v) ** vec3(f32(x))',
      'vec3(k) ** vec3(f32(n))',
    ],
    ['v ** k', 'vec3 and vec3i', 'cast both, e.g. vec3(v) ** vec3(w)', 'vec3(v) ** vec3(k)'],
    ['w ** 2', 'vec3f64 and f64', 'splat the exponent, e.g. v ** vec3f64(2.)', 'w ** vec3f64(2)'],
  ])('%s, for %s', (written, types, remedy, fixed) => {
    both(program(written), [
      `${T} Type mismatch: cannot ** ${types}. ** is pow(a, b), which takes two values of one type; ${remedy}.`,
    ]);
    both(program(fixed), []);
  });

  it.each([
    ['m ** a', 'mat3x3<f64> and f64'],
    ['x ** p', 'f32 and mat3x3'],
    ['w ** u', 'vec3f64 and vec2'],
    ['v ** u', 'vec3 and vec2'],
  ])('%s has none, and names none', (written, types) => {
    both(program(written), [
      `${T} Type mismatch: cannot ** ${types}. ** is pow(a, b), which takes two values of one type.`,
    ]);
  });
});

describe('the ** refusal says what TypeShade takes, not what WGSL defines (#616)', () => {
  it.each([
    ['k ** k', 'vec3i', 'values only; cast first, e.g. vec3(a) ** vec3(b)', ['vec3(k) ** vec3(k)']],
    ['m ** m', 'mat3x3<f64>', 'scalars and vectors only', []],
    ['p ** p', 'mat3x3', 'scalars and vectors only', []],
  ])('%s, for two of %s', (written, type, why, fixed) => {
    both(program(written), [
      `${T} Cannot ** ${type}. ** is pow(a, b), which takes floating-point ${why}.`,
    ]);
    for (const expression of fixed) both(program(expression), []);
  });

  it('i32 ** i32 is refused without a claim about WGSL, and the remedy compiles', () => {
    const expected = [
      `${T} Cannot ** i32. ** is pow(a, b), which takes floating-point values only; ` +
        'cast first, e.g. f32(a) ** f32(b).',
    ];
    both(fn('x: i32', 'i32', 'x ** 2'), expected);
    expect(expected[0]).not.toContain('WGSL');
    both(fn('x: i32', 'f32', 'f32(x) ** f32(2)'), []);
    both(fn('x: f32', 'f32', 'x ** 2.'), []);
  });
});
