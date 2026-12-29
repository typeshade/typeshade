import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
const F: f32 = 0.13;
function t(x: i32): i32 { const K = i32(F * 900.0); switch (x) { case K: return 1; default: return 0; } }
export function k(): i32 { const K = i32(F * 900.0); return K; }
export function h(): i32 { return t(k()); }
`,
      call: { fn: 'h', args: [] },
      want: 1,
      now: { value: [0] },
    },
    caseLabel: {
      source: `"use typeshade";
const F: f32 = 0.13;
function t(x: i32): i32 { const K = i32(F * 900.0); switch (x) { case K: return 1; default: return 0; } }
export function h(): i32 { return t(116); }
`,
      call: { fn: 'h', args: [] },
      want: 1,
      now: { value: [0] },
      wantByReading:
        'F is an f32, so the label owes f32 arithmetic (Rules 1.3 and 6.3), where K is 116 and not the 117 of TypeScript doubles.',
    },
  },
} satisfies IssueCase;
