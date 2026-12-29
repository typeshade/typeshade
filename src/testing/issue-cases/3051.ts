import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    inheritedField: {
      source: `"use typeshade";
let ga: array<f32, 2>;
class B { a: array<f32, 2> = [1., 2.]; }
class D extends B { dup(): array<f32, 2> { return this.a.slice(); } }
class O { a: f32 = 1.; }
export function t(x: f32, y: f32): f32 {
  ga = [0., 0.]; const o = new O(); const r = new D(); r.a[0] = x;
  [ga[1], ga[0]] = r.dup();
  return ga[0] * 10. + ga[1] + o.a;
}
`,
      call: { fn: 't', args: [3, 0] },
      want: 24,
    },
    genericClassField: {
      source: `"use typeshade";
let ga: array<f32, 2>;
class G<T> { a: array<T, 2>; constructor(p: T, q: T) { this.a = [p, q]; } dup(): array<T, 2> { return this.a.slice(); } }
export function t(x: f32, y: f32): f32 {
  ga = [0., 0.]; const r = new G<f32>(x, 2.);
  [ga[1], ga[0]] = r.dup();
  return ga[0] * 10. + ga[1];
}
`,
      call: { fn: 't', args: [3, 0] },
      want: 23,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
