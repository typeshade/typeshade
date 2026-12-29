// Verifies: Rule 7.9, Rule 8.17 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../../testing/typescript-value.js';

const program = (body: string): string => `"use typeshade"
function add(a: f32, b: f32): f32 { return a + b * 3.; }
function minus(a: f32, b: f32): f32 { return a - b * 3.; }
function plus(a: f32): f32 { return a + 1.; }
function maybe(a: f32): f32 | undefined { return a > 2. ? undefined : a; }
class S { v: f32 = 1.; }
function total(s: S, y: f32): f32 { return s.v * 10. + y; }
function withUnion(a: f32 | bool, y: f32): f32 { return (typeof a === "number" ? a : 5.) + y; }
function unionMinus(a: f32 | bool, y: f32): f32 { return (typeof a === "number" ? a : 4.) - y; }
export function f(x: f32): f32 {
  let k: f32 = 1.; const inc = (y: f32): f32 => { k += y; return k; };
  const read = (y: f32): f32 => y * 2. + k; const b = x > 1.; const p = b ? add : minus;
  ${body}
}
@fragment export function fs(q: location<0, vec2>): vec4 { return vec4(f(q.x)); }
`;

const ONE = 'const g = x > 0. ? read : read;';
const TWO = 'const g = x > 0. ? read : plus;';

describe('an argument that writes a variable which the held function captured (Rule 7.9)', () => {
  it.each([
    ['is a call', 'return g(inc(1.));'],
    ['is a held call that takes it', 'return g(p(2., inc(1.)));'],
    ['is in an arm of a ?:', 'return g(b ? p(2., 4.) : inc(1.));'],
    ['stands beside an optional value', 'return g((maybe(3.) ?? 1.) + inc(1.));'],
    [
      'is in a loop',
      'let r = 0.; for (let i = 0; i < 2; i++) { r += g(p(1., inc(1.))); } return r;',
    ],
  ])('is refused where the value holds one function and the argument %s', (_name, body) => {
    const { compiler, editor } = bothHalves(program(`${ONE} ${body}`));
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toStartWith(
      'typeshade TS8099: A function value holds a variable or an object in a cell, and a call ' +
        'passes it to "f_read" while code that "f_read" runs reads or writes the cell: one object ' +
        'reached two ways in one call is not supported yet',
    );
    expect(editor).toEqual(compiler);
  });

  it.each([
    ['the argument is a call', 'return g(inc(1.)) + k;'],
    ['the argument is a held call', 'return g(p(2., inc(1.))) + k;'],
    [
      'the argument is a ?: with an optional value',
      'return g(b ? (maybe(3.) ?? 1.) : inc(1.)) + k;',
    ],
    ['the argument is another call of it', 'return g(g(inc(1.))) + k;'],
    [
      'the call is a statement and the argument is a held call on a union',
      `let n: f32 = 0.; const u: f32 | bool = b ? x : true; const other = b ? withUnion : unionMinus;
  const take = (y: f32): void => { n = y * 2. + k; }; const none = (y: f32): void => { n = y; };
  const v = x > 0. ? take : none; v(other(u, inc(1.))); return n;`,
    ],
    [
      'the call takes the object that an optional argument writes',
      `const s = new S(); const grow = (y: f32): f32 => { s.v += y; return s.v; };
  const h = x > 0. ? grow : plus; const r = h(1.);
  return total(s, maybe(grow(1.)) ?? 2.) * 100. + r;`,
    ],
  ])('gives the value of TypeScript where the value holds two functions and %s', (_name, body) => {
    const source = program(`${TWO} ${body}`);
    for (const x of [-1, 0.5, 3])
      takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
  });
});
