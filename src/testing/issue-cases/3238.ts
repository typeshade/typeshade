import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    clearedUnionField: {
      source: `"use typeshade";
class W { u: f32 | bool | undefined; }
export function t(x: f32): f32 {
  const w = new W();
  const c = (): void => { w.u = undefined; };
  w.u = x;
  c();
  const r = w.u ?? 7.;
  return typeof r === "number" ? r : 0.;
}`,
      call: { fn: 't', args: [3] },
      want: 7,
    },
    clearedFieldsBeforeOptionalAccess: {
      source: `"use typeshade";
class V { v: f32 = 4.; }
class W { v: V | undefined; a: array<f32, 2> | undefined; }
export function t(x: f32): f32 {
  const w = new W();
  const c = (): void => { w.v = undefined; w.a = undefined; };
  w.v = new V();
  w.a = [1., 2.];
  c();
  return (w.v?.v ?? 5.) * 10. + (w.a?.[1] ?? 3.);
}`,
      call: { fn: 't', args: [0] },
      want: 53,
    },
    indexThatClearsTheField: {
      source: `"use typeshade";
class W { d: vec2 | undefined; }
export function t(x: f32): f32 {
  const w = new W();
  w.d = vec2(1., x);
  const ix = (): i32 => { w.d = undefined; return 1; };
  return (w.d ?? vec2(3.))[ix()];
}`,
      call: { fn: 't', args: [7] },
      want: 7,
      wantByReading:
        'TypeScript has no vec2: JavaScript reads the field before the index clears it.',
    },
    functionThatReturnsTheChoice: {
      source: `"use typeshade";
class K { v: f32 = 0.; }
class Y { ks: array<K, 2> | undefined; }
let rs: array<K, 2>;
function go(): f32 { rs[1].v = 9.; return 0.; }
function rk(k: K, a: f32): f32 { return k.v + a; }
export function t(x: f32): f32 {
  const y = new Y();
  rs = [new K(), new K()];
  const h = (): K => (y.ks ?? rs)[1];
  return rk(h(), go());
}`,
      call: { fn: 't', args: [0] },
      want: 9,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    forOfOverTheChoice: {
      source: `"use typeshade";
class W { a: array<f32, 2> | undefined; }
export function t(x: f32): f32 {
  const w = new W();
  const r = [x, 2.];
  const c = (): void => { w.a = undefined; };
  w.a = [7., 8.];
  c();
  let s = 0.;
  for (const e of w.a ?? r) { s = s * 10. + e; }
  return s;
}`,
      call: { fn: 't', args: [1] },
      want: 12,
      now: { compiler: ['typeshade TS8006'], editor: ['typeshade TS8006'] },
    },
    indexThatWritesAnUnnarrowedField: {
      source: `"use typeshade";
class W { d: vec2 | undefined; }
export function t(x: f32): f32 {
  const w = new W();
  w.d = vec2(1., x);
  const ix = (): i32 => { if (w.d !== undefined) { w.d.y = 9.; } return 1; };
  return (w.d ?? vec2(3.))[ix()];
}`,
      call: { fn: 't', args: [1] },
      want: 1,
      wantByReading:
        'A vector is a value (OD-5), so the write of a component does not change the choice, as the comment of the issue says.',
    },
    halfNarrowedThreeStates: {
      source: `"use typeshade";
class W { t: f32 | undefined | null; }
export function t(x: f32): f32 {
  const w = new W();
  const c = (): void => { w.t = undefined; };
  w.t = x;
  if (w.t !== undefined) { c(); return w.t === undefined ? 3. : 4.; }
  return 0.;
}`,
      call: { fn: 't', args: [1] },
      want: 3,
    },
    copyOfAThreeStateValue: {
      source: `"use typeshade";
class W { t: f32 | undefined | null; }
export function t(x: f32): f32 {
  const w = new W();
  const c = (): void => { w.t = undefined; };
  w.t = x;
  if (w.t !== undefined) { c(); const h = w.t; return h === undefined ? 1. : 2.; }
  return 0.;
}`,
      call: { fn: 't', args: [1] },
      want: 1,
      now: { value: [2] },
    },
    clearedValueEqualToAVariable: {
      source: `"use typeshade";
class W { p: f32 | undefined; q: f32 | undefined; i: i32 | undefined; }
export function t(x: f32): f32 {
  const w = new W();
  const c = (): void => { w.p = undefined; };
  const n = x;
  w.p = 3.;
  c();
  return w.p === n ? 1. : 2.;
}`,
      call: { fn: 't', args: [0] },
      want: 2,
      now: { value: [1] },
    },
    clearedValueEqualToAField: {
      source: `"use typeshade";
class W { p: f32 | undefined; q: f32 | undefined; i: i32 | undefined; }
export function t(x: f32): f32 {
  const w = new W();
  const c = (): void => { w.p = undefined; };
  w.q = x;
  w.p = 3.;
  c();
  return w.p === w.q ? 1. : 2.;
}`,
      call: { fn: 't', args: [0] },
      want: 2,
      now: { value: [1] },
    },
    choiceOfObjectsBeforeOptionalAccess: {
      source: `"use typeshade";
class V { v: f32 = 4.; }
class W { v: V | undefined; }
export function t(x: f32): f32 {
  const w = new W();
  const c = (): void => { w.v = undefined; };
  w.v = new V();
  c();
  return (x > 0. ? w.v : w.v)?.v ?? 5.;
}`,
      call: { fn: 't', args: [0] },
      want: 5,
      now: { value: [0] },
    },
    switchOnAClearedLocal: {
      source: `"use typeshade";
export function t(x: f32): f32 {
  let k: i32 | undefined = 3;
  const c = (): void => { k = undefined; };
  c();
  switch (k) { case 0: { return 1.; } default: { return 2.; } }
}`,
      call: { fn: 't', args: [0] },
      want: 2,
      now: { value: [1] },
    },
    copySteppedLater: {
      source: `"use typeshade";
export function t(x: f32): f32 {
  let k: f32 | undefined = 3.;
  const c = (): void => { k = undefined; };
  c();
  let h = k;
  const r = h ?? 5.;
  h += 1.;
  return r;
}`,
      call: { fn: 't', args: [0] },
      want: 5,
      now: { value: [0] },
    },
    listAssignmentAfterAClear: {
      source: `"use typeshade";
class W { p: f32 | undefined; q: f32 | undefined; i: i32 | undefined; }
export function t(x: f32): f32 {
  const w = new W();
  const c = (): void => { w.p = undefined; };
  w.p = x;
  c();
  let s = 0.;
  [w.p, s] = [3., 1.];
  return w.p ?? 9.;
}`,
      call: { fn: 't', args: [0] },
      want: 3,
      now: { value: [9] },
    },
    bitwiseStepAfterAClear: {
      source: `"use typeshade";
class W { p: f32 | undefined; q: f32 | undefined; i: i32 | undefined; }
export function t(x: f32): i32 {
  const w = new W();
  const c = (): void => { w.i = undefined; };
  w.i = 1;
  c();
  w.i |= 4;
  return w.i ?? 9;
}`,
      call: { fn: 't', args: [0] },
      want: 4,
      now: { value: [9] },
    },
    copyHandedToADeclaredOptional: {
      source: `"use typeshade";
export function t(x: f32): f32 {
  let k: f32 | undefined = 3.;
  const c = (): void => { k = undefined; };
  c();
  const h = k;
  const s: f32 | undefined = h;
  return s ?? 5.;
}`,
      call: { fn: 't', args: [0] },
      want: 5,
      now: { value: [0] },
    },
    rightSideThatMayBeAbsent: {
      source: `"use typeshade";
function some(z: f32): f32 | undefined { return z > 0. ? z : undefined; }
export function t(x: f32): f32 {
  let k: f32 | undefined = 3.;
  const c = (): void => { k = undefined; };
  c();
  const h = k;
  const e = some(x);
  const m = h ?? e;
  return m ?? 5.;
}`,
      call: { fn: 't', args: [7] },
      want: 7,
      now: { value: [0] },
    },
    indexThatMayWriteIntoTheChoice: {
      source: `"use typeshade";
class W { a: array<f32, 2> | undefined; }
export function t(x: f32): f32 {
  const w = new W();
  const r = [5., 6.];
  const c = (): void => { w.a = undefined; };
  const ix = (): i32 => { r[1] = 9.; return 1; };
  w.a = [1., 2.];
  c();
  return (w.a ?? r)[ix()];
}`,
      call: { fn: 't', args: [0] },
      want: 9,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    numberWithNoTypeForAnIntegerField: {
      source: `"use typeshade";
class W { p: f32 | undefined; q: f32 | undefined; i: i32 | undefined; }
export function t(x: f32): i32 {
  const w = new W();
  const c = (): void => { w.i = undefined; };
  w.i = 3;
  c();
  let k = 7;
  return w.i ?? k;
}`,
      call: { fn: 't', args: [0] },
      want: 7,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    undefinedOnTheRight: {
      source: `"use typeshade";
class W { p: f32 | undefined; q: f32 | undefined; i: i32 | undefined; }
export function t(x: f32): f32 {
  const w = new W();
  const c = (): void => { if (x > 9.) { w.p = undefined; } };
  w.p = 3.;
  c();
  const g: f32 = w.p ?? undefined;
  return g;
}`,
      call: { fn: 't', args: [0] },
      want: 3,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
