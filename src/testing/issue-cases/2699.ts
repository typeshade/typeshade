import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    genericCallOfNamespaceFunction: {
      source: `"use typeshade";
namespace N { export function k(): f32 { return 2.; } }
function ap<T>(f: () => T): T { return f(); }
export function t(): f32 { return ap(N.k); }
`,
      call: { fn: 't', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    heldUntypedInteger: {
      source: `"use typeshade";
namespace N { export function k() { return 5 & 3; } }
export function t(): f32 { const g = N.k; return f32(g()); }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    parenthesizedNamespace: {
      source: `"use typeshade";
namespace N { export function k(x: f32): f32 { return x + 1.; } }
export function t(x: f32): f32 { return (N).k(x); }
`,
      call: { fn: 't', args: [2] },
      want: 3,
      now: { compiler: ['typeshade TS8022'], editor: ['typeshade TS8022'] },
    },
    parenthesizedInnerNamespace: {
      source: `"use typeshade";
namespace A { export namespace N { export function k(x: f32): f32 { return x + 1.; } } }
export function t(x: f32): f32 { return (A.N).k(x); }
`,
      call: { fn: 't', args: [2] },
      want: 3,
      now: { compiler: ['typeshade TS8022'], editor: ['typeshade TS8022'] },
    },
    handedWithNoParameterType: {
      source: `"use typeshade";
namespace N { export function k(v) { return v + 1; } }
function ap(f: (v: i32) => i32): i32 { return f(4); }
export function t(): i32 { return ap(N.k); }
`,
      call: { fn: 't', args: [] },
      want: 5,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    heldWithNoParameterType: {
      source: `"use typeshade";
namespace N { export function k(v) { return v + 1; } }
export function t(): i32 { const g: (v: i32) => i32 = N.k; return g(4); }
`,
      call: { fn: 't', args: [] },
      want: 5,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    unknownNameInBody: {
      source: `"use typeshade";
namespace N { export function k(y: f32) { return zz; } }
function ap(f: (y: f32) => f32, x: f32): f32 { return f(x); }
export function t(x: f32): f32 { return ap(N.k, x); }
`,
      want: { refused: ['typeshade TS8022'] },
      now: {
        compiler: ['typeshade TS8022', 'typeshade TS8099'],
        editor: ['typeshade TS8022', 'typeshade TS8099'],
      },
    },
  },
} satisfies IssueCase;
