// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
interface P { a: f32; b: f32; }
interface S { v: f32; p: P; }
let ga: array<f32, 2> = [1., 2.];
let m: P = { a: 1., b: 2. };
let gs: S = { v: 1., p: { a: 3., b: 4. } };
let gx: array<P, 2> = [{ a: 1., b: 2. }, { a: 3., b: 4. }];
class C { v: f32 = 0.; go(): f32 { ga = [5., 6.]; return 1.; } get z(): f32 { ga = [5., 6.]; return 1.; } }
function re(): void { ga = [5., 6.]; }
function deep(): void { re(); }
function may(x: f32): void { if (x > 1.) { ga = [5., 6.]; } }
function f(): f32 { m = { a: 80., b: 1. }; return 2.; }
function late(x: f32, y: f32 = f()): f32 { return x + y; }
function sw(): void { [gx[0], gx[1]] = [gx[1], gx[0]]; }
function same(p: array<f32, 2>, k: f32 = 1.): array<f32, 2> { return p; }
function either(p: array<f32, 2>, q: array<f32, 2>, c: f32): array<f32, 2> { return c > 0. ? p : q; }
function wr(): void { ga[0] = 9.; }
function rs(): void { gs = { v: 5., p: { a: 7., b: 8. } }; }
function rx(): void { gx = [{ a: 5., b: 6. }, { a: 7., b: 8. }]; }
`;
const program = (body: string): string =>
  `${HEAD}export function t(x: f32): f32 { ga = [1., 2.]; ${body} }\n`;

const replaced = (name: string, place: string): string =>
  `"${name}" names "${place}", and this statement puts another object there while "${name}" is ` +
  `still used. That is not supported yet (change 0142, stage 2). Read what you need from ` +
  `"${name}" before this statement.`;

describe('a name of an object that a called function replaces', () => {
  it.each([
    ['a module list', 'const p = ga; re(); return p[0] + ga[0] * 10.;', 51],
    ['a module object', 'const q = m; const r = f(); return q.a * 10. + r;', 12],
    ['a list, through two calls', 'const p = ga; deep(); return p[0];', 1],
    ['a list, on a path that is taken', 'const p = ga; may(2.); return p[0];', 1],
    ['a list, on a path that is not taken', 'const p = ga; may(1.); return p[0];', 1],
    ['a list, by a let', 'let p = ga; re(); return p[0];', 1],
    ['an object of a replaced object', 'const p = gs.p; rs(); return p.a;', 3],
    ['an element of a replaced list', 'const p = gx[1]; rx(); return p.a;', 3],
    ['a list, by a method', 'const c = new C(); const p = ga; c.go(); return p[0];', 1],
    ['a list, by a getter', 'const c = new C(); const p = ga; const z = c.z; return p[0] + z;', 2],
    [
      'a list, by a held function',
      'const h = x > 0. ? re : deep; const p = ga; h(); return p[0];',
      1,
    ],
    [
      'a list, in a callback',
      'const l: array<f32, 2> = [1., 2.]; const p = ga; l.forEach((v) => { re(); }); return p[0];',
      1,
    ],
    [
      'a list, in a loop',
      'const p = ga; let r = 0.; for (let i = 0; i < 2; i++) { r = r * 10. + p[0]; re(); } return r;',
      11,
    ],
    [
      'a list, for its array methods',
      'const p = ga; re(); return p.map((v) => v * 2.)[0] + p.reduce((s, v) => s + v, 0.) * 10. + f32(p.indexOf(2.)) * 100.;',
      132,
    ],
    ['an object, by a default parameter', 'const q = m; const z = late(1.); return q.a;', 1],
    ['a list that a call gives back', 'const n = same(ga); re(); return n[0];', 1],
    ['a list that a call gives back, by a let', 'let n = same(ga); re(); return n[0];', 1],
    [
      'a list that one of two calls gives back',
      'const n = either(ga, same(ga), x); re(); return n[0];',
      1,
    ],
    [
      'a list that a call gives back, beside a write of another object',
      'let l: P = { a: 1., b: 1. }; const n = same(ga); l.a = 5.; re(); return n[0] + l.a;',
      6,
    ],
    ['a list that is written after', 'const p = ga; re(); wr(); return p[0] + ga[0] * 10.;', 91],
    [
      'a list beside a write of another object',
      'let l: P = { a: 1., b: 1. }; const p = ga; l.a = 5.; re(); return p[0] + l.a;',
      6,
    ],
    [
      'a list, with a second name of the name',
      'const p = ga; re(); const q = p; re(); return q[0];',
      1,
    ],
  ] as const)('keeps %s', (_, body, want) => {
    takesAsTypeScript(program(body), 't', [1], want);
  });

  it.each([
    ['through the name', 'const p = ga; p[0] = 7.; re(); return p[0];', 'p', 'ga'],
    [
      'through a name of the name',
      'const p = ga; const q = p; q[1] = 5.; re(); return p[1];',
      'p',
      'ga',
    ],
    ['through the variable', 'const p = gs; gs.p.a = 9.; rs(); return p.p.a;', 'p', 'gs'],
    [
      'at an index',
      'const p = gx[0]; const i = i32(x); gx[i].a = 9.; rx(); return p.a;',
      'p',
      'gx[0]',
    ],
  ] as const)('is refused where the object is written %s', (_, body, name, place) => {
    bothRefuse(program(body), 'TS8099', replaced(name, place));
  });

  it('leaves a loop over the variable to walk the list from before', () => {
    const body = 'let r = 0.; for (const v of ga) { re(); r = r * 10. + v; } return r;';
    takesAsTypeScript(program(body), 't', [1], 12);
    const objects = 'let r = 0.; for (const v of gx) { rx(); r = r * 10. + v.a; } return r;';
    takesAsTypeScript(program(objects), 't', [1], 13);
  });

  it('is refused for a swap, which keeps the object in another place', () => {
    bothRefuse(
      program('const p = gx[0]; sw(); gx[1].a = 9.; return p.a;'),
      'TS8099',
      replaced('p', 'gx[0]'),
    );
  });

  it.each([
    [
      'that a local function replaces',
      'let l: P = { a: 1., b: 2. }; const r = (): void => { l = { a: 5., b: 6. }; }; const p = l; r(); return p.a;',
      'l',
    ],
    [
      'whose field holds the function that replaces a part of it',
      'const l = new H(); const p = l.q; l.r(); return p.a;',
      'l.q',
    ],
  ] as const)('is refused for a local variable %s', (_, body, place) => {
    const holder = `class H { q: P = { a: 1., b: 2. }; r: () => void = () => { this.q = { a: 5., b: 6. }; }; }
