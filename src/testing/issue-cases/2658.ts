import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function mk(): f32 { return 1.; }
export function f(): f32 {
  const h = () => mk();
  const mk = () => 3000000000 | 0;
  return f32(h() % 7);
}
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
  },
} satisfies IssueCase;
