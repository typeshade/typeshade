import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    method: {
      source: `"use typeshade";
class A { g(): 'a' | 'b' { return 'a'; } }
class B extends A { g(): 'b' { return 'b'; } }
export function f(x: f32): f32 {
  const o: A = x > 0. ? new B() : new A();
  return o.g() === 'b' ? 1. : 2.;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [2] },
    },
    getter: {
      source: `"use typeshade";
class A { get k(): 'a' | 'b' { return 'a'; } }
class B extends A { get k(): 'b' { return 'b'; } }
export function f(x: f32): f32 {
  const o: A = x > 0. ? new B() : new A();
  return o.k === 'b' ? 1. : 2.;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [2] },
    },
    parameter: {
      source: `"use typeshade";
class A { g(k: 'b'): f32 { return 3.; } }
class B extends A { g(k: 'a' | 'b'): f32 { return k === 'b' ? 1. : 2.; } }
export function f(x: f32): f32 {
  const o: A = x > 0. ? new B() : new A();
  return o.g('b');
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [2] },
    },
    listResult: {
      source: `"use typeshade";
class A { g(): array<'a' | 'b', 1> { return ['a']; } }
class B extends A { g(): array<'b', 1> { return ['b']; } }
export function f(x: f32): f32 {
  const o: A = x > 0. ? new B() : new A();
  return o.g()[0] === 'b' ? 1. : 2.;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [2] },
    },
    spread: {
      source: `"use typeshade";
interface N { k: 'b' }
interface W { k: 'a' | 'b' }
export function f(x: f32): f32 {
  const n: N = { k: 'b' };
  const w: W = { ...n };
  return w.k === 'b' ? 1. : 2.;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [2] },
    },
    spreadOfAList: {
      source: `"use typeshade";
interface N { k: array<'b', 1> }
interface W { k: array<'a' | 'b', 1> }
export function f(x: f32): f32 { const n: N = { k: ['b'] }; const w: W = { ...n }; return w.k[0] === 'b' ? 1. : 2.; }
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [2] },
    },
  },
} satisfies IssueCase;