export function t`;
    bothRefuse(program(body).replace('export function t', holder), 'TS8099', replaced('p', place));
  });

  it('is refused for a part of a local object that the call takes', () => {
    const body = 'const h: S = { v: 1., p: { a: 3., b: 4. } }; const q = h.p; swap(h); return q.a;';
    const swap = 'function swap(h: S): void { h.p = { a: 7., b: 8. }; }\nexport function t';
    bothRefuse(program(body).replace('export function t', swap), 'TS8099', replaced('q', 'h.p'));
  });

  it('is refused where another called function writes the object first', () => {
    bothRefuse(
      program('const p = ga; wr(); re(); return p[0];'),
      'TS8099',
      '"p" would name "ga", and "wr" writes "ga" before "p" is read: one object under two names, ' +
        'which is not supported yet (change 0142, stage 2). Read what you need from "p" before that.',
    );
  });

  it.each([
    ['workgroup memory', 'const q = wa; workgroupBarrier(); rw(); out[0] = q[0];', 'wa'],
    ['storage', 'const q = items[0]; ro(); out[0] = q.a;', 'items[0]'],
  ] as const)('is refused for %s, which another invocation can write', (_, body, place) => {
    const source = `${HEAD}let wa: workgroup<array<f32, 2>>;
declare const items: storage<array<P>, "read_write">;
declare const out: storage<array<f32>, "read_write">;
function rw(): void { wa = [5., 6.]; }
function ro(): void { items[0] = { a: 5., b: 6. }; }
@compute([1]) export function c() { ${body} }
`;
    bothRefuse(source, 'TS8099', replaced('q', place));
  });

  it('is refused where another called function writes what a call gave back', () => {
    bothRefuse(
      program('const p = same(ga); wr(); re(); return p[0];'),
      'TS8099',
      '"p" would name the object that "same(ga)" gives back, which is "ga", and "wr" writes "ga" ' +
        'before "p" is read: one object under two names, which is not supported yet (change 0142, ' +
        'stage 2). Read what you need from "p" before that.',
    );
  });

  const LISTS = `interface L { v: f32; l: array<f32, 2>; }
