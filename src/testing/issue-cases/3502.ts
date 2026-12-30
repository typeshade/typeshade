import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    afterAStatement: {
      source: `"use typeshade";
function g(y: f32): f32 { return y * 100.; }
export function f(x: f32): f32 {
  let t = 0.;
  let c = 0;
  const s = (y: f32): f32 => y * 2.;
  while (c < 1) { c++; const s = g; t += s(1.); }
  t += s(1.);
  return t;
}`,
      call: { fn: 'f', args: [1] },
      want: 102,
      now: { value: [200] },
    },
    firstStatement: {
      source: `"use typeshade";
function g(y: f32): f32 { return y * 100.; }
export function f(x: f32): f32 {
  let t = 0.;
  let c = 0;
  const s = (y: f32): f32 => y * 2.;
  while (c < 1) { const s = g; t += s(1.); c++; }
  t += s(1.);
  return t;
}`,
      call: { fn: 'f', args: [1] },
      want: 102,
      now: { value: [200] },
    },
  },
} satisfies IssueCase;
