// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { fragmentProgram, takesAsTypeScript } from '../../../testing/typescript-value.js';

const G =
  'type F = (a: f32) => f32;\n' +
  [1, 2, 3, 4]
    .map((n) => `function g${String(n)}(a: f32): f32 { return a + ${String(n)}.; }\n`)
    .join('') +
  [1, 2]
    .map((n) => `function k${String(n)}<T extends f32>(a: T): f32 { return ${String(n)}.; }\n`)
    .join('') +
  'function run(h: F): f32 { return h(0.); }\n';

type Case = readonly [name: string, before: string, body: string, want: number];

const takes = (cases: readonly Case[]): void => {
  for (const [name, before, body, want] of cases) {
    it(name, () => {
      takesAsTypeScript(fragmentProgram(`return ${body};`, G + before), 'f', [], want);
    });
  }
};

describe('two declarations that keep one emitted name', () => {
  takes([
    [
      'statics of two classes',
      'class A { static b_c: F = g1; }\nclass A_b { static c: F = g2; }\n',
      'A.b_c(1.) * 10. + A_b.c(1.)',
      23,
    ],
    [
      'a static that a method reads through this',
      'class A { static b_c: F = g1; }\n' +
        'class A_b { static c: F = g2; static r(): f32 { return this.c(1.); } }\n',
      'A.b_c(1.) * 10. + A_b.r()',
      23,
    ],
    [
      'a constant of the file and one of a namespace',
      'const N_q = g1;\nnamespace N { export const q = g2; }\n',
      'N_q(1.) * 10. + N.q(1.)',
      23,
    ],
    [
      'a function of the file and a constant of a namespace',
      'function N_q(a: f32): f32 { return a; }\nnamespace N { export const q = g2; }\n',
      'N_q(1.) * 10. + N.q(1.)',
      13,
    ],
    [
      'a number of the file and a constant of a namespace',
      'const N_q = 2.;\nnamespace N { export const q = g2; }\n',
      'N_q * 10. + N.q(1.)',
      23,
    ],
    [
      'one whose name only another class has',
      'class A { static b_c: F = g1; }\nclass A_b { static c: F = g2; }\n' +
        'class X { static c: F = g2; }\n',
      'A.b_c(1.) * 10. + X.c(1.)',
      23,
    ],
    [
      'one whose name a field of an interface has',
      'namespace N { export const q = g2; }\nconst N_q = g1;\n' +
        'interface S { N_q: f32 }\nfunction h(s: S): f32 { return s.N_q; }\n',
      'N.q(1.) * 10. + h({ N_q: 4. })',
      34,
    ],
    [
      'one that nothing reads',
      'const N_q = g1;\nnamespace N { export const q = g2; }\n',
      'N_q(1.)',
      2,
    ],
    [
      'two of one function',
      'const N_q = g1;\nnamespace N { export const q = g1; }\n',
      'N_q(1.) * 10. + N.q(1.)',
      22,
    ],
  ]);
});

const GENERIC = 'static q = k2;';
const MIXIN =
  'class A { x = 1.; }\n' +
  `function W<T extends new (...args: any[]) => {}>(X: T) { return class extends X { ${GENERIC} }; }\n` +
  'class C extends W(A) {}\n';

const PLACES: readonly (readonly [string, string, string, string])[] = [
  ['a class', 'C_q', `class C { ${GENERIC} }\n`, 'C.q'],
  ['a base class', 'A_q', `class A { ${GENERIC} }\nclass C extends A {}\n`, 'C.q'],
  ['a mixin', 'C_q', MIXIN, 'C.q'],
];

const TAKEN: readonly (readonly [string, (name: string) => string, string])[] = [
  ['a generic alias', (name) => `const ${name} = k1;\n`, '(0.)'],
  ['an alias', (name) => `const ${name} = g1;\n`, '(0.)'],
  ['a generic function', (name) => `function ${name}<T>(a: T): f32 { return 1.; }\n`, '(0.)'],
];

