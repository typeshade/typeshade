// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { compileModule } from '../../core/oracle.js';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../testing/typescript-value.js';

const DECLARATIONS = `"use typeshade";
class Inner { a: array<f32, 2>; }
class S {
  a: array<f32, 2>; v: vec2; m: mat2x2; inner: Inner;
  renew(): f32 { this.a = [31., 41.]; return 7.; }
  touch(): f32 { this.a[0] = 31.; return 7.; }
}
enum E { A, B }
declare const out: storage<array<f32>, "read_write">;
let ga: array<f32, 2> = [1., 2.];
let gz: array<f32, 2> = [1., 2.];
let _list: array<f32, 2> = [5., 6.];
let gm: mat2x2 = mat2x2(1., 0., 0., 1.);
class Counted { k: f32 | undefined; }
class Holder { i: Counted; }
class Placed { v: vec2; }
class Getter { k: f32 = 0.; get g(): f32 { ga = [31., 41.]; return 7.; } }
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
function shadowing(ga: array<f32, 2>): f32 { ga[0] = 9.; return newArray(); }
function ownArray(ga: array<f32, 2>): void { ga[1] = newArray(); out[0] = ga[0]; out[1] = ga[1]; }
function maybe(): f32 | undefined { ga = [31., 41.]; return 7.; }
function maybeInner(): Inner | undefined { ga = [31., 41.]; return { a: [7., 8.] }; }
function maybeVector(): f32 | undefined { gv = vec2(31., 41.); return 7.; }
function madeList(): array<f32, 2> { ga = [31., 41.]; return [5., 7.]; }
function writesInner(p: Inner): f32 { p.a[0] += 1.; return p.a[0]; }
function readsInner(p: Inner): f32 { return p.a[0]; }
function none(): f32 | undefined { return undefined; }
function isNew(): bool { ga = [31., 41.]; return true; }
function one(x: f32): f32 { return x; }
function newColumn(): vec2 { gm = mat2x2(1., 1., 1., 1.); return vec2(7., 8.); }
function touchArray(): f32 { ga[0] = 31.; ga.fill(5.); return 7.; }
function touchVector(): f32 { gv.x = 31.; return 7.; }
function touchField(q: S): f32 { q.a[0] = 31.; q.v.x = 31.; return 7.; }
`;
const LOCAL =
  'let s: S = { a: [1., 2.], v: vec2(1., 2.), m: mat2x2(1., 0., 0., 1.), inner: { a: [1., 2.] } };';

const LIST = 'let ls: array<Inner, 2> = [{ a: [1., 2.] }, { a: [3., 4.] }];';
const PLACED = 'let ps: array<Placed, 2> = [{ v: vec2(1., 2.) }, { v: vec2(3., 4.) }];';
const HELD = 'let ho: Holder = { i: { k: undefined } };';
const TO_OUT = 'out[0] = ls[0].a[0]; out[1] = ls[0].a[1];';

const program = (body: string): string =>
  `${DECLARATIONS}@compute([1, 1, 1]) export function k(): void {\n  ${body}\n}\n`;

const start = (place: string): string =>
  `"${place}" is written here, and a call in this statement may replace`;

const ofObject = (place: string): string =>
  `${start(place)} the object that holds it. TypeScript writes into the object from before the ` +
  'call, which is not supported yet.';

const ofValue = (place: string, name: 'vector' | 'matrix' = 'vector'): string =>
  `${start(place)} the ${name} that holds it. TypeScript writes into the ${name} from before the ` +
  'call, and WGSL into the new one.';

