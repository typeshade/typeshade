import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class P { a: f32 = 1; }
let A: P;
function w(): f32 { A.a = 9; return 0; }
function d(v: P): f32 { w(); return v.a; }
export function t(x: f32): f32 { A = new P(); A.a = x; return d(A); }
`,
      call: { fn: 't', args: [3] },
      want: { refused: ['typeshade TS8074'] },
    },
    defaultParameter: {
      source: `"use typeshade";
class P { a: f32 = 1; }
let A: P;
function w(): f32 { A.a = 9; return 0; }
function d(i: f32, v: P = A): f32 { w(); return v.a; }
export function t(x: f32): f32 { A = new P(); A.a = x; return d(1); }
`,
      call: { fn: 't', args: [3] },
      want: { refused: ['typeshade TS8074'] },
    },
  },
} satisfies IssueCase;
