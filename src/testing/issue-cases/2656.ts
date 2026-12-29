import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class P { a: f32 = 1.; }
let A: P;
function r(): f32 { A = new P(); return 9.; }
export function t(): f32 { A = new P(); A.a = r(); return A.a; }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    compound: {
      source: `"use typeshade";
class P { a: f32 = 1.; }
let A: P;
function r(): f32 { A = new P(); return 11.; }
export function t(): f32 { A = new P(); A.a += r(); return A.a; }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    methodReceiver: {
      source: `"use typeshade";
class P { a: f32 = 4.; set(v: f32): void { this.a = v + 3.; } }
let Q: P;
function r(): f32 { Q = new P(); return 9.; }
export function t(): f32 { Q = new P(); Q.set(r()); return Q.a; }
`,
      call: { fn: 't', args: [] },
      want: 4,
    },
  },
} satisfies IssueCase;
