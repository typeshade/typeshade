import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { x: f32; y: f32 }
let m: P = { x: 1., y: 2. };
function w(): bool { m.x += 10.; return false; }
function g(p: P, k: i32): f32 {
  if (w() || k === 1) { p = { x: 7., y: 8. }; }
  return p.x;
}
export function t(k: i32): f32 { return g(m, k) + m.x * 100.; }
`,
      call: { fn: 't', args: [0] },
      want: 1111,
      now: { value: [1101] },
    },
  },
} satisfies IssueCase;
