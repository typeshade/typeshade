import { describe, expect, it } from 'bun:test';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
type F = (a: f32) => f32;
type K2 = 'b' | 'c';
type K3 = 'a' | 'b' | 'c';
let n: f32 = 0.;
function g(z: f32): f32 { n = n * 7. + z; return z; }
function e(z: f32): f32 | undefined { g(z); return z > 4. ? undefined : z; }
function add(z: f32, y: f32): f32 { return z + y * 3.; }
function sub(z: f32, y: f32): f32 { return z - y; }
function twice(a: f32): f32 { return a * 2.; }
function wn(a: f32): f32 { n += 1.; return a; }
`;

const agrees = (body: string, want: number): void => {
  const source = `${HEAD}export function t(x: f32): f32 { n = 0.; ${body} }\n`;
  expect(typescriptValue(source, 't', [3])).toBe(want);
  takesAsTypeScript(source, 't', [3], want);
};

const K = 'const k: (z: f32, y: f32) => f32 = x > 2. ? add : sub;';
const CELL =
  'let c = 1.; const h = (): f32 => { c += 1.; return 1.; }; const q = (a: f32): f32 => c * 10. + a;';

describe('the arguments of a call of a held function', () => {
  it.each([
    ['run in order', `${K} const r = k(g(1.), g(2.)); return r * 100. + n;`, 709],
    ['are read before a later one writes', `${K} return k(n, g(2.));`, 6],
    [
      'run in order where one tests a union',
      `${K} const c: f32 | vec2 = x > 2. ? 3. : vec2(1., 2.); const r = k(g(1.), (e(5.) ?? 6.) + (typeof c === 'number' ? 2. : 3.)); return n;`,
      12,
    ],
    [
      'run once where one is such a call',
      'const fs: array<F, 2> = [wn, twice]; const r = fs[1](fs[0](x)); return r + n * 100.;',
      106,
    ],
    [
      'run before a captured variable is read',
      `${CELL} const f: F = n < 1. ? q : twice; return f(h());`,
      21,
    ],
    [
      'run once where the functions share a captured variable',
      `${CELL} const w = (a: f32): f32 => { c += a; return c; }; const fs: array<F, 2> = [q, w]; return fs[1](fs[0](c)) + c * 100.;`,
      1212,
    ],
  ] as const)('%s', (_, body, want) => {
    agrees(body, want);
  });

  it.each([
    ['a named constant', 'K + 1', 12],
    ['a constant expression', '1 + 2', 9],
    ['a variable', 'm', 15],
    ['a choice', 'x > 2. ? K : 2', 9],
  ] as const)('keep the type of an integer parameter for %s', (_, arg, want) => {
    const source = `"use typeshade";
const K = 3;
let n: i32 = 0;
function next(k: i32): i32 { n = n + k; return n; }
function plus(a: i32, b: i32): i32 { return a + b; }
function times(a: i32, b: i32): i32 { return a * b; }
export function t(x: f32): f32 { n = 0; let m = 5; const k = x > 2. ? times : plus; return f32(k(${arg}, next(3))); }
`;
    expect(typescriptValue(source, 't', [3])).toBe(want);
    takesAsTypeScript(source, 't', [3], want);
  });

  it.each([
    [
      'take other sets of strings',
      "const p = (k: K3, y: f32): f32 => c * 100. + (k === 'b' ? 20. : 30.) + y; " +
        'const q = (k: K2, y: f32): f32 => { c += y; return c; }; ' +
        "const s: (k: K2, y: f32) => f32 = x > 2. ? p : q; return s('b', g(3.)) + n * 1000.;",
      3123,
    ],
    [
      'take fewer parameters',
      'const p = (a: f32, b: f32): f32 => c * 100. + a * 10. + b; ' +
        'const q = (a: f32): f32 => { c += a; return c; }; ' +
        'const s: (a: f32, b: f32) => f32 = x > 2. ? p : q; return s(g(1.), g(2.)) + n * 1000.;',
      9112,
    ],
  ] as const)('run once where functions that share a captured variable %s', (_, body, want) => {
    agrees(`let c = 1.; ${body}`, want);
  });
});
