import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
let g: P;
class W { p: P = g; }
function f(): f32 { g = new P(); const w = new W(); g.x = 5.; return w.p.x; }
`,
      call: { fn: 'f', args: [] },
      want: 5,
      now: { value: [1] },
    },
    earlierFieldOfTheObject: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
class W { a: P = new P(); b: P = this.a; }
export function f(): f32 { const w = new W(); w.a.x = 5.; return w.b.x; }`,
      call: { fn: 'f', args: [] },
      want: 5,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
