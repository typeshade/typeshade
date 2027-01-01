import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    compound: {
      source: `"use typeshade";
function mk(x: f32): f32 | undefined { return x > 0. ? x : undefined; }
export function f(x: f32): f32 {
  let r = mk(x);
  if (r !== undefined) { r += 1.; return r; }
  return 0.;
}
`,
      call: { fn: 'f', args: [1] },
      want: 2,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    increment: {
      source: `"use typeshade";
function mk(x: f32): f32 | undefined { return x > 0. ? x : undefined; }
export function f(x: f32): f32 {
  let r = mk(x);
  if (r !== undefined) { r++; return r; }
  return 0.;
}
`,
      call: { fn: 'f', args: [1] },
      want: 2,
      now: {
        compiler: ['typeshade TS8003', 'typeshade TS8018'],
        editor: ['typeshade TS8003', 'typeshade TS8018'],
      },
    },
    nullType: {
      source: `"use typeshade";
function mk(x: f32): f32 | null { return x > 0. ? x : null; }
export function f(x: f32): f32 {
  let r = mk(x);
  if (r !== null) { r *= 2.; return r; }
  return 0.;
}
`,
      call: { fn: 'f', args: [1] },
      want: 2,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
