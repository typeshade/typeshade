import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class C { static K = 5; }
export function t(ii: i32): i32 { let z: i32 = C.K; C.K /= 2; return C.K > ii ? 1 : 0; }
`,
      call: { fn: 't', args: [2] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [0] },
    },
    returnsTheField: {
      source: `"use typeshade";
class C { static K = 5; }
export function t(ii: i32): i32 { let z: i32 = C.K; C.K /= 2; return C.K; }
`,
      call: { fn: 't', args: [2] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [2] },
    },
  },
} satisfies IssueCase;
