// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const program = (declared: string, body: string): string => `"use typeshade";
class Q { k: f32 = 1.; }
let g: Q;
function renew(v: f32): f32 { g = new Q(); g.k = 50.; return v; }
${declared}
export function f(x: f32): f32 { g = new Q(); g.k = 3.; ${body} }
`;

const TYPED = 'class W { r: (v: f32) => f32 = (v: f32): f32 => v; }';
const PLAIN = 'class W { r = (v: f32): f32 => v; }';
const REPLACES = '(v: f32): f32 => { g = new Q(); g.k = 50.; return v; }';

it.each([
  [`${PLAIN} class X { r = ${REPLACES}; }`, 'const w = new W(); const s = g; w.r(1.); return s.k;'],
  [`${PLAIN} class X { t = ${REPLACES}; }`, 'const w = new W(); const s = g; w.r(1.); return s.k;'],
  [`class W { r = ${REPLACES}; }`, 'const w = new W(); const s = g; w.r(1.); return s.k;'],
  [TYPED, 'const w = new W(); w.r = renew; const s = g; w.r(1.); return s.k;'],
  [`namespace N { export const r = ${REPLACES}; } ${PLAIN}`, 'const s = g; N.r(1.); return s.k;'],
  [
    `${PLAIN} class X { r = ${REPLACES}; } function run<W extends X>(m: W, v: f32): f32 { return m.r(v); }`,
    'const s = g; run(new X(), 1.); return s.k;',
  ],
  [
    `class W { r(v: f32): f32 { return v; } } class X { r(v: f32): f32 { g = new Q(); g.k = 50.; return v; } } function run<W extends X>(m: W, v: f32): f32 { return m.r(v); }`,
    'const s = g; run(new X(), 1.); return s.k;',
  ],
  [
    `class P { k: f32 = 1.; set = (v: f32): P => { this.k = v; return this; }; swap = (v: f32): P => { p = new P(); return this; }; } let p: P;`,
    'p = new P(); p.set(1.).set(2.).set(3.); return p.k;',
  ],
  [
    `class P { k: f32 = 1.; set = (v: f32): P => { this.k = v; return this; }; swap = (v: f32): P => { p = new P(); return this; }; } let p: P;`,
    'p = new P(); const s = p; p.set(2.).set(3.).set(4.); return s.k * 10. + p.k;',
  ],
])('gives what TypeScript gives with %s in %s', (declared, body) => {
  const source = program(declared, body);
  takesAsTypeScript(source, 'f', [1], typescriptValue(source, 'f', [1]));
});

it('refuses a name of g beside a call of a typed field that was given a function that replaces g', () => {
  bothRefuse(
    program(TYPED, `const w = new W(); w.r = ${REPLACES}; const s = g; w.r(1.); return s.k;`),
    'TS8099',
    '"s" names "g", and this statement puts another object there while "s" is still used. That is ' +
      'not supported yet (change 0142, stage 2). Read what you need from "s" before this statement.',
  );
});
