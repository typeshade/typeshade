import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    methodOfTheDerivedClass: {
      source: `"use typeshade";
class B { static mk(): f32 { return 5.; } }
class D extends B { mk(): f32 { return 7.; } }
export function f(x: f32): f32 { return D.mk() + new D().mk() * 10.; }
`,
      call: { fn: 'f', args: [1] },
      want: 75,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
    staticOfTheDerivedClass: {
      source: `"use typeshade";
class B { mk(): f32 { return 5.; } }
class D extends B { static mk(): f32 { return 7.; } }
export function f(x: f32): f32 { return D.mk() + new D().mk() * 10.; }
`,
      call: { fn: 'f', args: [1] },
      want: 57,
      now: { compiler: ['typeshade TS8035'], editor: ['typeshade TS8035'] },
    },
  },
} satisfies IssueCase;
