import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    ctorLiteral: {
      source: `"use typeshade";
interface Q { y: f32 }
interface H { q: Q }
let m: Q = { y: 1. };
class C { h: H; constructor(h: H = { q: m }) { this.h = h; } }
export function f(x: f32): f32 { m = { y: 1. }; const c = new C(); m.y = 5.; return c.h.q.y; }
`,
      call: { fn: 'f', args: [1] },
      want: 5,
      now: { value: [1] },
    },
    ctorObject: {
      source: `"use typeshade";
interface Q { y: f32 }
let m: Q = { y: 1. };
class C { q: Q; constructor(q: Q = m) { this.q = q; } }
export function f(x: f32): f32 { m = { y: 1. }; const c = new C(); m.y = 5.; return c.q.y; }
`,
      call: { fn: 'f', args: [1] },
      want: 5,
      now: { value: [1] },
    },
    ctorObjectBack: {
      source: `"use typeshade";
interface Q { y: f32 }
let m: Q = { y: 1. };
class C { q: Q; constructor(q: Q = m) { this.q = q; } }
export function f(x: f32): f32 { m = { y: 1. }; const c = new C(); c.q.y = 5.; return m.y; }
`,
      call: { fn: 'f', args: [1] },
      want: 5,
      now: { value: [1] },
    },
    ctorProperty: {
      source: `"use typeshade";
interface Q { y: f32 }
let m: Q = { y: 1. };
class C { constructor(public q: Q = m) {} }
export function f(x: f32): f32 { m = { y: 1. }; const c = new C(); m.y = 5.; return c.q.y; }
`,
      call: { fn: 'f', args: [1] },
      want: 5,
      now: { value: [1] },
    },
    ctorSuper: {
      source: `"use typeshade";
interface Q { y: f32 }
let m: Q = { y: 1. };
class A { q: Q; constructor(q: Q = m) { this.q = q; } }
class B extends A { constructor() { super(); } }
export function f(x: f32): f32 { m = { y: 1. }; const b = new B(); m.y = 5.; return b.q.y; }
`,
      call: { fn: 'f', args: [1] },
      want: 5,
      now: { value: [1] },
    },
    ctorConst: {
      source: `"use typeshade";
interface Q { y: f32 }
const M: Q = { y: 1. };
class C { q: Q; constructor(q: Q = M) { this.q = q; } }
export function f(x: f32): f32 { const a = new C(); a.q.y = 5.; const r = new C().q.y; a.q.y = 1.; return r; }
`,
      call: { fn: 'f', args: [1] },
      want: 5,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
