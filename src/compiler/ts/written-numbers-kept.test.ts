// Verifies: Rule 5.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { emitted, HEAD, valuesOf } from '../../testing/written-places.js';

const r = Math.fround;
const floor = Math.floor;

const typed = r(r(0.1) * r(0.2));
const tenth = r(r(0.7) / r(0.1));
const doubled = floor(r(r(0.7 / 0.1) * 2));
const root = r(Math.sqrt(0.01));
const ldexp = (amount: string): string => `floor(ldexp(0.7 / 0.1, ${amount}))`;

const ROWS: readonly (readonly [expr: string, decls: string, want: number])[] = [
  ['f32(0.1) * f32(0.2)', '', typed],
  ['A * 0.2', 'const A: f32 = 0.1;\n', typed],
  ['A * sqrt(0.04)', 'const A: f32 = 0.1;\n', r(r(0.1) * r(Math.sqrt(0.04)))],
  ['f32(i32(f32(0.7) / 0.1))', '', Math.trunc(tenth)],
  ['f32(i32(B / 0.1))', 'const B: f32 = 0.7;\n', Math.trunc(tenth)],
  ['floor(f32(0.7 / 0.1))', '', floor(r(0.7 / 0.1))],
  [ldexp('J'), 'const J: i32 = 1;\n', doubled],
  [ldexp('E.A'), 'enum E { A = 1 }\n', doubled],
  [ldexp('i32(1)'), '', doubled],
  [ldexp('countOneBits(1)'), '', doubled],
  ['R * R', 'const R = sqrt(0.01);\n', r(root * root)],
  ['floor(X / 0.1)', 'const X = +0.7;\n', floor(tenth)],
  ['floor(X / 0.1)', 'const X = 0.7 as number;\n', floor(tenth)],
];

const inFunction = (expr: string, decls: string, type = 'f32'): string =>
  `${HEAD}${decls}export function f(): ${type} { return ${expr}; }\n`;

const PARTS: readonly (readonly [string, (value: string) => string])[] = [
  ['a scalar', (v) => `const K: f64 = ${v};\nexport function f(): f64 { return K; }\n`],
  [
    'a list',
    (v) => `const L: array<f64, 2> = [${v}, 1.];\nexport function f(): f64 { return L[0]; }\n`,
  ],
  [
    'a struct',
    (v) =>
      `class Q { a: f64; b: f32 }\nconst S: Q = { a: ${v}, b: 1. };\n` +
      'export function f(): f64 { return S.a; }\n',
  ],
];

describe('what stays as it is, in a function', () => {
  it.each(ROWS)('%s with %j', (expr, decls, want) => {
    expect(valuesOf(bothTake(inFunction(expr, decls))).f32).toBe(want);
  });

  it.each([
    ['floor(vec2(0.7 / 0.1, 0.1)).x', floor(r(0.7 / 0.1))],
    ['floor(select(1., 0.7 / 0.1, true))', floor(r(0.7 / 0.1))],
    ['floor(true ? 0.7 / 0.1 : 1.)', floor(r(0.7 / 0.1))],
    [ldexp('1'), floor((0.7 / 0.1) * 2)],
    [ldexp('1 << 0'), floor((0.7 / 0.1) * 2)],
    ['floor((0.7 as number) / 0.1)', floor(0.7 / 0.1)],
    ['sqrt(0.01) * sqrt(0.01)', r(Math.sqrt(0.01) * Math.sqrt(0.01))],
  ])('%s', (expr, want) => {
    expect(valuesOf(bothTake(inFunction(expr, ''))).f32).toBe(want);
  });

  it.each(['select(1., 0.7 / 0.1, true)', 'true ? 0.7 / 0.1 : 1.'])(
    'beside an f64 each arm of %s is a double',
    (choice) => {
      const halves = bothTake(inFunction(`f64(floor(${choice}))`, '', 'f64'));
      expect(valuesOf(halves).f64).toBe(floor(0.7 / 0.1));
    },
  );

  it.each([
    ['let', floor(r(0.7 / 0.1))],
    ['const', floor(0.7 / 0.1)],
  ])('floor(x) reads a %s of 0.7 / 0.1', (keyword, want) => {
    const source = `${HEAD}export function f(): f32 { ${keyword} x = 0.7 / 0.1; return floor(x); }\n`;
    expect(valuesOf(bothTake(source)).f32).toBe(want);
  });
});

