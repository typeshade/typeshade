import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
const xs = [3000000000 | 0];
export function h(x: f32): f32 { let ys = xs; ys = [1 & 3]; return f32(~ys[0]); }
`,
      call: { fn: 'h', args: [0] },
      want: { refused: ['typeshade TS8003'] },
    },
    division: {
      source: `"use typeshade";
const xs = [7 & 7];
export function h(x: f32): f32 { let ys = xs; ys = [5 & 3]; return f32(ys[0] / 2); }
`,
      call: { fn: 'h', args: [0] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [0] },
    },
  },
} satisfies IssueCase;
