import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function f(): f32 {
  let a = 1.;
  const o = { m(b: f32 = a): f32 { return b; } };
  return o.m();
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> { return vec4(f(), 0., 0., 1.); }`,
      call: { fn: 'f', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
