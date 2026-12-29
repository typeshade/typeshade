import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
declare const mode: uniform<f32>;
function double(x: f32): f32 { return x * 2.; }
function next(x: f32): f32 { return x + 1.; }
function total(x: f32): f32 { return subgroupAdd(x); }
function triple(x: f32): f32 { return x * 3.; }
@fragment
export function fs(q: location<0, vec2>): vec4 {
  const g = mode > 0. ? total : triple;
  const a = g(1.);
  const f = q.x > 0. ? double : next;
  return vec4(f(q.y) + a);
}`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8052'], editor: ['typeshade TS8052'] },
    },
  },
} satisfies IssueCase;
