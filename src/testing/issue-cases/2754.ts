import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
let gw: () => void;
function mp(): P { const p = new P(); gw = () => { p.x += 7.; }; return p; }
function f(): f32 { const p = mp(); gw(); return p.x; }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
