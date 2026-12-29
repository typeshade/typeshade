import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
let gv: vec3 = vec3(1., 2., 3.);
function rep(i: i32): i32 { gv = vec3(7., 8., 9.); return i; }
export function t(x: f32): f32 { gv = vec3(1., 2., 3.); return gv[rep(1)]; }
`,
      call: { fn: 't', args: [0] },
      want: 2,
      now: { value: [8] },
      wantByReading:
        'TypeScript has no vec3: JavaScript reads gv before the index, so the element is 2.',
    },
  },
} satisfies IssueCase;
