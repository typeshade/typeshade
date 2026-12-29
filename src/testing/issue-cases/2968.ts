import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
let g: array<f32, 2> = [0., 0.];
function r(b: array<f32, 2>): void { g[0] += 1.; g[1] = b[0]; }
export function t(x: f32): f32 { g = [x, 0.]; r(g); return g[0] * 10. + g[1]; }
`,
      call: { fn: 't', args: [1] },
      want: { refused: ['typeshade TS8074'] },
    },
  },
} satisfies IssueCase;