describe('what stays as it is, in an f64 part of a constant', () => {
  for (const [part, program] of PARTS) {
    it.each(ROWS)(`%s with %j in ${part}`, (expr, decls, want) => {
      const source = HEAD + decls + program(`f64(f32(${expr}))`);
      expect(valuesOf(bothTake(source))).toEqual({ f32: want, f64: want });
    });

    it(`an f64 position reads each written number as a double in ${part}`, () => {
      const source = `${HEAD}const J: i32 = 1;\n${program(ldexp('J'))}`;
      expect(valuesOf(bothTake(source)).f32).toBe(floor((0.7 / 0.1) * 2));
    });
  }

  it.each([
    ['P', 'const P: f64 = 0.0117;\n'],
    ['N.P', 'namespace N { export const P: f64 = 0.0117; }\n'],
    ['C.P', 'class C { static readonly P: f64 = 0.0117; }\n'],
  ])('beside the double %s, a conversion keeps its f32 operation', (name, decls) => {
    const added = `${name} + f32(i32(f32(0.7) / 0.1))`;
    const want = 0.0117 + Math.trunc(tenth);
    for (const [, program] of PARTS) {
      expect(valuesOf(bothTake(HEAD + decls + program(added))).f64).toBe(want);
    }
  });

  it('a constant that converts an f64 keeps its rounding', () => {
    const source =
      `${HEAD}const ODD: f64 = 16777217.;\nconst K: f32 = f32(ODD) - 16777216.;\n` +
      'export function f(): f32 { return K; }\n';
    expect(valuesOf(bothTake(source))).toEqual({ f32: 0, f64: 0 });
  });
});

describe('a call that takes an f32 stays in the text', () => {
  const argument = r(0.1 * 3);

  it.each([
    ['quantizeToF16', inFunction('quantizeToF16(0.1 * 3.)', '')],
    [
      'dpdx',
      `${HEAD}@fragment export function fs(): vec4 { return vec4(dpdx(0.1 * 3.), 0., 0., 1.); }\n`,
    ],
    [
      'fwidth',
      `${HEAD}@fragment export function fs(): vec4 { return vec4(fwidth(0.1 * 3.), 0., 0., 1.); }\n`,
    ],
    [
      'subgroupAdd',
      `${HEAD}declare const out: storage<array<f32>, 'read_write'>;\n` +
        '@compute([1]) export function cs(): void { out[0] = subgroupAdd(0.1 * 3.); }\n',
    ],
  ])('%s', (call, source) => {
    const { result } = bothTake(source);
    const found = new RegExp(`${call}\\(([^)]*)\\)`).exec(result.wgsl!);
    if (call !== 'quantizeToF16') expect(r(Number(found![1]))).toBe(argument);
    expect(found).not.toBeNull();
  });
});

describe('a comparison keeps its answer', () => {
  it.each([
    ['0.1 + 0.2 > 0.3', true],
    ['0.1 + 0.2 === 0.3', true],
    ['bool(1e-30 * 1e-30)', false],
    ['bool(sqrt(1e-30 * 1e-30))', true],
    ['3e38 * 10. / 10. === 3e38', true],
  ])('%s', (expr, want) => {
    const halves = bothTake(inFunction(expr, '', 'bool'));
    expect(valuesOf(halves)).toEqual({ f32: want, f64: want });
    expect(emitted(halves).wgsl).toContain(`return ${want};`);
  });
});

describe('a value that no f32 holds is refused as before', () => {
  const past = (literal: string): string =>
    `${literal} is outside the range of f32 (about ±3.4e38), and there is no wider type here ` +
    'for it to take.';

  it.each([
    ['a function', inFunction('floor(1e40 / 1e39)', '')],
    [
      'an f64 constant',
      `${HEAD}const K: f64 = floor(1e40 / 1e39);\nexport function f(): f64 { return K; }\n`,
    ],
  ])('a literal past the range inside an expression in %s', (_name, source) => {
    bothRefuse(source, 'TS8003', [past('1e+40'), past('1e+39')]);
  });
});
