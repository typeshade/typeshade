// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { engineRuns, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
class C { v: f32; constructor(v: f32) { this.v = v; } }
type FC = f32 | C;
class H { r: FC = 2.; c: C = new C(1.); o: C | undefined = new C(4.);
  set(x: f32): void { this.o = new C(9.); }
  gp(x: f32): FC { this.r = new C(9.); return this.r; }
  gc(x: f32): C { this.c = new C(9.); return this.c; }
  go(x: f32): C | undefined { this.o = new C(9.); return this.o; } }
class M { r: FC; constructor(r: FC) { this.r = r; } }
class N extends M { constructor(r: FC) { super(r); } }
class O { o: C | undefined; constructor(o: C | undefined) { this.o = o; } }
class K { c: C; constructor(c: C) { this.c = c; } }
interface L { r: FC; }
function rc(u: FC): f32 { return typeof u === 'number' ? u : u.v + 20.; }
function ro(u: C | undefined): f32 { return u === undefined ? 5. : u.v; }
`;
const program = (body: string): string =>
  `${HEAD}export function f(x: f32): f32 { const h = new H(); ${body} }\n`;

const putsAnother = (what: 'value' | 'object', place: string): string =>
  `"q" names "${place}", and this statement puts another ${what} there while "q" is still used. ` +
  `That is not supported yet (change 0142, stage 2). Read what you need from "q" before this ` +
  `statement.`;

describe('a call that puts another value at a named place and is stored where it stands', () => {
  it.each([
    ['an argument of a constructor', 'const p = new M(h.gp(x));'],
    ['an argument that a constructor hands to super', 'const p = new N(h.gp(x));'],
    ['a field of a literal', 'const p: L = { r: h.gp(x) };'],
    ['an element of a list', 'const p: array<FC, 1> = [h.gp(x)];'],
    ['an assignment to a field', 'const p = new M(1.); p.r = h.gp(x);'],
  ])('is refused for a union with an object: %s', (_, store) => {
    bothRefuse(
      program(`let q = h.r; ${store} return rc(q);`),
      'TS8099',
      putsAnother('value', 'h.r'),
    );
  });

  it('is refused for an object', () => {
    bothRefuse(
      program('const q = h.c; const p = new K(h.gc(x)); return q.v + 100. * p.c.v;'),
      'TS8099',
      putsAnother('object', 'h.c'),
    );
  });

  it('is refused for an optional, where the call stands alone', () => {
    bothRefuse(
      program('const q = h.o; h.set(x); return ro(q);'),
      'TS8099',
      putsAnother('object', 'h.o'),
    );
  });

  it.each([
    [
      'no name of the place is read after it',
      'const q = h.r; const y = rc(q); const p = new M(h.gp(x)); return y + rc(p.r);',
    ],
    [
      'the name holds a copy of an object that nothing writes',
      'const q = h.o; const p = new O(h.go(x)); return ro(q) + 100. * ro(p.o);',
    ],
    [
      'the name that holds a copy is assigned later',
      'let q = h.c; const p = new K(h.gc(x)); const y = q.v; q = new C(3.); return y + q.v + 100. * p.c.v;',
    ],
  ])('compiles where %s', (_, body) => {
    const source = program(body);
    const { module } = bothTake(source).result;
    const want = typescriptValue(source, 'f', [0.5]);
    for (const { value } of engineRuns(module!, 'f', [0.5])) expect(value).toBeCloseTo(want, 3);
  });
});

describe('a name in a generic function that one call gives an object and another an optional', () => {
  const GENERIC = `function kept<T extends C | undefined>(m: T, n: T): f32 {
    const a: array<T, 1> = [m]; const put = (): T => { a[0] = n; return a[0]; };
    const q: T = a[0]; const p: array<T, 1> = [put()]; return ro(q) + 100. * ro(p[0]); }\n`;
  const optional =
    'const m: C | undefined = x > 0. ? new C(1.) : undefined; const y = kept<C | undefined>(m, new C(2.));';
  const object = 'const z = kept<C>(new C(3.), new C(4.));';
  const source = (body: string): string =>
    `${HEAD}${GENERIC}export function f(x: f32): f32 { ${body} }\n`;

  it('holds a copy of the optional', () => {
    const { module } = bothTake(source(`${optional} return y;`)).result;
    for (const { value } of engineRuns(module!, 'f', [0.5])) expect(value).toBe(201);
  });

  it.each([
    ['the optional first', `${optional} ${object}`],
    ['the object first', `${object} ${optional}`],
  ])('is refused for the object: %s', (_, calls) => {
    bothRefuse(source(`${calls} return y + z;`), 'TS8099', putsAnother('object', 'a[0]'));
  });
});
