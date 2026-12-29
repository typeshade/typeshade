// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';
import { fragmentProgram, takesAsTypeScript } from '../../../../testing/typescript-value.js';

const G =
  'type F = (a: f32) => f32;\n' +
  [1, 2, 3, 4]
    .map((n) => `function g${String(n)}(a: f32): f32 { return a + ${String(n)}.; }\n`)
    .join('');

type Case = readonly [name: string, before: string, body: string, want: number];

const takes = (cases: readonly Case[]): void => {
  for (const [name, before, body, want] of cases) {
    it(name, () => {
      takesAsTypeScript(fragmentProgram(`return ${body};`, G + before), 'f', [], want);
    });
  }
};

const adds = (n: number): string => `static m(a: f32): f32 { return a + ${String(n)}.; }`;
const HELD_M = 'const m = g3; export function r(): f32 { return m(1.); }';

describe('a private member beside a static that several bases declare', () => {
  takes([
    [
      'a chain of three',
      `class A { ${adds(1)} }\nclass B extends A { ${adds(2)} }\nclass C extends B {}\n` +
        `namespace C { ${HELD_M} }\n`,
      'C.r() * 10. + C.m(1.)',
      43,
    ],
    [
      'a chain of four, each with the member',
      `class A { ${adds(1)} }\nclass B extends A { ${adds(2)} }\n` +
        `class D extends B { ${adds(4)} }\nclass C extends D {}\nnamespace C { ${HELD_M} }\n`,
      'C.r() * 10. + C.m(1.)',
      45,
    ],
    [
      'static arrow functions',
      'class A { static m = (a: f32): f32 => a + 1.; }\n' +
        'class B extends A { static m = (a: f32): f32 => a + 2.; }\nclass C extends B {}\n' +
        `namespace C { ${HELD_M} }\n`,
      'C.r() * 10. + C.m(1.)',
      43,
    ],
    [
      'overloads',
      'class A { static m(a: f32): f32; static m(a: f32, b: f32): f32; ' +
        'static m(a: f32, b?: f32): f32 { return a + 1.; } }\nclass C extends A {}\n' +
        `namespace C { ${HELD_M} }\n`,
      'C.r()',
      4,
    ],
    [
      'the class declares it itself',
      `class A { ${adds(1)} }\nclass C extends A { ${adds(2)} }\nnamespace C { ${HELD_M} }\n`,
      'C.r() * 10. + C.m(1.)',
      43,
    ],
  ]);
});

describe('a static read beside one that a base declares', () => {
  takes([
    [
      'the arrow of the class, not the one of the base of its base',
      'class A { static m = (a: f32): f32 => a + 3.; }\nclass B extends A {}\n' +
        `class C extends B { static m = (a: f32): f32 => a + 1.; }\nnamespace C { ${HELD_M} }\n`,
      'C.r() * 10. + C.m(1.)',
      42,
    ],
    [
      'through this, the method of the class and not the constant of its base',
      `class A { static m: F = g2; }\nclass C extends A { ${adds(4)} ` +
        'static s(): f32 { return this.m(1.); } }\n',
      'C.s()',
      5,
    ],
    [
      'an inherited constant, not the static of a private class',
      'class O { x = 1.; static M_q: F = g1; }\nclass N extends O {}\n' +
        'namespace N { class M { x = 1.; static q: F = g2; } ' +
        'export function r(): f32 { return new M().x; } }\n',
      'N.M_q(1.) * 10. + N.r()',
      21,
    ],
    [
      'the method of a mixin over a base with one',
      `class A { x = 1.; ${adds(1)} }\n` +
        'function W<T extends new (...args: any[]) => {}>(X: T) ' +
        `{ return class extends X { ${adds(4)} }; }\n` +
        `class C extends W(A) {}\nnamespace C { ${HELD_M} }\n`,
      'C.r() * 10. + C.m(1.)',
      45,
    ],
  ]);
  it('an imported chain', () => {
    const lib =
      `"use typeshade";\nexport class A { ${adds(1)} }\n` +
      `export class B extends A { ${adds(2)} }\n`;
    const { result } = bothTake(
      fragmentProgram(
        'return C.r() * 10. + C.m(1.);',
        `import { B } from './lib.shade';\n${G}class C extends B {}\nnamespace C { ${HELD_M} }\n`,
      ),
      { compile: { readDocument: () => lib } },
    );
    expect(result.eval('f', [])).toBe(43);
  });
});

