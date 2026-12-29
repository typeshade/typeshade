import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
type R = void;
@compute([8]) export function cs(): R { }
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    helper: {
      source: `"use typeshade";
type R = void;
export function f(): R { }
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    method: {
      source: `"use typeshade";
type R = void;
class C { m(): R { } }
export function f(x: f32): f32 { new C().m(); return x; }
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    functionType: {
      source: `"use typeshade";
type R = void;
function run(f: () => R): void { f(); }
export function g(x: f32): f32 { run(() => { }); return x; }
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
  },
} satisfies IssueCase;
