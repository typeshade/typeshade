// Verifies: Rule 5.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { emitted, HEAD, valuesOf, written } from '../../testing/written-places.js';

const r = Math.fround;

const runTime = (form: string): string =>
  `"${form}" is evaluated when the shader runs, and a module constant has no such time. ` +
  'A module constant with this form is not supported yet. The form compiles inside a function.';

const outOfRange = (call: 'i32' | 'u32', value: string, range: string, clamp: string): string =>
  `${call}(${value}) is out of range: ${call === 'i32' ? 'an i32' : 'a u32'} holds ${range}, ` +
  'and the two targets compute different values for a float that does not. Measured: u32(-1.) ' +
  'is 0 on WGSL and 4294967295 on GLSL ES 3.00, and u32(4.3e9) is 4294967295 there and 5032960 ' +
  `here. Clamp it first if you want one answer, e.g. ${call}(clamp(x, ${clamp})).`;

const constant = (type: string, value: string, decls = ''): string =>
  `${HEAD}${decls}const K: ${type} = ${value};\nexport function f(): ${type} { return K; }\n`;

const inFunction = (type: string, value: string, decls = ''): string =>
  `${HEAD}${decls}export function f(): ${type} { return ${value}; }\n`;

const vectorPart = (value: string): string =>
  `${HEAD}const V = vec2f64(1., ${value});\nexport function f(): f64 { return V.y; }\n`;

const both = (source: string): unknown => valuesOf(bothTake(source));

describe('some constants become refused', () => {
  const quotient = '1. / (0.7 - (0.1 + 0.6))';

  it('a division that has no finite value in doubles', () => {
    bothRefuse(constant('f64', `f64(f32(${quotient}))`), 'TS8003', runTime(quotient));
  });

  it('the same quotient is infinite as a part of a vector and in a function', () => {
    const infinite = { f32: Infinity, f64: Infinity };
    expect(both(vectorPart(`f64(f32(${quotient}))`))).toEqual(infinite);
    expect(both(inFunction('f64', `f64(f32(${quotient}))`))).toEqual(infinite);
  });

  it('a u32 of a difference that is -1 in doubles, as in a function', () => {
    const value = 'f64(u32(16777216. - 16777217.))';
    const sentence = outOfRange('u32', '-1', '0 to 4294967295', '0., 4294967295.');
    bothRefuse(constant('f64', value), 'TS8003', sentence);
    bothRefuse(inFunction('f64', value), 'TS8003', sentence);
  });

  it('an i32 of a quotient with no finite value in a vector', () => {
    bothRefuse(
      vectorPart('f64(i32(1. / (floor(0.7 / 0.1) - 6.)))'),
      'TS8003',
      'i32() needs a finite number.',
    );
  });

  it('an i32 of a name past the range, as i32 of the numbers', () => {
    const big = 'const X = 3e38 * 10.;\n';
    const sentence = outOfRange(
      'i32',
      '3e+39',
      '-2147483648 to 2147483647',
      '-2147483648., 2147483647.',
    );
    bothRefuse(constant('i32', 'i32(X)', big), 'TS8003', sentence);
    bothRefuse(inFunction('i32', 'i32(X)', big), 'TS8003', sentence);
    bothRefuse(inFunction('i32', 'i32(3e38 * 10.)'), 'TS8003', sentence);
  });
});

