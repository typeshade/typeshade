import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../core/oracle.js';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { typescriptValue } from '../../../testing/typescript-value.js';
import { compile } from '../compile.js';

const declared = (method: string): string => `"use typeshade";
interface P { kind: 'a'; v: f32 }
interface Q { kind: 'c'; w: f32 }
type U = P | Q;
type N = f32 | boolean;
function mk(x: f32): U { if (x > 1.) { return { kind: 'c', w: 9. }; } return { kind: 'a', v: x }; }
function some(x: f32): N { if (x > 1.) { return true; } return x; }
let n: f32 = 0.;
function counted(x: f32): U { n += 1.; return mk(x); }
function at(): i32 { n += 1.; return 0; }
class Box {
  u: U;
  constructor(u: U) { this.u = u; }
  m(): f32 { ${method} }
}
`;

const program = (body: string, method = 'return 0.;'): string =>
  `${declared(method)}export function f(x: f32): f32 { ${body} }\n`;

const LIST = 'const us: array<U, 2> = [mk(x), mk(2.)];';
const OF_BOX = 'return new Box(mk(x)).m();';

describe('a test of a union takes each operand', () => {
  it.each([
    ['=== on a call', program(`return mk(x).kind === 'a' ? 1. : 2.;`)],
    ['!== on an element', program(`${LIST} return us[0].kind !== 'a' ? 1. : 2.;`)],
    ['typeof of a call', program(`return typeof some(x) === 'number' ? 1. : 2.;`)],
    ['a field of this', program(OF_BOX, `return this.u.kind === 'a' ? 1. : 2.;`)],
    [
      'and runs the call once',
      program(`const r = counted(x).kind === 'a' ? 1. : 2.; return r + 10. * n;`),
    ],
  ])('%s', (_, source) => {
    runsAsTypeScript(source);
  });
});

describe('a switch on a union takes each operand', () => {
  it.each([
    [
      'a call',
      program(
        `let r = 0.; switch (mk(x).kind) { case 'a': r = 1.; break; default: r = 2.; } return r;`,
      ),
    ],
    [
      'an element in a loop',
      program(
        `${LIST} let r = 0.; for (let i = 0; i < 2; i++) { switch (us[i].kind) { case 'a': r += 1.; break; default: r += 10.; } } return r;`,
      ),
    ],
    [
      'a field of this',
      program(OF_BOX, `switch (this.u.kind) { case 'a': return 1.; default: return 2.; }`),
    ],
    [
      'typeof of a call',
      program(`switch (typeof some(x)) { case 'number': return 1.; default: return 2.; }`),
    ],
    [
      'and runs the call once',
      program(`switch (counted(x).kind) { case 'a': return n; default: return n + 10.; }`),
    ],
    [
      'and runs the index once',
      program(`${LIST} switch (us[at()].kind) { case 'a': return n; default: return n + 10.; }`),
    ],
  ])('%s', (_, source) => {
    runsAsTypeScript(source);
  });
});

it('a test of a field of this narrows nothing, and the refusal says to take a const', () => {
  const { compiler, editor } = bothHalves(
    program(OF_BOX, `if (this.u.kind === 'a') { return this.u.v; } return 4.;`),
  );
  const sentence =
    'typeshade TS8003: "this.u" is "P | Q" here, and ".v" needs one of its members. Take it in a ' +
    'const first, then test it, "if (it.kind === "a")" or "if (it.kind === "c")".';
  expect(compiler).toEqual([sentence]);
  expect(editor).toEqual([sentence]);
});

const MAYBE = `"use typeshade";
interface P { kind: 'a'; v: f32 }
interface Q { kind: 'c'; w: f32 }
type U = P | Q | undefined;
type M = P | Q | null | undefined;
function g(x: f32): U { if (x > 1.) { return undefined; } return { kind: 'a', v: x }; }
function gm(x: f32): M { if (x > 1.) { return null; } return { kind: 'a', v: x }; }
function mk(x: f32): P | Q { if (x > 1.) { return { kind: 'c', w: 9. }; } return { kind: 'a', v: x }; }
`;

const maybe = (body: string): string => `${MAYBE}export function f(x: f32): f32 { ${body} }\n`;

describe('a test of a union that may hold no member', () => {
  const absent = (name: string, union: string, test: string): string =>
    `"${name}" is "${union}" here, and ".kind" needs one of its members. ` +
    `Take it in a const first, then test it, "if (${test})".`;

  it.each([
    [
      'a call',
      `return g(x).kind === 'a' ? 1. : 2.;`,
      absent('g(x)', 'P | Q | undefined', 'it !== undefined'),
    ],
    [
      'a switch',
      `switch (g(x).kind) { case 'a': return 3.; default: return 1.; }`,
      absent('g(x)', 'P | Q | undefined', 'it !== undefined'),
    ],
    [
      'an element',
      `const us: array<U, 2> = [g(x), g(.5)]; return us[0].kind !== 'a' ? 1. : 2.;`,
      absent('us[0]', 'P | Q | undefined', 'it !== undefined'),
    ],
    [
      'both absent values',
      `switch (gm(x).kind) { case 'a': return 1.; default: return 2.; }`,
      absent('gm(x)', 'P | Q | null | undefined', 'it != null'),
    ],
  ])('is refused for %s', (_, body, sentence) => {
    const { compiler, editor } = bothHalves(maybe(body));
    expect(compiler).toEqual([`typeshade TS8003: ${sentence}`]);
    expect(editor).toContain(`typeshade TS8003: ${sentence}`);
  });

  it.each([
    [
      'a guard',
      `const u = g(x); if (u !== undefined && u.kind === 'a') { return u.v; } return 9.;`,
    ],
    [
      'an early return',
      `const u = g(x); if (u === undefined) { return 9.; } return u.kind === 'a' ? u.v : 1.;`,
    ],
    ['a value that is always there', `const u: U = mk(x); return u.kind === 'a' ? u.v : 1.;`],
    [
      'an assignment under a guard',
      `let u: U = g(x); if (u === undefined) { u = mk(x); } return u.kind === 'a' ? u.v : 1.;`,
    ],
    [
      'a closure after a guard',
      `const u = g(x); if (u === undefined) { return 9.; } const h = (y: f32): f32 => u.kind === 'a' ? u.v + y : y; return h(1.);`,
    ],
    [
      'a loop condition',
      `let s = 0.; for (let u = g(x); u !== undefined && s < 2.; u = g(x)) { if (u.kind === 'a') { s += u.v; } else { s += 1.; } } return s;`,
    ],
    [
      'a guard before a loop that assigns',
      `let u = g(x); if (u === undefined) { return 9.; } let s = 0.; for (let i = 0; i < 2; i++) { if (u.kind === 'a') { s += 1.; } u = mk(x); } return s;`,
    ],
    ['an optional chain', `const u = g(x); return u?.kind === 'a' ? u.v : 1.;`],
    ['an optional chain on a call', `return g(x)?.kind === 'a' ? 3. : 1.;`],
  ])('is taken after %s', (_, body) => {
    runsAsTypeScript(maybe(body));
  });
});

function runsAsTypeScript(source: string): void {
  bothTake(source);
  const f = compileModule(compile(source).module!).fns['f']!;
  for (const x of [0.5, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
}
