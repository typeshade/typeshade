import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    mixinFieldDeclaredWithNoValue: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;
class A { b: f32 = 1.; }
function M<T extends Ctor<A>>(Base: T) { return class extends Base { b!: f32; }; }
class D extends M(A) {}
export function t(x: f32): f32 { return new D().b; }`,
      call: { fn: 't', args: [0] },
      want: { refused: ['typeshade TS8035'] },
    },
    mixinOverrideField: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;
class A { b: f32 = 1.; }
function M<T extends Ctor<A>>(Base: T) { return class extends Base { override b: f32 = 6.; }; }
class D extends M(A) {}
export function t(x: f32): f32 { return new D().b; }`,
      call: { fn: 't', args: [0] },
      want: 6,
    },
    mixinFieldReachedEarly: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;
function id(o: D): D { return o; }
class B { t: f32 = 0.; constructor() { this.t = this.v(); } v(): f32 { return 0.; } }
function M<T extends Ctor<B>>(Base: T) { return class extends Base { m: f32 = 4.; }; }
class D extends M(B) { override v(): f32 { return id(this).m; } }
export function t(x: f32): f32 { return new D().t; }`,
      call: { fn: 't', args: [0] },
      want: { refused: ['typeshade TS8035'] },
    },
    moduleVariableKeepsTheObject: {
      source: `"use typeshade";
class A { t: f32 = 0.; constructor() { this.t = this.v(); } v(): f32 { return 0.; } }
let g: B;
class B extends A { b: f32; constructor(x: f32) { super(); this.b = x; } override v(): f32 { g = { ...this }; return 0.; } }
export function t(x: f32): f32 { const o = new B(x); return g.b; }`,
      call: { fn: 't', args: [3] },
      want: { refused: ['typeshade TS8035'] },
    },
    hiddenModuleVariable: {
      source: `"use typeshade";
class B { b: f32 = 2.; s(v: f32): f32 { return v; } w(v: f32): f32 { return this.b + v; } }
let G: B;
function gg(): B { return G; }
function wg(v: f32): f32 { G.b = 0.; return v; }
function u(G: B): f32 { return gg().w(wg(G.s(2.))) + G.b; }
export function t(x: f32): f32 { G = new B(); return u(new B()); }`,
      call: { fn: 't', args: [0] },
      want: 4,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    lengthOfArrayWithNoValue: {
      source: `"use typeshade";
function id(o: D): D { return o; }
class B { t: f32 = 0.; constructor() { this.t = this.v(); } v(): f32 { return 0.; } }
class D extends B { l!: array<f32, 2>; override v(): f32 { return f32(id(this).l.length); } }
export function t(x: f32): f32 { return new D().t; }`,
      call: { fn: 't', args: [0] },
      want: { refused: 'any' },
      now: { value: [2] },
    },
    callThatGivesBackItsArgumentOrANewObject: {
      source: `"use typeshade";
class B { b: f32 = 1.; s(v: f32): f32 { this.b += 1.; return v; } w(v: f32): f32 { return this.b * 10. + v; } }
function nw(q: B): B { q = new B(); return q; }
export function t(x: f32): f32 { const o = new B(); return nw(o).w(o.s(x)); }`,
      call: { fn: 't', args: [3] },
      want: 13,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    methodThatGivesThisOnOnePath: {
      source: `"use typeshade";
class B { b: f32 = 1.; s(v: f32): f32 { this.b += 1.; return v; } w(v: f32): f32 { return this.b * 10. + v; } or(k: f32): B { if (k > 0.) { return this; } return new B(); } }
export function t(x: f32): f32 { const o = new B(); return o.or(0.).w(o.s(x)); }`,
      call: { fn: 't', args: [3] },
      want: 13,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
    loopTheCompilerCannotCount: {
      source: `"use typeshade";
function id(o: B): B { return o; }
class B { b: f32; constructor() { let i = 0; while (i < 3) { this.b = 2.; i++; } this.b = id(this).b + 1.; } }
export function t(x: f32): f32 { return new B().b; }`,
      call: { fn: 't', args: [0] },
      want: 3,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    mixinPrivateMethodReachedEarly: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;
function id(o: D): D { return o; }
class B { t: f32 = 0.; constructor() { this.t = this.v(); } v(): f32 { return 0.; } }
function M<T extends Ctor<B>>(Base: T) { return class extends Base { #h(): f32 { return 4.; } w(): f32 { return this.#h(); } }; }
class D extends M(B) { override v(): f32 { return id(this).w(); } }
export function t(x: f32): f32 { return new D().t; }`,
      call: { fn: 't', args: [0] },
      want: { refused: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
