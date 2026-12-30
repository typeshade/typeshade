import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    oneDefaultThatReplaces: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function wr(k: f32): f32 { ga[0] = ga[0] + k; return k; }
function rep(k: f32): f32 { ga = [k, 9.]; return k; }
function mm(k: f32): f32 | undefined { return k > 0. ? k : undefined; }
function io(a: f32 = rep(3.), l: array<f32, 2>): f32 { l[0] = l[0] * 2.; return l[0] + a * 10.; }
export function t(x: f32): f32 { ga = [1., 2.]; const o = mm(x); return io(o, ga); }`,
      call: { fn: 't', args: [-3] },
      want: 32,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    twoDefaults: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function wr(k: f32): f32 { ga[0] = ga[0] + k; return k; }
function rep(k: f32): f32 { ga = [k, 9.]; return k; }
function mm(k: f32): f32 | undefined { return k > 0. ? k : undefined; }
function th(a: f32 = rep(3.), l: array<f32, 2>, c: f32 = wr(1.)): f32 { return l[0] + a * 10. + c * 100.; }
export function t(x: f32): f32 { ga = [1., 2.]; const o = mm(x); return th(o, ga); }`,
      call: { fn: 't', args: [-3] },
      want: 131,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    receiverThatADefaultReplaces: {
      source: `"use typeshade";
class C { v: f32 = 1.; m(a: f32 = rs(3.), b: f32): f32 { this.v = this.v * 2.; return this.v + a * 10. + b; } }
let gc: C;
function rs(k: f32): f32 { const n = new C(); n.v = k; gc = n; return k; }
function mm(k: f32): f32 | undefined { return k > 0. ? k : undefined; }
export function t(x: f32): f32 { gc = new C(); const o = mm(x); return gc.m(o, 0.); }`,
      call: { fn: 't', args: [-3] },
      want: { refused: ['typeshade TS8099'] },
    },
    structThatADefaultReplaces: {
      source: `"use typeshade";
interface S { v: f32 }
let gs: S = { v: 1. };
function rs(k: f32): f32 { gs = { v: k }; return k; }
function mm(k: f32): f32 | undefined { return k > 0. ? k : undefined; }
function io(a: f32 = rs(3.), l: S): f32 { l.v = l.v * 2.; return l.v + a * 10.; }
export function t(x: f32): f32 { gs = { v: 1. }; const o = mm(x); return io(o, gs); }`,
      call: { fn: 't', args: [-3] },
      want: 32,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
