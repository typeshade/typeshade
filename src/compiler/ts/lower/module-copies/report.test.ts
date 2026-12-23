// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const MODULE = `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
let gb: array<f32, 2> = [3., 4.];
type S = { x: f32; a: array<f32, 2> };
let gs: S = { x: 1., a: [1., 2.] };
class F { v: f32 = 0.; get p(): array<f32, 2> { return ga; } m(): array<f32, 2> { return ga; } }
class K { static q: array<f32, 2> = [1., 2.]; static g(): array<f32, 2> { return K.q; } static w(): void { K.q[0] = 7.; } }
function w(): void { ga.fill(7.); }
function deep(): void { w(); }
function wb(): void { gb[0] = 9.; }
function wx(): void { gs.x = 7.; }
function wa(): void { gs.a[0] = 7.; }
function wv(): f32 { w(); return 0.; }
function first(s: S): f32 { return s.a[0]; }
function gt(): array<f32, 2> { return ga; }
function hop(): array<f32, 2> { const q = ga; return q; }
function part(): array<f32, 2> { return gs.a; }
function whole(): S { return gs; }
function sliced(): array<f32, 2> { return ga.slice(); }
function cloned(): array<f32, 2> { return structuredClone(ga); }
function built(): array<f32, 2> { const q: array<f32, 2> = [ga[0], 3.]; return q; }
function either(b: bool): array<f32, 2> { return b ? ga : gb; }
function maybe(b: bool): array<f32, 2> { if (b) { return ga; } return [8., 9.]; }
function same(a: array<f32, 2>): array<f32, 2> { return a; }
`;
const program = (body: string, more = ''): string =>
  `${MODULE}${more}\nexport function t(x: f32): f32 { ${body} }\n`;

const named = (
  name: string,
  call: string,
  object: string,
  writer: string,
  variable: string,
  sole = true,
): string =>
  `"${name}" would name the object that "${call}" gives back, which ${sole ? 'is' : 'may be'} ` +
  `"${object}", and "${writer}" writes "${variable}" before "${name}" is read: one object under ` +
  `two names, which is not supported yet (change 0142, stage 2). ` +
  `${sole ? `Name the variable itself, "const ${name} = ${object}", or read` : 'Read'} what you ` +
  `need from "${name}" before that.`;

const NEW = `function anew(): void { ga = [5., 6.]; }
function renew(): void { ga = [0., 0.]; ga[0] = 6.; }`;

describe('a name for a module array that a call gives back', () => {
  const stale: readonly [string, string, string][] = [
    [
      'a getter',
      'const f = new F(); const p = f.p; w(); return p[0];',
      named('p', 'f.p', 'ga', 'w', 'ga'),
    ],
    [
      'a method',
      'const f = new F(); const p = f.m(); w(); return p[0];',
      named('p', 'f.m()', 'ga', 'w', 'ga'),
    ],
    [
      'a static function',
      'const p = K.g(); K.w(); return p[0];',
      named('p', 'K.g()', 'K.q', 'K.w', 'K.q'),
    ],
    ['a function', 'const p = gt(); w(); return p[0];', named('p', 'gt()', 'ga', 'w', 'ga')],
    [
      'a function that names it first',
      'const p = hop(); w(); return p[0];',
      named('p', 'hop()', 'ga', 'w', 'ga'),
    ],
    [
      'an arrow function',
      'const h = () => ga; const p = h(); w(); return p[0];',
      named('p', 'h()', 'ga', 'w', 'ga'),
    ],
    [
      'a function of its argument',
      'const p = same(ga); w(); return p[0];',
      named('p', 'same(ga)', 'ga', 'w', 'ga'),
    ],
    [
      'a write two calls down',
      'const p = gt(); deep(); return p[0];',
      named('p', 'gt()', 'ga', 'deep', 'ga'),
    ],
    [
      'a write in a branch',
      'const p = gt(); if (x > 1.) { w(); } return p[0];',
      named('p', 'gt()', 'ga', 'w', 'ga'),
    ],
    [
      'a write on the trip before',
      'const p = gt(); let s = 0.; for (let i = 0; i < 3; i++) { s += p[0]; w(); } return s;',
      named('p', 'gt()', 'ga', 'w', 'ga'),
    ],
    [
      'a field of a module object',
      'const p = part(); wa(); return p[0];',
      named('p', 'part()', 'gs.a', 'wa', 'gs'),
    ],
    [
      'a module object',
      'const p = whole(); wx(); return p.x;',
      named('p', 'whole()', 'gs', 'wx', 'gs'),
    ],
    [
      'one of two arrays',
      'const p = either(x > 1.); w(); return p[0];',
      named('p', 'either(x > 1.)', 'ga', 'w', 'ga', false),
    ],
    [
      'the array or a new one',
      'const p = maybe(x > 1.); w(); return p[0];',
      named('p', 'maybe(x > 1.)', 'ga', 'w', 'ga', false),
    ],
  ];
  for (const [name, body, message] of stale)
    it(`is refused where it would hold the old value: ${name}`, () => {
      bothRefuse(program(body), 'TS8099', message);
    });

  it('is refused for a part that a pattern takes', () => {
    const part = named('q', 'whole()', 'gs.a', 'wa', 'gs').replace(
      'name the object',
      'name a part of the object',
    );
    bothRefuse(program('const { x: k, a: q } = whole(); wa(); return k + q[0];'), 'TS8099', part);
  });

  it('is refused for an optional that holds the array', () => {
    const more = `function perhaps(b: bool): array<f32, 2> | undefined { return b ? ga : undefined; }`;
    bothRefuse(
      program('const p = perhaps(x > 1.); w(); return p !== undefined ? p[0] : 0.;', more),
      'TS8099',
      named('p', 'perhaps(x > 1.)', 'ga', 'w', 'ga', false),
    );
  });

  it('is refused where a test against undefined holds the write or the read', () => {
    const more = `function wo(): f32 | undefined { w(); return 1.; }
