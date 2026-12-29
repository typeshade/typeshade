import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    swizzleCompound: {
      source: `"use typeshade";
export function f(x: f32): f32 {
  let d = vec2(x, 2.);
  const dm = vec2(0.5, 2.);
  d.xy *= dm;
  return d.x + d.y * 10.;
}`,
      call: { fn: 'f', args: [0.5] },
      want: 40.25,
      wantByReading:
        'TypeScript has no vec2: by WGSL a compound assignment to .xy multiplies d by dm componentwise, so d is (0.25, 4).',
    },
  },
} satisfies IssueCase;
