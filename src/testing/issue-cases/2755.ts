import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
interface S { m(): f32 }
interface AB { a: S; w(): void }
function mab(): AB { const p = new P(); return { a: { m(): f32 { return p.x; } }, w(): void { p.x = 5.; } }; }
function f(): f32 { const o = mab(); o.w(); return o.a.m(); }
`,
      call: { fn: 'f', args: [] },
      want: 5,
    },
  },
} satisfies IssueCase;
