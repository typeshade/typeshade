import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
namespace A {
  let t = 10.;
  export function g(a: f32, b: f32 = t): f32 { return a + b; }
}
export function h(x: f32): f32 { return A.g(x); }
`,
      call: { fn: 'h', args: [1] },
      want: { refused: ['typeshade TS8014'] },
      now: {
        compiler: ['typeshade TS8014', 'typeshade TS8020'],
        editor: ['typeshade TS8014', 'typeshade TS8020'],
      },
    },
    besideFileVariable: {
      source: `"use typeshade";
let t = 1.;
namespace A {
  let t = 10.;
  export function g(a: f32, b: f32 = t): f32 { return a + b; }
}
export function h(x: f32): f32 { return A.g(x); }
`,
      call: { fn: 'h', args: [1] },
      want: { refused: ['typeshade TS8014'] },
      now: {
        compiler: ['typeshade TS8014', 'typeshade TS8020'],
        editor: ['typeshade TS8014', 'typeshade TS8020'],
      },
    },
  },
} satisfies IssueCase;
