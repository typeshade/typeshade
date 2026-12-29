import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
let gv: vec3 = vec3(1., 2., 3.);
function wy(i: i32): i32 { gv.y = 40.; return i; }
export function t(x: f32): f32 { gv = vec3(1., 2., 3.); gv[wy(1)] += 7.; return gv.y; }
`,
      call: { fn: 't', args: [0] },
      want: 9,
      now: { value: [47] },
      wantByReading:
        'TypeScript has no vec3: a vector is a value (OD-5), so the left side is read before the index.',
    },
  },
} satisfies IssueCase;
