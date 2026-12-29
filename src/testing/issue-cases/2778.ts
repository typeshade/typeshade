import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    missingMember: {
      source: `"use typeshade";
class A { constructor(public v: f32) {} }
class B extends A { constructor(v: f32, public w: f32) { super(v); } }
function g<Q extends A>(q: Q): f32 { return q.w; }
export function h(x: f32): f32 { return g(new B(x, 1.)); }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2339'] },
    },
    readThroughCall: {
      source: `"use typeshade";
class A { constructor(public v: f32) {} }
function id<T>(t: T): T { return t; }
function g<Q>(q: Q): f32 { return id(q).v; }
export function h(x: f32): f32 { return g(new A(x)); }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2339'] },
    },
  },
} satisfies IssueCase;
