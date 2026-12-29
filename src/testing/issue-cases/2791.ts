import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    whileLoop: {
      source: `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function g(x: f32): f32 { let k = 0; while (k < 2) { A = new P(); k += 1; } A.a = x; return A.a; }
export function t(x: f32, y: f32): f32 { A = new P(); return f(A, g(x)); }
`,
      call: { fn: 't', args: [3, 0] },
      want: 5,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    constantBound: {
      source: `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
const N: i32 = 2;
function g(x: f32): f32 { for (let i = 0; i < N; i++) { A = new P(); } A.a = x; return A.a; }
export function t(x: f32, y: f32): f32 { A = new P(); return f(A, g(x)); }
`,
      call: { fn: 't', args: [3, 0] },
      want: 5,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    loopWithBreak: {
      source: `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function f(p: P, v: f32): f32 { return p.a * v + p.b; }
let A: P;
function g(x: f32): f32 { for (let i = 0; i < 3; i++) { A = new P(); if (x > 2) { break; } } A.a = x; return A.a; }
export function t(x: f32, y: f32): f32 { A = new P(); return f(A, g(x)); }
`,
      call: { fn: 't', args: [3, 0] },
      want: 5,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
