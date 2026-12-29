import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    optionalArgument: {
      source: `"use typeshade";
class A { m(a: f32 = 1.): f32 { return a; } }
class B extends A { m(a: f32 = 5.): f32 { return a; } }
function pick(k: f32): A { if (k > 2.) { return new B(); } return new A(); }
function mm(k: f32): f32 | undefined { return k > 0. ? k : undefined; }
export function t(x: f32): f32 { const o = mm(-1.); return pick(x).m(o); }`,
      call: { fn: 't', args: [3] },
      want: 5,
      now: { value: [1] },
    },
    writtenUndefined: {
      source: `"use typeshade";
class A { m(a: f32 = 1.): f32 { return a; } }
class B extends A { m(a: f32 = 5.): f32 { return a; } }
function pick(k: f32): A { if (k > 2.) { return new B(); } return new A(); }
function mm(k: f32): f32 | undefined { return k > 0. ? k : undefined; }
export function t(x: f32): f32 { const o = mm(-1.); return pick(x).m(undefined); }`,
      call: { fn: 't', args: [3] },
      want: 5,
      now: { value: [1] },
    },
    argumentLeftOut: {
      source: `"use typeshade";
class A { m(a: f32 = 1.): f32 { return a; } }
class B extends A { m(a: f32 = 5.): f32 { return a; } }
function pick(k: f32): A { if (k > 2.) { return new B(); } return new A(); }
function mm(k: f32): f32 | undefined { return k > 0. ? k : undefined; }
export function t(x: f32): f32 { const o = mm(-1.); return pick(x).m(); }`,
      call: { fn: 't', args: [3] },
      want: 5,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
