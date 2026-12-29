import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function f(): u32 { let s: u32 = 0; for (var i: u32 = 0; i < 4; i++) { s += i; } return s; }
`,
      want: { refused: ['typeshade TS8013'] },
      now: { compiler: [], editor: [] },
    },
  },
} satisfies IssueCase;
