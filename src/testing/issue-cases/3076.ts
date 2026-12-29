import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    newOfClass: {
      source: `"use typeshade";
class Box { constructor(public v: f32) {} }
export function f(x: f32): f32 { return new Box<f32>(x).v; }
`,
      call: { fn: 'f', args: [3] },
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2558'] },
    },
    method: {
      source: `"use typeshade";
class C { m(y: f32): f32 { return y; } }
export function f(x: f32): f32 { return new C().m<f32>(x); }
`,
      call: { fn: 'f', args: [3] },
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2558'] },
    },
  },
} satisfies IssueCase;
