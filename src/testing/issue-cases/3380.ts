import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function some(z: f32): f32 | undefined { return z > 0. ? z : undefined; }
export function t(x: f32): f32 {
  let m = 5.;
  const p = (a: f32 = m, b: f32): f32 => a + b;
  const o = some(x);
  return p(o, 1.);
}`,
      call: { fn: 't', args: [3] },
      want: 4,
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
    absentValue: {
      source: `"use typeshade";
function some(z: f32): f32 | undefined { return z > 0. ? z : undefined; }
export function t(x: f32): f32 {
  let m = 5.;
  const p = (a: f32 = m, b: f32): f32 => a + b;
  const o = some(x);
  return p(o, 1.);
}`,
      call: { fn: 't', args: [-3] },
      want: 6,
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
  },
} satisfies IssueCase;
