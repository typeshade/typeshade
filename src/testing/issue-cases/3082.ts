import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function ap(f: (z: f32) => f32): f32 { return f(1.); }
function g<T extends f32 | u32>(x: T): f32 { return ap((z: f32): f32 => { const k: T = x; return f32(k) + z; }); }
export function t(): f32 { return g(u32(3)); }
`,
      call: { fn: 't', args: [] },
      want: 4,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    bothNameT: {
      source: `"use typeshade";
function ap<T>(v: T, f: (z: T) => f32): f32 { return f(v); }
function g<T extends f32 | u32>(x: T): f32 { return ap(1., (z: f32): f32 => { const k: T = x; return f32(k) + z; }); }
export function t(): f32 { return g(u32(3)); }
`,
      call: { fn: 't', args: [] },
      want: 4,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
