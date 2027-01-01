import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    twoCalls: {
      source: `"use typeshade";
class Q { k: f32 = 1.; me(v: f32): Q { return this; } }
class H {
  q: Q = new Q();
  n: f32 = 0.;
  get g(): Q { this.n += 1.; return this.q; }
}
export function f(x: f32): f32 {
  const h = new H();
  const r = h.g.me(1.).k;
  return h.n;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [2] },
    },
    fourCalls: {
      source: `"use typeshade";
class Q { k: f32 = 1.; me(v: f32): Q { return this; } }
class H {
  q: Q = new Q();
  n: f32 = 0.;
  get g(): Q { this.n += 1.; return this.q; }
}
export function f(x: f32): f32 {
  const h = new H();
  const r = h.g.me(1.).me(2.).me(3.).k;
  return h.n;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [4] },
    },
    argumentReplacesTheObject: {
      source: `"use typeshade";
class Q { k: f32 = 1.; me(v: f32): Q { return this; } }
class H { q: Q = new Q(); get g(): Q { return this.q; } }
let h: H;
function renew(): f32 { h.q = new Q(); h.q.k = 50.; return 0.; }
export function f(x: f32): f32 {
  h = new H();
  return h.g.me(renew()).k;
}
`,
      call: { fn: 'f', args: [1] },
      want: 1,
      now: { value: [50] },
    },
  },
} satisfies IssueCase;
