import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
let n: f32 = 0.;
export function t(): f32 {
  let s = 0.;
  while (s < 2.) { s += 1.; let n = 100.; }
  return s * 1000. + n;
}
`,
      call: { fn: 't', args: [] },
      want: 2000,
      now: { value: [2100] },
    },
    twoLoops: {
      source: `"use typeshade";
export function f(x: f32): f32 {
  let c = 0;
  let t = x;
  while (c < 2) { const k = t * 2.; t += k; c++; }
  while (c < 4) { const k = t * 3.; t += k; c++; }
  return t;
}
`,
      call: { fn: 'f', args: [1] },
      want: 144,
      now: { compiler: ['typeshade TS8023'], editor: ['typeshade TS8023'] },
    },
    hidesALocal: {
      source: `"use typeshade";
export function f(x: f32): f32 {
  let c = 0;
  let t = x;
  const k = 5.;
  while (c < 2) { const k = t * 2.; t += k; c++; }
  return t + k;
}
`,
      call: { fn: 'f', args: [1] },
      want: 14,
      now: { compiler: ['typeshade TS8023'], editor: ['typeshade TS8023'] },
    },
    hidesAParameter: {
      source: `"use typeshade";
export function f(x: f32): f32 {
  let c = 0;
  let t = 0.;
  while (c < 2) { const x = 3.; t += x; c++; }
  return t + x;
}
`,
      call: { fn: 'f', args: [1] },
      want: 7,
      now: { compiler: ['typeshade TS8023'], editor: ['typeshade TS8023'] },
    },
  },
} satisfies IssueCase;
