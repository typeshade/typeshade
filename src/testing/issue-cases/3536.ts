import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    nothingHeld: {
      source: `"use typeshade";
interface P { k: f32 }
type R = (i: f32) => P;
interface BR { f: R }
function uR(b: BR): f32 { return b.f(2.).k; }
export function f(): f32 { return 1.; }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8015'], editor: [] },
    },
  },
} satisfies IssueCase;
