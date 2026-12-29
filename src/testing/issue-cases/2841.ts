import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
const FLIP: bool = false;
export function h(): i32 { return !FLIP ? 1 : 2; }
`,
      call: { fn: 'h', args: [] },
      want: 1,
      now: { value: [2] },
    },
    equalsFalse: {
      source: `"use typeshade";
const FLIP: bool = false;
export function h(): i32 { return FLIP == false ? 1 : 2; }
`,
      call: { fn: 'h', args: [] },
      want: 1,
      now: { value: [2] },
    },
    equalsTrue: {
      source: `"use typeshade";
const FLIP: bool = true;
export function h(): i32 { return FLIP == true ? 1 : 2; }
`,
      call: { fn: 'h', args: [] },
      want: 1,
      now: { value: [2] },
    },
  },
} satisfies IssueCase;
