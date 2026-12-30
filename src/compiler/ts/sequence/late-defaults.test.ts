import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
let n: f32 = 0.;
let ga: array<f32, 2> = [1., 2.];
function g(z: f32): f32 { n = n * 7. + z; return z; }
function mb(c: f32): f32 | undefined { return c > 0. ? c : undefined; }
function reads(a: f32, b: f32 = n, c: f32): f32 { return a + b * 10. + c * 100.; }
function writes(a: f32, b: f32 = g(3.), c: f32): f32 { return a + b * 10. + c * 100.; }
function all(a: f32 = n + 1., b: f32 = g(3.), c: f32 = n * 2.): f32 { return a + b * 10. + c * 100.; }
function sum(a: array<f32, 2> = [1., 1.], c: f32 = 0.): f32 { return a[0] + a[1] + c; }
function two(a: array<f32, 2> = [1., 1.], b: f32 = g(3.), c: f32 = 0.): f32 { return a[0] + a[1] + b * 100. + c; }
`;

const agrees = (body: string, want: number, x = 3): void => {
  const source = `${HEAD}export function t(x: f32): f32 { n = 0.; ga = [1., 2.]; const o = mb(-1.); const p = mb(x); ${body} }\n`;
  expect(typescriptValue(source, 't', [x])).toBe(want);
  takesAsTypeScript(source, 't', [x], want);
};

describe('a default that an absent value takes', () => {
  it.each([
    ['reads what a later argument writes', 'return reads(1., o, g(2.));', 221],
    ['writes after a later argument is read', 'return writes(1., o, n) + n * 1000.;', 3031],
    ['writes after an earlier argument is read', 'return writes(n, o, 4.);', 430],
    ['runs in the order of the parameters', 'return all(o, o, o);', 631],
    ['does not run for a value that is there', 'return writes(1., p, n) + n;', 31],
    [
      'runs in two calls of a statement',
      'return reads(1., o, g(2.)) + reads(1., o, g(4.)) * 2.;',
      1383,
    ],
    [
      'runs on each turn of a loop',
      'let r = 0.; for (let i = 0; i < 3; i++) { if (i === 1) { continue; } r = r * 2. + reads(1., o, g(2.)); } return r;',
      803,
    ],
  ] as const)('%s', (_, body, want) => {
    agrees(body, want);
  });

  const HELD =
    'let l: array<f32, 2> | undefined = x > 1. ? [7., 8.] : undefined; const w = (): f32 => { if (l !== undefined) { l[1] = 80.; } return 1.; };';

  it.each([
    ['sees what a later argument writes into the object', 'return sum(l, w());', 88, 3],
    ['is taken for an absent object', 'return sum(l, w());', 3, 1],
    ['stands beside another default', 'return two(l, o, w());', 388, 3],
    [
      'works on the object from before one that replaces it',
      'const r = (): f32 => { l = [5., 6.]; return 1.; }; return sum(l, r()) + (l?.[1] ?? 0.) * 100.;',
      616,
      3,
    ],
  ] as const)('%s', (_, body, want, x) => {
    agrees(`${HELD} ${body}`, want, x);
  });
});

const FILLED = `"use typeshade";
let n: f32 = 0.;
let ga: array<f32, 3> = [1., 2., 3.];
let c: i32 = 0;
function b(k: f32): f32 { n = n * 10. + k; return k; }
function rep(k: f32): f32 { ga = [7., 8., 9.]; return k; }
function mb(k: f32): f32 | undefined { return k > 0. ? k : undefined; }
function mi(k: i32): i32 | undefined { return k > 0 ? k : undefined; }
function ic(k: i32): i32 { c = c * 10 + k; return k; }
function rr(a: f32 = b(1.), d: f32 = b(2.), e: f32 = b(3.)): f32 { return a + d * 10. + e * 100.; }
function ri(a: i32 = ic(1), d: i32 = c, e: i32 = ic(3)): i32 { return a + d * 10 + e * 1000; }
function rg(l: array<f32, 3>, a: f32 = rep(4.), d: f32 = ga[0]): f32 { return l[0] + a * 10. + d * 100.; }
function wn(a: f32 = b(1.), d: f32 = n): f32 { return a + d * 10.; }
class K {
  s: f32;
  constructor(a: f32 = b(1.), d: f32 = b(2.)) { this.s = a + d * 10.; }
  m(a: f32 = b(3.), d: f32 = n): f32 { return a + d * 10. + this.s * 100.; }
}
interface Q { v?: f32; }
`;

describe('every default of a call runs after every argument, from left to right', () => {
  it.each([
    ['an omitted one after an absent one', 'return rr(b(5.), o) + n * 1000.;', 523325],
    ['two omitted ones after an absent one', 'return rr(o) + n * 1000.;', 123321],
    ['of integers', 'return f32(ri(i)) + f32(c) * 10000.;', 133011],
    ['of integers beside an argument', 'return f32(ri(ic(4), i)) + f32(c) * 10000.;', 433044],
    ['one that reads a replaced object', 'return rg(ga, o) + ga[0] * 10000.;', 70741],
    ['with each argument given', 'return rr(b(5.), o, b(3.)) + n * 1000.;', 532325],
    ['with a value that is there', 'return rr(b(5.), p) + n * 1000.;', 53335],
    ['with one argument', 'return rr(b(5.)) + n * 1000.;', 523325],
    ['one for a written undefined', 'return rr(o, undefined) + n * 1000.;', 123321],
    ['one after an argument that is read', 'return wn(undefined, n) + n * 1000.;', 1001],
    ['one for an absent field', 'const q: Q = {}; return rr(o, q.v) + n * 1000.;', 123321],
    ['one for a call that gives none', 'return wn(o, mb(-1.)) + n * 1000.;', 1011],
    ['in a constructor and a method', 'const k = new K(o); return k.m(o) + n * 10000.;', 1233333],
  ] as const)('%s', (_, body, want) => {
    const source = `${FILLED}export function t(x: f32): f32 { n = 0.; c = 0; ga = [1., 2., 3.]; const o = mb(-1.); const p = mb(x); const i = mi(-1); ${body} }\n`;
    expect(typescriptValue(source, 't', [3])).toBe(want);
    takesAsTypeScript(source, 't', [3], want);
  });
});

const OBJECTS = `"use typeshade";
interface S { v: f32; w: f32; }
let ga: array<f32, 2> = [1., 2.];
let gb: array<f32, 2> = [8., 9.];
let gs: S = { v: 1., w: 2. };
function wr(k: f32): f32 { ga[0] = ga[0] + k; return k; }
function rep(k: f32): f32 { ga = [k, 9.]; return k; }
function ws(k: f32): f32 { gs.v = gs.v + k; return k; }
function rs(k: f32): f32 { gs = { v: k, w: 9. }; return k; }
function mm(k: f32): f32 | undefined { return k > 0. ? k : undefined; }
function gv(): array<f32, 2> { return ga; }
function tw(a: f32 = wr(3.), l: array<f32, 2>, c: f32 = rep(7.)): f32 { return l[0]; }
function ts(a: f32 = ws(3.), l: S, c: f32 = rs(7.)): f32 { return l.v; }
function dl(a: f32 = wr(3.), l: array<f32, 2> = gv()): f32 { return l[0]; }
function de(a: f32 = wr(3.), c: f32 = rep(7.), l: array<f32, 2> = ga): f32 { return l[0]; }
function th(a: f32 = rep(3.), l: array<f32, 2>, c: f32 = wr(1.)): f32 { return l[0] + a * 10. + c * 100.; }
function same(l: array<f32, 2>, a: f32): array<f32, 2> { return l; }
function pick(k: f32): array<f32, 2> { return k > 0. ? ga : gb; }
function wb(k: f32): f32 { ga[1] = ga[1] + k; return k; }
function tb(a: f32 = wb(3.), l: array<f32, 2>): f32 { return l[0] * 10. + a; }
function tg(a: f32 = wr(3.), l: array<f32, 2>): f32 { return l[0] * 10. + a; }
function iw(l: array<f32, 2>, a: f32, c: f32 = rep(3.)): f32 { l[0] = l[0] * 2.; return l[0] + a * 10.; }
function io(a: f32 = rep(3.), l: array<f32, 2>): f32 { l[0] = l[0] * 2.; return l[0] + a * 10.; }
`;
const onObjects = (body: string): string =>
  `${OBJECTS}export function t(x: f32): f32 { ga = [1., 2.]; gs = { v: 1., w: 2. }; const o = mm(x - 5.); const lo: array<f32, 2> | undefined = x > 2. ? undefined : [7., 8.]; ${body} }\n`;

describe('an object beside the defaults of a call', () => {
  it.each([
    ['sees a write before the default that replaces it', 'return tw(o, ga);', 4],
    ['does so beside a written undefined', 'return tw(undefined, ga);', 4],
    ['does so with each default taken for a name', 'return tw(o, ga, o);', 4],
    ['does so where a call gives it', 'return tw(o, gv());', 4],
    ['does so as a struct', 'return ts(o, gs);', 4],
    ['is the default itself, after the ones before it', 'return dl(o, lo);', 4],
    ['is the default itself, after one that replaces it', 'return de(o, o, lo);', 7],
    [
      'is the new one where the default ran in a const',
      'const a = o ?? rep(3.); return th(a, ga);',
      134,
    ],
    [
      'is the old one for a write, after an argument that replaces it',
      'return iw(ga, rep(5.), o) + ga[0] * 100.;',
      352,
    ],
    ['is the new one for a write too', 'const a = o ?? rep(3.); return io(a, ga);', 36],
    ['is live beside a value that is always there', 'return th(2., ga);', 122],
    ['is written beside a value that is always there', 'return io(2., ga);', 22],
    ['keeps the object that a call gives back', 'return tb(o, same(ga, rep(5.)));', 13],
    ['sees a write into one of two objects', 'return tg(o, pick(x));', 43],
  ] as const)('%s', (_, body, want) => {
    const source = onObjects(body);
    expect(typescriptValue(source, 't', [3])).toBe(want);
    takesAsTypeScript(source, 't', [3], want);
  });
});

const MODEL = `"use typeshade";
interface N { x: f32; y: f32; }
let gn: N = { x: 1., y: 2. };
let g: f32 = 0.;
function mm(k: f32): f32 | undefined { return k > 0. ? k : undefined; }
function sg(v: f32): f32 { g = g * 10. + v; return g; }
function wn(v: f32): f32 { gn.x = gn.x + v; return v; }
function rp(v: f32): f32 { gn = { x: v, y: v }; return v; }
function same(o: N): N { return o; }
function pick(k: f32, a: N, b: N): N { return k > 0. ? a : b; }
function rw(o: N, a: f32 = g, b: f32 = 1.): f32 { return o.x + a * 10. + b * 100.; }
function wr(a: f32 = wn(3.), o: N, b: f32 = rp(7.)): f32 { return o.x + a * 10. + b * 100.; }
function rn(a: f32 = rp(7.), b: f32 = wn(3.), o: N): f32 { return o.x + a * 10. + b * 100.; }
function rr(v: f32): N { gn = { x: v, y: v }; return gn; }
function last(k: f32, o: N): N { return o; }
function nd(a: f32 = wn(3.), o: N): f32 { return o.x + a; }
function plain(a: f32 = rp(2.), z: f32 = 1.): f32 { return a * 10. + z * 100.; }
function ro(o: N, v: f32): f32 { return o.x + v * 10.; }
function od(o: N = same(gn), a: f32 = wn(3.), z: f32 = 1.): f32 { return o.x + a * 10. + z * 100.; }
class M { k: f32 = 2.; m(a: f32 = g, b: f32 = 1.): f32 { return this.k + a * 10. + b * 100.; } }
`;

describe('the defaults of a call that passes an object', () => {
  it.each([
    ['are read after a later argument', 'return rw(gn, o, sg(2.));', 221, 211],
    ['are read after it beside undefined', 'return rw(gn, undefined, sg(2.));', 221, 221],
    ['are read after it in a method', 'return new M().m(o, sg(2.));', 222, 212],
    ['write the object, then replace it', 'return wr(o, gn, o);', 734, 111],
    ['do so for an object that a call gives back', 'return wr(o, same(gn), o);', 734, 111],
    ['do so for a chosen object', 'return wr(o, x > 0. ? gn : t, o);', 734, 111],
    ['do so where a function chooses it', 'return wr(o, pick(1., gn, t), o);', 734, 111],
    ['do so beside undefined', 'return wr(undefined, gn, undefined);', 734, 734],
    ['replace the object, then write the new one', 'return rn(o, u, gn);', 371, 314],
    ['do so where a function chooses it', 'return rn(o, u, pick(1., gn, t));', 371, 314],
    ['do so for an object that a call gives back', 'return rn(o, u, same(gn));', 371, 314],
  ] as const)('%s', (_, body, absent, present) => {
    const source = `${MODEL}export function t(x: f32): f32 { gn = { x: 1., y: 2. }; g = 0.; const t: N = { x: 50., y: 60. }; const o = mm(x - 5.); const u = mm(-1.); ${body} }\n`;
    for (const [x, want] of [
      [3, absent],
      [6, present],
    ] as const) {
      expect(typescriptValue(source, 't', [x])).toBe(want);
      takesAsTypeScript(source, 't', [x], want);
    }
  });
});

describe('a write that reaches the object of an argument', () => {
  const at = (body: string): string =>
    `${MODEL}export function t(x: f32): f32 { gn = { x: 1., y: 2. }; const none: N | undefined = x > 9. ? gn : undefined; ${body} }\n`;
  it.each([
    ['comes after the call that replaced it and gives back the new one', 'ro(rr(5.), wn(1.))'],
    ['does so through a second function', 'ro(last(rp(5.), gn), wn(1.))'],
    ['is a default that runs after it', 'nd(undefined, rr(8.))'],
    ['comes before a default of a nested call replaces it', 'ro(gn, plain(undefined, wn(1.)))'],
    ['is a default after the default that a call gives', 'od(none, undefined, 1.)'],
  ])('is not lost with no word: it %s', (_, call) => {
    const source = at(`return ${call};`);
    const { result, editor } = bothHalves(source);
    const said = result.diagnostics.map((d) => [d.code, d.message.split(' passes ')[0]]);
    expect(said).toEqual([['TS8099', `"${call}"`]]);
    expect(editor).toEqual(result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`));
  });

  it('reads the object from before where the default of a nested call only replaces it', () => {
    const source = at('return ro(gn, plain(undefined, 4.));');
    expect(typescriptValue(source, 't', [3])).toBe(4201);
    takesAsTypeScript(source, 't', [3], 4201);
  });
});

