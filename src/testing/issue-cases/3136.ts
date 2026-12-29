import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    i32FromF32: {
      source: `"use typeshade";
export function f(): f32 { let q: i32 = f32(3.); return f32(q); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [3] },
    },
    i32FromU32: {
      source: `"use typeshade";
export function f(): f32 { let q: i32 = u32(3); return f32(q); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [3] },
    },
    u32FromI32: {
      source: `"use typeshade";
export function f(): f32 { let q: u32 = i32(3); return f32(q); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [3] },
    },
    moduleF32FromI32: {
      source: `"use typeshade";
const K: f32 = i32(3);
export function f(): f32 { return f32(K); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [3] },
    },
    moduleI32FromF32: {
      source: `"use typeshade";
const K: i32 = f32(3.);
export function f(): f32 { return f32(K); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [3] },
    },
    moduleI32FromU32: {
      source: `"use typeshade";
const K: i32 = u32(3);
export function f(): f32 { return f32(K); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [3] },
    },
    moduleU32FromI32: {
      source: `"use typeshade";
const K: u32 = i32(3);
export function f(): f32 { return f32(K); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [3] },
    },
  },
} satisfies IssueCase;
