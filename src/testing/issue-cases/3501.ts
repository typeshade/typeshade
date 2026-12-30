import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    counter: {
      source: `"use typeshade";
export function f(x: f32): f32 {
  let t = 0.;
  for (var i = 0; i < 3; i++) {
    for (var i = 0; i < 2; i++) { t += 1.; }
  }
  return t;
}`,
      call: { fn: 'f', args: [1] },
      want: 2,
      now: { value: [6] },
    },
    number: {
      source: `"use typeshade";
export function f(x: f32): f32 {
  let t = 0.;
  let i = 0;
  for (var n = 1.; i < 2; i++) {
    let j = 0;
    for (var n = 5.; j < 1; j++) { t += n; }
    t += n;
  }
  return t;
}`,
      call: { fn: 'f', args: [1] },
      want: 20,
      now: { value: [12] },
    },
  },
} satisfies IssueCase;
