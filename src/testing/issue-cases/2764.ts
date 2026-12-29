import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { c: f32 = 5.; }
class D extends C { q(): f32 { return 9.; } }
export function use(): f32 { return s[0].q(); }
interface H { b: B }
function j(c: C): f32 { const h: H = { b: c }; return h.b.v + c.q(); }
export function t(): f32 { return j(new D()) + j(new C()) * 100.; }
`,
      call: { fn: 't', args: [] },
      want: 210,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    listElement: {
      source: `"use typeshade";
declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { c: f32 = 5.; }
class D extends C { q(): f32 { return 9.; } }
export function use(): f32 { return s[0].q(); }
function j(c: C): f32 { const xs: array<B, 1> = [c]; return xs[0].v + c.q(); }
export function t(): f32 { return j(new D()) + j(new C()) * 100.; }
`,
      call: { fn: 't', args: [] },
      want: 210,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    classField: {
      source: `"use typeshade";
declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { c: f32 = 5.; }
class D extends C { q(): f32 { return 9.; } }
export function use(): f32 { return s[0].q(); }
class H { constructor(public b: B) {} }
function j(c: C): f32 { const h = new H(c); return h.b.v + c.q(); }
export function t(): f32 { return j(new D()) + j(new C()) * 100.; }
`,
      call: { fn: 't', args: [] },
      want: 210,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    methodOnField: {
      source: `"use typeshade";
declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { q(): f32 { return 9.; } }
export function use(): f32 { return s[0].q(); }
class U { k(b: B): f32 { return b.v; } }
class H { u: U = new U(); }
export function t(): f32 { const h = new H(); const c = new C(); return h.u.k(c); }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    constructorArgument: {
      source: `"use typeshade";
declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { q(): f32 { return 9.; } }
export function use(): f32 { return s[0].q(); }
class U { x: f32; constructor(b: B) { this.x = b.v; } }
export function t(): f32 { const c = new C(); return new U(c).x; }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    methodOnElement: {
      source: `"use typeshade";
declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { q(): f32 { return 9.; } }
export function use(): f32 { return s[0].q(); }
class U { k(b: B): f32 { return b.v; } }
export function t(): f32 { const h: array<U, 1> = [new U()]; const c = new C(); return h[0].k(c); }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    methodOnResult: {
      source: `"use typeshade";
declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { q(): f32 { return 9.; } }
export function use(): f32 { return s[0].q(); }
class U { k(b: B): f32 { return b.v; } }
function mk(): U { return new U(); }
export function t(): f32 { const c = new C(); return mk().k(c); }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    superMethod: {
      source: `"use typeshade";
declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { q(): f32 { return 9.; } }
export function use(): f32 { return s[0].q(); }
class U { k(b: B): f32 { return b.v; } }
class W extends U { m(c: C): f32 { return super.k(c); } }
export function t(): f32 { const c = new C(); return new W().m(c); }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    castReceiver: {
      source: `"use typeshade";
declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { q(): f32 { return 9.; } }
export function use(): f32 { return s[0].q(); }
class U { k(b: B): f32 { return b.v; } }
export function t(): f32 { const c = new C(); return (new U() as U).k(c); }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    qualifiedType: {
      source: `"use typeshade";
declare const s: storage<array<B>, "read">;
class B { v: f32 = 1.; q(): f32 { return this.v; } }
class C extends B { q(): f32 { return 9.; } }
export function use(): f32 { return s[0].q(); }
namespace N { export class U { k(b: B): f32 { return b.v; } } }
export function t(): f32 { const u: N.U = new N.U(); const c = new C(); return u.k(c); }
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
  },
} satisfies IssueCase;
