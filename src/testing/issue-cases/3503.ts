import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    integer: {
      source: `"use typeshade";
export function f(x: f32): f32 {
  let t = 0.;
  for (let i = 0, i = 1; i < 2; i++) { t += 1.; }
  return t;
}`,
      call: { fn: 'f', args: [1] },
      want: {
        compiler: ['typeshade TS8023'],
        editor: ['typescript 2451', 'typescript 2451', 'typeshade TS8023'],
      },
      now: { throws: 'Duplicate binding "i" in current scope frame' },
    },
    float: {
      source: `"use typeshade";
export function f(x: f32): f32 {
  let t = 0.;
  for (let i = 0., i = 1.; i < 2.; i++) { t += 1.; }
  return t;
}`,
      call: { fn: 'f', args: [1] },
      want: {
        compiler: ['typeshade TS8023'],
        editor: ['typescript 2451', 'typescript 2451', 'typeshade TS8023'],
      },
      now: { throws: 'Duplicate binding "i" in current scope frame' },
    },
  },
} satisfies IssueCase;
