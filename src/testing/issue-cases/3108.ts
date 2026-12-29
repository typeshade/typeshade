import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function a_(x: f32): f32 { return x * 2.; }
@fragment export function fs(a_: location<0, f32>): vec4 {
  let a = a_;
  for (let i = 0; i < 3; i++) { a += sin(a); }
  return vec4(a + a_);
}
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
  },
} satisfies IssueCase;
