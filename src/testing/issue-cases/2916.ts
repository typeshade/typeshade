import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
interface P { k: f32 }
let g: P = { k: 3. };
class C { p: P = g; }
function main(): f32 { const c = new C(); c.p.k = 9.; return g.k; }
@fragment export function fs(): vec4 { return vec4(main(), 0., 0., 1.); }
`,
      call: { fn: 'main', args: [] },
      want: 9,
      now: { value: [3] },
    },
  },
} satisfies IssueCase;
