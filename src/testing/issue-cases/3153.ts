import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function t(): f32 {
  let k: f32 | undefined = 2.;
  const cl = (): void => { k = undefined; };
  cl();
  const h = k;
  return h ?? 5.;
}
`,
      call: { fn: 't', args: [] },
      want: 5,
    },
    valueAlone: {
      source: `"use typeshade";
export function t(): f32 {
  let k: f32 | undefined = 2.;
  const cl = (): void => { k = undefined; };
  cl();
  return k + 1. > 0. ? 1. : 2.;
}
`,
      call: { fn: 't', args: [] },
      want: 2,
      now: { value: [1] },
    },
    listPattern: {
      source: `"use typeshade";
class W { p: f32 | undefined = 1.; }
export function t(): f32 { const w = new W(); w.p = 2.; const cl = (): void => { w.p = undefined; }; cl(); const [a] = [w.p]; return a ?? 5.; }
`,
      call: { fn: 't', args: [] },
      want: 5,
      now: { value: [0] },
    },
    genericFunction: {
      source: `"use typeshade";
class W { p: f32 | undefined = 1.; }
function id<T>(x: T): T { return x; }
export function t(): f32 { const w = new W(); w.p = 2.; const cl = (): void => { w.p = undefined; }; cl(); return id(w.p) ?? 5.; }
`,
      call: { fn: 't', args: [] },
      want: 5,
      now: { value: [0] },
    },
    forHeader: {
      source: `"use typeshade";
class W { p: f32 | undefined = 1.; }
export function t(): f32 { const w = new W(); w.p = 2.; const cl = (): void => { w.p = undefined; }; cl(); for (let a = w.p, i = 0; i < 1; i++) { return a ?? 5.; } return 0.; }
`,
      call: { fn: 't', args: [] },
      want: 5,
      now: { value: [0] },
    },
    fieldEqualsVariable: {
      source: `"use typeshade";
class W { p: f32 | undefined = 1.; }
export function t(x: f32): f32 { const w = new W(); w.p = 2.; const cl = (): void => { w.p = undefined; }; cl(); return w.p === x ? 1. : 2.; }
`,
      call: { fn: 't', args: [0] },
      want: 2,
      now: { value: [1] },
    },
    unwrittenResult: {
      source: `"use typeshade";
function get() {
  let k: f32 | undefined = 2.;
  const cl = (): void => { k = undefined; };
  cl();
  return k;
}
export function t(): f32 { return get() ?? 5.; }
`,
      call: { fn: 't', args: [] },
      want: 5,
      now: { value: [0] },
    },
  },
} satisfies IssueCase;
