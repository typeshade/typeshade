import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function zz(x: f32): f32 { return x + 1.; }
export function g(x: f32): f32 { const fs = [zz, zz]; const f32 = fs[0]; return f32(x); }
`,
      call: { fn: 'g', args: [1] },
      want: 2,
      now: { compiler: [], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
