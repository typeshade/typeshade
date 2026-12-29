import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function f(x: f32): f32 { let s = x; s /= 4294967295.; return s; }
`,
      call: { fn: 'f', args: [4294967296] },
      want: 1,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
      wantByReading:
        'f32 rounds 4294967295 to 4294967296, so the quotient is exactly 1, while TypeScript divides in doubles.',
    },
    twoToThe31: {
      source: `"use typeshade";
export function f(x: f32): f32 { let s = x; s /= 2147483648.; return s; }
`,
      call: { fn: 'f', args: [4294967296] },
      want: 2,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    mathMax: {
      source: `"use typeshade";
export function f(x: f32): f32 { return f32(Math.max(x, 3000000000.)); }
`,
      call: { fn: 'f', args: [1] },
      want: 3000000000,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    mathMin: {
      source: `"use typeshade";
export function f(x: f32): f32 { return f32(Math.min(x, 4294967295.)); }
`,
      call: { fn: 'f', args: [2] },
      want: 2,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