const REFUSED: readonly (readonly [string, string, string])[] = [
  ['a module array', 'ga[1] = newArray();', ofObject('ga[1]')],
  ['a compound assignment', 'ga[1] += newArray();', ofObject('ga[1]')],
  ['a run-time index', 'let i = 1; ga[i] = newArray();', ofObject('ga[i]')],
  ['a call in the index', 'ga[newIndex()] = 7.;', ofObject('ga[newIndex()]')],
  ['an increment at such an index', 'ga[newIndex()]++;', ofObject('ga[newIndex()]')],
  ['a call that calls the writer', 'ga[1] = through();', ofObject('ga[1]')],
  ['a module vector', 'gv.y = newVector();', ofValue('gv.y')],
  ['a vector that a compound assignment replaces', 'gv.y *= addedVector();', ofValue('gv.y')],
  ['a list in a field', `${LOCAL} s.a[1] = newField(s);`, ofObject('s.a[1]')],
  ['a vector in a field', `${LOCAL} s.v.y = newField(s);`, ofValue('s.v.y')],
  ['a column of a matrix in a field', `${LOCAL} s.m[0][1] = newMatrix(s);`, ofValue('s.m[0][1]')],
  [
    'a nested field whose holder goes',
    `${LOCAL} s.inner.a[1] = newInner(s);`,
    ofObject('s.inner.a[1]'),
  ],
  [
    'a call that chooses the function that is called',
    'ga[1] = (isNew() ? writesInner : readsInner)({ a: [1., 2.] });',
    ofObject('ga[1]'),
  ],
  [
    'such a call in the index',
    'ga[i32((isNew() ? writesInner : readsInner)({ a: [1., 2.] })) - 1] = 5.;',
    ofObject('ga[i32((isNew() ? writesInner : readsInner)({ a: [1., 2.] })) - 1]'),
  ],
  ['a parameter passed on', `${LOCAL} s.a[1] = passOn(s);`, ofObject('s.a[1]')],
  ['a method', `${LOCAL} s.a[1] = s.renew();`, ofObject('s.a[1]')],
  [
    'a captured local',
    'let a: array<f32, 2> = [1., 2.]; const h = (): f32 => { a = [3., 4.]; return 7.; }; a[1] = h();',
    ofObject('a[1]'),
  ],
  [
    'a captured vector',
    'let v = vec2(1., 2.); const h = (): f32 => { v = vec2(3., 4.); return 7.; }; v.y = h();',
    ofValue('v.y'),
  ],
  ['two components at once', 'gv.xy = newPair();', ofValue('gv.xy')],
  [
    'an index with an index of its own',
    'let b = [1, 0]; ga[b[b[1]]] = newArray();',
    ofObject('ga[b[b[1]]]'),
  ],
  ['a place with a comment and spaces', 'ga /* c */ [ 1 ] = newArray();', ofObject('ga[1]')],
  [
    'an index that spells its numbers in several ways',
    'ga[i32(1. + 1.50 - 0x2 + .5)] = newArray();',
    ofObject('ga[i32(1. + 1.50 - 0x2 + .5)]'),
  ],
  ['a place in parentheses', '(ga[1]) = newArray();', ofObject('ga[1]')],
  [
    'the header of a loop',
    'for (ga[1] = newArray(); ga[0] < 1.; ga[0] += 1.) {}',
    ofObject('ga[1]'),
  ],
  [
    'a module array beside a parameter of its name',
    `${LOCAL} ga[1] = shadowing(s.a);`,
    ofObject('ga[1]'),
  ],
  [
    'an element at a run-time index',
    `${LIST} let i = 0; let j = 1; const h = (): f32 => { ls[j] = { a: [8., 9.] }; return 7.; }; ls[i].a[1] = h();`,
    ofObject('ls[i].a[1]'),
  ],
  ['an optional result with a default', 'ga[1] = maybe() ?? 3.;', ofObject('ga[1]')],
  ['a field of an optional result', 'ga[1] = maybeInner()?.a[0] ?? 3.;', ofObject('ga[1]')],
  [
    'an optional result in the index',
    'ga[i32(maybe() ?? 1.) - 6] = 9.;',
    ofObject('ga[i32(maybe() ?? 1.) - 6]'),
  ],
  ['an optional result and a vector', 'gv.y = maybeVector() ?? 3.;', ofValue('gv.y')],
  ['a decrement', 'ga[newIndex()]--;', ofObject('ga[newIndex()]')],
  ['a column of a matrix', 'gm[1] = newColumn();', ofValue('gm[1]', 'matrix')],
  ['a getter', 'let c = new Getter(); ga[1] = c.g;', ofObject('ga[1]')],
  [
    'the step of a loop',
    'for (let i = 0; i < 1; ga[1] = newArray()) { i += 1; }',
    ofObject('ga[1]'),
  ],
  [
    'one of two writes in the header of a loop',
    'let c = new Getter(); for (ga[1] = c.g; ga[0] < 0.; gv.x = abs(1.)) {}',
    ofObject('ga[1]').replace('"ga[1]"', 'A place'),
  ],
  [
    'an optional result in the only clause that a loop begins with',
    'for (ga[1] = maybe() ?? 3.; ga[0] < 1.; ga[0] += 1.) {}',
    ofObject('ga[1]'),
  ],
  [
    'an optional index in the only clause that a loop begins with',
    'for (ga[i32(maybe() ?? 1.) - 6] = 9.; ga[0] < 1.; ga[0] += 1.) {}',
    ofObject('ga[i32(maybe() ?? 1.) - 6]'),
  ],
  [
    'an optional result in one arm of a choice',
    'ga[1] = ga[0] > 0. ? (maybe() ?? 3.) : 1.;',
    ofObject('ga[1]'),
  ],
  [
    'an optional result in an arm of a compound assignment',
    'ga[1] += ga[0] > 0. ? (maybe() ?? 3.) : 1.;',
    ofObject('ga[1]'),
  ],
  [
    'an optional result behind a logical operator',
    'ga[1] = f32(ga[0] > 0. && (maybe() ?? 3.) > 0.);',
    ofObject('ga[1]'),
  ],
  ['a default that has a default', 'ga[1] = none() ?? (maybe() ?? 3.);', ofObject('ga[1]')],
  [
    'a call in the condition of a choice that needs an if',
    'ga[1] = isNew() ? (none() ?? 3.) : 1.;',
    ofObject('ga[1]'),
  ],
  [
    'an optional result in an arm of a choice in the index',
    'ga[ga[0] > 0. ? (i32(maybe() ?? 3.) - 6) : 0] = 9.;',
    ofObject('ga[ga[0] > 0. ? (i32(maybe() ?? 3.) - 6) : 0]'),
  ],
  [
    'two components and an optional result in one arm',
    'gv.xy = gv.x > 0. ? vec2(maybeVector() ?? 3., 1.) : vec2(1., 1.);',
    ofValue('gv.xy'),
  ],
  [
    'an optional result in the index of an array pattern',
    '[ga[i32(maybe() ?? 1.) - 6], ga[0]] = [7., 5.];',
    ofObject('ga[i32(maybe() ?? 1.) - 6]'),
  ],
  [
    'an optional result in the index of a later place of an array pattern',
    '[ga[0], gz[i32(maybe() ?? 1.) - 7]] = [5., 7.];',
    ofObject('ga[0]'),
  ],
  [
    'an argument that the called function drops',
    'const g: (x: f32, y?: f32) => f32 = one; ga[1] = g(1., newArray());',
    ofObject('ga[1]'),
  ],
  [
    'an optional argument that the called function drops',
    'const g: (x: f32, y?: f32) => f32 = one; ga[1] += g(1., maybe() ?? 3.);',
    ofObject('ga[1]'),
  ],
  [
    'a dropped argument in the index',
    'const g: (x: f32, y?: f32) => f32 = one; ga[i32(g(1., newArray()))] = 7.;',
    ofObject('ga[i32(g(1., newArray()))]'),
  ],
  [
    'an index with comments and a line break',
    'let i = 1; ga[i /* c */ + // note\n 0] = newArray();',
    ofObject('ga[i + 0]'),
  ],
  [
    'an optional index beside a module variable with the name of a temporary',
    'for (_list = [7., 8.]; ga[0] < 5.; ga[0] += 40.) { ga[1] = _list[i32(maybe() ?? 1.) - 7]; }',
    ofObject('ga[1]'),
  ],
  [
    'a compound assignment of two components from a call that replaces the vector',
    `${PLACED} const g = (): i32 => 0; const h = (): vec2 => { ps[0].v = vec2(31., 41.); return vec2(7., 8.); }; ps[g()].v.xy += h();`,
    ofValue('ps[g()].v.xy'),
  ],
  [
    'a field that is assigned when it is absent',
    `${HELD} const h = (): f32 => { ho.i = { k: 5. }; return 7.; }; ho.i.k ??= h();`,
    ofObject('ho.i.k'),
  ],
  [
    'an optional result for a field that is assigned when it is absent',
    `${HELD} const h = (): f32 | undefined => { ho.i = { k: 5. }; return 7.; }; ho.i.k ??= h() ?? 1.;`,
    ofObject('ho.i.k'),
  ],
  [
    'two components when the outer index replaces the list',
    `${PLACED} const h = (): i32 => { ps = [{ v: vec2(5., 6.) }, { v: vec2(5., 6.) }]; return 0; }; ps[h()].v.xy = vec2(7., 8.);`,
    ofValue('ps[h()].v.xy'),
  ],
];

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
  [
    'a parameter with the name of a module array that a call replaces',
    `${LOCAL} ownArray(s.a);`,
    [1, 7],
  ],
  [
    'a call that writes a parameter of that name in place',
    `${LOCAL} s.a[1] = shadowing(s.a); out[0] = s.a[0]; out[1] = s.a[1];`,
    [9, 7],
  ],
  [
    'a call in an outer index that replaces the inner list',
    `${LIST} const h = (): i32 => { ls[0].a = [31., 41.]; return 0; }; ls[h()].a[1] = 7.; ${TO_OUT}`,
    [31, 7],
  ],
  [
    'a call in an outer index that replaces the element',
    `${LIST} const h = (): i32 => { ls[0] = { a: [31., 41.] }; return 0; }; ls[h()].a[1] = 7.; ${TO_OUT}`,
    [31, 7],
  ],
  [
    'elements at two constants',
    `${LIST} const h = (): f32 => { ls[E.B] = { a: [8., 9.] }; return 7.; }; ls[E.A].a[1] = h(); ${TO_OUT}`,
    [1, 7],
  ],
  [
    'an optional result in a statement of its own',
    'const t = maybe(); ga[1] = t ?? 3.; out[0] = ga[0]; out[1] = ga[1];',
    [31, 7],
  ],
  [
    'an optional outer index that replaces the element',
    `${LIST} const h = (): i32 | undefined => { ls[0] = { a: [31., 41.] }; return 0; }; ls[h() ?? 0].a[1] = 7.; ${TO_OUT}`,
    [31, 7],
  ],
  [
    'two components when the outer index replaces the element',
    `${PLACED} const h = (): i32 => { ps[0] = { v: vec2(31., 41.) }; return 0; }; ps[h()].v.xy = vec2(7., 8.); out[0] = ps[0].v.x; out[1] = ps[0].v.y;`,
    [7, 8],
  ],
  [
    'a compound assignment of two components when the outer index replaces the element',
    `${PLACED} const h = (): i32 => { ps[0] = { v: vec2(31., 41.) }; return 0; }; ps[h()].v.xy += vec2(1., 1.); out[0] = ps[0].v.x; out[1] = ps[0].v.y;`,
    [32, 42],
  ],
  [
    'a call in the index of a later place of an array pattern',
    '[ga[0], gz[newIndex()]] = [5., 7.]; out[0] = ga[0]; out[1] = gz[1];',
    [31, 7],
  ],
  [
    'a dropped argument on the right of an array pattern',
    'const g: (x: f32, y?: f32) => f32 = one; [ga[0], ga[1]] = [g(1., newArray()), 5.]; out[0] = ga[0]; out[1] = ga[1];',
    [1, 5],
  ],
  [
    'a dropped argument that replaces another array',
    'const g: (x: f32, y?: f32) => f32 = one; gz[1] = g(1., newArray()); out[0] = gz[0]; out[1] = gz[1];',
    [1, 1],
  ],
  [
    'an optional index of an earlier place of an array pattern',
    '[gz[i32(maybe() ?? 1.) - 7], ga[0]] = [7., 5.]; out[0] = ga[0]; out[1] = ga[1];',
    [5, 41],
  ],
  [
    'a write under a condition that replaces the object',
    'if (isNew()) ga[1] = none() ?? 7.; out[0] = ga[0]; out[1] = ga[1];',
    [31, 7],
  ],
  [
    'an array pattern whose right-hand side has an optional result',
    '[ga[0], ga[1]] = [maybe() ?? 3., 5.]; out[0] = ga[0]; out[1] = ga[1];',
    [7, 5],
  ],
  [
    'a write in a loop over a list that a call made',
    'const xs = madeList(); for (const x of xs) ga[1] = x; out[0] = ga[0]; out[1] = ga[1];',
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
  for (const [name, body, sentence] of REFUSED)
    it(`refuses ${name}`, () => {
      bothRefuse(program(body), 'TS8099', sentence);
    });

  it('places the diagnostic of an assignment to an absent field at that assignment', () => {
    const writes = ['ho.i.k ??= h();', 'hb.i.k ??= h();'];
    const source = program(
      `${HELD} let hb: Holder = { i: { k: undefined } }; ` +
        'const h = (): f32 => { ho.i = { k: 5. }; hb.i = { k: 5. }; return 7.; }; ' +
        writes.join(' '),
    );
    const { result, compiler, editor } = bothHalves(source);
    expect(result.diagnostics.map((d) => d.start)).toEqual(writes.map((w) => source.indexOf(w)));
    const sentences = ['ho.i.k', 'hb.i.k'].map((place) => `typeshade TS8099: ${ofObject(place)}`);
    expect([compiler, editor]).toEqual([sentences, sentences]);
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

describe('a write whose value a held function computes from a call that replaces the object', () => {
  const held = (body: string): string => `"use typeshade";
class Cell { v: f32 = 0.; }
class Owner { q: f32 = 0.; p: Cell = new Cell(); swap(): f32 { this.p = new Cell(); return 1.; } }
let ga: array<f32, 2> = [1., 2.];
let gb: array<f32, 2> = [3., 4.];
let gs: array<Cell, 2> = [{ v: 1. }, { v: 2. }];
function rep(x: f32): f32 { ga = [x, 41.]; return 1.; }
function reps(x: f32): f32 { gs = [{ v: x }, { v: 9. }]; return 1.; }
function plus(x: f32): f32 { return x + 1.; }
function twice(x: f32): f32 { return x * 2.; }
function one(x: f32): f32 { return 1.; }
function sum(a: f32, b: f32): f32 { return a + b; }
function minus(a: f32, b: f32): f32 { return a - b; }
export function f(x: f32): f32 {
  ga = [1., 2.]; gb = [3., 4.]; let xs: array<f32, 2> = [1., 2.];
  const swap = (): f32 => { xs = [5., 6.]; return 1.; };
  const g = x > 0. ? plus : twice; const h = x > 0. ? sum : minus;
  ${body}
}
@fragment export function fs(q: location<0, vec2>): vec4 { return vec4(f(q.x)); }
`;

  it.each([
    ['a local list', 'xs[0] = g(swap()); return xs[0];', ofObject('xs[0]')],
    ['a module list', 'ga[0] = g(rep(5.)); return ga[0];', ofObject('ga[0]')],
    ['a compound assignment', 'ga[0] *= g(rep(5.)); return ga[0];', ofObject('ga[0]')],
    ['an index', 'xs[u32(g(swap())) % 2] = 9.; return xs[0];', ofObject('xs[u32(g(swap())) % 2]')],
    [
      'an increment',
      'ga[u32(g(rep(5.))) % 2]++; return ga[0];',
      ofObject('ga[u32(g(rep(5.))) % 2]'),
    ],
    ['a field of an element', 'gs[0].v = g(reps(5.)); return gs[0].v;', ofObject('gs[0].v')],
    [
      'a field that a method replaces',
      'const c = new Owner(); c.p.v = g(c.swap()); return c.p.v;',
      ofObject('c.p.v'),
    ],
    ['nested held calls', 'ga[0] = g(g(rep(5.))); return ga[0];', ofObject('ga[0]')],
    ['the second of two arguments', 'ga[0] = h(2., rep(5.)); return ga[0];', ofObject('ga[0]')],
    ['an arm of a ?:', 'ga[0] = x > -3. ? g(rep(5.)) : 2.; return ga[0];', ofObject('ga[0]')],
    [
      'a vector',
      'let v = vec2(1., 2.); const w = (): f32 => { v = vec2(5., 6.); return 1.; }; v.x = g(w()); return v.x;',
      ofValue('v.x'),
    ],
    [
      'an argument that no function takes',
      'const e: (x: f32, y?: f32) => f32 = x > 0. ? one : plus; ga[0] = e(2., rep(5.)); return ga[0];',
      ofObject('ga[0]'),
    ],
  ])('refuses %s', (_name, body, message) => {
    bothRefuse(held(body), 'TS8099', message);
  });

  it.each([
    ['a write of another list', 'gb[0] = g(rep(5.)); return gb[0] * 10. + ga[0];'],
    [
      'a value that a line of its own takes',
      'const t = g(rep(5.)); ga[0] = t; return ga[0] * 10. + ga[1];',
    ],
    [
      'a method that replaces another field',
      'const c = new Owner(); c.q = g(c.swap()); return c.q;',
    ],
    [
      'the index of a later place of an array pattern',
      '[ga[0], gb[u32(g(rep(3.))) % 2]] = [4., 5.]; return ga[0] * 10. + ga[1] + gb[0] * 100.;',
    ],
  ])('gives the value of TypeScript for %s', (_name, body) => {
    const source = held(body);
    for (const x of [-1, 1]) takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
  });
});
