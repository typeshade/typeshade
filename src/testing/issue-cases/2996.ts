import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    arrayElement: {
      source: `"use typeshade";
type A = { kind: "a"; r: f32 };
type B = { kind: "b"; w: f32 };
type Shape = A | B;
export function f(): f32 {
  const q: array<Shape, 2> = [{ kind: "a", r: 3. }, { kind: "b", w: 5. }];
  let r: f32 = 1.;
  switch (q[1].kind) { case "a": r = 10.; break; case "b": r = 20.; break; }
  return r;
}
`,
      call: { fn: 'f', args: [] },
      want: 20,
      now: { value: [1] },
    },
    callResult: {
      source: `"use typeshade";
type A = { kind: "a"; r: f32 };
type B = { kind: "b"; w: f32 };
type Shape = A | B;
function mk(r: f32): Shape { return { kind: "a", r: r }; }
export function f(): f32 {
  let r: f32 = 1.;
  switch (mk(1.).kind) { case "a": r = 10.; break; case "b": r = 20.; break; }
  return r;
}
`,
      call: { fn: 'f', args: [] },
      want: 10,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
