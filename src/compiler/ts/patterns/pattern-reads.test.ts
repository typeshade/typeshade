// Verifies: Rule 6.3, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const H = 'function h(a: f32): f32 { return a * 5.; }\n';
const GEN = 'function id<T extends f32 | vec2>(a: T): T { return a; }\n';
const V = 'const v = vec2(1., 2.);\n';
const U = 'interface U { a: f32; b: vec2 }\nconst u: U = { a: 3., b: vec2(1., 2.) };\n';
const N =
  'namespace N { export const k = 3.; export function h(x: f32): f32 { return x * 5.; } ' +
  'export namespace I { export const z = 7.; } }\n';
const C = 'class C { static k = 3.; static h(x: f32): f32 { return x * 5.; } }\n';

const file = (top: string, body: string): string =>
  `"use typeshade";\n${top}\nexport function f(x: f32): f32 { ${body} }\n`;

function sameProgram(pattern: string, byHand: string, value: number): void {
  const read = bothTake(pattern).result;
  const hand = bothTake(byHand).result;
  expect(read.eval('f', [2])).toBe(value);
  expect(hand.eval('f', [2])).toBe(value);
  expect(read.wgsl).toBe(hand.wgsl);
  expect(read.glsl).toEqual(hand.glsl);
}

type Row = [
  form: string,
  before: string,
  pattern: string,
  hand: string,
  body: string,
  value: number,
];

describe('a pattern of a module const is the reads it stands for (issue #3337, Rule 6.3)', () => {
  it.each<Row>([
    ['a function', H, 'const { h: g } = { h };', 'const g = h;', 'return g(x);', 10],
    [
      'an arrow',
      '',
      'const { h } = { h: (a: f32): f32 => a * 2. };',
      'const h = (a: f32): f32 => a * 2.;',
      'return h(x);',
      4,
    ],
    ['a function of a list', H, 'const [g] = [h];', 'const g = h;', 'return g(x);', 10],
    [
      'a generic function',
      GEN,
      'const { id: g } = { id };',
      'const g = id;',
      'return g(x) + g(vec2(1., 2.)).y;',
      4,
    ],
    [
      'numbers',
      '',
      'const { a, k } = { a: 2., k: 3. };',
      'const a = 2., k = 3.;',
      'return a + k;',
      5,
    ],
    ['a list', '', 'const [p, q] = [2., 3.];', 'const p = 2., q = 3.;', 'return p - q;', -1],
    [
      'a function beside a number, in written order',
      H,
      'const { h: g, k } = { k: 3., h };',
      'const k = 3., g = h;',
      'return g(k);',
      15,
    ],
    [
      'an omitted position',
      H,
      'const [g, , k] = [h, 1., 3.];',
      'const g = h, _d = 1., k = 3.;',
      'return g(k);',
      15,
    ],
    [
      'a vector',
      '',
      'const { x: a, y } = vec2(1., 2.);',
      'const _d = vec2(1., 2.), a = _d.x, y = _d.y;',
      'return a + y;',
      3,
    ],
    [
      'a vector constant',
      V,
      'const { x: a, y } = v;',
      'const a = v.x, y = v.y;',
      'return a + y;',
      3,
    ],
    [
      'a struct constant',
      U,
      'const { a, b: { y } } = u;',
      'const a = u.a, y = u.b.y;',
      'return a + y;',
      5,
    ],
    [
      'a list constant',
      'const xs = [1., 2., 3.];\n',
      'const [a, , c] = xs;',
      'const _d = xs, a = _d[0], c = _d[2];',
      'return a + c;',
      4,
    ],
    [
      'a list with a written type',
      '',
      'const [a, b]: array<f32, 2> = [1., 2.];',
      'const _d: array<f32, 2> = [1., 2.], a = _d[0], b = _d[1];',
      'return a + b;',
      3,
    ],
    [
      'a namespace',
      N,
      'const { k, h, I: { z } } = N;',
      'const k = N.k, h = N.h, z = N.I.z;',
      'return h(x) + k + z;',
      20,
    ],
    [
      'the statics of a class',
      C,
      'const { k, h } = C;',
      'const k = C.k, h = C.h;',
      'return h(k);',
      15,
    ],
    [
      'a nested literal',
      '',
      'const { p: { q }, r: [s] } = { p: { q: 1. }, r: [2.] };',
      'const q = 1., s = 2.;',
      'return q + s;',
      3,
    ],
    [
      'one field under two names',
      V,
      'const { x: a, x: b } = v;',
      'const a = v.x, b = v.x;',
      'return a + b;',
      2,
    ],
    [
      'a loop bound',
      '',
      'const { n } = { n: 3 };',
      'const n = 3;',
      'let s = 0.; for (let i = 0; i < n; i++) { s += 1.; } return s;',
      3,
    ],
    [
      'an array size',
      '',
      'const { n } = { n: 3 };',
      'const n = 3;',
      'const xs: array<f32, n> = [1., 2., 3.]; return xs[1];',
      2,
    ],
    [
      'an f64 value',
      '',
      'const { d } = { d: f64(2.5) };',
      'const d = f64(2.5);',
      'return f32(d);',
      2.5,
    ],
    [
      'a name that a local hides',
      '',
      'const { a } = { a: 2. };',
      'const a = 2.;',
      'const b = a; { const a = 5.; return a + b; }',
      7,
    ],
  ])('reads %s', (_, before, pattern, hand, body, value) => {
    sameProgram(file(before + pattern, body), file(before + hand, body), value);
    if (hand.includes('_d')) return;
    const exported = (decl: string): string => file(`${before}export ${decl}`, body);
    sameProgram(exported(pattern), exported(hand), value);
  });

  it('is read by a function above it', () => {
    const above = 'function q(x: f32): f32 { return a * x; }\n';
    const body = 'return q(x);';
    const pattern = file(`${above}const { a } = { a: 2. };`, body);
    sameProgram(pattern, file(`${above}const a = 2.;`, body), 4);
  });

  it('stands in the body of a namespace, exported and not', () => {
    const inside = (decls: string): string =>
      `namespace Q { ${decls} export function r(): f32 { return b + c + d; } }`;
    sameProgram(
      file(
        inside('const { a: b, c } = { a: 2., c: 3. }; export const { y: d } = vec2(6., 7.);'),
        'return Q.r() + Q.d;',
      ),
      file(
        inside('const b = 2., c = 3.; const _d = vec2(6., 7.); export const d = _d.y;'),
        'return Q.r() + Q.d;',
      ),
      19,
    );
  });

  it('exports each name, and not the value that it holds for the reads', () => {
    const { result } = bothTake(file('export const { x: a, y } = vec2(1., 2.);', 'return a + y;'));
    expect(result.eval('f', [2])).toBe(3);
  });
});

