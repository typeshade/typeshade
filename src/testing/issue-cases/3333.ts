import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  s += g();
  const g = (): f32 => 6.;
  return s;
}`,
      call: { fn: 't', args: [] },
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2448'] },
    },
    capturingAVariableDeclaredAbove: {
      source: `"use typeshade";
export function t(x: f32): f32 {
  let b = x + 1.;
  let s = 0.;
  s += g();
  const g = (): f32 => b;
  return s;
}`,
      call: { fn: 't', args: [6] },
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2448'] },
    },
  },
} satisfies IssueCase;