describe('some constants become accepted', () => {
  it('a quotient that is finite in doubles', () => {
    const want = r(1 / (0.1 + 0.2 - 0.3));
    expect(both(constant('f64', 'f64(f32(1. / (0.1 + 0.2 - 0.3)))'))).toEqual({
      f32: want,
      f64: want,
    });
  });

  const converted = 'i32(floor(f64(3.)))';
  const want = { f32: 3, f64: 3 };

  it.each([
    ['a list', `const L: array<i32, 2> = [${converted}, 1];\n`, 'L[0]'],
    ['a struct', `class Q { a: i32; b: i32 }\nconst S: Q = { a: ${converted}, b: 1 };\n`, 'S.a'],
    ['a vector', `const V = vec2i(${converted}, 1);\n`, 'V.x'],
  ])('an i32 of a builtin of an f64 in %s', (_name, decls, read) => {
    expect(both(inFunction('i32', read, decls))).toEqual(want);
  });

  const eight = 'const P: f64 = 8.;\n';

  it('Math.cbrt of an f64 constant in f32(…) and in a list', () => {
    const root = { f32: Math.cbrt(8), f64: Math.cbrt(8) };
    expect(both(constant('f32', 'f32(Math.cbrt(P))', eight))).toEqual(root);
    const list = `${eight}const L: array<f64, 2> = [Math.cbrt(P), 1.];\n`;
    expect(both(inFunction('f64', 'L[0]', list))).toEqual(root);
  });

  it.each([
    ['Math.log10', '100.', Math.log10(100)],
    ['Math.log1p', '0.5', Math.log1p(0.5)],
    ['Math.expm1', '0.5', Math.expm1(0.5)],
  ])('%s of an f64 constant in f32(…)', (call, argument, js) => {
    const halves = bothTake(constant('f32', `f32(${call}(P))`, `const P: f64 = ${argument};\n`));
    expect(valuesOf(halves).f32).toBe(r(js));
  });

  it.each(['i32', 'u32'])('Math.hypot of f64 constants in an %s constant', (type) => {
    const sides = 'const P: f64 = 3.;\nconst Q: f64 = 4.;\n';
    const value = Math.hypot(3, 4);
    expect(both(constant(type, `${type}(Math.hypot(P, Q))`, sides))).toEqual({
      f32: value,
      f64: value,
    });
  });
});

describe('only the expression of written numbers changes in a struct and in a list', () => {
  const typed = r(r(0.1) * r(0.2));
  const floored = Math.floor(0.7 / 0.1);
  const struct =
    'class Q { a: f32; n: i32; u: u32; b: bool; d: f64; t: f32 }\n' +
    'const S: Q = { a: floor(0.7 / 0.1), n: 7, u: u32(3), b: true, d: 0.1 * 0.2, ' +
    't: f32(0.1) * f32(0.2) };\n';

  it.each([
    ['a', 'f32', floored],
    ['n', 'i32', 7],
    ['u', 'u32', 3],
    ['b', 'bool', true],
    ['d', 'f64', 0.1 * 0.2],
    ['t', 'f32', typed],
  ])('field %s of a struct', (field, type, want) => {
    const halves = bothTake(inFunction(type, `S.${field}`, struct));
    expect(valuesOf(halves).f32).toBe(want);
    expect(emitted(halves).wgsl).not.toContain('floor(');
  });

  it.each([
    [0, floored],
    [1, typed],
    [2, 0.1 * 0.2],
  ])('element %d of a list of f64', (index, want) => {
    const list =
      'const L: array<f64, 3> = [floor(0.7 / 0.1), f64(f32(0.1) * f32(0.2)), 0.1 * 0.2];\n';
    const halves = bothTake(inFunction('f64', `L[${index}]`, list));
    expect(valuesOf(halves).f32).toBe(want);
    expect(emitted(halves).wgsl).not.toContain('floor(');
  });
});

describe('an i32 has no negative zero', () => {
  const value = 'f64(f32(1.) / f32(i32(-1e-3)))';

  it.each([
    ['a function', inFunction('f64', value)],
    ['a vector', vectorPart(value)],
    ['a list', inFunction('f64', 'L[0]', `const L: array<f64, 2> = [${value}, 1.];\n`)],
    [
      'a struct',
      inFunction(
        'f64',
        'S.a',
        `class Q { a: f64; b: f32 }\nconst S: Q = { a: ${value}, b: 1. };\n`,
      ),
    ],
  ])('1 divided by it is Infinity in %s', (_name, source) => {
    expect(both(source)).toEqual({ f32: Infinity, f64: Infinity });
  });
});

describe('a value a little above the largest f32 is that f32', () => {
  const largest = (2 - 2 ** -23) * 2 ** 127;
  const value = '1.7014117331926443e38 * 2.00000001';

  it.each([
    ['a function', inFunction('f32', value), /return ([^;]+);/],
    ['a constant', constant('f32', value), /const (?:float )?K(?:: f32)? = ([^;]+);/],
  ])('in %s the two texts hold a literal that is not larger', (_name, source, line) => {
    const halves = bothTake(source);
    expect(valuesOf(halves).f32).toBe(largest);
    expect(r(valuesOf(halves).f64 as number)).toBe(largest);
    const { wgsl, glsl } = emitted(halves);
    for (const text of [wgsl, glsl]) {
      expect(written(text, line)).toBeLessThanOrEqual(largest);
      expect(r(written(text, line))).toBe(largest);
    }
  });
});
