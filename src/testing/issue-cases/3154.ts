import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class Vk { v: f32 = 1.; }
function go(o: Vk, z: f32): f32 { o.v += z; return o.v; }
function f(o: Vk): f32 {
  const rs = (z: f32): f32 => { o = new Vk(); return z; };
  const r = go(o, 3.);
  rs(1.);
  return r + o.v * 10.;
}
export function t(): f32 { const p = new Vk(); const r = f(p); return r + p.v * 100.; }
`,
      call: { fn: 't', args: [] },
      want: 414,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    directWrite: {
      source: `"use typeshade";
class Vk { v: f32 = 1.; }
function go(o: Vk, z: f32): f32 { o.v += z; return o.v; }
function f(o: Vk): f32 {
  const rs = (): void => { o = new Vk(); };
  o.v = 5.; rs(); return o.v;
}
export function t(): f32 { const p = new Vk(); return f(p) + p.v * 10.; }
`,
      call: { fn: 't', args: [] },
      want: 51,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    callFromClosure: {
      source: `"use typeshade";
class Vk { v: f32 = 1.; }
function go(o: Vk, z: f32): f32 { o.v += z; return o.v; }
function f(o: Vk): f32 {
  const rs = (): f32 => { o = new Vk(); return 2.; };
  const g = (): f32 => go(o, rs());
  return g();
}
export function t(): f32 { const p = new Vk(); f(p); return p.v; }
`,
      call: { fn: 't', args: [] },
      want: 3,
      now: { value: [1] },
    },
    forOfElement: {
      source: `"use typeshade";
class Vk { v: f32 = 1.; }
function go(o: Vk, z: f32): f32 { o.v += z; return o.v; }
export function t(): f32 {
  const a = [new Vk()];
  for (let o of a) { const rs = (): f32 => { o = new Vk(); return 2.; }; go(o, rs()); }
  return a[0].v;
}
`,
      call: { fn: 't', args: [] },
      want: 3,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
