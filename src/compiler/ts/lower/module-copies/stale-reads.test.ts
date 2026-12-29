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

describe('a parameter that the function replaces on one path', () => {
  const HEAD = `"use typeshade";
interface P { x: f32; y: f32; }
let m: P = { x: 1., y: 2. };
let ma: array<f32, 2> = [1., 2.];
function w(): bool { m.x += 10.; return false; }
function wa(): bool { ma[0] += 10.; return false; }
`;
  const TAIL = '@fragment export function fs(q: location<0, vec2>): vec4 { return vec4(f(1.)); }\n';
  const calls = (callee: string, call: string): string =>
    `${HEAD}${callee}\nexport function f(k: f32): f32 { m = { x: 1., y: 2. }; return ${call}; }\n${TAIL}`;
  const refusal = (write: string, param: string, list: string, remedy: string): string =>
    `This call hands "${list}" to "g", which reads its parameter "${param}" after ${write} by its ` +
    `name: one object under two names inside "g", which is not supported yet (change 0142, ` +
    `stage 2). ${remedy}`;
  const NEW = 'p = { x: 7., y: 8. };';

  it.each([
    ['in the condition', `if (w() || k === 1.) { ${NEW} } return p.x;`, '"w" writes "m"'],
    [
      'before it is replaced',
      `m.x += 10.; const r = p.x; ${NEW} return r + p.x;`,
      '"m" is written',
    ],
    [
      'in a loop',
      `for (let i = 0; i < 2; i++) { if (f32(i) === k) { ${NEW} } m.x += 10.; } return p.x;`,
      '"m" is written',
    ],
    [
      'in a case',
      `switch (i32(k)) { case 1: { w(); break; } default: { ${NEW} } } return p.x;`,
      '"w" writes "m"',
    ],
  ] as const)('is refused where the object is written %s', (_, body, write) => {
    bothRefuse(
      calls(`function g(p: P, k: f32): f32 { ${body} }`, 'g(m, 5.)'),
      'TS8074',
      refusal(write, 'p', 'm', 'Read the parameter before that.'),
    );
  });

  it('is refused for a list', () => {
    bothRefuse(
      calls(
        'function g(p: array<f32, 2>, k: f32): f32 { if (wa() || k === 1.) { p = [7., 8.]; } return p[0]; }',
        'g(ma, 5.)',
      ),
      'TS8074',
      refusal(
        '"wa" writes "ma"',
        'p',
        'ma',
        'Read "ma" by its name inside "g" after the write, or read the parameter before it.',
      ),
    );
  });

  it.each([
    ['is replaced first', `${NEW} w(); return p.x;`, 'g(m, 5.) + m.x * 100.', 1107],
    ['is read before the write', `const r = p.x; w(); ${NEW} return r + p.x;`, 'g(m, 5.)', 8],
    ['is read at another field', `if (w() || k === 1.) { ${NEW} } return p.y;`, 'g(m, 5.)', 2],
    [
      'holds another object',
      `if (w() || k === 1.) { ${NEW} } return p.x;`,
      'g({ x: 3., y: 4. }, 5.)',
      3,
    ],
    [
      'names the replaced object',
      `m = { x: 50., y: 6. }; if (k === 1.) { ${NEW} } return p.x;`,
      'g(m, 5.)',
      1,
    ],
  ] as const)('is taken where it %s', (_, body, call, want) => {
    takesAsTypeScript(calls(`function g(p: P, k: f32): f32 { ${body} }`, call), 'f', [1], want);
  });
});
