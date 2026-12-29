import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function re(): void { ga = [5., 6.]; }
export function t(): f32 { const p = ga; re(); return p[0]; }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { value: [5] },
    },
  },
} satisfies IssueCase;
