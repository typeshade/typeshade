import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class Acc { v: f32 = 1.;
  add(x: f32): f32 { this.v += x; return this.v; }
  self(x: f32): this { this.v += x; return this; }
}
function read(p: Acc, x: f32): f32 { return p.v * x; }
let g: Acc;
export function t(): f32 { g = new Acc(); return read(g.self(0.), g.add(2.)); }
`,
      call: { fn: 't', args: [] },
      want: 9,
    },
    genericIdentity: {
      source: `"use typeshade";
class Acc { v: f32 = 1.;
  add(x: f32): f32 { this.v += x; return this.v; }
  self(x: f32): this { this.v += x; return this; }
}
function read(p: Acc, x: f32): f32 { return p.v * x; }
let g: Acc;
function id<T>(x: T): T { return x; }
export function t(): f32 { g = new Acc(); return read(id(g), g.add(2.)); }
`,
      call: { fn: 't', args: [] },
      want: 9,
    },
    localObject: {
      source: `"use typeshade";
class Acc { v: f32 = 1.;
  add(x: f32): f32 { this.v += x; return this.v; }
  self(x: f32): this { this.v += x; return this; }
}
function read(p: Acc, x: f32): f32 { return p.v * x; }
export function t(): f32 { const g = new Acc(); return read(g.self(0.), g.add(2.)); }
`,
      call: { fn: 't', args: [] },
      want: 9,
    },
  },
} satisfies IssueCase;
