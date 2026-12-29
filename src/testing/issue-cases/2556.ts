import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function g<T>(x: T): f32 {
  const h = (): f32 => 3.;
  const o = { m(): f32 { return h(); } };
  return o.m();
}
function f(): f32 { return g(2.5); }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> { return vec4(f(), 0., 0., 1.); }`,
      call: { fn: 'f', args: [] },
      want: 3,
      now: { compiler: ['typeshade TS8004'], editor: ['typeshade TS8004'] },
    },
  },
} satisfies IssueCase;
