import type { IssueCase } from '../issue-cases.js';

const CHAIN = Array.from({ length: 64 }, (_, i) => {
  const result = i === 63 ? 'o.a + k' : `f${i + 1}(o, k + 1.)`;
  return `function f${i}(o: A, k: f32): f32 { return ${result}; }`;
}).join('\n');

export default {
  forms: {
    sameLoopCounter: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function dbl(a: array<f32, 2>): void { for (let i = 0; i < 2; i++) { ga[i] = a[i] * 2.; } }
export function t(x: f32): f32 { dbl(ga); return ga[1]; }
`,
      call: { fn: 't', args: [0] },
      want: 4,
      now: { compiler: ['typeshade TS8074'], editor: ['typeshade TS8074'] },
    },
    setThroughClosure: {
      source: `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A {
  b: f32 = 5.;
  override v(): f32 { const set = (): void => { this.b = 3.; }; set(); return this.a + this.b; }
}
export function t(x: f32): f32 { return new B(x).t; }
`,
      call: { fn: 't', args: [2] },
      want: 5,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    replacedByCaller: {
      source: `"use typeshade";
let ga: array<f32, 2> = [1., 2.];
function wa(): void { ga.fill(9.); }
function rd(a: array<f32, 2>): f32 { wa(); return a[0]; }
function mid(a: array<f32, 2>): f32 { ga = [5., 6.]; return rd(a); }
export function t(x: f32): f32 { return mid(ga); }
`,
      call: { fn: 't', args: [0] },
      want: 1,
      now: { compiler: ['typeshade TS8074'], editor: ['typeshade TS8074'] },
    },
    setInForLoop: {
      source: `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A {
  b: f32 = 5.;
  override v(): f32 { for (let i = 0; i < 2; i++) { this.b = 3.; } return this.b; }
}
export function t(x: f32): f32 { return new B(x).t; }
`,
      call: { fn: 't', args: [2] },
      want: 3,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    setInCountingDownLoop: {
      source: `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A {
  b: f32 = 5.;
  override v(): f32 { for (let i = 3; i > 0; i--) { this.b = 3.; } return this.b; }
}
export function t(x: f32): f32 { return new B(x).t; }
`,
      call: { fn: 't', args: [2] },
      want: 3,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    setInWhileTest: {
      source: `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A {
  b: f32 = 5.;
  s(): f32 { this.b = 3.; return 2.; }
  override v(): f32 { let i = 0.; while (this.s() > i) { i += 1.; } return this.b; }
}
export function t(x: f32): f32 { return new B(x).t; }
`,
      call: { fn: 't', args: [2] },
      want: 3,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    readThatNeverRuns: {
      source: `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A {
  b: f32 = 5.;
  override v(): f32 { let r = this.a; for (let i = 0; i < 0; i++) { r += this.b; } return r; }
}
export function t(x: f32): f32 { return new B(x).t; }
`,
      call: { fn: 't', args: [2] },
      want: 2,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    parenthesizedTarget: {
      source: `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A {
  b: f32 = 5.;
  override v(): f32 { (this.b) = 3.; return this.b; }
}
export function t(x: f32): f32 { return new B(x).t; }
`,
      call: { fn: 't', args: [2] },
      want: 3,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    bothOperandsRan: {
      source: `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A {
  b: f32 = 5.;
  s(): f32 { this.b = 3.; return 2.; }
  override v(): f32 { if (this.a > 1. && this.s() > 0.) { return this.b; } return 0.; }
}
export function t(x: f32): f32 { return new B(x).t; }
`,
      call: { fn: 't', args: [2] },
      want: 3,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    arrowReadWhereDeclared: {
      source: `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A {
  b: f32 = 5.;
  override v(): f32 { const f = (): f32 => this.b; this.b = 2.; return f(); }
}
export function t(x: f32): f32 { return new B(x).t; }
`,
      call: { fn: 't', args: [2] },
      want: 2,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    setByNamespaceFunction: {
      source: `"use typeshade";
namespace K { export function g(o: B): void { o.b = 3.; } }
class A { t: f32 = 0.; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A {
  b: f32 = 5.;
  override v(): f32 { K.g(this); return this.b; }
}
export function t(x: f32): f32 { return new B(x).t; }
`,
      call: { fn: 't', args: [2] },
      want: 3,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    setInForTest: {
      source: `"use typeshade";
class A { t: f32 = 0.; constructor(public a: f32) { this.t = this.v(); } v(): f32 { return this.a; } }
class B extends A {
  b: f32 = 5.;
  s(): f32 { this.b = 3.; return 2.; }
  override v(): f32 { for (let i = 0.; i < this.s(); i++) { } return this.b; }
}
export function t(x: f32): f32 { return new B(x).t; }
`,
      call: { fn: 't', args: [2] },
      want: 3,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    longChainOfCalls: {
      source: `"use typeshade";
${CHAIN}
class A { t: f32 = 0.; constructor(public a: f32) { this.t = f0(this, 0.); } v(): f32 { return this.a; } }
class B extends A {
  b: f32 = 5.;
  override v(): f32 { return this.b; }
}
export function t(x: f32): f32 { return new B(x).t; }
`,
      call: { fn: 't', args: [2] },
      want: 65,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
