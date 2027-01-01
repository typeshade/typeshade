import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
namespace N { export function g(x: f32): f32 { return x / 2.; } }
function N_g(x: f32): f32 { return x * 2.; }
export function h(x: f32): f32 { return N.g(x) + N_g(x); }`,
      call: { fn: 'h', args: [5] },
      want: 12.5,
    },
    nestedNamespace: {
      source: `"use typeshade";
namespace A { export namespace B { export function g(x: f32): f32 { return x / 2.; } } export function B_g(x: f32): f32 { return x * 2.; } }
export function h(x: f32): f32 { return A.B.g(x) + A.B_g(x); }`,
      call: { fn: 'h', args: [5] },
      want: 12.5,
    },
    genericFunctions: {
      source: `"use typeshade";
namespace N { export function g<T extends f32>(x: T): f32 { return x / 2.; } }
function N_g<T extends f32>(x: T): f32 { return x * 2.; }
export function h(x: f32): f32 { return N.g(x) + N_g(x); }`,
      call: { fn: 'h', args: [5] },
      want: 12.5,
    },
    heldFunctions: {
      source: `"use typeshade";
namespace N { export const g = (x: f32): f32 => x / 2.; }
const N_g = (x: f32): f32 => x * 2.;
export function h(x: f32): f32 { return N.g(x) + N_g(x); }`,
      call: { fn: 'h', args: [5] },
      want: 12.5,
    },
    methodBesideFunction: {
      source: `"use typeshade";
class A { v: f32 = 1.; k(x: f32): f32 { return x / 2.; } }
function A_k(x: f32): f32 { return x * 2.; }
export function h(x: f32): f32 { return new A().k(x) + A_k(x); }`,
      call: { fn: 'h', args: [5] },
      want: 12.5,
    },
    staticMethodBesideFunction: {
      source: `"use typeshade";
class A { static k(x: f32): f32 { return x / 2.; } }
function A_k(x: f32): f32 { return x * 2.; }
export function h(x: f32): f32 { return A.k(x) + A_k(x); }`,
      call: { fn: 'h', args: [5] },
      want: 12.5,
    },
    namespaceConstant: {
      source: `"use typeshade";
namespace N { export const c: f32 = 1.; }
const N_c: f32 = 2.;
export function h(x: f32): f32 { return N.c + N_c * 10.; }`,
      call: { fn: 'h', args: [5] },
      want: 21,
    },
    staticFieldBesideConstant: {
      source: `"use typeshade";
class A { static c: f32 = 1.; }
const A_c: f32 = 2.;
export function h(x: f32): f32 { return A.c + A_c * 10.; }`,
      call: { fn: 'h', args: [5] },
      want: 21,
    },
    namespaceClass: {
      source: `"use typeshade";
namespace N { export class P { v: f32 = 1.; } }
class N_P { w: f32 = 2.; }
export function h(x: f32): f32 { return new N.P().v + new N_P().w * 10.; }`,
      call: { fn: 'h', args: [5] },
      want: 21,
    },
    getterBesideMethod: {
      source: `"use typeshade";
class A { v: f32 = 1.; get x(): f32 { return this.v; } get_x(): f32 { return 2.; } }
export function h(x: f32): f32 { const a = new A(); return a.x + a.get_x() * 10.; }`,
      call: { fn: 'h', args: [5] },
      want: 21,
    },
    staticAndInstance: {
      source: `"use typeshade";
class A {
  static of(v: f32): f32 { return v; }
  of(v: f32): f32 { return v * 2.; }
}
export function f(x: f32): f32 { return A.of(x) + new A().of(x) * 10.; }
`,
      call: { fn: 'f', args: [1] },
      want: 21,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    staticFieldAndMethod: {
      source: `"use typeshade";
class A { static m: f32 = 1.; m(): f32 { return 2.; } }
export function f(x: f32): f32 { return A.m + new A().m() * 10.; }
`,
      call: { fn: 'f', args: [1] },
      want: 21,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    privateAndPublic: {
      source: `"use typeshade";
class A { #m(): f32 { return 1.; } m(): f32 { return this.#m() + 2.; } }
export function f(x: f32): f32 { return new A().m(); }
`,
      call: { fn: 'f', args: [1] },
      want: 3,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