describe('a copy that a call passes beside a default that writes its source', () => {
  const at = (body: string): string => `"use typeshade";
type L = array<f32, 2>;
interface N { x: f32; l: L; }
let list: L = [0., 0.];
let gn: N = { x: 0., l: [0., 0.] };
let ns: array<N, 2> = [{ x: 0., l: [0., 0.] }, { x: 0., l: [0., 0.] }];
function up(): f32 { list[0] += 1.; gn.x += 1.; gn.l[0] += 1.; ns[0].x += 1.; return list[0]; }
function set(v: f32): f32 { list[0] = v; return 1.; }
function may(l: L, k: f32): L { return k > 0. ? structuredClone(l) : l; }
function first(l: L, a: f32 = up(), k: f32 = 1.): f32 { return l[0] + a * 10. + k * 1000.; }
function last(a: f32 = up(), l: L): f32 { return l[0] + a * 10.; }
function held(l: L | undefined, a: f32 = up(), k: f32 = 1.): f32 { return (l === undefined ? 0. : l[0]) + a * 10. + k * 1000.; }
function of(n: N, a: f32 = up(), k: f32 = 1.): f32 { return n.x + a * 10. + k * 1000.; }
export function t(x: f32): f32 { list = [x, 2.]; gn = { x: x, l: [x, 2.] }; ns[0].x = x; return ${body}; }
`;
  it.each([
    ['a clone', 'first(structuredClone(list), undefined, 3.)', 3043],
    ['a slice', 'first(list.slice(), undefined, 3.)', 3043],
    ['a slice, and a later argument that writes', 'first(list.slice(), undefined, set(8.))', 1093],
    ['a clone after the default', 'last(undefined, structuredClone(list))', 43],
    ['a clone for a type with undefined', 'held(structuredClone(list), undefined, 3.)', 3043],
    ['a clone of an object', 'of(structuredClone(gn), undefined, 3.)', 3043],
    ['a clone of a field', 'first(structuredClone(gn.l), undefined, 3.)', 3043],
    ['a field of a clone', 'first(structuredClone(gn).l, undefined, 3.)', 3043],
    ['a field of a clone after the default', 'last(undefined, structuredClone(gn).l)', 43],
    ['an element of a clone', 'of(structuredClone(ns)[0], undefined, 3.)', 3043],
    [
      'a field of a clone, with each argument given',
      'first(structuredClone(gn).l, up(), 1.)',
      1043,
    ],
  ] as const)('is taken with the arguments: %s', (_, body, want) => {
    expect(typescriptValue(at(body), 't', [3])).toBe(want);
    takesAsTypeScript(at(body), 't', [3], want);
  });

  it.each([
    ['a choice', 'first(x > 0. ? list.slice() : list, undefined, 3.)'],
    ['a function', 'first(may(list, x), undefined, 3.)'],
  ])('is refused where %s gives the copy or the object', (_, call) => {
    const { result, editor } = bothHalves(at(call));
    const said = result.diagnostics.map((d) => [d.code, d.message.split(' passes ')[0]]);
    expect(said).toEqual([['TS8099', `"${call}"`]]);
    expect(editor).toEqual(result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`));
  });
});