describe('a pattern of a function over a written literal is its reads (issue #3337)', () => {
  it.each<Row>([
    [
      'an object that no struct matches',
      '',
      'const { a, k } = { a: x, k: 3. };',
      'const a = x, k = 3.;',
      'return a + k;',
      5,
    ],
    [
      'an object that holds a function',
      H,
      'const { h: g, k } = { h, k: 3. };',
      'const g = h, k = 3.;',
      'return g(k);',
      15,
    ],
    [
      'a list of a function and a number',
      H,
      'const [g, k] = [h, x];',
      'const g = h, k = x;',
      'return g(k);',
      10,
    ],
    [
      'a list of a number and a vector',
      '',
      'const [a, b] = [2., vec2(1., x)];',
      'const a = 2., b = vec2(1., x);',
      'return a + b.y;',
      4,
    ],
    ['a let', '', 'let { a, k } = { a: x, k: 3. };', 'let a = x, k = 3.;', 'a += k; return a;', 5],
    ['a namespace', N, 'const { k, h } = N;', 'const k = N.k, h = N.h;', 'return h(k);', 15],
    [
      'the statics of a class',
      C,
      'const { k, h } = C;',
      'const k = C.k, h = C.h;',
      'return h(k);',
      15,
    ],
  ])('reads %s', (_, before, pattern, hand, body, value) => {
    sameProgram(file(before, `${pattern} ${body}`), file(before, `${hand} ${body}`), value);
  });

  it('evaluates each value once, in the written order', () => {
    const count = 'let n = 0.;\nfunction t(): f32 { n = n * 10. + 1.; return n; }\n';
    const body = (decl: string): string => `${decl} return a * 10000. + b * 100. + n;`;
    sameProgram(
      file(count, body('const { b, a } = { a: t(), b: t() };')),
      file(count, body('const a = t(), b = t();')),
      11111,
    );
    const dropped = 'const [a, , b] = [t(), t(), vec2(t(), 0.).x];';
    expect(bothTake(file(count, body(dropped))).result.eval('f', [2])).toBe(
      1 * 10000 + 11100 + 111,
    );
  });

  it('builds the struct where one matches, with the types of its fields', () => {
    const top = 'interface U { a: f32; k: u32 }\nfunction z(u: U): f32 { return u.a; }\n';
    const body = 'const { a, k } = { a: 2., k: 3 }; return a + f32(k / 2) + z({ a: 1., k: 1 });';
    expect(bothTake(file(top, body)).result.eval('f', [2])).toBe(4);
  });

  it('takes the head of a for statement', () => {
    const loop = 'for (let { i, n } = { i: 0, n: 3 }; i < n; i++) { s += 1.; }';
    expect(bothTake(file('', `let s = 0.; ${loop} return s;`)).result.eval('f', [2])).toBe(3);
  });

  it('reads a nested value after the values that are written before it', () => {
    const top = 'interface U { a: f32; b: vec2 }\n';
    const body =
      'const u: U = { a: x, b: vec2(1., 5.) }; ' +
      'const { p: { a, b: { y } }, q: [r, s] } = { q: [1., x], p: u }; return a + y + r * s;';
    expect(bothTake(file(top, body)).result.eval('f', [2])).toBe(9);
  });
});

