import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { emitGlslModule } from '../../../core/backends/glsl.js';
import { wgslBackend } from '../../../core/backends/wgsl.js';
import { emitModuleLowered, type EmitPlugin } from '../../../core/emit.js';
import type { ModuleDecl } from '../../../core/ir/index.js';
import { compileModule } from '../../../core/oracle.js';
import { withSharedApi } from '../program/session.js';

const ARGS: readonly (readonly [number, number])[] = [
  [3, -1.5],
  [1, 2],
];

function typescriptValues(source: string): number[] {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, (x: number, y: number) => number> = {};
  new Function('exports', 'f32', 'u32', js)(exports, Math.fround, Math.trunc);
  return ARGS.map((a) => Math.fround(exports['t']!(...a)));
}

const oracleValues = (m: ModuleDecl): unknown[] => {
  const cpu = compileModule(m, { precision: 'f32' });
  return ARGS.map((a) => (cpu.fns['fs']!([...a]) as number[])[0]);
};

const ENTRY =
  '@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x, uv.y), 0., 0., 1.); }';

const CASES: readonly (readonly [string, string])[] = [
  [
    'an instance that the next argument writes',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; return f(q, bump(q)); }
`,
  ],
  [
    'the receiver of a method',
    `"use typeshade";
class P { a: f32 = 1; bump(): f32 { this.a = this.a + 1; return this.a; } m(v: f32): f32 { return this.a * 10 + v; } }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; return q.m(q.bump()); }
`,
  ],
  [
    'a module variable that a function writes by its name',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(): f32 { A.a = A.a + 1; return A.a; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w()); }
`,
  ],
  [
    'a module variable that gets a new object, which is then written',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(): f32 { A = new P(); A.b = 9; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w()) + A.b * 100; }
`,
  ],
  [
    'a module variable that gets a new object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(): f32 { A = new P(); return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w()) + A.b * 100; }
`,
  ],
  [
    'a new object put there by a function called below',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function reset(): void { A = new P(); }
function w(): f32 { reset(); A.b = 9; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w()) + A.b * 100; }
`,
  ],
  [
    'elements of an array',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
export function t(x: f32, y: f32): f32 { let ps: array<P, 2> = [new P(), new P()]; ps[0].a = x; ps[1].a = y; return f(ps[1], bump(ps[1])) + f(ps[0], bump(ps[1])) * 10; }
`,
  ],
  [
    'an element whose index variable the next argument writes',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let J: i32 = 0;
function next(p: P): f32 { J = J + 1; p.a = p.a + 1; return p.a; }
export function t(x: f32, y: f32): f32 { J = 0; let ps: array<P, 2> = [new P(), new P()]; ps[0].a = x; ps[1].a = y; return f(ps[J], next(ps[0])); }
`,
  ],
  [
    'an array',
    `"use typeshade";
function push1(xs: array<f32, 3>): f32 { xs[0] = xs[0] + 1; return xs[0]; }
function s(xs: array<f32, 3>, v: f32): f32 { return xs[0] * v + xs[1]; }
export function t(x: f32, y: f32): f32 { let xs: array<f32, 3> = [x, y, 1]; return s(xs, push1(xs)); }
`,
  ],
  [
    'a copy made by slice()',
    `"use typeshade";
function push1(xs: array<f32, 3>): f32 { xs[0] = xs[0] + 1; return xs[0]; }
function s(xs: array<f32, 3>, v: f32): f32 { return xs[0] * v + xs[1]; }
export function t(x: f32, y: f32): f32 { let xs: array<f32, 3> = [x, y, 1]; return s(xs.slice(), push1(xs)); }
`,
  ],
  [
    'an array that fill() writes',
    `"use typeshade";
function z(xs: array<f32, 3>): f32 { xs.fill(4); return 2; }
function s(xs: array<f32, 3>, v: f32): f32 { return xs[0] * v + xs[1]; }
export function t(x: f32, y: f32): f32 { let xs: array<f32, 3> = [x, y, 1]; return s(xs, z(xs)); }
`,
  ],
  [
    'a field written through its object',
    `"use typeshade";
class I { v: f32 = 1; }
class O { i: I = new I(); w: f32 = 0; }
function bi(i: I): f32 { i.v = i.v + 1; return i.v; }
function bo(o: O): f32 { return bi(o.i); }
function f(i: I, v: f32): f32 { return i.v * 10 + v; }
export function t(x: f32, y: f32): f32 { const o = new O(); o.i.v = x; return f(o.i, bo(o)) + f(o.i, bi(o.i)) * 100; }
`,
  ],
  [
    'a field that gets a new object',
    `"use typeshade";
class I { v: f32 = 1; }
class O { i: I = new I(); w: f32 = 0; }
function ro(o: O): f32 { o.i = new I(); return 2; }
function f(i: I, v: f32): f32 { return i.v * 10 + v; }
export function t(x: f32, y: f32): f32 { const o = new O(); o.i.v = x; return f(o.i, ro(o)) + o.i.v * 1000; }
`,
  ],
  [
    'an object whose field gets a new object',
    `"use typeshade";
class I { v: f32 = 1; }
class O { i: I = new I(); w: f32 = 0; }
function ro(o: O): f32 { o.i = new I(); return 2; }
function f(o: O, v: f32): f32 { return o.i.v * 10 + v; }
export function t(x: f32, y: f32): f32 { const o = new O(); o.i.v = x; return f(o, ro(o)); }
`,
  ],
  [
    'two objects and two writing arguments',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function h(p: P, v: f32, q: P, w: f32): f32 { return p.a + v * 10 + q.a * 100 + w * 1000; }
export function t(x: f32, y: f32): f32 { const q = new P(); const r = new P(); r.a = y; q.a = x; return h(q, bump(r), r, bump(q)); }
`,
  ],
  [
    'a number read from the object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function g(a: f32, v: f32): f32 { return a * 10 + v; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; return g(q.a, bump(q)); }
`,
  ],
  [
    'a second name of an element',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
export function t(x: f32, y: f32): f32 { let ps: array<P, 2> = [new P(), new P()]; ps[1].a = x; const p = ps[1]; return f(p, bump(ps[1])); }
`,
  ],
  [
    'a write in an arm of a conditional',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; return f(q, y < 0 ? bump(q) : 3); }
