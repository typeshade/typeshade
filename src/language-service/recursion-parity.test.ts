import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake, NO_LIBRARY_WARNING } from '../testing/both-halves.js';

const refusal = (name: string): string =>
  `typeshade TS8031: "${name}" calls itself and does not write its result type. A function in a call cycle writes its result type, which is not supported yet: write the result type of "${name}" (change 0163).`;

const bothRefuseOnce = (source: string, name: string): void => {
  const halves = bothHalves(source);
  expect(halves.compiler).toEqual([refusal(name)]);
  expect(halves.editor.filter((line) => line.startsWith('typeshade '))).toEqual([refusal(name)]);
};

for (const arg of ['n', 'n - 1']) {
  const m = arg.replace('n', 'm');
  const refused: readonly (readonly [string, string, string])[] = [
    [
      'a single recursive function',
      `"use typeshade";
function f(n: u32) { if (n > 0) { return 1; } return f(${arg}); }
export function t(n: u32): u32 { return u32(f(n)); }
`,
      'f',
    ],
    [
      'two mutually recursive functions',
      `"use typeshade";
function a(n: u32) { if (n > 0) { return 1; } return b(${arg}); }
function b(n: u32) { if (n > 0) { return 2; } return a(${arg}); }
export function t(n: u32): u32 { return u32(a(n)); }
`,
      'a',
    ],
    [
      'two mutually recursive namespaced functions',
      `"use typeshade";
namespace A { export function f(n: u32) { if (n > 0) { return 1; } return B.g(${arg}); } }
namespace B { export function g(n: u32) { if (n > 0) { return 2; } return A.f(${arg}); } }
export function t(n: u32): u32 { return u32(A.f(n)); }
`,
      'A_f',
    ],
    [
      'a namespaced function that calls itself',
      `"use typeshade";
namespace A { export function f(n: u32) { if (n > 0) { return 1; } return f(${arg}); } }
export function t(n: u32): u32 { return u32(A.f(n)); }
`,
      'A_f',
    ],
    [
      'a cycle of three functions',
      `"use typeshade";
function a(n: u32) { if (n > 0) { return 1; } return b(${arg}); }
function b(n: u32) { if (n > 0) { return 2; } return c(${arg}); }
function c(n: u32) { if (n > 0) { return 3; } return a(${arg}); }
export function t(n: u32): u32 { return u32(a(n)); }
`,
      'a',
    ],
    [
      'two mutually recursive nested functions',
      `"use typeshade";
function outer(n: u32): u32 {
  function a(m: u32) { if (m > 0) { return 1; } return b(${m}); }
  function b(m: u32) { if (m > 0) { return 2; } return a(${m}); }
  return u32(a(n));
}
export function t(n: u32): u32 { return outer(n); }
`,
      'outer_a',
    ],
    [
      'two mutually recursive methods',
      `"use typeshade";
class C {
  a(n: u32) { if (n > 0) { return 1; } return this.b(${arg}); }
  b(n: u32) { if (n > 0) { return 2; } return this.a(${arg}); }
}
export function t(n: u32): u32 { const c = new C(); return u32(c.a(n)); }
`,
      'C.a',
    ],
  ];
  for (const [label, source, name] of refused) {
    describe(`${label} (call argument \`${arg}\`)`, () => {
      it('both halves refuse the cycle with the same single error', () => {
        bothRefuseOnce(source, name);
      });
    });
  }

  const taken: readonly (readonly [string, string])[] = [
    [
      'a single recursive function that writes its result type',
      `"use typeshade";
function f(n: u32): u32 { if (n > 0) { return 1; } return f(${arg}); }
export function t(n: u32): u32 { return f(n); }
`,
    ],
    [
      'two mutually recursive functions, one writes its result type',
      `"use typeshade";
function a(n: u32) { if (n > 0) { return 1; } return b(${arg}); }
function b(n: u32): u32 { if (n > 0) { return 2; } return a(${arg}); }
export function t(n: u32): u32 { return u32(a(n)); }
`,
    ],
    [
      'two mutually recursive functions, both write their result type',
      `"use typeshade";
function a(n: u32): u32 { if (n > 0) { return 1; } return b(${arg}); }
function b(n: u32): u32 { if (n > 0) { return 2; } return a(${arg}); }
export function t(n: u32): u32 { return a(n); }
`,
    ],
    [
      'two mutually recursive namespaced functions that write their result type',
      `"use typeshade";
namespace A { export function f(n: u32): u32 { if (n > 0) { return 1; } return B.g(${arg}); } }
namespace B { export function g(n: u32): u32 { if (n > 0) { return 2; } return A.f(${arg}); } }
export function t(n: u32): u32 { return A.f(n); }
`,
    ],
    [
      'a cycle of three functions that write their result type',
      `"use typeshade";
function a(n: u32): u32 { if (n > 0) { return 1; } return b(${arg}); }
function b(n: u32): u32 { if (n > 0) { return 2; } return c(${arg}); }
function c(n: u32): u32 { if (n > 0) { return 3; } return a(${arg}); }
export function t(n: u32): u32 { return a(n); }
`,
    ],
    [
      'two mutually recursive methods, one writes its result type',
      `"use typeshade";
class C {
  a(n: u32) { if (n > 0) { return 1; } return this.b(${arg}); }
  b(n: u32): u32 { if (n > 0) { return 2; } return this.a(${arg}); }
}
export function t(n: u32): u32 { const c = new C(); return u32(c.a(n)); }
`,
    ],
  ];
  for (const [label, source] of taken) {
    describe(`${label} (call argument \`${arg}\`)`, () => {
      it('both halves take the cycle', () => {
        bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
      });
    });
  }
}

