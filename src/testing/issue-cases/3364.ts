import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    whileCondition: {
      source: `"use typeshade";
type F = (x: f32) => f32;
function A(x: f32): f32 { return x * 2.; }
function B(x: f32): f32 { return x + 3.; }
export function t(k: f32): f32 {
  const f: F = k > 0. ? A : B;
  let x = 1.;
  while (f(x) < 10.) { x += 1.; }
  return x;
}`,
      call: { fn: 't', args: [1] },
      want: 5,
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
    forCondition: {
      source: `"use typeshade";
type F = (x: f32) => f32;
function A(x: f32): f32 { return x * 2.; }
function B(x: f32): f32 { return x + 3.; }
export function t(k: f32): f32 {
  const f: F = k > 0. ? A : B;
  let x = 1.;
  for (; f(x) < 10.;) { x += 1.; }
  return x;
}`,
      call: { fn: 't', args: [1] },
      want: 5,
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
  },
} satisfies IssueCase;
