import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    writeByAMethod: {
      source: `"use typeshade";
class Q {
  k: f32 = 1.;
  me(v: f32): Q { return this; }
  set(v: f32): Q { this.k = v; return this; }
}
let g: Q;
function renew(): f32 { g = new Q(); g.k = 50.; return 5.; }
export function f(x: f32): f32 {
  g = new Q();
  g.me(renew()).set(3.);
  return g.k;
}
`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8099'] },
    },
    writeByAField: {
      source: `"use typeshade";
class Q {
  k: f32 = 1.;
  me = (v: f32): Q => this;
  set(v: f32): Q { this.k = v; return this; }
}
let g: Q;
function renew(): f32 { g = new Q(); g.k = 50.; return 5.; }
export function f(x: f32): f32 {
  g = new Q();
  g.me(renew()).set(3.);
  return g.k;
}
`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8099'] },
    },
    readByAMethod: {
      source: `"use typeshade";
class Q {
  k: f32 = 1.;
  me(v: f32): Q { return this; }
  set(v: f32): Q { this.k = v; return this; }
}
let g: Q;
function renew(): f32 { g = new Q(); g.k = 50.; return 5.; }
export function f(x: f32): f32 {
  g = new Q();
  return g.me(renew()).k;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
    },
    readByAField: {
      source: `"use typeshade";
class Q {
  k: f32 = 1.;
  me = (v: f32): Q => this;
  set(v: f32): Q { this.k = v; return this; }
}
let g: Q;
function renew(): f32 { g = new Q(); g.k = 50.; return 5.; }
export function f(x: f32): f32 {
  g = new Q();
  return g.me(renew()).k;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
    },
    readIntoAConst: {
      source: `"use typeshade";
class Q {
  k: f32 = 1.;
  me(v: f32): Q { return this; }
  set(v: f32): Q { this.k = v; return this; }
}
let g: Q;
function renew(): f32 { g = new Q(); g.k = 50.; return 5.; }
export function f(x: f32): f32 {
  g = new Q();
  const s = g.me(renew()).k;
  return s;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
    },
    laterLink: {
      source: `"use typeshade";
class Q {
  k: f32 = 1.;
  me(v: f32): Q { return this; }
  set(v: f32): Q { this.k = v; return this; }
}
let g: Q;
function renew(): f32 { g = new Q(); g.k = 50.; return 5.; }
export function f(x: f32): f32 {
  g = new Q();
  return g.me(1.).me(renew()).k;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
    },
  },
} satisfies IssueCase;
