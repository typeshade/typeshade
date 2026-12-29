import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    functionHeldByArray: {
      source: `"use typeshade";
class P { a: f32 = 1.; }
class A {
  p: P = new P();
  g(): f32 {
    const fs = array<() => void, 1>((): void => { this.p = new P(); });
    const k = this.p; k.a = 5.;
    const u = fs[0]; u();
    return k.a * 10. + this.p.a;
  }
}
export function t(x: f32): f32 { return new A().g(); }`,
      call: { fn: 't', args: [0] },
      want: 51,
      now: { value: [11] },
      wantByReading:
        'array(...) has no JavaScript to run: k keeps the old object with 5, and this.p is a new one with 1.',
    },
    methodPassedWithoutItsObject: {
      source: `"use typeshade";
class P { a: f32 = 1.; }
class D { p: P = new P(); w(): void { this.p = new P(); } }
function run(f: () => void): void { f(); }
export function t(x: f32): f32 { const d = new D(); run(d.w); return d.p.a; }`,
      call: { fn: 't', args: [0] },
      want: { refused: 'any' },
      now: { value: [1] },
    },
    methodHeldWithoutItsObject: {
      source: `"use typeshade";
class P { a: f32 = 1.; }
class D { p: P = new P(); w(): void { this.p = new P(); } }
export function t(x: f32): f32 { const d = new D(); const w = d.w; w(); return d.p.a; }`,
      call: { fn: 't', args: [0] },
      want: { refused: 'any' },
      now: { value: [1] },
    },
    otherObjectOfTheClass: {
      source: `"use typeshade";
class P { a: f32 = 1.; }
class D { p: P = new P(); w: () => void = (): void => { this.p = new P(); }; }
function run(f: () => void): void { f(); }
export function t(x: f32): f32 { const d = new D(); const e = new D(); const k = d.p; k.a = 5.; run(e.w); return k.a * 10. + d.p.a; }`,
      call: { fn: 't', args: [0] },
      want: 55,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    functionThatDoesNothing: {
      source: `"use typeshade";
class P { a: f32 = 1.; }
class D { p: P = new P(); w: () => void = (): void => { this.p = new P(); }; }
function no(): void {}
function run(f: () => void): void { f(); }
export function t(x: f32): f32 { const a = new D(); const k = a.p; k.a = 5.; run(no); return k.a * 10. + a.p.a; }`,
      call: { fn: 't', args: [0] },
      want: 55,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    functionOfAnArrayCalledInPlace: {
      source: `"use typeshade";
class P { a: f32 = 1.; }
class A {
  p: P = new P();
  g(): f32 {
    const fs = array<() => void, 1>((): void => { this.p = new P(); });
    const k = this.p; k.a = 5.;
    fs[0]();
    return k.a * 10. + this.p.a;
  }
}
export function t(x: f32): f32 { return new A().g(); }`,
      call: { fn: 't', args: [0] },
      want: 51,
      now: { value: [11] },
      wantByReading:
        'array(...) has no JavaScript to run: k keeps the old object with 5, and this.p is a new one with 1.',
    },
  },
} satisfies IssueCase;
