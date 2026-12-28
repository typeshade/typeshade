// Verifies: Rule 5.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake, NO_LIBRARY_WARNING } from '../../testing/both-halves.js';
import { emitted, HEAD, valuesOf, written } from '../../testing/written-places.js';

const DECLS = 'const X = 0.7;\n';

const EXPRESSIONS: readonly (readonly [expr: string, js: number])[] = [
  ['floor(Math.cbrt(64.))', Math.floor(Math.cbrt(64))],
  ['floor(Math.log10(1000.))', Math.floor(Math.log10(1000))],
  ['floor(X / 0.1)', Math.floor(0.7 / 0.1)],
  ['floor(0.7 / 0.1)', Math.floor(0.7 / 0.1)],
];

type Program = (expr: string) => string;

const fn = (body: string): string => `export function f(): f32 { ${body} }\n`;
const base = 'class A { v: f32 = 1.; constructor(q: f32) { this.v = q; } }\n';

const COPIED: readonly (readonly [string, Program, (js: number) => number])[] = [
  [
    'a default parameter',
    (e) => `function g(x: f32 = ${e}): f32 { return x; }\n${fn('return g();')}`,
    (v) => v,
  ],
  [
    'a step after a comma',
    (e) => fn(`let t = 0.; for (let i = 0; i < 2; i++, t += ${e}) { t += 0.; } return t;`),
    (v) => 2 * v,
  ],
  [
    'a step after a comma, with a continue',
    (e) =>
      fn(
        `let t = 0.; for (let i = 0; i < 2; i++, t += ${e}) { if (i == 0) { continue; } t += 0.; } return t;`,
      ),
    (v) => 2 * v,
  ],
  [
    'a function that calls itself',
    (e) =>
      `function r(n: i32, v: f32): f32 { if (n <= 0) { return v; } return r(n - 1, v + ${e}); }\n` +
      fn('return r(2, 0.);'),
    (v) => 2 * v,
  ],
  [
    'a field of a class whose constructor writes super twice',
    (e) =>
      `${base}class B extends A { w: f32 = ${e}; constructor(q: f32) { if (q > 0.) { super(q); } ` +
      `else { super(2.); } } }\n${fn('return new B(1.).w;')}`,
    (v) => v,
  ],
  [
    'a closure called twice',
    (e) => fn(`const g = (v: f32): f32 => v + ${e}; return g(0.) + g(0.);`),
    (v) => 2 * v,
  ],
  [
    'a callback of map',
    (e) =>
      fn(
        `const xs: array<f32, 2> = [0., 0.]; const ys: array<f32, 2> = xs.map((v) => v + ${e}); return ys[0] + ys[1];`,
      ),
    (v) => 2 * v,
  ],
];

const COUNTED: readonly (readonly [string, Program, (js: number) => number])[] = [
  [
    'a case label by its name',
    (e) =>
      `const N: i32 = i32(${e});\n` +
      fn('let n = N; switch (n) { case N: { return f32(N); } default: { return -1.; } }'),
    (v) => v,
  ],
  [
    'a case label',
    (e) =>
      fn(
        `let n = i32(${e}); switch (n) { case i32(${e}): { return f32(n); } default: { return -1.; } }`,
      ),
    (v) => v,
  ],
  [
    'the step of a float counter',
    (e) => fn(`let u = 0.; for (let s = 0.; s < 13.; s += ${e}) { u = s; } return u;`),
    (v) => Math.floor(12.5 / v) * v,
  ],
  [
    'the step of an integer counter',
    (e) => fn(`let u = 0; for (let s: i32 = 0; s < 13; s += i32(${e})) { u = s; } return f32(u);`),
    (v) => Math.floor(12.5 / v) * v,
  ],
  [
    'the bound of a counter that ends on !==',
    (e) =>
      `const N: i32 = i32(${e});\n` +
      fn('let u = 0; for (let i: i32 = 0; i !== N * 2; i += 2) { u = u + 1; } return f32(u);'),
    (v) => v,
  ],
  [
    'the length of an array',
    (e) =>
      `const N: i32 = i32(${e});\n${fn('const a = new Float32Array(N); return f32(a.length);')}`,
    (v) => v,
  ],
];

for (const [group, places] of [
  ['the compiler copies the expression', COPIED],
  ['the compiler counts with the expression', COUNTED],
] as const) {
  for (const [name, program, want] of places) {
    it.each(EXPRESSIONS)(`${group}: ${name}: %s`, (expr, js) => {
      const halves = bothTake(HEAD + DECLS + program(expr), {
        allowedWarnings: [NO_LIBRARY_WARNING],
      });
      expect(valuesOf(halves)).toEqual({ f32: want(js), f64: want(js) });
    });
  }
}

describe('a value that a loop over a stack or a second copy keeps', () => {
  it('a conversion beside a step after a comma keeps its rounding', () => {
    const tenth = Math.floor(Math.fround(Math.fround(0.7) / Math.fround(0.1)));
    const source =
      HEAD +
      fn(
        'let t = 0.; for (let i = 0; i < 1; i++, t += floor(f32(0.7) / f32(0.1))) { t += 0.; } return t;',
      );
    expect(valuesOf(bothTake(source)).f32).toBe(tenth);
  });

  it.each(EXPRESSIONS)('both copies of a function that samples have the number of %s', (e, js) => {
    const { wgsl } = emitted(
      bothTake(
        `${HEAD}${DECLS}declare const albedo: texture_2d<f32>;\ndeclare const smp: sampler;\n` +
          `function wide(uv: vec2): vec4 { const inner: vec2 = uv * ${e}; return textureSample(albedo, smp, inner); }\n` +
          '@fragment export function fs(uv: location<0, vec2>): vec4 {\n' +
          '  let base = vec4(0., 0., 0., 1.);\n' +
          '  if (uv.x > 0.5) { base = wide(uv); }\n  return base;\n}\n',
      ),
    );
    const factors = [...wgsl.matchAll(/inner[^;]*?\* ([^;)]+)/g)].map((m) => Number(m[1]));
    expect(new Set(factors)).toEqual(new Set([js]));
    expect(written(wgsl, /inner[^;]*?\* ([^;)]+)/)).toBe(js);
  });
});

describe('a call of written numbers outside the domain of the builtin', () => {
  it.each([
    ['(-2.) ** 2.', 4],
    ['0. ** 0.', 1],
  ])('%s has the value of TypeScript as a case label', (expr, js) => {
    const source =
      HEAD +
      fn(
        `const n: i32 = ${js}; switch (n) { case i32(${expr}): { return 1.; } default: { return 2.; } }`,
      );
    expect(valuesOf(bothTake(source))).toEqual({ f32: 1, f64: 1 });
  });
});

describe('an f64 takes the double of a constant past the range of f32', () => {
  it.each([
    ['f64(sqrt(BIG))', Math.sqrt(3e38 * 10)],
    ['f64(floor(Math.cbrt(BIG)))', Math.floor(Math.cbrt(3e38 * 10))],
  ])('%s', (expr, js) => {
    const source = `${HEAD}const BIG = 3e38 * 10.;\nexport function f(): f64 { return ${expr}; }\n`;
    expect(valuesOf(bothTake(source))).toEqual({ f32: js, f64: js });
  });
});
