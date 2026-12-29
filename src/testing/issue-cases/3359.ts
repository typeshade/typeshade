import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    barrierAfterTheSwitch: {
      source: `"use typeshade";
declare const g: uniform<f32>;
@compute([4])
export function main(@builtin("local_invocation_id") lid: vec3u): void {
  switch (i32(g)) {
    case 0: { if (g > 1.) { return; } break; }
    default: { if (lid.x > 0) { break; } break; }
  }
  workgroupBarrier();
}`,
      want: { refused: ['typeshade TS8052'] },
      now: { compiler: [], editor: [] },
    },
  },
} satisfies IssueCase;
