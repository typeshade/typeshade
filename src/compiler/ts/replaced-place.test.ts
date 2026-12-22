// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const DECLARATIONS = `"use typeshade";
class Inner { a: array<f32, 2>; }
class S {
  a: array<f32, 2>; v: vec2; m: mat2x2; inner: Inner;
  renew(): f32 { this.a = [31., 41.]; return 7.; }
  touch(): f32 { this.a[0] = 31.; return 7.; }
}
declare const out: storage<array<f32>, "read_write">;
let ga: array<f32, 2> = [1., 2.];
let gv: vec2 = vec2(1., 2.);
function newArray(): f32 { ga = [31., 41.]; return 7.; }
function newIndex(): i32 { ga = [31., 41.]; return 1; }
function newVector(): f32 { gv = vec2(31., 41.); return 7.; }
function newPair(): vec2 { gv = vec2(31., 41.); return vec2(7., 8.); }
function addedVector(): f32 { gv += vec2(1., 1.); return 7.; }
function through(): f32 { return newArray() + 0.; }
function newField(q: S): f32 { q.a = [31., 41.]; q.v = vec2(31., 41.); return 7.; }
function newInner(q: S): f32 { q.inner = { a: [31., 41.] }; return 7.; }
function newMatrix(q: S): f32 { q.m = mat2x2(1., 1., 1., 1.); return 7.; }
function passOn(q: S): f32 { return newField(q); }
function touchArray(): f32 { ga[0] = 31.; ga.fill(5.); return 7.; }
function touchVector(): f32 { gv.x = 31.; return 7.; }
function touchField(q: S): f32 { q.a[0] = 31.; q.v.x = 31.; return 7.; }
`;
const LOCAL =
  'let s: S = { a: [1., 2.], v: vec2(1., 2.), m: mat2x2(1., 0., 0., 1.), inner: { a: [1., 2.] } };';

const program = (body: string): string =>
  `${DECLARATIONS}@compute([1, 1, 1]) export function k(): void {\n  ${body}\n}\n`;

const sentence = (place: string): string =>
  `"${place}" is written here, and a call in this statement replaces the object or the vector that ` +
  'holds it. TypeScript writes into the one from before the call, which is not supported yet.';

const REFUSED: readonly (readonly [string, string, string])[] = [
  ['a module array', 'ga[1] = newArray();', 'ga[1]'],
  ['a compound assignment', 'ga[1] += newArray();', 'ga[1]'],
  ['a run-time index', 'let i = 1; ga[i] = newArray();', 'ga[i]'],
  ['a call in the index', 'ga[newIndex()] = 7.;', 'ga[newIndex()]'],
  ['an increment at such an index', 'ga[newIndex()]++;', 'ga[newIndex()]'],
  ['a call that calls the writer', 'ga[1] = through();', 'ga[1]'],
  ['a module vector', 'gv.y = newVector();', 'gv.y'],
  ['a vector that a compound assignment replaces', 'gv.y *= addedVector();', 'gv.y'],
  ['a list in a field', `${LOCAL} s.a[1] = newField(s);`, 's.a[1]'],
  ['a vector in a field', `${LOCAL} s.v.y = newField(s);`, 's.v.y'],
  ['a column of a matrix in a field', `${LOCAL} s.m[0][1] = newMatrix(s);`, 's.m[0][1]'],
  ['a nested field whose holder goes', `${LOCAL} s.inner.a[1] = newInner(s);`, 's.inner.a[1]'],
  ['a parameter passed on', `${LOCAL} s.a[1] = passOn(s);`, 's.a[1]'],
  ['a method', `${LOCAL} s.a[1] = s.renew();`, 's.a[1]'],
  [
    'a captured local',
    'let a: array<f32, 2> = [1., 2.]; const h = (): f32 => { a = [3., 4.]; return 7.; }; a[1] = h();',
    'a[1]',
  ],
  [
    'a captured vector',
    'let v = vec2(1., 2.); const h = (): f32 => { v = vec2(3., 4.); return 7.; }; v.y = h();',
    'v.y',
  ],
];

const PAIR = ['two components at once', 'gv.xy = newPair();', 'gv.xy'] as const;

const TAKEN: readonly (readonly [string, string, readonly [number, number]])[] = [
  [
    'a call that writes elements in place',
    'ga[1] = touchArray(); out[0] = ga[0]; out[1] = ga[1];',
    [5, 7],
  ],
  [
    'a call that writes a component',
    'gv.y = touchVector(); out[0] = gv.x; out[1] = gv.y;',
    [31, 7],
  ],
  [
    'a call that writes elements of a field',
    `${LOCAL} s.a[1] = touchField(s); out[0] = s.a[0]; out[1] = s.a[1];`,
    [31, 7],
  ],
  [
    'a method that writes in place',
    `${LOCAL} s.a[1] = s.touch(); out[0] = s.a[0]; out[1] = s.a[1];`,
    [31, 7],
  ],
  [
    'a call that replaces another object',
    `${LOCAL} s.a[1] = newArray(); out[0] = s.a[0]; out[1] = s.a[1];`,
    [1, 7],
  ],
  [
    'a call that replaces another field',
    `${LOCAL} s.a[1] = newInner(s); out[0] = s.a[0]; out[1] = s.a[1];`,
    [1, 7],
  ],
  [
    'a call that replaces the element beside it',
    'let ls: array<Inner, 2> = [{ a: [1., 2.] }, { a: [3., 4.] }]; const h = (): f32 => { ls[1] = { a: [8., 9.] }; return 7.; }; ls[0].a[1] = h(); out[0] = ls[0].a[1]; out[1] = ls[1].a[0];',
    [7, 8],
  ],
  [
    'the replaced object as the whole place',
    'ga = [newArray(), 5.]; out[0] = ga[0]; out[1] = ga[1];',
    [7, 5],
  ],
  [
    'a statement of its own',
    'const t = newArray(); ga[1] = t; out[0] = ga[0]; out[1] = ga[1];',
    [31, 7],
  ],
];

function expectOut(source: string, want: readonly [number, number]): void {
  const { module } = bothTake(source).result;
  for (const make of [compileModule, compileModuleJs]) {
    const cpu = make(module);
    const out = [0, 0];
    cpu.setBinding('out', out);
    cpu.dispatch('k', 1);
    expect(out).toEqual([...want]);
  }
}

describe('a write through an object that its own statement replaces (Rule 7.9, OD-5, OD-13, #2693)', () => {
  for (const [name, body, place] of [...REFUSED, PAIR])
    it(`refuses ${name}`, () => {
      bothRefuse(program(body), 'TS8099', sentence(place));
    });

  it('takes an array pattern, whose right-hand side JavaScript evaluates first', () => {
    const body = '[ga[0], ga[1]] = [newArray(), 5.]; out[0] = ga[0]; out[1] = ga[1];';
    expectOut(program(body), [7, 5]);
  });

  for (const [name, body, want] of TAKEN)
    it(`takes ${name}`, () => {
      expectOut(program(body), want);
    });
});
