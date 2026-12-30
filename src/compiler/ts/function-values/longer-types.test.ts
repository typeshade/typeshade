import { describe, it } from 'bun:test';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';

const DECLARED = `interface P { k: f32 }
type T2 = (p: P, i: f32) => f32;
type T3 = (p: P, i: f32, j: f32) => f32;
type T4 = (p: P, i: f32, j: f32, l: f32) => f32;
function nine(p: P): f32 { p.k = 9.; return p.k; }
function more(p: P): f32 { p.k += 4.; return 2.; }
function add(p: P, i: f32): f32 { p.k += i; return i; }
function run(f: T4, p: P): f32 { return f(p, 1., 2., 3.); }
let m = 0.;
`;

const FORMS: readonly (readonly [string, string])[] = [
  [
    'under two longer types',
    'const b = nine; const c: T3 = b; const e: T4 = c; return e(p, 1., 1., 1.);',
  ],
  [
    'under three longer types',
    'const b = nine; const c: T2 = b; const d: T3 = c; const e: T4 = d; return e(p, 1., 1., 1.);',
  ],
  [
    'under two longer types, and called under each',
    'const b = more; const c: T3 = b; const e: T4 = c; return b(p) + c(p, 1., 1.) * 10. + e(p, 1., 1., 1.) * 100. + p.k;',
  ],
  [
    'beside another function',
    'const b = nine; const a = more; const c: T3 = b; const d: T3 = a; const e: T4 = c; const g: T4 = d; return e(p, 1., 1., 1.) + g(p, 1., 1., 1.) * 100. + p.k;',
  ],
  [
    'of two parameters',
    'const b = add; const c: T3 = b; const e: T4 = c; return e(p, 5., 1., 1.) * 10. + p.k;',
  ],
  ['and handed to a function', 'const b = more; const c: T3 = b; return run(c, p) * 10. + p.k;'],
  [
    'as a choice',
    'const b = nine; const a = more; const c: T3 = m > 1. ? a : b; const e: T4 = c; return e(p, 1., 1., 1.) + p.k;',
  ],
];

describe('a function that writes its object is held again under a longer type (#3485)', () => {
  for (const [label, body] of FORMS)
    it(`gives the value of TypeScript ${label}`, () => {
      agreesWithTypeScript(`const p: P = { k: 1. }; ${body}`, DECLARED);
    });
});
