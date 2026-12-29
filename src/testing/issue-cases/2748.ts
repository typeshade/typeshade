import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function one(): f32 | undefined { return 1.; }
export function t(): f32 {
  let x = 0.;
  let n = 0.;
  for (let i = 0; i < 2; i += 1, x = one() ?? 7.) { if (i > 0) { continue; } n += 1.; }
  return x * 10. + n;
}
`,
      call: { fn: 't', args: [] },
      want: 11,
    },
    kernelEntry: {
      source: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
function one(): f32 | undefined { return 1.; }
@compute([1]) export function k(): void {
  let x = 0.;
  for (let i = 0; i < 2; i += 1, x = one() ?? 7.) { if (i > 0) { continue; } out[1] += 1.; }
  out[0] = x;
}
`,
      want: { refused: [] },
    },
  },
} satisfies IssueCase;
