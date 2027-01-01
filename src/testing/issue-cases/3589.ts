import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    list: {
      source: `"use typeshade";
function m(v: f32): f32 { return v; }
export function f(x: f32): f32 { const s = m(x); const [m, n] = [m(1.), 2.]; return m + s; }
`,
      want: { refused: 'any' },
      now: { throws: 'Maximum call stack size exceeded.' },
    },
    writes: {
      source: `"use typeshade";
let side: f32 = 0.;
function m(v: f32): f32 { side += v; return side; }
export function f(x: f32): f32 {
  side = 0.;
  let s = 0.;
  s += m(x);
  const [m, n] = [m(1.), 2.];
  return s + m * n;
}
`,
      want: { refused: 'any' },
      now: { throws: 'Maximum call stack size exceeded.' },
    },
  },
} satisfies IssueCase;
