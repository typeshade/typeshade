import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class C1 { y: f32 = 1.; g(): number; g() { return 3000000000 | 0; } }
export function h(x: f32): f32 { const o = new C1(); return f32(o.g()); }
`,
      call: { fn: 'h', args: [0] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [3000000000] },
    },
    staticMethod: {
      source: `"use typeshade";
class C1 { y: f32 = 1.; static g(): number; static g() { return 3000000000 | 0; } }
export function h(x: f32): f32 { return f32(C1.g()); }
`,
      call: { fn: 'h', args: [0] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [3000000000] },
    },
  },
} satisfies IssueCase;
