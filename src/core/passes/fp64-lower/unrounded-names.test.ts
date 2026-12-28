import { describe, expect, it } from 'bun:test';
import type { FuncDecl } from '../../ir/index.js';
import { bothTake } from '../../../testing/both-halves.js';
import { unroundedNames } from './unrounded-names.js';

const kernel = (body: string): FuncDecl =>
  bothTake(`"use typeshade";
let kept: f64 = 0.;
function half(x: f64): f64 { return x / 2.; }
export function k(a: f64, b: f64, c: f64, v: vec3f64, w: vec3f64, m: mat2<f64>, n: i32): f64 {
  ${body}
}
export function last(): f64 { return kept; }
`).result.module.funcs.find((f) => f.name === 'k')!;

const namesOf = (f: FuncDecl): readonly string[] =>
  [...unroundedNames(f, new Set(['kept']))].sort();

const HELD: Readonly<Record<string, readonly [body: string, names: string]>> = {
  'a product that a sum reads': ['const p = a * b; return p + c;', 'p'],
  'two squares': ['const p = a * a; const q = b * b; return p - q + c;', 'p q'],
  'a product that a power of two scales': [
    'const p = 2. * a * b; return c - p / 4. + p * 2.;',
    'p',
  ],
  'a product of vectors': ['const p = v * w; return (p + v).x;', 'p'],
  'a product that a compound assignment adds': [
    'const p = a * b; let s = c; s += p; s -= p; return s;',
    'p',
  ],
  'a variable that a loop writes again': [
    'let p = f64(0.); let s = c; for (let i = 0; i < n; i++) { s = p - s; p = s * s; } return s;',
    'p',
  ],
  'one of two products': ['const p = a * b; const q = b * c; return (p + c) * q;', 'p'],
};

const ROUNDED: Readonly<Record<string, string>> = {
  'a product that is returned': 'const p = a * b; return p;',
  'a product that a product reads': 'const p = a * b; return p * c + c;',
  'a product that a comparison reads': 'const p = a * b; return p > c ? p + c : c;',
  'a product that a sum and a conversion read': 'const p = a * b; return p + f64(f32(p));',
  'a product whose lane is read': 'const p = v * w; return p.x + c;',
  'a product whose lane is written': 'let p = v * w; p.x = c; return (p + v).x;',
  'a product that a function takes': 'const p = a * b; return p + half(p);',
  'a product of matrices': 'const p = m * m; return (p + m)[0].x;',
  'a sum': 'const p = a + b; return p + c;',
  'a variable that also holds a sum': 'let p = a * b; p = a + b; return p + c;',
  'a variable that grows': 'let p = a * b; p += c; return p + c;',
  'a variable of the module, which another function reads': 'kept = a * b; return kept + c;',
  'a product that nothing reads': 'const p = a * b; return c;',
};

describe('a local that holds a product without its last rounding', () => {
  it.each(Object.entries(HELD))('is %s', (_, [body, names]) => {
    expect(namesOf(kernel(body))).toEqual(names.split(' '));
  });

  it.each(Object.entries(ROUNDED))('is not %s', (_, body) => {
    expect(namesOf(kernel(body))).toEqual([]);
  });

  it('is none of a body with target text, which can read any name', () => {
    const f = kernel('const p = a * b; return p + c;');
    const withText: FuncDecl = { ...f, body: [...f.body, { s: 'raw', wgsl: 'x = p;', glsl: '' }] };
    expect(namesOf(withText)).toEqual([]);
  });
});
