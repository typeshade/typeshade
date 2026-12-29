// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';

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
      'a list, by a local function',
      'let l: array<f32, 2> = [1., 2.]; const h = (): void => { l = [5., 6.]; }; const p = l; h(); return p[0];',
      1,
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

  it('copies nothing where no call replaces the object', () => {
    const { result } = bothTake(program('const p = ga; const y = f(); return p[0] + y;'));
    expect(result.wgsl).not.toMatch(/(?:let|var) \w+(?:: array<f32, 2>)? = ga;/);
  });
});
