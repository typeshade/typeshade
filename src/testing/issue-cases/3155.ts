import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class Vk { v: f32 = 1.; }
let m: Vk;
function rs(): void { m = new Vk(); }
export function t(): f32 {
  m = new Vk(); m.v = 4.;
  const q = m;
  rs();
  return q.v + m.v * 10.;
}
`,
      call: { fn: 't', args: [] },
      want: 14,
      now: { value: [11] },
    },
  },
} satisfies IssueCase;