describe('a written list in a function whose elements have different types (issue #3337)', () => {
  const inside = (body: string) => file('', body);

  it.each([
    ['2.5, u32(6)', 'return a + f32(b);', 8.5],
    ['u32(6), 2', 'return f32(a) + b;', 8],
    ['x, u32(1)', 'return a + f32(b);', 3],
    ['i32(1), u32(4)', 'return f32(a) + f32(b);', 5],
    ['vec2(1.), vec2i(3)', 'return a.x + f32(b.y);', 4],
    ['vec2(x), vec2(3.).y', 'return a.x + b;', 5],
    ['x > 1., x', 'return a ? b : 0.;', 2],
    ['4, vec2(x) * 2.', 'return a + b.y;', 8],
    ['vec2(x) * 2., vec3(1.)', 'return a.x + b.z;', 5],
    ['1 + 2, mat2x2(1., 2., 3., 4.)', 'return a + b[1].x;', 6],
  ])('takes [%s] element by element', (elements, body, value) => {
    const [a, b] = [elements.slice(0, splitAt(elements)), elements.slice(splitAt(elements) + 1)];
    sameProgram(
      inside(`const [a, b] = [${elements}]; ${body}`),
      inside(`const a = ${a}, b = ${b}; ${body}`),
      value,
    );
  });

  it('takes the result of a declared function beside a value of another type', () => {
    const top = 'function v(a: f32): vec2 { return vec2(a, 1.); }';
    const program = (decl: string) => file(top, `${decl} return a.x + b;`);
    sameProgram(program('const [a, b] = [v(x), 3.];'), program('const a = v(x), b = 3.;'), 5);
  });

  it('keeps a list of one type an array', () => {
    const { wgsl } = bothTake(inside('const [a, b] = [x, 2]; return a + b;')).result;
    expect(wgsl).toBe(bothTake(inside('const [a, b] = array(x, 2); return a + b;')).result.wgsl);
  });
});

function splitAt(elements: string): number {
  let depth = 0;
  return [...elements].findIndex((c) => {
    depth += c === '(' ? 1 : c === ')' ? -1 : 0;
    return c === ',' && depth === 0;
  });
}

describe('an empty pattern binds nothing (issue #3337)', () => {
  const T = 'let n = 0.;\nfunction t(): vec2 { n += 1.; return vec2(n); }\n';
  const LIMIT_MS = 10000;

  it.each<[pattern: string, value: number]>([
    ['const {} = N;', 2],
    ['const {} = C;', 2],
    ['const {} = v;', 2],
    ['const { a: {}, b: k } = { a: N, b: 3. };', 5],
    ['const { a: {}, b: k } = { a: { z: {} }, b: 3. };', 0],
    ['const { a: { z: {} }, b: k } = { a: { z: v }, b: 3. };', 5],
    ['const { I: {}, k } = N;', 5],
    ['const [{}, k] = [N, 3.];', 5],
    ['const [{}, k] = [v, 3.];', 5],
    ['const [[], k] = [[1., 2.], 3.];', 5],
    ['const { a: {}, a: {}, b: k } = { a: N, b: 3. };', 5],
  ])('ends for %s, in a module and in a function', (pattern, value) => {
    const body = pattern.includes('k }') || pattern.includes('k]') ? 'return x + k;' : 'return x;';
    const start = performance.now();
    for (const source of [
      file(`${N}${C}${V}${pattern}`, body),
      file(`${N}${C}${V}`, `${pattern} ${body}`),
    ]) {
      if (value > 0) expect(bothTake(source).result.eval('f', [2])).toBe(value);
      else expect(bothHalves(source).compiler).toHaveLength(1);
    }
    expect(performance.now() - start).toBeLessThan(LIMIT_MS);
  });

  it('evaluates its source once, as JavaScript does', () => {
    const body = 'const {} = t(); const [{}, k] = [t(), 3.]; return n * 10. + k;';
    expect(bothTake(file(T, body)).result.eval('f', [2])).toBe(23);
  });

  it.each(['const {} = nope;', 'const { a: {} } = { a: nope };'])(
    'says for %s that the source has no declaration',
    (pattern) => {
      const sentence = 'Unknown identifier "nope".';
      bothRefuse(file(pattern, 'return x;'), 'TS8022', sentence);
      bothRefuse(file('', `${pattern} return x;`), 'TS8022', sentence);
    },
  );
});
