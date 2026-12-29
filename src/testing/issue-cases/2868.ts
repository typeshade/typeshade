import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function dflt(a: f32, b: f32 = 10.): f32 { return a + b; }
function mb(c: f32): f32 | undefined { return c > 0. ? c : undefined; }
function ap(h: (a: f32, b: f32) => f32, k: f32): f32 { let o = mb(k); return h(k, o); }
@fragment export function fs(): vec4 { return vec4(ap(dflt, 1.), ap(dflt, -1.), 0., 1.); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: ['typescript 2345'] },
    },
  },
} satisfies IssueCase;
