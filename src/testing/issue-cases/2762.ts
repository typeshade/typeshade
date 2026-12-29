import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function t(vi: u32): i32 { let s: i32 = 7; s /= (((-(5 | 0)) >> vi) >> (~(1 | 2))); return s; }
`,
      call: { fn: 't', args: [0] },
      want: -7,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
