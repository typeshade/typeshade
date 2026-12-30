import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    anotherField: {
      source: `"use typeshade";
class Q {
  k: array<f32, 2> = [3., 4.];
  in2 = (x: f32): Q => { this.k[0] = x; return this; };
  set = (x: f32): Q => { return this.in2(x); };
}
export function f(x: f32): f32 {
  const p = new Q();
  const s = p.set(5.).k;
  p.set(7.);
  return s[0];
}`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8099'] },
    },
    aNameOfThis: {
      source: `"use typeshade";
class Q {
  k: array<f32, 2> = [3., 4.];
  set = (x: f32): Q => { const t = this; t.k[0] = x; return t; };
}
export function f(x: f32): f32 {
  const p = new Q();
  const s = p.set(5.).k;
  p.set(7.);
  return s[0];
}`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8099'] },
    },
    aChoice: {
      source: `"use typeshade";
class Q {
  k: array<f32, 2> = [3., 4.];
  set = (x: f32): Q => { this.k[0] = x; return x > 0. ? this : this; };
}
export function f(x: f32): f32 {
  const p = new Q();
  const s = p.set(5.).k;
  p.set(7.);
  return s[0];
}`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8099'] },
    },
    aGetter: {
      source: `"use typeshade";
class Q {
  k: array<f32, 2> = [3., 4.];
  set = (x: f32): Q => { this.k[0] = x; return this; };
  get kk(): array<f32, 2> { return this.k; }
}
export function f(x: f32): f32 {
  const p = new Q();
  const s = p.set(5.).kk;
  p.set(7.);
  return s[0];
}`,
      call: { fn: 'f', args: [1] },
      want: { refused: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
