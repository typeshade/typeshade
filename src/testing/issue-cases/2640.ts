import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function sq(p: f32): f32 { return p * p; }
function w(h: (p: f32) => f32): f32 { return h(5.); }
function g(q: f32, k: f32 = w(sq)): f32 { return q + k; }
export function f(): f32 { return g(1.); }
`,
      call: { fn: 'f', args: [] },
      want: 26,
      now: { compiler: ['typeshade TS8020'], editor: ['typeshade TS8020'] },
    },
  },
} satisfies IssueCase;
