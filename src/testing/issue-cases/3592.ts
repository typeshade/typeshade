import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class A { r: f32; constructor(g: () => f32) { this.r = g(); } }
function five(): f32 { return 5.; }
class B extends A { constructor() { super(five); } }
export function f(x: f32): f32 { return new B().r; }
`,
      call: { fn: 'f', args: [1] },
      want: 5,
      now: { compiler: ['typeshade TS8019'], editor: ['typeshade TS8019'] },
    },
    mixed: {
      source: `"use typeshade";
class A { r: f32; constructor(v: f32, g: () => f32) { this.r = v + g(); } }
function five(): f32 { return 5.; }
class B extends A { constructor() { super(1., five); } }
export function f(x: f32): f32 { return new B().r; }
`,
      call: { fn: 'f', args: [1] },
      want: 6,
      now: { compiler: ['typeshade TS8019'], editor: ['typeshade TS8019'] },
    },
    parameter: {
      source: `"use typeshade";
class A { r: f32; constructor(g: () => f32) { this.r = g(); } }
function five(): f32 { return 5.; }
class B extends A { constructor(g: () => f32) { super(g); } }
export function f(x: f32): f32 { return new B(five).r; }
`,
      call: { fn: 'f', args: [1] },
      want: 5,
      now: { compiler: ['typeshade TS8019'], editor: ['typeshade TS8019'] },
    },
    arrow: {
      source: `"use typeshade";
class A { r: f32; constructor(g: (v: f32) => f32) { this.r = g(2.); } }
class B extends A { constructor() { super((v) => v * 2.); } }
export function f(x: f32): f32 { return new B().r; }
`,
      call: { fn: 'f', args: [1] },
      want: 4,
      now: { compiler: ['typeshade TS8099'], editor: ['typeshade TS8099'] },
    },
  },
} satisfies IssueCase;