function big(q: array<f32, 2>): f32 | undefined { return q[0] > 5. ? 1. : undefined; }`;
    bothRefuse(
      program('const p = gt(); if (wo() !== undefined) { return p[0]; } return 0.;', more),
      'TS8099',
      named('p', 'gt()', 'ga', 'wo', 'ga'),
    );
    bothRefuse(
      program('const p = gt(); w(); return big(p) !== undefined ? 1. : 0.;', more),
      'TS8099',
      named('p', 'gt()', 'ga', 'w', 'ga'),
    );
  });

  it('is refused where a later argument of the same call writes the array', () => {
    const more = 'function two(a: array<f32, 2>, b: f32): f32 { return a[0] * 100. + b; }';
    bothRefuse(
      program('const p = gt(); return two(p, wv());', more),
      'TS8099',
      named('p', 'gt()', 'ga', 'wv', 'ga'),
    );
  });

  it('is refused with no name for the variable where the source cannot write one', () => {
    const only = (message: string): string =>
      message.replace(/Name the variable itself, ".*", or read/, 'Read');
    bothRefuse(
      program('const ga = 5.; const p = gt(); w(); return p[0] + ga;'),
      'TS8099',
      only(named('p', 'gt()', 'ga', 'w', 'ga')),
    );
    bothRefuse(
      `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function gt(): array<f32, 2> { return ga; }
function w(): void { ga[0] = 9.; }
namespace N {
  const ga: array<f32, 2> = [30., 40.];
  export function q(): f32 { const p = gt(); w(); return p[0] + ga[1]; }
}
export function t(x: f32): f32 { return N.q(); }`,
      'TS8099',
      only(named('p', 'gt()', 'ga', 'w', 'ga')),
    );
    const grid = `type R = { v: f32 };
