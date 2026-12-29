import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    present: {
      source: `"use typeshade";
class R { v: f32 = 3.; get(z: f32): f32 { return this.v + z; } }
class Q { r: R; constructor() { this.r = new R(); } }
export function t(q: Q | undefined): f32 { return q?.r.get(1.) ?? 9.; }
export function run(k: i32): f32 { let q: Q | undefined; if (k === 1) { q = new Q(); } return t(q); }
`,
      call: { fn: 'run', args: [1] },
      want: 4,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    absent: {
      source: `"use typeshade";
class R { v: f32 = 3.; get(z: f32): f32 { return this.v + z; } }
class Q { r: R; constructor() { this.r = new R(); } }
export function t(q: Q | undefined): f32 { return q?.r.get(1.) ?? 9.; }
export function run(k: i32): f32 { let q: Q | undefined; if (k === 1) { q = new Q(); } return t(q); }
`,
      call: { fn: 'run', args: [0] },
      want: 9,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
