import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    assignedOnSomePaths: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
class H { c: Cell = new Cell(); }
function f(c: Cell, b: bool): f32 {
  if (b) { c = new Cell(); }
  if (b) { c.v = 5.; }
  return c.v;
}
export function run(): f32 {
  const d = new Cell();
  return f(d, true) * 10. + f(d, false) + d.v;
}
`,
      call: { fn: 'run', args: [] },
      want: 50,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    reduceAccumulator: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
class H { c: Cell = new Cell(); }
function acc(a: Cell, c: Cell): Cell { a.v += c.v + 1.; return a; }
export function run(): f32 {
  const q: array<Cell, 2> = [new Cell(), new Cell()];
  const e = new Cell();
  const r = q.reduce(acc, e).v;
  return r * 10. + e.v;
}
`,
      call: { fn: 'run', args: [] },
      want: 22,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    secondNameInMethod: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
class H { c: Cell = new Cell(); }
class K { go(h: H): f32 { const k = h.c; k.v = 1.; return k.v; } }
export function run(): f32 { const h = new H(); const r = new K().go(h); return r * 10. + h.c.v; }
`,
      call: { fn: 'run', args: [] },
      want: 11,
      now: { compiler: ['typeshade TS8018'], editor: ['typeshade TS8018'] },
    },
    oneOfSeveralResults: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
class H { c: Cell = new Cell(); }
function add(c: Cell): void { c.v += 1.; }
function addAll(p: array<Cell, 2>): f32 { p.forEach(add); return p[0].v; }
function pick(q: array<Cell, 2>, e: array<Cell, 2>, b: bool): array<Cell, 2> { if (b) { return q; } return e; }
export function run(): f32 {
  const q: array<Cell, 2> = [new Cell(), new Cell()];
  const e: array<Cell, 2> = [new Cell(), new Cell()];
  const r = addAll(pick(q, e, true));
  return r * 10. + q[0].v;
}
`,
      call: { fn: 'run', args: [] },
      want: 11,
      now: { compiler: ['typeshade TS8073'], editor: ['typeshade TS8073'] },
    },
    handedTwiceReadThroughCall: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
class H { c: Cell = new Cell(); }
function add(c: Cell): void { c.v += 1.; }
class B { q: array<Cell, 2> = [new Cell(), new Cell()]; m: f32 = 2.; }
function m(b: B): f32 { return b.m; }
function go(b: B, p: array<Cell, 2>): f32 { p.forEach(add); return m(b); }
export function run(): f32 { const k = new B(); const r = go(k, k.q); return r * 10. + k.q[0].v; }
`,
      call: { fn: 'run', args: [] },
      want: 21,
      now: { compiler: ['typeshade TS8074'], editor: ['typeshade TS8074'] },
    },
    literalMethodWritesCaptured: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
class H { c: Cell = new Cell(); }
function add(c: Cell): void { c.v += 1.; }
function setA(q: array<Cell, 2>): void { q.forEach(add); }
export function run(): f32 {
  const q: array<Cell, 2> = [new Cell(), new Cell()];
  const o = { w(a: array<Cell, 2>): f32 { setA(a); return q[1].v; } };
  const r = o.w(q);
  return r * 10. + q[0].v;
}
`,
      call: { fn: 'run', args: [] },
      want: 11,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    secondNameInArrow: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
class H { c: Cell = new Cell(); }
export function run(): f32 {
  const go = (h: H): f32 => { const k = h.c; k.v = 1.; return k.v; };
  const h = new H();
  const r = go(h);
  return r * 10. + h.c.v;
}
`,
      call: { fn: 'run', args: [] },
      want: 11,
      now: { compiler: ['typeshade TS8018'], editor: ['typeshade TS8018'] },
    },
    secondNameInGeneric: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
class H { c: Cell = new Cell(); }
function go<T extends f32 | i32>(h: H, x: T): f32 { const k = h.c; k.v = f32(x); return k.v; }
export function run(): f32 { const h = new H(); const r = go(h, 1.); return r * 10. + h.c.v; }
`,
      call: { fn: 'run', args: [] },
      want: 11,
      now: { compiler: ['typeshade TS8018'], editor: ['typeshade TS8018'] },
    },
    resultThroughTwoFunctions: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
class H { c: Cell = new Cell(); }
function add(c: Cell): void { c.v += 1.; }
function addAll(p: array<Cell, 2>): f32 { p.forEach(add); return p[0].v; }
function s1(q: array<Cell, 2>): array<Cell, 2> { return q; }
function s2(q: array<Cell, 2>): array<Cell, 2> { return s1(q); }
export function run(): f32 {
  const q: array<Cell, 2> = [new Cell(), new Cell()];
  const r = addAll(s2(q));
  return r * 10. + q[0].v;
}
`,
      call: { fn: 'run', args: [] },
      want: 11,
      now: { compiler: ['typeshade TS8073'], editor: ['typeshade TS8073'] },
    },
    resultIsLocalAlias: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
class H { c: Cell = new Cell(); }
function add(c: Cell): void { c.v += 1.; }
function addAll(p: array<Cell, 2>): f32 { p.forEach(add); return p[0].v; }
function same(q: array<Cell, 2>): array<Cell, 2> { const r = q; return r; }
export function run(): f32 {
  const q: array<Cell, 2> = [new Cell(), new Cell()];
  const r = addAll(same(q));
  return r * 10. + q[0].v;
}
`,
      call: { fn: 'run', args: [] },
      want: 11,
      now: { compiler: ['typeshade TS8073'], editor: ['typeshade TS8073'] },
    },
    choiceWithNoCall: {
      source: `"use typeshade";
class Cell { v: f32 = 0.; }
class H { c: Cell = new Cell(); }
function add(c: Cell): void { c.v += 1.; }
function addAll(p: array<Cell, 2>): f32 { p.forEach(add); return p[0].v; }
export function run(x: f32): f32 {
  const q: array<Cell, 2> = [new Cell(), new Cell()];
  const e: array<Cell, 2> = [new Cell(), new Cell()];
  const b = x > 0.;
  const r = addAll(b ? q : e);
  return r * 10. + q[0].v;
}
`,
      call: { fn: 'run', args: [1] },
      want: 11,
      now: { compiler: ['typeshade TS8073'], editor: ['typeshade TS8073'] },
    },
  },
} satisfies IssueCase;
