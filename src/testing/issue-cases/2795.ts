import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class Box<T> { z: f32 = 1.; }
function a<T>(n: i32): f32 { if (n <= 0) { return 1.; } return a<Box<T>>(n - 1); }
export function h(): f32 { return a<f32>(1); }
`,
      call: { fn: 'h', args: [] },
      want: { refused: ['typeshade TS8031'] },
      now: { throws: 'Maximum call stack size exceeded.' },
    },
    functionType: {
      source: `"use typeshade";
function a<T>(n: i32): f32 { if (n <= 0) { return 1.; } return a<(x: T) => f32>(n - 1); }
export function h(): f32 { return a<f32>(1); }
`,
      call: { fn: 'h', args: [] },
      want: { refused: ['typeshade TS8031'] },
      now: { throws: 'Maximum call stack size exceeded.' },
    },
  },
} satisfies IssueCase;
