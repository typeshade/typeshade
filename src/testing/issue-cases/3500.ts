import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    abstractMethod: {
      source: `"use typeshade";
abstract class A {
  k: array<f32, 2> = [1., 2.];
  abstract me(): A;
  go(): f32 { this.k[1] = 3.; const s = this.me().k; s[0] = 6.; return s[0]; }
}
class B extends A { n: f32 = 0.; me(): B { this.k[1] = 5.; return this; } }
class C extends A { b: B = new B(); me(): B { return this.b; } }
export function f(x: f32): f32 {
  const c = new C();
  return c.go();
}`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8099'] },
    },
    overriddenMethod: {
      source: `"use typeshade";
class A {
  k: array<f32, 2> = [1., 2.];
  me(): A { return this; }
  go(): f32 { this.k[1] = 3.; const s = this.me().k; s[0] = 6.; return s[0]; }
}
class B extends A { n: f32 = 0.; override me(): B { this.k[1] = 5.; return this; } }
class C extends A { b: B = new B(); override me(): B { return this.b; } }
export function f(x: f32): f32 {
  const c = new C();
  return c.go();
}`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
