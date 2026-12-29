import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class B { m(x, y?: f32): f32 { return f32(x) + (y ?? 2.); } }
export function t(): f32 { return new B().m(u32(1)); }`,
      call: { fn: 't', args: [] },
      want: 3,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    optionalGiven: {
      source: `"use typeshade";
class B { m(x, y?: f32): f32 { return f32(x) + (y ?? 2.); } }
export function t(): f32 { return new B().m(u32(1), 5.); }`,
      call: { fn: 't', args: [] },
      want: 6,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    staticMethod: {
      source: `"use typeshade";
class B { static m(x, y?: f32): f32 { return f32(x) + (y ?? 2.); } }
export function t(): f32 { return B.m(u32(1)); }`,
      call: { fn: 't', args: [] },
      want: 3,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
