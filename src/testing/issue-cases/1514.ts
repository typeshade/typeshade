import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    absOverF32OfI32: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let h = (1 << 30);
  return f32(abs(i32(f32(i32(h + h)))));
}`,
      call: { fn: 't', args: [3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
      now: { value: [-2147483648] },
    },
  },
} satisfies IssueCase;