describe('the names that a class gives', () => {
  const P = 'namespace C { const m = g2; export function r(): f32 { return m(1.); } }\n';
  const mixin = (body: string): string =>
    'function W<T extends new (...args: any[]) => {}>(X: T) ' +
    `{ return class extends X { ${body} }; }\n`;
  takes([
    [
      'an overloaded static of its own',
      'class C { static m(a: f32): f32; static m(a: f32, b: f32): f32; ' +
        `static m(a: f32, b?: f32): f32 { return a + 4.; } }\n${P}`,
      'C.r() * 10. + C.m(1.)',
      35,
    ],
    [
      'a static that only the mixin declares',
      `class A { x = 1.; }\n${mixin(adds(4))}class C extends W(A) {}\n${P}`,
      'C.r() * 10. + C.m(1.)',
      35,
    ],
    [
      'a static of the class that the mixin takes',
      `class A { x = 1.; ${adds(4)} }\n${mixin('')}class C extends W(A) {}\n${P}`,
      'C.r() * 10. + C.m(1.)',
      35,
    ],
    [
      'a static through a constant that holds the class of a mixin',
      `class A { x = 1.; ${adds(4)} }\n${mixin('')}const K = W(A);\nclass C extends K {}\n${P}`,
      'C.r() * 10. + C.m(1.)',
      35,
    ],
    [
      'a private static that a base declares',
      'class A { x = 1.; static #m(a: f32): f32 { return a + 4.; } ' +
        `static t(): f32 { return A.#m(1.); } }\nclass C extends A {}\n${P}`,
      'C.r() * 10. + A.t()',
      35,
    ],
    [
      'an inherited static method beside an exported function',
      `class A { ${adds(4)} }\nclass C extends A {}\n` +
        'namespace C { export function m(a: f32): f32 { return a + 2.; } }\n',
      'C.m(1.) * 10. + A.m(1.)',
      35,
    ],
    [
      'a method beside an exported constant',
      'class C { x = 4.; m(a: f32): f32 { return a + this.x; } }\n' +
        'namespace C { export const m = g2; }\n',
      'C.m(1.) * 10. + new C().m(1.)',
      35,
    ],
    [
      'an inherited method beside an exported constant',
      'class A { x = 4.; m(a: f32): f32 { return a + this.x; } }\nclass C extends A {}\n' +
        'namespace C { export const m = g2; }\n',
      'C.m(1.) * 10. + new C().m(1.)',
      35,
    ],
  ]);

  it('a static method that a base of another file declares', () => {
    const { result } = bothTake(
      fragmentProgram(
        'return C.r() * 10. + C.m(1.);',
        `import * as L from './lib.shade';\n${G}class C extends L.A {}\n${P}`,
      ),
      { compile: { readDocument: () => `"use typeshade";\nexport class A { ${adds(4)} }\n` } },
    );
    expect(result.eval('f', [])).toBe(35);
  });

  describe('a function field that a class inherits beside a member of a nested namespace', () => {
    const BASE = 'class Base { x = 1.; static b: F = g1; }\nclass N_M extends Base { y = 1.; }\n';
    takes([
      [
        'a constant that names a generic function',
        `function k<T>(a: T): f32 { return 7.; }\n${BASE}` +
          'namespace N { export namespace M { export const b = k; } }\n',
        'N.M.b(1.) * 10. + N_M.b(1.)',
        72,
      ],
      [
        'a function',
        `${BASE}namespace N { export namespace M { export function b(a: f32): f32 { return a + 5.; } } }\n`,
        'N.M.b(1.) * 10. + N_M.b(1.)',
        62,
      ],
      [
        'a generic function',
        `${BASE}namespace N { export namespace M { export function b<T>(a: T): f32 { return 7.; } } }\n`,
        'N.M.b(1.) * 10. + N_M.b(1.)',
        72,
      ],
    ]);
  });

  for (const [name, member] of [
    ['an inherited field', 'static m = 4.;'],
    ['an inherited getter', 'static get m(): f32 { return 4.; }'],
  ] as const) {
    it(`${name} is no name of the class, so the member keeps its own`, () => {
      const { result } = bothTake(
        fragmentProgram(
          'return C.r() * 10. + C.m;',
          `class A { ${member} }\nclass C extends A {}\n` +
            'namespace C { function m(): f32 { return 3.; } ' +
            'export function r(): f32 { return m(); } }\n',
        ),
      );
      expect(result.eval('f', [])).toBe(34);
      expect(result.eval('C_m', [])).toBe(3);
    });
  }

  it('a getter of its own is none either', () => {
    const { result } = bothTake(
      fragmentProgram(
        'return C.r() * 10. + C.m;',
        'class C { static get m(): f32 { return 4.; } }\n' +
          'namespace C { function m(): f32 { return 3.; } ' +
          'export function r(): f32 { return m(); } }\n',
      ),
    );
    expect(result.eval('f', [])).toBe(34);
    expect(result.eval('C_m', [])).toBe(3);
  });

  it('a class that replaces an inherited method keeps its name', () => {
    const { result } = bothTake(
      fragmentProgram(
        'return new N.q().m(1.);',
        'namespace N { export class A { x = 1.; m(a: f32): f32 { return a + this.x; } } ' +
          'export class q extends A { m(a: f32): f32 { return a + 4.; } } }\n',
      ),
    );
    expect(result.eval('f', [])).toBe(5);
    expect(result.module!.funcs.map((fn) => fn.name)).toContain('N_q_m');
  });

  const W =
    'class A { x = 1.; static q = 9.; }\nfunction W<T extends new (...args: any[]) => {}>(X: T) ' +
    '{ return class extends X { static q = 8.; }; }\n';
  const SPLIT = 'namespace C { const q = 3.; export function r(): f32 { return q; } }\n';

  it('a field of a mixin is one beside a private constant', () => {
    const before = `${W}class C extends W(A) {}\n${SPLIT}`;
    takesAsTypeScript(fragmentProgram('return C.q * 10. + C.r();', before), 'f', [], 83);
  });

  it('a field that an exported constant hides leaves the constant its name', () => {
    const { result } = bothTake(
      fragmentProgram(
        'return C.q * 10. + C.r();',
        `${W}class C extends W(A) {}\n${SPLIT}namespace C { export const q = 4.; }\n`,
      ),
    );
    expect(result.eval('f', [])).toBe(43);
    expect(result.wgsl).toContain('const C_q: f32 = 4.0;');
  });

  it('an exported constant over an inherited static gives no other value beside a method', () => {
    const { compiler, editor } = bothHalves(
      fragmentProgram(
        'return C.r();',
        `${G}class A { x = 1.; static m: F = g1; static r(): f32 { return this.m(1.); } }\n` +
          'class C extends A { m(a: f32): f32 { return a + 7.; } }\n' +
          'namespace C { export const m = g2; }\n',
      ),
    );
    expect(compiler).toHaveLength(1);
    expect(editor).toEqual([...compiler]);
  });

  it('two classes that extend each other are refused', () => {
    const { compiler, editor } = bothHalves(
      fragmentProgram(
        'return 1.;',
        'class A extends B {}\nclass B extends A {}\nnamespace A { const q = 1.; }\n',
      ),
    );
    expect(compiler[0]).toContain('TS8010: "A" extends itself');
    expect(editor).toContain(compiler[0]!);
  });
});
