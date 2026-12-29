import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class A { readonly kind: "a" = "a"; x: f32 = 1.; }
class B { readonly kind: "b" = "b"; y: f32 = 2.; }
type S = A | B;
export function f(): f32 {
  const ss: array<S, 2> = [new A(), new B()];
  let r: f32 = 0.;
  switch (ss[0].kind) { case "a": r = 1.; break; default: r = 2.; }
  return r;
}
`,
      call: { fn: 'f', args: [] },
      want: 1,
      now: { value: [0] },
    },
  },
} satisfies IssueCase;
