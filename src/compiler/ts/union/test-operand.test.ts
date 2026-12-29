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

function runsAsTypeScript(source: string): void {
  bothTake(source);
  const f = compileModule(compile(source).module!).fns['f']!;
  for (const x of [0.5, 2]) expect(f(x)).toBe(typescriptValue(source, 'f', [x]) as number);
}
