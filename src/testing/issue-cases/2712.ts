import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function t(): i32 { let n = 0; for (let q = 7; q > 1; q /= 2) { n += 1; } return n; }
`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [2] },
    },
  },
} satisfies IssueCase;
