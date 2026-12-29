import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
enum E { B = 1 << 30 }
export function t(): i32 { const k: i32 = E.B + E.B; return k; }
`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
    floatConversion: {
      source: `"use typeshade";
enum E { B = 1 << 30 }
export function t(): f32 { return f32(E.B + E.B); }
`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
    comparison: {
      source: `"use typeshade";
enum E { B = 1 << 30 }
export function t(): i32 { return E.B * 2 > 0 ? 1 : 0; }
`,
      call: { fn: 't', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [0] },
    },
  },
} satisfies IssueCase;
