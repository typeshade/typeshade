import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
let n: f32 = 0.;
function pl(a: f32): f32 { n += a; return a; }
function po(a: f32): f32 | undefined { n -= a; return a > 2. ? a : undefined; }
function m2(z: f32): (a: f32) => f32 | undefined { if (z > 2.) { return pl; } return po; }
export function t(): f32 {
  n = 0.;
  const a = m2(4.)(2.); const b = m2(1.)(2.);
  return n + (a ?? 100.);
}
`,
      call: { fn: 't', args: [] },
      want: 2,
    },
    onlyNarrowerResults: {
      source: `"use typeshade";
function pa(a: f32): f32 { return a; }
function mn(z: f32): (a: f32) => f32 | null { return pa; }
export function t(x: f32): f32 { return mn(x)(2.) ?? 9.; }`,
      call: { fn: 't', args: [1] },
      want: 2,
    },
  },
} satisfies IssueCase;
