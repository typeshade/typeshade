import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    listOfBitTrees: {
      source: `"use typeshade";
export function t(): i32 { let a = [7 | 0, 6 | 0]; return a[0] / 2 > 3 ? 1 : 0; }
`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [0] },
    },
    elementDividedByZero: {
      source: `"use typeshade";
export function t(): i32 { let a = [5 | 0, 6 | 0]; return a[0] / 0; }
`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [5] },
    },
    enumMember: {
      source: `"use typeshade";
enum E { A = 7, Z = 0 }
export function t(): i32 { return E.A / 2 > 3 ? 1 : 0; }
`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [0] },
    },
  },
} satisfies IssueCase;
