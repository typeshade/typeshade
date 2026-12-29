import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    otherVariableName: {
      source: `"use typeshade";
const h = function q(n: i32): i32 { return n <= 1 ? 1 : n * q(n - 1); };
export function f(n: i32): i32 { return h(n); }
`,
      call: { fn: 'f', args: [5] },
      want: 120,
      now: { compiler: ['typeshade TS8004'], editor: ['typeshade TS8004'] },
    },
    ownNameReadAsValue: {
      source: `"use typeshade";
function ap(g: (n: i32) => i32, n: i32): i32 { return g(n); }
const h = function q(n: i32): i32 { return n <= 1 ? 1 : n * ap(q, n - 1); };
export function f(n: i32): i32 { return h(n); }
`,
      call: { fn: 'f', args: [5] },
      want: 120,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    underAsAtTop: {
      source: `"use typeshade";
const q = function q(n: i32): i32 { return n <= 1 ? 1 : n * q(n - 1); } as (n: i32) => i32;
export function f(n: i32): i32 { return q(n); }
`,
      call: { fn: 'f', args: [5] },
      want: 120,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    throughInnerArrow: {
      source: `"use typeshade";
export function f(n: i32): i32 {
  const q = function q(n: i32): i32 { const w = (m: i32): i32 => (m <= 0 ? 1 : q(m - 1) + 1); return w(n); };
  return q(n);
}
`,
      call: { fn: 'f', args: [3] },
      want: 4,
      now: { compiler: ['typeshade TS8022'], editor: ['typeshade TS8022'] },
    },
    otherNameInFunction: {
      source: `"use typeshade";
export function f(n: i32): i32 {
  const h = function q(n: i32): i32 { return n <= 1 ? 1 : n * q(n - 1); };
  return h(n);
}
`,
      call: { fn: 'f', args: [5] },
      want: 120,
      now: { compiler: ['typeshade TS8004'], editor: ['typeshade TS8004'] },
    },
    ownNameHeldByConst: {
      source: `"use typeshade";
const h = function q(n: i32): i32 { const r = q; return n <= 1 ? 1 : n * r(n - 1); };
export function f(n: i32): i32 { return h(n); }
`,
      call: { fn: 'f', args: [5] },
      want: 120,
      now: { compiler: ['typeshade TS8022'], editor: ['typeshade TS8022'] },
    },
  },
} satisfies IssueCase;
