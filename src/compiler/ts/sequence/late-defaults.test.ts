import { describe, expect, it } from 'bun:test';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
let n: f32 = 0.;
let ga: array<f32, 2> = [1., 2.];
function g(z: f32): f32 { n = n * 7. + z; return z; }
function rep(z: f32): f32 { ga = [z, 9.]; return z; }
function mb(c: f32): f32 | undefined { return c > 0. ? c : undefined; }
function reads(a: f32, b: f32 = n, c: f32): f32 { return a + b * 10. + c * 100.; }
function writes(a: f32, b: f32 = g(3.), c: f32): f32 { return a + b * 10. + c * 100.; }
function all(a: f32 = n + 1., b: f32 = g(3.), c: f32 = n * 2.): f32 { return a + b * 10. + c * 100.; }
function sum(a: array<f32, 2> = [1., 1.], c: f32 = 0.): f32 { return a[0] + a[1] + c; }
function two(a: array<f32, 2> = [1., 1.], b: f32 = g(3.), c: f32 = 0.): f32 { return a[0] + a[1] + b * 100. + c; }
function replaces(b: f32 = rep(3.), a: array<f32, 2>): f32 { return a[0] + b * 10.; }
`;

const agrees = (body: string, want: number, x = 3): void => {
  const source = `${HEAD}export function t(x: f32): f32 { n = 0.; ga = [1., 2.]; const o = mb(-1.); const p = mb(x); ${body} }\n`;
  expect(typescriptValue(source, 't', [x])).toBe(want);
  takesAsTypeScript(source, 't', [x], want);
};

describe('a default that an absent value takes', () => {
  it.each([
    ['reads what a later argument writes', 'return reads(1., o, g(2.));', 221],
    ['writes after a later argument is read', 'return writes(1., o, n) + n * 1000.;', 3031],
    ['writes after an earlier argument is read', 'return writes(n, o, 4.);', 430],
    ['runs in the order of the parameters', 'return all(o, o, o);', 631],
    ['replaces an object that a later argument passes', 'return replaces(o, ga) + ga[0];', 34],
    ['does not run for a value that is there', 'return writes(1., p, n) + n;', 31],
    [
      'runs in two calls of a statement',
      'return reads(1., o, g(2.)) + reads(1., o, g(4.)) * 2.;',
      1383,
    ],
    [
      'runs on each turn of a loop',
      'let r = 0.; for (let i = 0; i < 3; i++) { if (i === 1) { continue; } r = r * 2. + reads(1., o, g(2.)); } return r;',
      803,
    ],
  ] as const)('%s', (_, body, want) => {
    agrees(body, want);
  });

  const HELD =
    'let l: array<f32, 2> | undefined = x > 1. ? [7., 8.] : undefined; const w = (): f32 => { if (l !== undefined) { l[1] = 80.; } return 1.; };';

  it.each([
    ['sees what a later argument writes into the object', 'return sum(l, w());', 88, 3],
    ['is taken for an absent object', 'return sum(l, w());', 3, 1],
    ['stands beside another default', 'return two(l, o, w());', 388, 3],
    [
      'works on the object from before one that replaces it',
      'const r = (): f32 => { l = [5., 6.]; return 1.; }; return sum(l, r()) + (l?.[1] ?? 0.) * 100.;',
      616,
      3,
    ],
  ] as const)('%s', (_, body, want, x) => {
    agrees(`${HELD} ${body}`, want, x);
  });
});
