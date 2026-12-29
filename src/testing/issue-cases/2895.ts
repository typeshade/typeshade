import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class S0 { static K: i32 = 7; static g(): i32 { return this.K; } }
function Mx(B: typeof S0) { return class extends B { static K: i32 = 5; }; }
class S1 extends Mx(S0) {}
export function t(): i32 { return S1.g(); }
`,
      call: { fn: 't', args: [] },
      want: 5,
    },
    untypedBitStatic: {
      source: `"use typeshade";
class S0 { static K = 7 | 0; static g(): i32 { return this.K; } }
function Mx(B: typeof S0) { return class extends B { static K = 5 | 0; }; }
class S1 extends Mx(S0) {}
export function t(): i32 { return S1.g(); }
`,
      call: { fn: 't', args: [] },
      want: 5,
    },
    subclassGetter: {
      source: `"use typeshade";
class S0 { static K = 7; }
class S1 extends S0 { static get K() { return 1 << 31; } }
export function t(): i32 { const k: i32 = S1.K; return k; }
`,
      call: { fn: 't', args: [] },
      want: -2147483648,
    },
  },
} satisfies IssueCase;