`,
  ],
  [
    'a write in the right operand of && and ||',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function g(p: P, v: bool): f32 { return v ? p.a : p.a * 10; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; return g(q, y < 0 && bump(q) > 100) + g(q, y > 0 && bump(q) > 0) * 100; }
`,
  ],
  [
    'a parameter of the caller',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function k(q: P): f32 { return f(q, bump(q)); }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; return k(q) + q.a * 100; }
`,
  ],
  [
    'a local function that writes the captured object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; const w = (): f32 => { q.a = q.a + 1; return q.a; }; return f(q, w()); }
`,
  ],
  [
    'a replacing argument and then a writing one',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w1(): f32 { A = new P(); return 5; }
function w2(): f32 { A.a = 50; return 5; }
function h(p: P, v: f32, w: f32): f32 { return p.a * v + w; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return h(A, w1(), w2()) + A.a * 100; }
`,
  ],
  [
    'a replacing argument inside a writing one',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w1(v: f32): f32 { A.a = v; return 5; }
function w2(): f32 { A = new P(); return 4; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w1(w2())) + A.a * 100; }
`,
  ],
  [
    'a call inside a call',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; return f(q, f(q, bump(q))) + f(q, bump(q)) * 100; }
`,
  ],
  [
    'an element that gets a new object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function r(ps: array<P, 2>, i: i32): f32 { ps[i] = new P(); return 2; }
export function t(x: f32, y: f32): f32 { let ps: array<P, 2> = [new P(), new P()]; ps[0].a = x; return f(ps[0], r(ps, 0)) + ps[0].a * 100; }
`,
  ],
  [
    'an array whose element gets a new object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function r(ps: array<P, 2>, i: i32): f32 { ps[i] = new P(); return 2; }
function s(ps: array<P, 2>, v: f32): f32 { return ps[0].a * v; }
export function t(x: f32, y: f32): f32 { let ps: array<P, 2> = [new P(), new P()]; ps[0].a = x; return s(ps, r(ps, 0)); }
`,
  ],
  [
    'two module objects',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
let B: P;
function w(): f32 { B.a = 9; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); B = new P(); A.a = x; B.a = y; return f(A, w()) + f(B, w()) * 100; }
`,
  ],
  [
    'calls in loops',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
export function t(x: f32, y: f32): f32 { const q = new P(); let s = 0.0; for (let i = 0; i < 4; i++) { s += f(q, bump(q)); } while (s < 100) { s += f(q, bump(q)); } return s; }
`,
  ],
  [
    'assignments to the object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; q.b = f(q, bump(q)); q.a += f(q, bump(q)); return q.a * 100 + q.b; }
`,
  ],
  [
    'an optional parameter',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function g(p: P | undefined, v: f32): f32 { return p === undefined ? v : p.a * 10 + v; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; return g(q, bump(q)); }
`,
  ],
  [
    'an optional parameter given an element',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let J: i32 = 0;
function next(p: P): f32 { J = J + 1; p.a = p.a + 1; return p.a; }
function g(p: P | undefined, v: f32): f32 { return p === undefined ? v : p.a * 10 + v; }
export function t(x: f32, y: f32): f32 { J = 0; let ps: array<P, 2> = [new P(), new P()]; ps[0].a = x; ps[1].a = y; return g(ps[J], next(ps[0])) + g(undefined, next(ps[0])) * 1000; }
`,
  ],
  [
    'a generic function with a callback',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function g<X>(p: X, h: (p: X) => f32, v: f32): f32 { return h(p) * v; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; return g(q, (p) => p.a + 1, bump(q)); }
`,
  ],
  [
    'a default value that writes',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(): f32 { A.a = A.a + 1; return A.a; }
function g(p: P, v: f32 = w()): f32 { return p.a * 10 + v; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return g(A); }
`,
  ],
  [
    'a parameter that hides the replaced module object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(): f32 { A.a = 7; A = new P(); return 5; }
function g(A: P, v: f32): f32 { return f(A, w()) + v; }
export function t(x: f32, y: f32): f32 { A = new P(); const q = new P(); q.a = x; return g(q, y); }
`,
  ],
  [
    'a parameter that hides the written module object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(): f32 { A.a = 7; return 5; }
function g(A: P, v: f32): f32 { return f(A, w()) + v; }
export function t(x: f32, y: f32): f32 { A = new P(); const q = new P(); q.a = x; return g(q, y) + A.a * 100; }
`,
  ],
  [
    'a new object from both branches, which is then written',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(v: f32): f32 { if (v > 0) { A = new P(); } else { A = new P(); A.a = 4; } A.b = 9; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w(y)) + A.b * 100; }
