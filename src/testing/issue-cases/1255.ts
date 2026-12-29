import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    maskedUse: {
      source: `"use typeshade";
export function t(): f32 {
  let f = 3000000000;
  f = f & 65535;
  return f32(f);
}`,
      call: { fn: 't', args: [] },
      want: 24064,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    indexOnly: {
      source: `"use typeshade";
declare const xs: storage<array<f32>>;
@fragment export function fs(): location<0, vec4> {
  let k = 3000000000;
  return vec4(xs[k]);
}`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
