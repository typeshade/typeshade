import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    functionInAField: {
      source: `"use typeshade";
class Q {
  k: array<f32, 2> = [3., 4.];
  set = (x: f32): Q => { this.k[0] = x; return this; };
}
export function f(x: f32): f32 {
  const p = new Q();
  const s = p.set(5.).k;
  p.k = [8., 9.];
  return s[0];
}`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8099'] },
    },
    nestedObject: {
      source: `"use typeshade";
class Q {
  k: array<f32, 2> = [3., 4.];
  set = (x: f32): Q => { this.k[0] = x; return this; };
}
class H { q: Q = new Q(); }
export function f(x: f32): f32 {
  const h = new H();
  const s = h.q.set(5.).k;
  h.q.k = [8., 9.];
  return s[0];
}`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8099'] },
    },
    wholeObjectReplaced: {
      source: `"use typeshade";
class Q {
  k: array<f32, 2> = [3., 4.];
  set = (x: f32): Q => { this.k[0] = x; return this; };
}
export function f(x: f32): f32 {
  let p = new Q();
  const s = p.set(5.).k;
  p = new Q();
  return s[0];
}`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8099'] },
    },
    inALoop: {
      source: `"use typeshade";
class Q {
  k: array<f32, 2> = [3., 4.];
  set = (x: f32): Q => { this.k[0] = x; return this; };
}
export function f(x: f32): f32 {
  const p = new Q();
  let t = 0.;
  for (let i = 0; i < 2; i++) {
    const s = p.set(5.).k;
    p.k = [8., 9.];
    t += s[0];
  }
  return t;
}`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8099'] },
    },
    abstractMethod: {
      source: `"use typeshade";
abstract class A {
  k: array<f32, 2> = [1., 2.];
  abstract me(): A;
  go(): f32 { const s = this.me().k; this.k = [8., 9.]; return s[0]; }
}
class B extends A {
  n: f32 = 1.;
  me(): B { this.k[0] = 5.; return this; }
}
export function f(x: f32): f32 {
  const b = new B();
  return b.go();
}`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8099'] },
    },
    abstractMethodAndACallThatReplaces: {
      source: `"use typeshade";
abstract class A {
  k: array<f32, 2> = [1., 2.];
  abstract me(): A;
  rep(): void { this.k = [8., 9.]; }
  go(): f32 { const s = this.me().k; this.rep(); return s[0]; }
}
class B extends A {
  n: f32 = 1.;
  me(): B { this.k[0] = 5.; return this; }
}
export function f(x: f32): f32 {
  const b = new B();
  return b.go();
}`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
