import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function a<T>(n: i32): f32 { if (n <= 0) { return 1.; } return a<T | f32>(n - 1); }
export function h(): f32 { return a<u32>(2); }
`,
      call: { fn: 'h', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8031'], editor: ['typeshade TS8031'] },
    },
  },
} satisfies IssueCase;
