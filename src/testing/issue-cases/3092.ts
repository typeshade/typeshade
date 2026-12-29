import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    foldedProduct: {
      source: `"use typeshade";
export function f(i: u32): f32 {
  const xs = new Array(300000 * 300000).fill(0.);
  return xs[i];
}
`,
      call: { fn: 'f', args: [0] },
      want: { refused: ['typeshade TS8002'] },
      now: { throws: 'Array length must be a positive integer of safe magnitude.' },
    },
  },
} satisfies IssueCase;
