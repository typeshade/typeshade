import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function sq(p: f32): f32 { return p * p; }
function g(h: (p: f32) => f32): f32 { const q = (z: f32 = 4.): f32 => h(z); return q(); }
export function f(): f32 { return g(sq); }
`,
      call: { fn: 'f', args: [] },
      want: 16,
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
  },
} satisfies IssueCase;
