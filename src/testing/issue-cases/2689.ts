import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
let A: P;
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function h(A: P): f32 { return bump(A); }
function g(A: P): f32 { return h(A); }
export function t(): f32 { const q = new P(); return g(q); }
`,
      call: { fn: 't', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8074'], editor: ['typeshade TS8074'] },
    },
    capturedByLocalFunction: {
      source: `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
let A: P;
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function g(A: P): f32 { const k = () => bump(A); return k(); }
export function t(): f32 { const q = new P(); return g(q); }
`,
      call: { fn: 't', args: [] },
      want: 2,
    },
    recursive: {
      source: `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
let A: P;
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function h(A: P, n: i32): f32 { const v = bump(A); if (n > 0) { return h(A, n - 1); } return v; }
export function t(): f32 { const q = new P(); return h(q, 1); }
`,
      call: { fn: 't', args: [] },
      want: 3,
      now: { compiler: ['typeshade TS8074'], editor: ['typeshade TS8074'] },
    },
  },
} satisfies IssueCase;
