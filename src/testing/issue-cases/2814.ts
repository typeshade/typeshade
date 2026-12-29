import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
export function k(p: array<f32>, c: Cell): void {
  for (let i: u32 = 0; i < p.length; i++) { p[i] = 1.; }
  c.v = 5.;
}
`,
      want: { refused: ['typeshade TS8018'] },
    },
    fixedSizeArray: {
      source: `"use typeshade";
export function k(p: array<f32>, q: array<f32, 4>): void {
  for (let i: u32 = 0; i < p.length; i++) { p[i] = 1.; }
  q[0] = 2.;
}
`,
      want: { refused: ['typeshade TS8018'] },
    },
    writeBeforeLoop: {
      source: `"use typeshade";
export function k(p: array<f32>, q: array<f32, 4>): void {
  q[0] = 2.;
  for (let i: u32 = 0; i < p.length; i++) { p[i] = 1.; }
}
`,
      want: { refused: ['typeshade TS8018'] },
    },
  },
} satisfies IssueCase;
