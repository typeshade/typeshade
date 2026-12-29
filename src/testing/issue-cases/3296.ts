import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function f(a: f32): f32 {
  let x = a + 1.;
  if (a > 0.) {
    a = a + x;
    let x = vec2(a, a);
    a = a + x.y;
  }
  return a + x;
}`,
      call: { fn: 'f', args: [1] },
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2448'] },
    },
    moduleConstantReadBeforeALocal: {
      source: `"use typeshade";
const c: f32 = 2.;
export function f(a: f32): f32 {
  let r = a + c;
  const c = 5.;
  return r + c;
}`,
      call: { fn: 'f', args: [1] },
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2448'] },
    },
  },
} satisfies IssueCase;
