import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    functionFieldUnderAMethod: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;

class A { a: f32 = 0.; }
function M<T extends Ctor<A>>(Base: T) { return class extends Base { f = (): f32 => 10.; }; }
class D extends M(A) { f(): f32 { return 1.; } }
export function t(x: f32): f32 { return new D().f(); }`,
      call: { fn: 't', args: [0] },
      want: { refused: 'any' },
      now: { compiler: [], editor: ['typescript 2425'] },
    },
    staticFieldOfAMixin: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;

class A { a: f32 = 0.; }
function M<T extends Ctor<A>>(Base: T) { return class extends Base { static readonly k: f32 = 10.; }; }
class D extends M(A) {}
export function t(x: f32): f32 { return D.k; }`,
      call: { fn: 't', args: [0] },
      want: 10,
    },
    superStaticOfAReplacedMixinStatic: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;

class A { static readonly k: f32 = 1.; }
function M<T extends Ctor<A>>(Base: T) { return class extends Base { static readonly k: f32 = 10.; }; }
class D extends M(A) { static readonly k: f32 = 3.; static g(): f32 { return super.k; } }
export function t(x: f32): f32 { return D.g(); }`,
      call: { fn: 't', args: [0] },
      want: 10,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    superMethodInAFieldInitializer: {
      source: `"use typeshade";
class A { v(): f32 { return 10.; } }
class D extends A { c: f32 = super.v(); }
export function t(x: f32): f32 { return new D().c; }`,
      call: { fn: 't', args: [0] },
      want: 10,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    superMethodInAnArrowOfAMethod: {
      source: `"use typeshade";
class A { v(): f32 { return 10.; } }
class D extends A { m(): f32 { const g = (): f32 => super.v(); return g(); } }
export function t(x: f32): f32 { return new D().m(); }`,
      call: { fn: 't', args: [0] },
      want: 10,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    protectedMemberOfAFixedBase: {
      source: `"use typeshade";
class A { protected p: f32 = 10.; }
function M() { return class extends A {}; }
class D extends M() { g(): f32 { return this.p; } }
export function t(x: f32): f32 { return new D().g(); }`,
      call: { fn: 't', args: [0] },
      want: 10,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    superStaticOfAMixin: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;
class A { a: f32 = 0.; }
function M<T extends Ctor<A>>(Base: T) { return class extends Base { static readonly k: f32 = 10.; }; }
class D extends M(A) { static g(): f32 { return super.k; } }
export function t(x: f32): f32 { return D.g(); }`,
      call: { fn: 't', args: [0] },
      want: 10,
    },
    superStaticArrowOfAReplacedMixinStatic: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;
class A { static readonly k: () => f32 = (): f32 => 1.; }
function M<T extends Ctor<A>>(Base: T) { return class extends Base { static readonly k: () => f32 = (): f32 => 10.; }; }
class D extends M(A) { static readonly k: () => f32 = (): f32 => 3.; static g(): f32 { return super.k(); } }
export function t(x: f32): f32 { return D.g(); }`,
      call: { fn: 't', args: [0] },
      want: 10,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    twoClassesOfOneName: {
      source: `"use typeshade";
type Ctor<T> = new (...args: any[]) => T;
class R { a: f32 = 1.; }
class A { p: R = new R(); w(): void { } }
namespace Q { export class A { p: R = new R(); w(): void { this.p = new R(); } } }
function M<T extends Ctor<A>>(Base: T) { return class extends Base { m: f32 = 0.; }; }
class D extends M(A) { g(): f32 { const k = this.p; k.a = 7.; this.w(); return k.a; } }
export function t(x: f32): f32 { return new D().g(); }`,
      call: { fn: 't', args: [0] },
      want: 7,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
