// Verifies: Rule 6.3 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { expectValue, takeForm, wgslAt } from '../../testing/direct-form.js';
import { bothTake } from '../../testing/both-halves.js';

const PROGRAM_A = `"use typeshade";
const K: f32 = sqrt(-1.);
const L = K * 2;
let v: f32 = acos(1.5);
@fragment export function fs(uv: location<0, vec2>): vec4 { v = v + 1; return vec4(K, L, v, 1); }
`;

describe('program A: a module constant and a module variable with a run-time value', () => {
  it('both halves take it, and the lift starts the entry', () => {
    const { result } = bothTake(PROGRAM_A);
    expect(result.wgsl).toContain('var<private> v: f32;');
    expect(result.wgsl).not.toContain('const K');
    for (const line of [
      'let _c5 = (-1.0);',
      'let _c6 = 1.5;',
      'let _k_K = sqrt(_c5);',
      'let _k_L = (_k_K * 2.0);',
      'v = acos(_c6);',
      'return vec4<f32>(_k_K, _k_L, v, 1.0);',
    ]) {
      expect(result.wgsl).toContain(line);
    }
    expect(result.glsl?.fragment).toContain('float v = 0.0;');
    expect(result.glsl?.fragment).toContain('float _k_K = sqrt(_c5);');
  });

  it('gives the oracle the module as written', () => {
    const { result } = bothTake(PROGRAM_A);
    expect(result.eval('fs', [[0, 0]])).toEqual([NaN, NaN, NaN, 1]);
  });

  it('reads a constant as a value', () => {
    expect(expectValue(takeForm('K', '', 'const K: f32 = sqrt(-1.);'), 1)).toBeNaN();
  });
});

const FORMS: [string, string, number][] = [
  ['sqrt(-1.)', 'sqrt(', NaN],
  ['acos(1.5)', 'acos(', NaN],
  ['mix(0., 3e38, 3.)', 'mix(0.0, 3e+38, ', 9.000000000000001e38],
  ['1. / 0.', '/ 0.0)', Infinity],
  ['1. % 0.', '% 0.0)', NaN],
  ['exp(100.)', 'exp(', Math.exp(100)],
  ['10. ** 40.', 'pow(10.0, ', 1e40],
  ['3e38 * 10.', '* 10.0)', 3e39],
  ['3e38 + 3e38', '+ 3e+38)', 6e38],
];

describe('each form at module scope, as a constant (programs C, D1 to D6)', () => {
  it('binds the operand inside the let, and gives the oracle the value of the form', () => {
    for (const [form, text, want] of FORMS) {
      const halves = takeForm('K', '', `const K: f32 = ${form};`);
      const wgsl = wgslAt(halves, 'O0');
      expect(wgsl, form).toMatch(/let _c\d+ = [^\n]*;\n {2}let _k_K = [^\n]*;/);
      expect(wgsl, form).toContain(text);
      expect(wgsl, form).not.toMatch(/^const K\b/m);
      expect(expectValue(halves, 1), form).toBe(want);
    }
  });
});

describe('each form at module scope, as a variable (program E)', () => {
  it('leaves var<private> with no initializer and sets it at the start of the entry', () => {
    for (const [form, , want] of FORMS) {
      const src = `"use typeshade";
let v: f32 = ${form};
@fragment export function fs(uv: location<0, vec2>): vec4 { v = v + 1; return vec4(v, 0., 0., 1.); }
`;
      const { result } = bothTake(src);
      expect(result.wgsl, form).toContain('var<private> v: f32;');
      expect(result.wgsl, form).toMatch(
        /fn fs[^]*?\{\n(?: {2}let [^\n]*\n)* {2}v = [^\n]*\n {2}v = \(v \+ 1\.0\);/,
      );
      expect(result.glsl?.fragment, form).toContain('float v = 0.0;');
      expect((result.eval('fs', [[0, 0]]) as number[])[0], form).toBe(want + 1);
    }
  });
});

describe('a constant read after a lifted constant has no folded value (F8)', () => {
  it('prints the read as a let, not as the value the front end folded', () => {
    const { result } = bothTake(`"use typeshade";
const K: f32 = f32(-2.) ** 2.;
const L = K * 2;
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(L, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('let _k_K = pow(abs(-2.0), _c');
    expect(result.wgsl).toContain('let _k_L = (_k_K * 2.0);');
    expect(result.wgsl).not.toContain('const L');
  });

  it('has its folded value where the first constant is a value of written numbers', () => {
    const textOf = (value: string): string | undefined =>
      bothTake(`"use typeshade";
const K: f32 = ${value};
const L = K * 2;
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(L, 0., 0., 1.); }
`).result.wgsl;
    expect(textOf('(-2.) ** 2.')).toContain('const L: f32 = 8.0;');
    expect(textOf('(-2.) ** 2.')).toBe(textOf('4.'));
  });
});

describe('a lifted constant of a vector, an array and a struct type', () => {
  it('lifts each whole declaration and gives the oracle its elements', () => {
    const { result } = bothTake(`"use typeshade";
interface P { x: f32; y: f32; }
const V = vec2(sqrt(-1.), 1.);
const A: array<f32, 2> = array<f32, 2>(acos(1.5), 2.);
const O: P = { x: sqrt(-1.), y: 3. };
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(V.y + A[1], O.y, V.x, A[0]); }
`);
    expect(result.wgsl).toContain('let _k_V = vec2<f32>(sqrt(');
    expect(result.wgsl).toContain('var _k_A: array<f32, 2> = array<f32, 2>(acos(');
    expect(result.wgsl).toContain('var _k_O: P = P(sqrt(');
    expect(result.eval('fs', [[0, 0]])).toEqual([3, 3, NaN, NaN]);
  });
});

describe('an untainted declaration prints as it did', () => {
  it('keeps a const and a var with a foldable initializer', () => {
    const { result } = bothTake(`"use typeshade";
const K: f32 = sqrt(f32(4.));
const V = vec2(1., 2.);
let w: f32 = 3.;
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(K, V.y, w, 1.); }
`);
    expect(result.wgsl).toContain('const K: f32 = sqrt(4.0);');
    expect(result.wgsl).toContain('const V: vec2<f32> = vec2<f32>(1.0, 2.0);');
    expect(result.wgsl).toContain('var<private> w: f32 = 3.0;');
    expect(result.wgsl).not.toContain('_k_');
    const written = bothTake(`"use typeshade";
const K: f32 = sqrt(4.);
@fragment export function fs(): vec4 { return vec4(K, 0., 0., 1.); }
`).result;
    expect(written.wgsl).toContain('const K: f32 = 2.0;');
  });
});
