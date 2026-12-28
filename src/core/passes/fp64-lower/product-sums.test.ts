import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { helpersOf, loweredForms, callsIn } from '../../testing/f64-forms/library.js';
import { fp64Lower, type Fp64Flavor } from '../fp64-lower.js';

const calledBy = (body: string, flavor: Fp64Flavor = 'float'): readonly string[] => {
  const { module } = bothTake(`"use typeshade";
export function k(a: f64, b: f64, c: f64, x: f32, v: vec3f64, w: vec3f64, m: mat3<f64>): f32 {
  ${body}
  return x;
}
`).result;
  return callsIn(fp64Lower(module, { flavor }).funcs.find((f) => f.name === 'k')!)
    .filter((name) => /^df64_/.test(name) && !/narrow|settle/.test(name))
    .map((name) => name.replace('df64_', ''));
};

const ROUNDED_ONCE: Readonly<Record<string, readonly [sum: string, calls: readonly string[]]>> = {
  'a product and a value': ['a * b + c', ['sum', 'product']],
  'a value less a product': ['c - a * b', ['difference', 'product']],
  'two products': ['a * b - b * c', ['difference', 'product', 'product']],
  'two squares': ['a * a + b * b', ['sum', 'square', 'square']],
  'a longer sum': ['a * b + c - b', ['difference', 'sum', 'product']],
  'a sum with a product inside': ['c + (b + a * b)', ['sum', 'sum', 'product']],
  'a product that a power of two scales': ['2. * a * b + c', ['sum', 'product']],
  'a scaled product': ['a * b / 4. + c', ['sum', 'product']],
  'a product with an f32': ['a * x + c', ['sum', 'product']],
  'a product of vectors': ['v * w + v', ['v3_sum', 'v3_product']],
  'a vector along a direction': ['v + w * a', ['v3_sum', 'v3_product']],
  'a dot product': ['dot(v, w) - c', ['difference', 'v3_dot']],
  'a transformed vector': ['m * v + w', ['v3_sum', 'm3_matvec']],
};

const ROUNDED_EACH: Readonly<Record<string, readonly [value: string, calls: readonly string[]]>> = {
  'a sum of values': ['a + b', ['add']],
  'a difference of values': ['a - b', ['sub']],
  'a product alone': ['a * b', ['mul']],
  'a square alone': ['a * a', ['sqr']],
  'a sum times a value': ['(a + b) * c', ['mul', 'add']],
  'a product under a quotient': ['a * b / c', ['div', 'mul']],
  'a scaled value': ['2. * a + b', ['add']],
  'a sum of matrices': ['m * m + m', ['m3_add', 'm3_matmul3']],
};

describe('a sum that holds a product (Rule 4.4)', () => {
  it.each(Object.entries(ROUNDED_ONCE))('takes the product unrounded: %s', (_, [sum, calls]) => {
    expect(calledBy(`const r = ${sum};`)).toEqual([...calls]);
  });

  it.each(Object.entries(ROUNDED_EACH))('rounds each result otherwise: %s', (_, [value, calls]) => {
    expect(calledBy(`const r = ${value};`)).toEqual([...calls]);
  });

  it('takes a product that a local holds, and rounds one that is read elsewhere', () => {
    expect(calledBy('const p = a * b; const r = p - c;')).toEqual(['product', 'difference']);
    expect(calledBy('const p = a * b; const r = (p - c) * p;')).toEqual(['mul', 'mul', 'sub']);
  });

  it('takes the product that a compound assignment adds', () => {
    expect(calledBy('let s = c; s += a * b;')).toEqual(['sum', 'product']);
  });

  it('adds the exact digits on the integer flavour, where a product is rounded once already', () => {
    const integer = Object.values(ROUNDED_ONCE).flatMap(([sum]) =>
      calledBy(`const r = ${sum};`, 'integer'),
    );
    expect(integer.filter((name) => /product|square|sum|difference/.test(name))).toEqual([]);
    const names = helpersOf(loweredForms('integer')).map((d) => d.name);
    expect(names.filter((name) => /square|difference$/.test(name))).toEqual([]);
  });
});
