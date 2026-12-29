import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    madeByFunction: {
      source: `"use typeshade";
class P {
  x: f32 = 1.;
  inc(): void { this.x += 1.; }
}
interface S { m(): f32 }
function mk(p: P): S { return { m(): f32 { return p.x; } }; }
function make(x: f32): P {
  const p = new P();
  p.x = x;
  return p;
}
export function t(): f32 { return mk(make(2.)).m(); }
`,
      call: { fn: 't', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    otherListElement: {
      source: `"use typeshade";
class P {
  x: f32 = 1.;
  inc(): void { this.x += 1.; }
}
interface S { m(): f32 }
function mk(p: P): S { return { m(): f32 { return p.x; } }; }
export function t(): f32 {
  const ps = [new P(), new P()];
  const s = mk(ps[0]);
  ps[1].x = 3.;
  return s.m();
}
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    newObjectGivenBack: {
      source: `"use typeshade";
class P {
  x: f32 = 1.;
  inc(): void { this.x += 1.; }
}
interface S { m(): f32 }
function mk(p: P): S { return { m(): f32 { return p.x; } }; }
function g(p: P): P {
  const o = { m(): f32 { return p.x; } };
  p.x = 3.;
  const t = o.m();
  p.x += t;
  return p;
}
export function t(): f32 { return g(new P()).x; }
`,
      call: { fn: 't', args: [] },
      want: 6,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    replacedListElement: {
      source: `"use typeshade";
class P {
  x: f32 = 1.;
  inc(): void { this.x += 1.; }
}
interface S { m(): f32 }
function mk(p: P): S { return { m(): f32 { return p.x; } }; }
export function t(): f32 {
  const ps = [new P(), new P()];
  const s = mk(ps[0]);
  ps[0] = new P();
  ps[0].x = 3.;
  return s.m();
}
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    methodGivesThisBack: {
      source: `"use typeshade";
class Chain {
  x: f32 = 1.;
  set(v: f32): Chain { this.x = v; return this; }
}
interface S { m(): f32 }
function over(p: Chain): S { return { m(): f32 { return p.x; } }; }
export function t(): f32 {
  const p = new Chain();
  p.set(3.);
  return over(p).m();
}
`,
      call: { fn: 't', args: [] },
      want: 3,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
