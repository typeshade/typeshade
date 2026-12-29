import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function ap(f: (a: u32) => u32, x: u32): u32 { return f(x); }
class A { static m<T>(x: T): T { return x; } }
export function t(): f32 { return f32(ap(A.m, u32(3))); }
`,
      call: { fn: 't', args: [] },
      want: 3,
    },
    twoInstances: {
      source: `"use typeshade";
function ap(f: (a: u32) => u32, x: u32): u32 { return f(x); }
function ag(f: (a: f32) => f32, x: f32): f32 { return f(x); }
class A { static m<T>(x: T): T { return x; } }
export function t(): f32 { return f32(ap(A.m, u32(3))) + ag(A.m, 0.5); }
`,
      call: { fn: 't', args: [] },
      want: 3.5,
    },
  },
} satisfies IssueCase;