let grid: array<R, 2> = [{ v: 1. }, { v: 2. }];
function row(i: i32): R { return grid[i]; }
function wg(): void { grid[1].v = 7.; }`;
    bothRefuse(
      program('const p = row(1); wg(); return p.v;', grid),
      'TS8099',
      only(named('p', 'row(1)', 'grid[…]', 'wg', 'grid')),
    );
  });

  const taken: readonly [string, string, number][] = [
    ['the form that the sentence names', 'const p = ga; w(); return p[0];', 7],
    ['a read before the write', 'const p = gt(); const q = p[0]; w(); return q;', 1],
    ['a write before the name', 'w(); const p = gt(); return p[0];', 7],
    ['a write of another variable', 'const p = gt(); wb(); return p[0];', 1],
    ['a write of another field', 'const p = part(); wx(); return p[0];', 1],
    ['a number that a pattern takes', 'const { x: k } = whole(); wx(); return k;', 1],
    ['a write of a field that is not read', 'const p = whole(); wx(); return p.a[0];', 1],
    ['a write that returns', 'const p = gt(); if (x > 9.) { w(); return 0.; } return p[0];', 1],
    [
      'a name on each trip',
      'let s = 0.; for (let i = 0; i < 3; i++) { const p = gt(); s += p[0]; w(); } return s;',
      15,
    ],
    [
      'a new array in the variable that the function then writes',
      'const p = gt(); renew(); return p[0];',
      1,
    ],
    [
      'a new array in the variable, and a write after it',
      'const p = gt(); ga = [5., 6.]; w(); return p[0];',
      1,
    ],
    ['a write in the arm that does not read', 'const p = gt(); return x > 5. ? wv() : p[0];', 1],
    ['a function that reads another field', 'const p = whole(); wx(); return first(p);', 1],
    ['a new array in the variable', 'const p = gt(); anew(); return p[0];', 1],
    ['a slice', 'const p = sliced(); w(); return p[0];', 1],
    ['a structured clone', 'const p = cloned(); w(); return p[0];', 1],
    ['an array that the function builds', 'const p = built(); w(); return p[0];', 1],
  ];
  for (const [name, body, value] of taken)
    it(`is taken with the value of JavaScript: ${name}`, () => {
      expect(bothTake(program(body, NEW)).result.eval('t', [2])).toBe(value);
    });
});

describe('the walk of a module array that a call gives back', () => {
  it('is refused where the function it is handed writes the array, and taken on the array', () => {
    const walk = (list: string): string =>
      program(`let s = 0.; ${list}.forEach((v) => { s += v; ga[1] = 50.; }); return s;`);
    bothRefuse(
      walk('gt()'),
      'TS8074',
      `"gt().forEach" walks "ga", and the function it is handed writes "ga" by its name: one ` +
        `object under two names, which is not supported yet (change 0142, stage 2). Call the ` +
        `method on "ga" by its name.`,
    );
    expect(bothTake(walk('ga')).result.eval('t', [2])).toBe(51);
  });
});

describe('a module array handed to a function that writes it by its name', () => {
  const refusal = (object: string, callee: string, written: string): string =>
    `This call hands "${object}" to "${callee}", which reads its parameter "a" after ${written} ` +
    `by its name: one object under two names inside "${callee}", which is not supported yet ` +
    `(change 0142, stage 2). Read "${object}" by its name inside "${callee}" after the write, or ` +
    `read the parameter before it.`;

  it('is refused where the parameter is read after a call writes the array', () => {
    const more = 'function rd(a: array<f32, 2>): f32 { w(); return a[0]; }';
    for (const argument of ['ga', 'gt()']) {
      const message = refusal('ga', 'rd', '"w" writes "ga"');
      bothRefuse(program(`return rd(${argument});`, more), 'TS8074', message);
    }
  });

  it('is refused where the parameter is read after the function writes the array', () => {
    const more = 'function rd(a: array<f32, 2>): f32 { ga[0] = 7.; return a[0]; }';
    bothRefuse(program('return rd(ga);', more), 'TS8074', refusal('ga', 'rd', '"ga" is written'));
  });

  it('is refused through a function between the two', () => {
    const more = `function rd(a: array<f32, 2>): f32 { w(); return a[0]; }
function by(a: array<f32, 2>): f32 { return rd(a); }`;
    const message = refusal('ga', 'by', '"w" writes "ga"');
    bothRefuse(program('return by(ga);', more), 'TS8074', message);
  });

  it('is taken in the two forms that the sentence names, and for another array', () => {
    const more = `function before(a: array<f32, 2>): f32 { const h = a[0]; w(); return h; }
function byName(a: array<f32, 2>): f32 { const h = a[1]; w(); return ga[0] + h; }
function rd(a: array<f32, 2>): f32 { w(); return a[0]; }`;
    const source = program('return before(ga) * 100. + rd(gb) * 10.;', more);
    expect(bothTake(source).result.eval('t', [2])).toBe(130);
    expect(bothTake(program('return byName(ga);', more)).result.eval('t', [2])).toBe(9);
  });
});
