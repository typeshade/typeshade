import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class C { v: f32 = 1.; }
class D extends C { d: f32 = 2.; }
class Z { z: f32 = 3.; }
function h(x: C | Z): f32 { if (x instanceof D) { return 5.; } return 1.; }
function m(c: C): f32 { return h(c); }
export function t(): f32 { return m(new C()) + m(new D()) * 10.; }
`,
      call: { fn: 't', args: [] },
      want: 51,
      now: { value: [11] },
    },
  },
} satisfies IssueCase;
