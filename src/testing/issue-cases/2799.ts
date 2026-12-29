import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class Acc { v: f32 = 1.; }
function read(p: Acc, x: f32): f32 { return p.v * x; }
let gps: array<Acc, 2>;
function swap(): f32 { [gps[0], gps[1]] = [gps[1], gps[0]]; gps[1].v = 9.; return 1.; }
export function t(): f32 { gps = [new Acc(), new Acc()]; return read(gps[0], swap()); }
`,
      call: { fn: 't', args: [] },
      want: 9,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
