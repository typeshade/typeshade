import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class C { x: f32 = 7.; r(): f32 { go(); return this.x; } }
let c: C;
function go(): void { c.x = 9.; }
function f(): f32 { c = new C(); return c.r(); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8074'] },
    },
    fieldOfModuleObject: {
      source: `"use typeshade";
class C { x: f32 = 7.; r(): f32 { go(); return this.x; } }
class Q { c: C = new C(); }
let q: Q;
function go(): void { q.c.x = 9.; }
function f(): f32 { q = new Q(); return q.c.r(); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8074'] },
    },
    argumentWrites: {
      source: `"use typeshade";
class C { x: f32 = 7.; r(v: f32): f32 { return this.x + v; } }
let c: C;
function w(o: C): f32 { o.x = 9.; return 1.; }
function f(): f32 { c = new C(); return c.r(w(c)); }
`,
      call: { fn: 'f', args: [] },
      want: 10,
    },
    lostCallbackWrite: {
      source: `"use typeshade";
class C { x: f32 = 7.; r(g: () => void): f32 { const k = g; k(); return this.x; } }
let c: C;
function f(): f32 { c = new C(); const a = c.r(() => { c.x = 9.; }); return a * 1000. + c.x; }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8074'] },
    },
    replacedReceiver: {
      source: `"use typeshade";
class C { x: f32 = 7.; r(g: () => void): f32 { g(); return this.x; } }
let c: C;
function f(): f32 { c = new C(); return c.r(() => { c = new C(); c.x = 9.; }); }
`,
      call: { fn: 'f', args: [] },
      want: 7,
    },
    parameter: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
let gp: P;
function w(): void { gp.x = 5.; }
function g(q: P): f32 { w(); return q.x; }
function f(): f32 { gp = new P(); return g(gp); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8074'] },
    },
    ownMethodWrites: {
      source: `"use typeshade";
class C { x: f32 = 7.; r(): f32 { c.x = 9.; return this.x; } }
let c: C;
function f(): f32 { c = new C(); return c.r(); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8074'] },
    },
    staticField: {
      source: `"use typeshade";
class C { x: f32 = 7.; r(): f32 { go(); return this.x; } }
class Q { static c: C; }
function go(): void { Q.c.x = 9.; }
function f(): f32 { Q.c = new C(); return Q.c.r(); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8074'] },
    },
    cellParameter: {
      source: `"use typeshade";
class C { x: f32 = 7.; r(d: { go(): void }): f32 { d.go(); return this.x; } }
function f(): f32 { const c = new C(); const d = { go(): void { c.x = 9.; } }; return c.r(d); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8099'] },
    },
    interfaceParameter: {
      source: `"use typeshade";
interface D { go(): void }
class C { x: f32 = 7.; r(d: D): f32 { d.go(); return this.x; } }
function f(): f32 { const c = new C(); const d: D = { go(): void { c.x = 9.; } }; return c.r(d); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8099'] },
    },
    arrayOfFunctions: {
      source: `"use typeshade";
class C { x: f32 = 7.; r(d: array<() => void, 1>): f32 { d[0](); return this.x; } }
function f(): f32 { const c = new C(); const d: array<() => void, 1> = [() => { c.x = 9.; }]; return c.r(d); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8099'] },
    },
    parameterBesideCell: {
      source: `"use typeshade";
class P { x: f32 = 1.; }
interface T { b(): void }
function g(q: P, o: T): f32 { o.b(); return q.x; }
function f(): f32 { const p = new P(); const o: T = { b(): void { p.x += 4.; } }; return g(p, o); }
`,
      call: { fn: 'f', args: [] },
      want: { refused: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
