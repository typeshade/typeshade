import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    closureOverParameter: {
      source: `"use typeshade";
type T1 = (a: f32) => f32;
type T2 = (a: f32, b: f32) => f32;
export function f(): f32 {
  let mk: (z: f32, g: T2) => T1 = (z, g) => (q) => g(q, z);
  const a = mk(2., (q, i) => q + i);
  return a(3.);
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 5,
      now: { throws: 'Maximum call stack size exceeded.' },
    },
    closureHandedToALocal: {
      source: `"use typeshade";
type T0 = () => f32;
type T1 = (a: f32) => f32;
interface A { f: T0 }
interface B { f: T1 }
interface S { u: T0; v: T1 }
class K {
  k = 2.;
  via(f: T1): f32 {
    const lo = (z: f32): f32 => f(z) + this.k;
    return lo(this.k) + ua({ f: () => f(this.k) });
  }
}
function ua(x: A): f32 { return x.f(); }
function ub(x: B): f32 { return x.f(2.); }
function us(x: S): f32 { return x.v(x.u()); }
function gho(x: f32, f: T1, g: T0): f32 {
  const lo = (c: T0): f32 => c() + f(x);
  return lo(g) + ub({ f }) + lo(() => g() + 1.);
}
export function f(): f32 {
  return gho(1., (a) => a, () => 1.);
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 7,
      now: { throws: 'Maximum call stack size exceeded.' },
    },
    arrowThatCallsWithAnArrow: {
      source: `"use typeshade";
type T0 = () => f32;
type T1 = (a: f32) => f32;
interface B { f: T1 }
function ub(x: B): f32 { return x.f(2.); }
function b<T>(x: T, h: T0): f32 { return ub({ f: (v) => h() }); }
function c(g: T1): f32 { return ub({ f: g }) + g(b(2., () => 1.)); }
export function f(): f32 {
  return ub({ f: (v) => c((w) => w) });
}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 3,
      now: { throws: 'Maximum call stack size exceeded.' },
    },
  },
} satisfies IssueCase;
