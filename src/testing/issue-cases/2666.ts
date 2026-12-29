import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function f(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const count = (): u32 => xs.length;
    out[i] = f32(count());
  }
}
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8032'], editor: ['typeshade TS8032'] },
    },
    forOfInClosure: {
      source: `"use typeshade";
export function f(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const sum = (): f32 => { let s = 0.; for (const x of xs) { s += x; } return s; };
    out[i] = sum();
  }
}
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8032'], editor: ['typeshade TS8032'] },
    },
  },
} satisfies IssueCase;
