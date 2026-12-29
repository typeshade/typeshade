import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function pick(k: f32): (x: f32) => f32 {
  if (k > 0.) { return (x) => dpdx(x * k); }
  return (x) => x + k;
}
@fragment
export function fs(q: location<0, vec2>): vec4 {
  return vec4(pick(q.x)(q.y));
}`,
      want: { refused: ['typeshade TS8052'] },
      now: { compiler: [], editor: [] },
    },
    heldInAConstant: {
      source: `"use typeshade";
function pick(k: f32): (x: f32) => f32 {
  if (k > 0.) { return (x) => dpdx(x * k); }
  return (x) => x + k;
}
@fragment
export function fs(q: location<0, vec2>): vec4 {
  const f = pick(q.x); return vec4(f(q.y));
}`,
      want: { refused: ['typeshade TS8052'] },
      now: { compiler: [], editor: [] },
    },
  },
} satisfies IssueCase;