let gp: L = { v: 1., l: [1., 2.] };
class R { list(): array<f32, 2> { return gp.l; } }
function rp(): void { gp = { v: 9., l: [50., 6.] }; }
function wl(): void { gp.l[0] = 7.; }
function samep(p: L): L { return p; }
function lof(p: L): array<f32, 2> { return p.l; }
`;
  const lists = (body: string): string =>
    program(body).replace('export function t', `${LISTS}export function t`);

  it.each([
    ['a field that a function gives back', 'const n = same(gp.l); rp(); return n[0];', 1],
    ['a field of the argument', 'const n = lof(gp); rp(); return n[0];', 1],
    ['a field that a method gives back', 'const n = new R().list(); rp(); return n[0];', 1],
    [
      'an object that a function gives back',
      'const n = samep(gp); rp(); return n.l[0] + n.v * 10.;',
      11,
    ],
    [
      'a field, before a write of the new object',
      'const n = same(gp.l); rp(); wl(); return n[0];',
      1,
    ],
  ] as const)('keeps %s', (_, body, want) => {
    takesAsTypeScript(lists(body), 't', [1], want);
  });

  it('is refused where a called function writes the field before it is replaced', () => {
    bothRefuse(
      lists('const n = same(gp.l); wl(); rp(); return n[0];'),
      'TS8099',
      '"n" would name the object that "same(gp.l)" gives back, which is "gp.l", and "wl" writes ' +
        '"gp" before "n" is read: one object under two names, which is not supported yet ' +
        '(change 0142, stage 2). Read what you need from "n" before that.',
    );
  });

  it('copies nothing where no call replaces the object', () => {
    const { result } = bothTake(program('const p = ga; const y = f(); return p[0] + y;'));
    expect(result.wgsl).not.toMatch(/(?:let|var) \w+(?:: array<f32, 2>)? = ga;/);
  });
});

describe('a name of a union that a compound assignment writes', () => {
  const UNION = `"use typeshade";
type BF = boolean | f32;
class C { v: f32 = 3.; }
type FC = f32 | C;
class H { r: BF = 1.; u: FC = 1.; n: f32 = 0.; }
function fc(x: f32): FC { if (x > 1.) { return new C(); } return x; }
function lift(h: H): void { if (typeof h.u === 'number') { h.u += 1.; } }
function iff(x: f32): i32 | f32 { if (x > 1.) { return x; } return i32(x * 10.); }
function bf(x: f32): BF { if (x > 1.) { return true; } return x; }
function bump(h: H): void { if (typeof h.r === 'number') { h.r += 1.; } }
`;
  const union = (body: string): string => `${UNION}export function t(x: f32): f32 { ${body} }\n`;
  const SHOWN = `return typeof y === 'number' ? y : 50.;`;
  const OBJECT = `return typeof y === 'number' ? y : y.v;`;
  const NARROWED = `let r = bf(x); const y = r; if (typeof r === 'number')`;
  const HELD = `const h = new H(); h.r = bf(x); const y = h.r;`;

  it.each([
    ['*=', `let r = fc(x); const y = r; if (typeof r === 'number') { r *= 2.; } ${OBJECT}`, 'r'],
    ['++', `let r = fc(x); const y = r; if (typeof r === 'number') { r++; } ${OBJECT}`, 'r'],
    [
      'of a field',
      `const h = new H(); const y = h.u; if (typeof h.u === 'number') { h.u += 1.; } ${OBJECT}`,
      'h.u',
    ],
    ['of a field, by a call', `const h = new H(); const y = h.u; lift(h); ${OBJECT}`, 'h.u'],
  ])('refuses %s where the union holds an object', (_, body, place) => {
    bothRefuse(
      union(body),
      'TS8099',
      replaced('y', place).replace('another object', 'another value'),
    );
  });

  it.each([
    ['*= beside a name', `${NARROWED} { r *= 2.; } ${SHOWN}`],
    ['++ beside a name', `${NARROWED} { r++; } ${SHOWN}`],
    ['a sum of two numbers beside a name', `let r = iff(x); const y = r; r += 1.; return f32(y);`],
    ['a field beside a name', `${HELD} if (typeof h.r === 'number') { h.r += 1.; } ${SHOWN}`],
    ['a field that a call writes beside a name', `${HELD} bump(h); ${SHOWN}`],
    ['a name that is not read again', `${NARROWED} { r *= 2.; } return 1.;`],
    ['a number', `let n = x; const y = n; n += 1.; n++; return y + n;`],
    [
      'a number field of an object that has a name',
      `const h = new H(); const g = h; h.n += x; h.n++; return g.n + h.n;`,
    ],
  ])('takes %s', (_, body) => {
    const source = union(body);
    for (const x of [0.5, 2]) {
      const want = typescriptValue(source, 't', [x], { f32: Math.fround }) as number;
      takesAsTypeScript(source, 't', [x], want, [], { f32: Math.fround });
    }
  });
});
