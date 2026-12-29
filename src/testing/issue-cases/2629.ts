import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    identityCall: {
      source: `"use typeshade";
class P { a: f32 = 3.; b: f32 = 8.; }
function id(p: P): P { return p; }
function bump(p: P): f32 { p.a = 5.; return 2.; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
export function t(): f32 { const q = new P(); return f(id(q), bump(q)); }
`,
      call: { fn: 't', args: [] },
      want: 18,
    },
    conditional: {
      source: `"use typeshade";
class P { a: f32 = 3.; b: f32 = 8.; }
function bump(p: P): f32 { p.a = 5.; return 2.; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
export function t(y: f32): f32 { const q = new P(); const r = new P(); return f(y < 0. ? q : r, bump(q)); }
`,
      call: { fn: 't', args: [-1] },
      want: 18,
    },
    parameterDefault: {
      source: `"use typeshade";
class P { a: f32 = 3.; b: f32 = 8.; }
let A: P;
function w(): f32 { A.a = 8.; return 2.; }
function g(p: P = A, v: f32 = w()): f32 { return p.a * v + p.b; }
export function t(): f32 { A = new P(); return g(); }
`,
      call: { fn: 't', args: [] },
      want: 24,
    },
    narrowedUnion: {
      source: `"use typeshade";
class C1 { kind: 'a' = 'a'; r: f32 = 0.; }
class C2 { kind: 'b' = 'b'; s: f32 = 0.; }
function up(c: C1 | C2): f32 { if (c.kind === 'a') { c.r += 10.; } return 2.; }
function g(c: C1 | C2, v: f32): f32 { if (c.kind === 'a') { return c.r + v; } return v; }
export function t(x: f32): f32 { let c: C1 | C2 = new C1(); if (c.kind === 'a') { c.r = x; } return g(c, up(c)); }
`,
      call: { fn: 't', args: [30] },
      want: 42,
      now: { value: [32] },
    },
    objectReplaced: {
      source: `"use typeshade";
class P { a: f32 = 2.; }
let A: P;
function w(): f32 { A = new P(); A.a = 7.; return 3.; }
function fw(p: P, v: f32): f32 { p.a = p.a + v; return p.a; }
export function t(): f32 { A = new P(); const r = fw(A, w()); return r * 100. + A.a; }
`,
      call: { fn: 't', args: [] },
      want: 507,
    },
    sameArmsConditional: {
      source: `"use typeshade";
class P { a: f32 = 3.; b: f32 = 8.; }
let A: P;
function w(): f32 { A.a += 10.; return 3.; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
export function t(): f32 { A = new P(); return f(true ? A : A, w()); }
`,
      call: { fn: 't', args: [] },
      want: 47,
    },
    hiddenDefault: {
      source: `"use typeshade";
class P { a: f32 = 3.; b: f32 = 8.; }
let A: P;
function ch(): f32 { A.a = 8.; return 5.; }
function d(p: P = A, v: f32 = ch()): f32 { return p.a * 100. + v; }
function g(A: P): f32 { return d(); }
export function t(): f32 { A = new P(); return g(new P()); }
`,
      call: { fn: 't', args: [] },
      want: 805,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
