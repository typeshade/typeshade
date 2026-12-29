import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function mk(): () => f32 { let n = 0.; return () => { n += 1.; return n; }; }
export function f(): f32 {
  let s = 0.;
  let b = 0;
  for (let i = 0; i < 2; i++) {
    if (b < 2) { b += 1; i -= 1; }
    const q = mk();
    q();
    s += q();
  }
  return s;
}
`,
      call: { fn: 'f', args: [] },
      want: 8,
      now: { value: [10] },
    },
    closureWritesCounter: {
      source: `"use typeshade";
function mk(): () => f32 { let n = 0.; return () => { n += 1.; return n; }; }
export function f(): f32 {
  let s = 0.;
  let b = 0;
  for (let i = 0; i < 2; i++) {
    const back = (): void => { if (b < 2) { b += 1; i -= 1; } };
    back();
    const q = mk();
    q();
    s += q();
  }
  return s;
}
`,
      call: { fn: 'f', args: [] },
      want: 8,
      now: { value: [10] },
    },
  },
} satisfies IssueCase;