`,
  ],
  [
    'a new object after a branch that returns',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(v: f32): f32 { if (v > 0) { return 3; } else { A = new P(); } A.b = 9; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w(y)) + A.b * 100; }
`,
  ],
  [
    'a switch whose every case replaces the object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(k: i32): f32 { switch (k) { case 0: { A = new P(); break; } case 1: { A = new P(); A.a = 4; break; } default: { A = new P(); } } A.b = 9; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w(0)) + f(A, w(1)) + A.b * 100; }
`,
  ],
  [
    'a loop that replaces the object, which is then written',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(): f32 { for (let i = 0; i < 3; i++) { A = new P(); } A.b = 9; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w()) + A.b * 100; }
`,
  ],
  [
    'an element that gets a new object, which is then written',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function w(ps: array<P, 2>, i: i32): f32 { ps[i] = new P(); ps[i].a = 9; return 5; }
export function t(x: f32, y: f32): f32 { let ps: array<P, 2> = [new P(), new P()]; ps[0].a = x; return f(ps[0], w(ps, 0)) + ps[0].a * 100; }
`,
  ],
  [
    'an object made of the reference, read after a later write',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function touch(p: P): f32 { p.b = p.b + 1; return 5; }
function mk(p: P, v: f32): P { const r = new P(); r.a = p.a * 10 + v; return r; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; const r = mk(q, touch(q)); const z = bump(q); return r.a + z * 100; }
`,
  ],
  [
    'an object made of the reference as an argument',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function touch(p: P): f32 { p.b = p.b + 1; return 5; }
function mk(p: P, v: f32): P { const r = new P(); r.a = p.a * 10 + v; return r; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; return f(mk(q, touch(q)), bump(q)); }
`,
  ],
  [
    'a held function that writes the list after its argument replaced it, in a for-of',
    `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function rep(y: f32): f32 { ga = [y, 41.]; return 1.; }
function plus(a: f32): f32 { return a + 1.; }
function wr(a: f32): f32 { ga[0] = a; return a; }
export function t(x: f32, y: f32): f32 { ga = [1., 2.]; const g = y > 0. ? plus : wr; let r = 0.; for (const e of ga) { r = r * 10. + e; g(rep(5.)); } return r; }
`,
  ],
  [
    'such a held function in an index',
    `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function rep(y: f32): f32 { ga = [y, 41.]; return 1.; }
function plus(a: f32): f32 { return a + 1.; }
function wr(a: f32): f32 { ga[0] = a; return a; }
export function t(x: f32, y: f32): f32 { ga = [1., 2.]; const g = y > 0. ? plus : wr; return ga[u32(g(rep(1.))) % 2] + ga[0] * 10.; }
`,
  ],
  [
    'such a held function in the arms of a ?:',
    `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function rep(y: f32): f32 { ga = [y, 41.]; return 1.; }
function plus(a: f32): f32 { return a + 1.; }
function wr(a: f32): f32 { ga[0] = a; return a; }
export function t(x: f32, y: f32): f32 { ga = [1., 2.]; const g = y > 0. ? plus : wr; const r = x > 2. ? g(rep(1.)) : g(rep(2.)); return r + ga[0] * 10.; }
`,
  ],
  [
    'such a held function on the right of an &&',
    `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function rep(y: f32): f32 { ga = [y, 41.]; return 1.; }
function plus(a: f32): f32 { return a + 1.; }
function wr(a: f32): f32 { ga[0] = a; return a; }
export function t(x: f32, y: f32): f32 { ga = [1., 2.]; const g = y > 0. ? plus : wr; const r = x > 2. && g(rep(1.)) > 0.; return ga[0] * 10. + (r ? 1. : 2.); }
`,
  ],
  [
    'such held functions in the tests of an else-if',
    `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function rep(y: f32): f32 { ga = [y, 41.]; return 1.; }
function plus(a: f32): f32 { return a + 1.; }
function wr(a: f32): f32 { ga[0] = a; return a; }
export function t(x: f32, y: f32): f32 { ga = [1., 2.]; const g = y > 0. ? plus : wr; let r = 0.; if (g(rep(1.)) > 5.) { r = 1.; } else if (g(rep(3.)) > 0.) { r = 2.; } return r + ga[0] * 10.; }
`,
  ],
];

const REFUSED: readonly (readonly [string, string])[] = [
  [
    'the object changes and is then replaced',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(): f32 { A.a = A.a + 1; A = new P(); return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w()); }
`,
  ],
  [
    'a branch replaces the object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(v: f32): f32 { if (v > 0) { A = new P(); } A.a = 7; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w(y)) + A.a * 100; }
`,
  ],
  [
    'an early return may keep the object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function reset(v: f32): f32 { if (v > 0) { return 1; } A = new P(); return 2; }
function w(v: f32): f32 { const r = reset(v); A.a = 9; return r; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w(x)); }
`,
  ],
  [
    'a break may keep the object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(k: i32, v: f32): f32 { switch (k) { case 0: { if (v < 0) { break; } A = new P(); break; } default: { A = new P(); break; } } A.a = 9; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w(0, y)); }
`,
  ],
  [
    'one branch changes the object and the other replaces it',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(v: f32): f32 { if (v > 0) { A.a = 7; } else { A = new P(); } return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w(y)) + A.a * 100; }
`,
  ],
  [
    'a continue reaches a loop update that changes the object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function touch(): f32 { A.a = 9; return 1; }
function w(v: f32): f32 { for (let i = 0.0; i < 1; i += touch()) { if (v > 0) { continue; } A = new P(); } return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w(x)) + A.a * 100; }
`,
  ],
  [
    'a local function writes the index of the replaced element',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
function w(ps: array<P, 3>, v: f32): f32 { let i = 0; const inc = (): void => { i = i + 1; }; ps[i] = new P(); inc(); ps[i].a = 9; return 5; }
export function t(x: f32, y: f32): f32 { let ps: array<P, 3> = [new P(), new P(), new P()]; ps[0].a = x; ps[1].a = y; return f(ps[1], w(ps, x)) + ps[0].a * 100 + ps[1].a * 1000; }
`,
  ],
  [
    'a switch without a default may keep the object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(k: i32): f32 { switch (k) { case 0: { A = new P(); break; } case 1: { A = new P(); break; } } A.a = 9; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w(7)); }
`,
  ],
  [
    'a continue in a switch may keep the object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(k: i32): f32 { for (let i = 0; i < 2; i++) { switch (k) { case 0: { continue; } default: { A = new P(); } } A.b = 9; } A.a = 8; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w(0)); }
`,
  ],
  [
    'a loop may end before it replaces the object',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function w(v: f32): f32 { for (let i = 0; i < 3; i++) { if (v < 0) { break; } A = new P(); } A.a = 9; return 5; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; return f(A, w(y)); }
`,
  ],
];

describe('an object argument is a reference that a later argument may write (issue 2544)', () => {
  for (const [label, source] of CASES)
    it(`gives the TypeScript value on the oracle and at every level: ${label}`, () => {
      const { result } = bothTake(`${source}${ENTRY}\n`);
      const expected = typescriptValues(source);
      expect(oracleValues(result.module)).toEqual(expected);
      for (const level of ['O0', 'O1', 'O2'] as const)
        expect(
          oracleValues(emitModuleLowered(result.module, wgslBackend, undefined, level).lowered),
        ).toEqual(expected);
      let glsl: ModuleDecl | undefined;
      const capture: EmitPlugin = { name: 'capture', transformIR: (m) => (glsl = m) };
      emitGlslModule(result.module, 'fragment', { plugins: [capture] });
      expect(oracleValues(glsl!)).toEqual(expected);
    });

  for (const [label, body] of [
    ['a function', 'return vec4(r(p, bump(p)), 0., 0., 1.);'],
    [
      'a local function',
      'const g = (a: f32): f32 => { p.k += 1.; return a; }; return vec4(r(p, g(0.)), 0., 0., 1.);',
    ],
  ] as const)
    it(`reads the object of an interface after ${label} wrote it (issue 2903)`, () => {
      const { result } = bothTake(`"use typeshade";
interface P { k: f32 }
function bump(p: P): f32 { p.k += 1.; return 0.; }
function r(p: P, i: f32): f32 { return p.k + i; }
@fragment export function fs(): vec4 { const p: P = { k: 3. }; ${body} }
`);
      expect(compileModule(result.module).fns['fs']!()).toEqual([4, 0, 0, 1]);
    });

  it('reads the object of a field after a call wrote it, in a function with a cell', () => {
    const { result } = bothTake(`"use typeshade";
interface P { k: f32 }
interface W { o: P }
function bump(p: P): f32 { p.k += 1.; return 0.; }
function r(p: P, i: f32): f32 { return p.k + i; }
@fragment export function fs(): vec4 {
  let c = 0.; const inc = (): f32 => { c += 1.; return c; }; const u = inc; u();
  const w: W = { o: { k: 3. } }; return vec4(r(w.o, bump(w.o)), c, 0., 1.);
}
`);
    expect(compileModule(result.module).fns['fs']!()).toEqual([4, 1, 0, 1]);
  });

  for (const [label, source] of REFUSED)
    it(`refuses an object that a later argument changes and may replace: ${label}`, () => {
      bothRefuse(
        source,
        'TS8099',
        `"${/f\((?:A|ps\[1\]), w\([^)]*\)\)/.exec(source)![0]}" passes an object, and a later argument may ` +
          'write into it and also put another one in its place. The function then reads the object ' +
          'from before, with what was written into it, which is not supported yet. To read the new ' +
          'object, take the later argument in a const on a line of its own first. To read the object ' +
          'as it was, pass a copy of it.',
      );
    });
});
