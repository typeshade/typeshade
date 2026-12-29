import { describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
let n: f32 = 0.;
let ga: array<f32, 2> = [1., 2.];
function g(z: f32): f32 { n = n * 7. + z; return z; }
function rep(z: f32): f32 { ga = [z, 9.]; return z; }
function mb(c: f32): f32 | undefined { return c > 0. ? c : undefined; }
function reads(a: f32, b: f32 = n, c: f32): f32 { return a + b * 10. + c * 100.; }
function writes(a: f32, b: f32 = g(3.), c: f32): f32 { return a + b * 10. + c * 100.; }
function all(a: f32 = n + 1., b: f32 = g(3.), c: f32 = n * 2.): f32 { return a + b * 10. + c * 100.; }
function sum(a: array<f32, 2> = [1., 1.], c: f32 = 0.): f32 { return a[0] + a[1] + c; }
function two(a: array<f32, 2> = [1., 1.], b: f32 = g(3.), c: f32 = 0.): f32 { return a[0] + a[1] + b * 100. + c; }
function replaces(b: f32 = rep(3.), a: array<f32, 2>): f32 { return a[0] + b * 10.; }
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
    ['replaces an object that a later argument passes', 'return replaces(o, ga) + ga[0];', 34],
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
    ['is read as it was from a copy', 'return th(o, ga.slice());', 131],
  ] as const)('%s', (_, body, want) => {
    const source = onObjects(body);
    expect(typescriptValue(source, 't', [3])).toBe(want);
    takesAsTypeScript(source, 't', [3], want);
  });

  it.each([
    [
      'th(o, ga)',
      '"l", and the defaults of "a" and "c" may write into it and also put another one in its place. The function then reads the object from before, with what was written into it, which is not supported yet. To read the new object, take the value of "a" in a const on a line of its own first. To read the object as it was, pass a copy of it.',
    ],
    [
      'io(o, ga)',
      '"l", and the default of "a" may put another one in its place. The function writes into the object from before, which is not supported yet here. To write into the new object, take the value of "a" in a const on a line of its own first. To write into an object that nothing else reads, pass a copy that a let holds.',
    ],
  ])('is refused where a default replaces it only on some runs: %s', (call, reason) => {
    bothRefuse(onObjects(`return ${call};`), 'TS8099', `"${call}" passes an object as ${reason}`);
  });
});
