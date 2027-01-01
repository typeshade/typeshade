import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    parameter: {
      source: `"use typeshade";
interface R { x: f32; a: { r: R } }
function g(r: R): f32 { return r.x; }
export function f(x: f32): f32 { return x; }
`,
      want: { refused: 'any' },
      now: { throws: 'Maximum call stack size exceeded.' },
    },
    notUsed: {
      source: `"use typeshade";
interface R { x: f32; a: { r: R } }
export function f(x: f32): f32 { return x; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
  },
} satisfies IssueCase;