describe.each(PLACES)('a generic function named by %s', (_, emitted, place, read) => {
  it.each(TAKEN)('is read beside %s of its emitted name', (_kind, taken, call) => {
    const body = `return ${emitted}${call} * 10. + ${read}(0.);`;
    takesAsTypeScript(fragmentProgram(body, G + taken(emitted) + place), 'f', [], 12);
  });
  it('is read beside another name of the same function', () => {
    const body = `return ${emitted}(0.) * 10. + ${read}(0.);`;
    const before = `${G}const ${emitted} = k2;\n${place}`;
    takesAsTypeScript(fragmentProgram(body, before), 'f', [], 22);
  });
});

describe.each(PLACES.slice(0, 2))('a number beside the generic function that %s names', (...at) => {
  const [, emitted, place, read] = at;
  it('keeps its name, and the static takes another one', () => {
    const body = `return ${emitted} * 10. + ${read}(0.);`;
    takesAsTypeScript(fragmentProgram(body, `${G}const ${emitted} = 1.;\n${place}`), 'f', [], 12);
  });
});

describe('a number beside the generic function that a mixin names', () => {
  it('is refused', () => {
    bothRefuse(
      fragmentProgram('return C_q * 10. + C.q(0.);', `${G}const C_q = 1.;\n${MIXIN}`),
      'TS8023',
      '"C_q" is the emitted name of "C.q" and of another declaration; rename one of them.',
    );
  });
});

describe('two names of generic functions that a rename frees', () => {
  const WITH_NUMBER = [
    ...TAKEN,
    ['a number', (name: string) => `const ${name} = 1.;\n`, ''],
  ] as const;
  it.each(WITH_NUMBER)('are read beside %s of the file', (_kind, taken, call) => {
    const before = `${G}${taken('N_q')}namespace N { export const q = k2; }\n`;
    const body = `return N_q${call} * 10. + N.q(0.);`;
    takesAsTypeScript(fragmentProgram(body, before), 'f', [], 12);
  });
  takes([
    [
      'a private one and an exported one of a split namespace',
      'namespace N { const q = k1; export function r(): f32 { return q(0.); } }\n' +
        'namespace N { export const q = k2; }\n',
      'N.r() * 10. + N.q(0.)',
      12,
    ],
    [
      'a private one beside an inherited static',
      'class A { static q = k1; }\nclass C extends A {}\n' +
        'namespace C { const q = k2; export function r(): f32 { return q(0.); } }\n',
      'C.q(0.) * 10. + C.r()',
      12,
    ],
    [
      'one of a nested namespace',
      'namespace N { export const M_q = k1; export namespace M { export const q = k2; } }\n',
      'N.M_q(0.) * 10. + N.M.q(0.)',
      12,
    ],
  ]);
});

describe('two statics of one emitted name', () => {
  takes([
    [
      'where only one of them has a type for the generic function',
      'class A { static b_c = k1; }\nclass A_b { static c: F = k1; }\n',
      'A.b_c(1.) * 10. + A_b.c(1.)',
      11,
    ],
    [
      'that name one function',
      'class A { static b_c = g1; }\nclass A_b { static c = g1; }\n',
      'A.b_c(0.) * 10. + A_b.c(0.)',
      11,
    ],
    [
      'that name one generic function, one of them private',
      'class A { private static b_c = k1; }\nclass A_b { static c = k1; }\n',
      'A_b.c(0.)',
      1,
    ],
    [
      'that hold one instance of a generic function',
      'class A { static b_c: F = k1; }\nclass A_b { static c: F = k1; }\n',
      'A.b_c(0.) * 10. + A_b.c(0.)',
      11,
    ],
  ]);
});

describe('a generic function beside a declaration of a name it is emitted under', () => {
  takes([
    [
      'a static method',
      'function C_q<T>(a: T): f32 { return 1.; }\n' +
        'class C { static q(a: f32): f32 { return 2.; } }\n',
      'run(C_q) * 10. + run(C.q)',
      12,
    ],
    [
      'a constant with the name of an instance',
      'function kk<T>(a: T): f32 { return 1.; }\nconst kk_f32 = k2;\n',
      'kk(0.) * 10. + run(kk_f32)',
      12,
    ],
  ]);
  it('is read beside a generic static method', () => {
    const before =
      'function C_q<T>(a: T): f32 { return 1.; }\n' +
      'class C { static q<T>(a: T): f32 { return 2.; } }\nconst p = C.q;\n';
    takesAsTypeScript(fragmentProgram('return C_q(0.) * 10. + p(0.);', G + before), 'f', [], 12);
  });
});
