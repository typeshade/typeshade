import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function wr(xs: array<f32, 2>): f32 { xs[1] = 5; return 1; }
function s(ga: array<f32, 2>): f32 { ga = [wr(ga), 1]; return ga[0]; }
export function t(x: f32): f32 { const q: array<f32, 2> = [x, 3]; const r = s(q); return q[1] + r * 100; }
`,
      call: { fn: 't', args: [3] },
      want: { refused: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
