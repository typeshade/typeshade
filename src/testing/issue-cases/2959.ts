import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class H { constructor(public f: (y: f32) => f32) {} }
function sq(y: f32): f32 { return y * y; }
export function h(x: f32): f32 { const v = new H(sq); return v.f(3.); }
`,
      call: { fn: 'h', args: [5] },
      want: 9,
      now: { value: [0] },
    },
  },
} satisfies IssueCase;
