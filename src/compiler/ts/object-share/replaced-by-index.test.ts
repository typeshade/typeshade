// Verifies: Rule 7.9, Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
interface S { v: f32; }
interface W { a: array<f32, 2>; s: S; }
class C { v: f32; constructor(x: f32) { this.v = x; } add(x: f32): f32 { this.v += x; return this.v; } }
class T { static l: array<S, 2> = [{ v: 1. }, { v: 2. }]; static rep(i: i32): i32 { T.l = [{ v: 5. }, { v: 6. }]; return i; } }
class H { l: array<S, 2> = [{ v: 1. }, { v: 2. }]; rep(i: i32): i32 { this.l = [{ v: 5. }, { v: 6. }]; return i; } read(): f32 { const q = this.l[this.rep(1)]; return q.v; } }
let ga: array<f32, 2> = [1., 2.];
let gs: array<S, 2> = [{ v: 1. }, { v: 2. }];
let gc: array<C, 2>;
let gw: array<W, 2> = [{ a: [1., 2.], s: { v: 1. } }, { a: [3., 4.], s: { v: 2. } }];
function rep(i: i32): i32 { gs = [{ v: 5. }, { v: 6. }]; return i; }
function may(i: i32, x: f32): i32 { if (x > 0.) { gs = [{ v: 5. }, { v: 6. }]; } return i; }
function rc(i: i32): i32 { gc = [new C(5.), new C(6.)]; return i; }
function rw(i: i32): i32 { gw = [{ a: [5., 6.], s: { v: 7. } }, { a: [7., 8.], s: { v: 8. } }]; return i; }
function ra(): f32 { ga = [31., 41.]; return 0.; }
function ma(x: f32): f32 { if (x > 0.) { ga = [31., 41.]; } return 0.; }
function wa(): f32 { ga[1] = 50.; return 0.; }
function ws(): f32 { gs[1].v = 9.; return 0.; }
function takes(s: S): f32 { return s.v; }
function two(s: S, x: f32): f32 { return s.v + x; }
function inc(s: S): f32 { s.v += 1.; return s.v; }
function maybe(s: S | undefined, x: f32): f32 { return (s?.v ?? 0.) + x; }
function sum(a: array<f32, 2>): f32 { return a[0] + a[1]; }
`;
const program = (body: string): string =>
  `${HEAD}export function t(x: f32): f32 { gc = [new C(1.), new C(2.)]; ${body} }\n`;

const agrees = (body: string, want: number, x = 1): void => {
  expect(typescriptValue(program(body), 't', [x])).toBe(want);
  takesAsTypeScript(program(body), 't', [x], want);
};

describe('an argument at an index that replaces its list', () => {
  it.each([
    ['is the object from before', 'return takes(gs[rep(1)]) + gs[1].v * 10.;', 62],
    ['of a list that one path replaces', 'return takes(gs[may(1, x)]);', 2],
    ['is an array inside the element', 'return sum(gw[rw(1)].a);', 7],
    ['beside a later write', 'return two(gs[rep(1)], ws()) + gs[1].v * 10.;', 92],
    ['that the function writes', 'return inc(gs[rep(1)]) + gs[1].v * 10.;', 63],
    ['that a method writes', 'return gc[rc(1)].add(1.) + gc[1].v * 10.;', 63],
    ['of an optional parameter', 'return maybe(gs[rep(1)], ws());', 2],
    ['written twice', 'return inc(gs[rep(1)]) + inc(gs[rep(1)]);', 10],
    [
      'of a local list',
      'let l: array<S, 2> = [{ v: 1. }, { v: 2. }]; const h = (): i32 => { l = [{ v: 5. }, { v: 6. }]; return 1; }; return takes(l[h()]);',
      2,
    ],
  ] as const)('%s', (_, body, want) => {
    agrees(body, want);
  });

  it('is refused where the function writes it and only one path replaces the list', () => {
    bothRefuse(
      program('return inc(gs[may(1, x)]);'),
      'TS8099',
      '"inc(gs[may(1, x)])" passes an object, and an index that finds it may put another one in ' +
        'its place. The function writes into the object from before, which is not supported yet ' +
        'here. To write into the new object, take the index in a const on a line of its own first.',
    );
  });
});

describe('a write into the object of a list that its own index replaces', () => {
  it.each([
    ['an argument', 'return two(gs[1], inc(gs[rep(1)]));', 'two(gs[1], inc(gs[rep(1)]))'],
    [
      'the start value of an array method',
      'return gs.reduce((s, e) => s + e.v, inc(gs[rep(1)]));',
      'gs.reduce((s, e) => s + e.v, inc(gs[rep(1)]))',
    ],
  ] as const)('is refused in %s where an earlier one holds that object', (_, body, call) => {
    bothRefuse(
      program(body),
      'TS8099',
      `"${call}" passes an object, and a later argument may write into it and also put another ` +
        'one in its place. The function then reads the object from before, with what was written ' +
        'into it, which is not supported yet. To read the new object, take the later argument in ' +
        'a const on a line of its own first. To read the object as it was, pass a copy of it.',
    );
  });

  it('is refused beside a write of a later argument, which names the index', () => {
    bothRefuse(
      program('return two(gs[may(1, x)], ws());'),
      'TS8099',
      '"two(gs[may(1, x)], ws())" passes an object, and an index that finds it may put another ' +
        'one in its place, and a later argument may write into it. The function then reads the ' +
        'object from before, with what was written into it, which is not supported yet. To read ' +
        'the new object, take the index in a const on a line of its own first.',
    );
  });
});

describe('a name of an element at an index that replaces its list', () => {
  it.each([
    ['const', 'const q = gs[rep(1)]; return q.v + gs[1].v * 10.;', 62],
    ['let', 'let q = gs[rep(1)]; return q.v;', 2],
    ['a part of the element', 'const q = gw[rw(1)].a; return q[0];', 3],
    ['a list that one path replaces', 'const q = gs[may(1, x)]; return q.v;', 2],
    ['a list in a static field', 'const q = T.l[T.rep(1)]; return q.v;', 2],
    ['a list in a field', 'return new H().read();', 2],
    [
      'a list whose name holds a copy',
      'const g = gs; const q = g[rep(1)]; ws(); return q.v + g[0].v;',
      3,
    ],
    ['a list with a second name', 'const g = gs; const q = g[rep(1)]; return q.v;', 2],
    ['that nothing reads, beside a write', 'const q = gs[rep(1)]; return inc(gs[0]);', 6],
    ['beside a later replacement', 'const q = gs[rep(1)]; rep(0); return q.v;', 2],
    [
      'in a loop',
      'let r = 0.; for (let i = 0; i < 2; i++) { const q = gs[rep(i)]; r += q.v; } return r;',
      7,
    ],
  ] as const)('%s', (_, body, want) => {
    agrees(body, want);
  });

  it.each(['return q.add(1.);', 'gc[1].v = 3.; return q.v;'])(
    'is refused where the function writes an object after that: %s',
    (after) => {
      bothRefuse(
        program(`const q = gc[rc(1)]; ${after}`),
        'TS8099',
        '"q" would name "gc[rc(1)]", and an index in it may put another object there. TypeScript ' +
          'names the object from before the index, which is not supported yet where the function ' +
          'writes an object after that or where the list is in storage (change 0142, stage 2). To ' +
          'name the new object, take the index in a const on a line of its own first.',
      );
    },
  );
});

describe('an array method whose list is replaced before the loop', () => {
  it.each([
    ['by the start value', 'return ga.reduce((s, x) => s + x, ra());', 3],
    ['with a read of the new list', 'return ga.reduce((s, x) => s + x + ga[0], ra());', 65],
    ['with the list as a parameter', 'return ga.reduce((s, x, i, a) => s + x + a[0], ra());', 5],
    ['on no path that runs', 'return ga.reduce((s, x) => s + x, ma(-x));', 3],
    ['by an index, map', 'return gw[rw(1)].a.map((x) => x)[0];', 3],
    ['by an index, some', 'return gw[rw(1)].a.some((x) => x > 6.) ? 1. : 2.;', 2],
    ['by an index, indexOf', 'return f32(gw[rw(1)].a.indexOf(4.));', 1],
    ['by an index, fill', 'gw[rw(1)].a.fill(3.); return gw[1].a[0];', 7],
    [
      'by an index, forEach',
      'let r = 0.; gw[rw(1)].a.forEach((x) => { r += x + gw[1].a[0]; }); return r;',
      21,
    ],
    [
      'where the list is a local that the function reads',
      'let l: array<f32, 2> = [1., 2.]; const h = (): f32 => { l = [5., 6.]; return 0.; }; return l.reduce((s, x) => s + x + l[0], h());',
      13,
    ],
  ] as const)('%s', (_, body, want) => {
    agrees(body, want);
  });

  it('reads what the start value writes into the list', () => {
    agrees('return ga.reduce((s, x) => s + x, wa());', 51);
  });

  it('is refused where the function writes the list by its name', () => {
    bothRefuse(
      program('return ga.reduce((s, x) => { ga[1] = 7.; return s + x; }, ma(x));'),
      'TS8074',
      '"ga.reduce" walks "ga", and the function it is handed writes "ga" by its name: one object ' +
        'under two names, which is not supported yet (change 0142, stage 2). Put another "ga" in ' +
        'place on a line of its own, before the call or after it.',
    );
  });

  it('walks the list of a storage binding from before', () => {
    const { result } = bothTake(`"use typeshade";
interface B { a: array<f32, 2>; }
declare const buf: storage<B, "read_write">;
function rb(i: i32): i32 { buf.a = [5., 6.]; return i; }
@compute([1]) export function main(): void { const r = buf.a.indexOf(f32(rb(2))); buf.a[0] = f32(r); }
`);
    const main = result.wgsl!.slice(result.wgsl!.indexOf('fn main'));
    expect(main.indexOf('= buf.a;')).toBeGreaterThan(0);
    expect(main.indexOf('= buf.a;')).toBeLessThan(main.indexOf('= rb('));
  });
});
