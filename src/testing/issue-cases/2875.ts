import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
const MASK = 127;
export function t(x: f32): f32 { const w = u32(x); return f32(w & MASK); }
`,
      call: { fn: 't', args: [200] },
      want: 72,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    computedConstant: {
      source: `"use typeshade";
const MASK = (1 << 7) - 1;
export function t(x: f32): f32 { const w = u32(x); return f32(w & MASK); }
`,
      call: { fn: 't', args: [200] },
      want: 72,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    comparison: {
      source: `"use typeshade";
const MASK = 127;
export function t(x: f32): f32 { const w = u32(x); return (w & MASK) == 3 ? 1. : 0.; }
`,
      call: { fn: 't', args: [131] },
      want: 1,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
