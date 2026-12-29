import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function g(f: (p: f32) => f32, k: f32 = 2.): f32 { return f(1.) + k; }
export function h(x: f32): f32 { let c = x; c += 1.; return g((p) => p * c, undefined); }
`,
      call: { fn: 'h', args: [2] },
      want: 5,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    localFunction: {
      source: `"use typeshade";
export function h(x: f32): f32 { let c = x; c += 1.; function g(f: (p: f32) => f32, k: f32 = 2.): f32 { return f(1.) + k; } return g((p) => p * c, undefined); }
`,
      call: { fn: 'h', args: [2] },
      want: 5,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    namespaceFunction: {
      source: `"use typeshade";
namespace N { export function g(f: (p: f32) => f32, k: f32 = 2.): f32 { return f(1.) + k; } }
export function h(x: f32): f32 { let c = x; c += 1.; return N.g((p) => p * c, undefined); }
`,
      call: { fn: 'h', args: [2] },
      want: 5,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    undefinedFirst: {
      source: `"use typeshade";
function g(k: f32 = 2., f: (p: f32) => f32): f32 { return f(1.) + k; }
export function h(x: f32): f32 { return g(undefined, (p) => p * 3.); }
`,
      call: { fn: 'h', args: [0] },
      want: 5,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
