import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function h(i: i32): f32 { const row = Math.floor(i / 8); return f32(row); }
`,
      call: { fn: 'h', args: [17] },
      want: 2,
      now: { compiler: ['typeshade TS8036'], editor: ['typeshade TS8036'] },
    },
    negativeQuotient: {
      source: `"use typeshade";
export function h(i: i32): f32 { const row = Math.floor(i / 8); return f32(row); }
`,
      call: { fn: 'h', args: [-1] },
      want: -1,
      now: { compiler: ['typeshade TS8036'], editor: ['typeshade TS8036'] },
    },
    unsignedIndex: {
      source: `"use typeshade";
export function h(i: u32): f32 { const xs: array<f32, 2> = [1, 2]; return xs[Math.floor(i / 4)]; }
`,
      call: { fn: 'h', args: [5] },
      want: 2,
      now: { compiler: ['typeshade TS8036'], editor: ['typeshade TS8036'] },
    },
    loopCounter: {
      source: `"use typeshade";
export function h(): f32 { let s = 0.; for (let i = 0; i < 6; i++) { const r = Math.floor(i / 4); s += f32(r); } return s; }
`,
      call: { fn: 'h', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    loopCounterIndex: {
      source: `"use typeshade";
export function h(): f32 { const xs: array<f32, 2> = [1, 2]; let s = 0.; for (let i = 0; i < 6; i++) { s += xs[Math.floor(i / 4)]; } return s; }
`,
      call: { fn: 'h', args: [] },
      want: 8,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