const getters = (written: boolean): string => `"use typeshade";
class C {
  x: u32 = 1;
  get a() { if (this.x > 0) { return 1; } return this.b; }
  get b()${written ? ': u32' : ''} { if (this.x > 0) { return 2; } return this.a; }
}
export function t(n: u32): u32 { const c = new C(); return u32(c.a); }
`;

describe('mutually recursive getters (#1298)', () => {
  it('both halves refuse the cycle of getters that write no result type with one error', () => {
    bothRefuseOnce(getters(false), 'C.a');
  });

  it('both halves take the cycle when one getter writes its result type', () => {
    bothTake(getters(true), { allowedWarnings: [NO_LIBRARY_WARNING] });
  });

  it('a getter that reads itself and writes no result type is refused alike', () => {
    bothRefuseOnce(
      `"use typeshade";
class C { x: u32 = 1; get a() { if (this.x > 0) { return 1; } return this.a; } }
export function t(n: u32): u32 { const c = new C(); return u32(c.a); }
`,
      'C.a',
    );
  });

  it('a getter that reads itself and writes its result type is taken alike', () => {
    bothTake(
      `"use typeshade";
class C { x: u32 = 1; get a(): u32 { if (this.x > 0) { return 1; } return this.a; } }
export function t(n: u32): u32 { const c = new C(); return c.a; }
`,
      { allowedWarnings: [NO_LIBRARY_WARNING] },
    );
  });
});

describe('a cycle beside a method of another class with the same name (#1298)', () => {
  const program = (written: string): string => `"use typeshade";
class A { a(n: u32)${written} { if (n > 0) { return 1; } return this.b(n); } b(n: u32)${written} { return this.a(n); } }
class B { a(n: u32) { return n; } }
export function t(n: u32): u32 { return u32(new B().a(n)); }
`;

  it('both halves report the one cycle of class A alike', () => {
    bothRefuseOnce(program(''), 'A.a');
  });

  it('both halves take the cycle of class A when it writes its result types', () => {
    bothTake(program(': u32'), { allowedWarnings: [NO_LIBRARY_WARNING] });
  });
});
