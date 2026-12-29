// Verifies: Rule 7.9, Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../../testing/typescript-value.js';

const program = (body: string): string => `"use typeshade"
let ga: array<f32, 2> = [1., 2.];
function get(): array<f32, 2> { return ga; }
function plus(x: f32): f32 { return x + 1.; }
function twice(x: f32): f32 { return x * 2.; }
function one(x: f32): f32 { return 1.; }
function wrg(x: f32): f32 { ga[1] = x; return x; }
function pair(a: f32, b: f32): f32 { return a * 3. + b; }
function minus(a: f32, b: f32): f32 { return a * 5. - b; }
function later(a: array<f32, 2>, x: f32): f32 { const g = x > 0. ? plus : twice; return a[1] + g(wrg(4.)); }
export function f(x: f32): f32 {
  ga = [1., 2.]; const g = x > 0. ? plus : twice; const p = x > 0. ? pair : minus; const s = get(); ${body}
}
@fragment export function fs(q: location<0, vec2>): vec4 { return vec4(f(q.x)); }
`;

const stale = (writer: string): string =>
  `"s" would name the object that "get()" gives back, which is "ga", and "${writer}" writes "ga" ` +
  `before "s" is read: one object under two names, which is not supported yet (change 0142, ` +
  `stage 2). Read what you need from "s" before that.`;

describe('a second name of a module list beside a held call whose argument writes the list', () => {
  it.each([
    ['before the call', 'return s[1] * 10. + g(wrg(4.));'],
    ['before a call in the arm of a ?:', 'return x > -5. ? s[1] * 10. + g(wrg(4.)) : 2.;'],
    ['in an earlier argument', 'return p(s[1], g(wrg(4.)));'],
    ['before nested held calls', 'return s[1] * 10. + g(g(wrg(4.)));'],
    ['before an && that may write', 'return s[1] > 1. && g(wrg(4.)) > 1. ? 3. : 4.;'],
    ['in the other arm', 'return x > 0. ? g(wrg(4.)) : s[1];'],
    ['in another branch', 'if (x > 0.) { return g(wrg(4.)); } return s[1];'],
    [
      'in the condition of a branch that writes',
      'if (s[1] > 1.) { return g(wrg(4.)); } return 3.;',
    ],
    [
      'where one function takes no second argument',
      'const e: (x: f32, y?: f32) => f32 = x > 0. ? one : plus; return s[1] * 10. + e(1., wrg(4.));',
    ],
    ['as a parameter that is read first', 'return later(s, x);'],
  ])('is read %s', (_name, body) => {
    const source = program(body);
    for (const x of [-1, 1]) takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
  });

  it.each([
    ['after the call', 'return g(wrg(4.)) + s[1];'],
    ['after a call in one arm', 'const t = x > 0. ? g(wrg(4.)) : 1.; return t + s[1];'],
    ['after a branch', 'if (x > 0.) { g(wrg(4.)); } return s[1];'],
    ['after the left of an &&', 'return g(wrg(4.)) > 1. && s[1] > 3. ? 1. : 2.;'],
    ['in a later argument', 'return p(g(wrg(4.)), s[1]);'],
    [
      'in the next trip of a loop',
      'let r = 0.; for (let i = 0; i < 2; i++) { r += s[1] + g(wrg(4.)); } return r;',
    ],
    [
      'after a call that drops the argument',
      'const e: (x: f32, y?: f32) => f32 = x > 0. ? one : plus; return e(1., wrg(4.)) + s[1];',
    ],
  ])('is refused where it is read %s', (_name, body) => {
    bothRefuse(program(body), 'TS8099', stale('wrg'));
  });
});
