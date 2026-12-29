import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function f(): u32 {
  return countOneBits(3000000000);
}`,
      call: { fn: 'f', args: [] },
      want: 12,
      now: { compiler: ['typeshade TS8036'], editor: ['typeshade TS8036'] },
      wantByReading:
        'TypeScript has no countOneBits; 3000000000 is 0xB2D05E00, which has 12 one bits as the u32 the return asks for.',
    },
  },
} satisfies IssueCase;
