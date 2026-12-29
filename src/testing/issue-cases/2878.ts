import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function m(a, b: f32 = 4.): f32 { return f32(a) + b; }
export function h(x: f32): f32 { return m(x, undefined); }
`,
      call: { fn: 'h', args: [2] },
      want: 6,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    staticMethod: {
      source: `"use typeshade";
class B { static m(a, b: f32 = 4.): f32 { return f32(a) + b; } }
export function h(x: f32): f32 { return B.m(x, undefined); }
`,
      call: { fn: 'h', args: [2] },
      want: 6,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
