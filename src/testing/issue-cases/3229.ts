import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function k(): f32 {
  const xs = [1., 2., 3.];
  return xs[i32(floor(3.5))];
}`,
      call: { fn: 'k', args: [] },
      want: { refused: ['typeshade TS8016'] },
      now: { value: [3] },
    },
    floorPlusOne: {
      source: `"use typeshade";
export function k(): f32 {
  const xs = [1., 2., 3.];
  return xs[i32(floor(2.5)) + 1];
}`,
      call: { fn: 'k', args: [] },
      want: { refused: ['typeshade TS8016'] },
      now: { value: [3] },
    },
    namedConstant: {
      source: `"use typeshade";
const N = i32(floor(3.5));
export function k(): f32 {
  const xs = [1., 2., 3.];
  return xs[N];
}`,
      call: { fn: 'k', args: [] },
      want: { refused: ['typeshade TS8016'] },
      now: { value: [3] },
    },
  },
} satisfies IssueCase;
