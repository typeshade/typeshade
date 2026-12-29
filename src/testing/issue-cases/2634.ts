import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function g() { return 5 & 3; }
const f = g;
export function h(x: f32): f32 { return f32(f() / 2); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    arrayElement: {
      source: `"use typeshade";
export function h(x: f32): f32 { const xs = [5 & 3, 7 & 7]; return f32(xs[1] / 2); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
  },
} satisfies IssueCase;
