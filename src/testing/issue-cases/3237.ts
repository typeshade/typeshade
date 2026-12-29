import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    functionFieldDeclaredAgain: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;

class A { a: f32 = 0.; }
function M<T extends Ctor<A>>(Base: T) { return class extends Base { f = (q: f32): f32 => q + 1.; m: f32 = this.f(1.); }; }
class D extends M(A) { override f = (q: f32): f32 => q + 2.; }
export function t(x: f32): f32 { return new D().m; }`,
      call: { fn: 't', args: [0] },
      want: 2,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    laterFieldWrittenByMixinInitializer: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;

class A { a: f32 = 0.; v(): f32 { return 0.; } }
function M<T extends Ctor<A>>(Base: T) { return class extends Base { m: f32 = this.v(); }; }
class D extends M(A) { d!: f32; override v(): f32 { this.d = 9.; return 1.; } }
export function t(x: f32): f32 { return new D().d; }`,
      call: { fn: 't', args: [0] },
      want: { refused: ['typeshade TS8035'] },
    },
    moduleVariableTakesThisDuringConstruction: {
      source: `"use typeshade";
let g: B;
class B { a: f32; b: f32 = 0.; constructor() { this.a = 1.; g = this; this.b = 5.; } }
export function t(x: f32): f32 { const o = new B(); return g.b; }`,
      call: { fn: 't', args: [0] },
      want: 5,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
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
    hiddenNameWithAWriteOfAnotherField: {
      source: `"use typeshade";
class B { b: f32 = 1.; c: f32 = 2.; }
let G: B;
function gg(): B { return G; }
function wc(p: B): f32 { G.c = 4.; return p.b; }
function add(o: B, v: f32): f32 { return o.b + v; }
function u(G: B): f32 { return add(gg(), wc(G)); }
export function t(x: f32): f32 { G = new B(); return u(new B()); }`,
      call: { fn: 't', args: [0] },
      want: 2,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
