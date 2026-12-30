// Verifies: Rule 8.4 (docs/language-design.md; traced in reqs/).
import { it } from 'bun:test';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const program = (declared: string, body: string): string => `"use typeshade";
${declared}
export function f(x: f32): f32 { ${body} }
`;

const again = (self: string): string => `(a: f32, b: f32): f32 => b == 0. ? a : ${self}(b, a % b)`;

it.each([
  [
    'a field',
    `class H { k: f32 = 0.; gcd = ${again('this.gcd')}; }`,
    'const h = new H(); const s = h.gcd(12., 8.); return s;',
  ],
  [
    'a static field',
    `class H { static gcd = ${again('H.gcd')}; }`,
    'const s = H.gcd(12., 8.); return s;',
  ],
  [
    'a name of a namespace',
    `namespace N { export const gcd = ${again('N.gcd')}; }`,
    'const s = N.gcd(12., 8.); return s;',
  ],
  [
    'a parameter',
    `const g = ${again('g')};
function ap(k: (a: f32, b: f32) => f32, a: f32, b: f32): f32 { const s = k(a, b); return s; }`,
    'return ap(g, 12., 8.);',
  ],
  [
    'two fields that call each other',
    `class H { k: f32 = 0.; p = ${again('this.q')}; q = ${again('this.p')}; }`,
    'const h = new H(); const s = h.p(12., 8.); return s;',
  ],
  [
    'a field that gives back a function',
    `type F = (a: f32, b: f32) => f32;
class H { k: f32 = 0.; pick = (a: f32, b: f32): F => b == 0. ? ((a: f32, b: f32): f32 => a) : this.pick(b, a % b); }`,
    'const h = new H(); const s = h.pick(12., 8.); return s(1., 2.);',
  ],
  [
    'a function that gives back one which replaces an object that a name still holds',
    `class Q { k: f32 = 1.; }
let g: Q;
type F = (a: f32) => f32;
function bad(v: f32): f32 { g = new Q(); g.k = 50.; return v; }
const m = (a: f32): F => a < 1. ? bad : m(a - 1.);`,
    'g = new Q(); const s = g; const u = m(0.)(1.); return s.k + u;',
  ],
])('names the result of a recursive function with an expression body: %s', (_, declared, body) => {
  const source = program(declared, body);
  takesAsTypeScript(source, 'f', [1], typescriptValue(source, 'f', [1]));
});
