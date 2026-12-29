// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { fragmentProgram, takesAsTypeScript } from '../../../../testing/typescript-value.js';

const G =
  'type F = (a: f32) => f32;\n' +
  'function g1(a: f32): f32 { return a + 1.; }\nfunction g2(a: f32): f32 { return a + 2.; }\n';

const HELD = 'export function r(): f32 { return q(1.); }';
const READ = 'export function r(): f32 { return q; }';
const CALLED = 'export function r(): f32 { return q(); }';
const ONE = 'function q(): f32 { return 1.; }';
const CLASS = 'class q { x = 1.; m(): f32 { return this.x; } }';
const BUILT = 'export function r(): f32 { return new q().m(); }';
const two = (first: string, second: string): string =>
  `namespace N { ${first} }\nnamespace N { ${second} }\n`;

type Case = readonly [name: string, before: string, body: string, want: number];

const takes = (cases: readonly Case[]): void => {
  for (const [name, before, body, want] of cases) {
    it(name, () => {
      takesAsTypeScript(fragmentProgram(`return ${body};`, G + before), 'f', [], want);
    });
  }
};

describe('a private member and an exported one of two blocks', () => {
  takes([
    ['two function constants', two('const q = g1;', 'export const q = g2;'), 'N.q(1.)', 3],
    [
      'two function constants, the private one read in its block',
      two(`const q = g1; ${HELD}`, 'export const q = g2;'),
      'N.r() * 10. + N.q(1.)',
      23,
    ],
    [
      'the exported one first',
      two('export const q = g2;', `const q = g1; ${HELD}`),
      'N.r() * 10. + N.q(1.)',
      23,
    ],
    ['numbers', two(`const q = 5.; ${READ}`, 'export const q = 7.;'), 'N.r() * 10. + N.q', 57],
    [
      'functions',
      two(`${ONE} ${CALLED}`, 'export function q(): f32 { return 2.; }'),
      'N.r() * 10. + N.q()',
      12,
    ],
    [
      'arrow functions',
      two(
        `const q = (a: f32): f32 => a + 1.; ${HELD}`,
        'export const q = (a: f32): f32 => a + 2.;',
      ),
      'N.r() * 10. + N.q(1.)',
      23,
    ],
    [
      'classes',
      two(`${CLASS} ${BUILT}`, 'export class q { y = 2.; m(): f32 { return this.y; } }'),
      'N.r() * 10. + new N.q().m()',
      12,
    ],
    [
      'a function and a number',
      two(`${ONE} ${CALLED}`, 'export const q = 2.;'),
      'N.r() * 10. + N.q',
      12,
    ],
    [
      'a function and a function constant',
      two(`${ONE} ${CALLED}`, 'export const q = g2;'),
      'N.r() * 10. + N.q(1.)',
      13,
    ],
    [
      'a class and a number',
      two(`${CLASS} ${BUILT}`, 'export const q = 2.;'),
      'N.r() * 10. + N.q',
      12,
    ],
    [
      'a class and a function',
      two(`${CLASS} ${BUILT}`, 'export function q(): f32 { return 2.; }'),
      'N.r() * 10. + N.q()',
      12,
    ],
    [
      'a function constant and a compute entry',
      two(`const q = g1; ${HELD}`, '@compute([1]) export function q(): void {}'),
      'N.r()',
      2,
    ],
    [
      'an array length',
      two(
        'const q = 2; export function r(): f32 { const a: array<f32, q> = [1., 2.]; return a[1]; }',
        'export const q = 3;',
      ),
      'N.r() * 10. + f32(N.q)',
      23,
    ],
    ['an ambient constant', two('declare const q: f32;', 'export const q = 2.;'), 'N.q', 2],
    ['an ambient constant, second', two('export const q = 2.;', 'declare const q: f32;'), 'N.q', 2],
    ['an ambient class', two('declare class q { x: f32; }', 'export const q = 2.;'), 'N.q', 2],
  ]);
});

describe('private members of two blocks', () => {
  takes([
    [
      'function constants',
      two(`const q = g1; ${HELD}`, `const q = g2; ${HELD.replace('r()', 's()')}`),
      'N.r() * 10. + N.s()',
      23,
    ],
    [
      'three blocks',
      two(`const q = 1.; ${READ}`, `const q = 2.; ${READ.replace('r()', 's()')}`) +
        'namespace N { export const q = 3.; }\n',
      'N.r() * 100. + N.s() * 10. + N.q',
      123,
    ],
    [
      'a nested namespace',
      two(
        `export namespace M { const q = g1; ${HELD} }`,
        'export namespace M { export const q = g2; }',
      ),
      'N.M.r() * 10. + N.M.q(1.)',
      23,
    ],
    [
      'a private namespace and an exported one',
      two(
        'namespace M { export const q = 1.; } export function r(): f32 { return M.q; }',
        'export namespace M { export const q = 2.; }',
      ),
      'N.r() * 10. + N.M.q',
      12,
    ],
    [
      'a dotted namespace',
      `namespace N.M { const q = 1.; ${READ} }\nnamespace N.M { export const q = 2.; }\n`,
      'N.M.r() * 10. + N.M.q',
      12,
    ],
  ]);
});

describe('a member of a namespace and a member of a class', () => {
  const inner = (declared: string): string =>
    `${declared} export function r(): f32 { return m(1.); }`;
  takes([
    [
      'a static field and a private constant',
      `class A { static q: F = g1; }\nnamespace A { const q = g2; ${HELD} }\n`,
      'A.r() * 10. + A.q(1.)',
      32,
    ],
    [
      'a static number and a private number',
      `class A { static q = 1.; }\nnamespace A { const q = 2.; ${READ} }\n`,
      'A.r() * 10. + A.q',
      21,
    ],
    [
      'a method and a private function',
      `class A { x = 2.; q(): f32 { return this.x; } }\nnamespace A { ${ONE} ${CALLED} }\n`,
      'A.r() * 10. + new A().q()',
      12,
    ],
    [
      'a static accessor and a private function constant',
      `class A { static get q(): f32 { return 1.; } }\nnamespace A { const q = g2; ${HELD} }\n`,
      'A.r() * 10. + A.q',
      31,
    ],
    [
      'an inherited static field',
      `class A { static m: F = g1; }\nclass B extends A {}\nnamespace B { ${inner('const m = g2;')} }\n`,
      'B.m(1.) * 10. + B.r()',
      23,
    ],
    [
      'an inherited static method',
      `class A { static m(a: f32): f32 { return a + 1.; } }\nclass B extends A {}\nnamespace B { ${inner('function m(a: f32): f32 { return a + 2.; }')} }\n`,
      'B.m(1.) * 10. + B.r()',
      23,
    ],
    [
      'an inherited static arrow',
      `class A { static m = (a: f32): f32 => a + 1.; }\nclass B extends A {}\nnamespace B { ${inner('function m(a: f32): f32 { return a + 2.; }')} }\n`,
      'B.m(1.) * 10. + B.r()',
      23,
    ],
    [
      'a static field inherited through a mixin',
      'class A { static m: F = g1; }\n' +
        'function W<T extends AnyClass>(X: T) { return class extends X { w = 1.; }; }\n' +
        `class B extends W(A) {}\nnamespace B { ${inner('const m = g2;')} }\n`,
      'B.m(1.) * 10. + B.r()',
      23,
    ],
  ]);
});

describe('two paths that flatten to one name', () => {
  const under = (kept: string, inner: string): string =>
    `namespace N { ${kept} export namespace M { ${inner} } }\n`;
  takes([
    [
      'both exported',
      under('export const M_a = g1;', 'export const a = g2;'),
      'N.M.a(1.) * 10. + N.M_a(1.)',
      32,
    ],
    [
      'one private',
      under('const M_a = g1; export function r(): f32 { return M_a(1.); }', 'export const a = g2;'),
      'N.M.a(1.) * 10. + N.r()',
      32,
    ],
    [
      'functions',
      under('export function M_a(): f32 { return 1.; }', 'export function a(): f32 { return 2.; }'),
      'N.M.a() * 10. + N.M_a()',
      21,
    ],
  ]);
});

describe('a declaration at the top of the file and a member of a namespace', () => {
  takes([
    [
      'two classes',
      'class N_q { y = 3.; }\nnamespace N { export class q { x = 1.; z = 5.; } }\n',
      'new N.q().z * 10. + new N_q().y',
      53,
    ],
    [
      'an interface and a class',
      'interface N_q { y: f32 }\nnamespace N { export class q { x = 1.; z = 5.; } }\n' +
        'function u(a: N_q): f32 { return a.y; }\n',
      'new N.q().z * 10. + u({ y: 3. })',
      53,
    ],
    [
      'a function and a method of a class of a namespace',
      'function N_C_m(a: f32): f32 { return a; }\n' +
        'namespace N { export class C { x = 1.; m(a: f32): f32 { return a + 4.; } } }\n',
      'N_C_m(1.) * 10. + new N.C().m(1.)',
      15,
    ],
    [
      'a variable and a constant',
      'let N_q = 1.;\nnamespace N { export const q = 2.; }\n',
      'N_q * 10. + N.q',
      12,
    ],
  ]);

  it('leaves the name of an override, which the host sets', () => {
    const source =
      '"use typeshade";\nconst N_q: override<f32> = 1.;\nnamespace N { export const q = 2.; }\n' +
      '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {\n' +
      '  return vec4(N_q + N.q);\n}\n';
    const { result } = bothTake(source);
    expect(result.wgsl).toMatch(/override N_q\b/);
  });
});

describe('the emitted names', () => {
  const resultOf = (before: string, body: string) =>
    bothTake(fragmentProgram(`return ${body};`, G + before)).result;

  it('leaves the exported member its name and gives the private one a name of its own', () => {
    const { eval: run } = resultOf(
      two(`${ONE} ${CALLED}`, 'export function q(): f32 { return 2.; }'),
      'N.r() + N.q()',
    );
    expect(run('N_q', [])).toBe(2);
    expect(run('N_a_q', [])).toBe(1);
  });

  it('takes no name that another member flattens to', () => {
    const { eval: run } = resultOf(
      two(`${ONE} ${CALLED}`, 'export function q(): f32 { return 2.; }') +
        'namespace N { export namespace a { export function q(): f32 { return 3.; } } }\n',
      'N.r() * 100. + N.q() * 10. + N.a.q()',
    );
    expect(run('N_a_q', [])).toBe(3);
    expect(run('N_a_q_2', [])).toBe(1);
    expect(run('f', [])).toBe(123);
  });

  it('changes no name where the blocks share none', () => {
    const { module } = resultOf(
      two(
        `${ONE} ${CALLED}`,
        'function p(): f32 { return 2.; } export function s(): f32 { return p(); }',
      ),
      'N.r() + N.s()',
    );
    const names = module!.funcs.map((f) => f.name).filter((name) => name.startsWith('N_'));
    expect(names).toEqual(['N_q', 'N_r', 'N_p', 'N_s']);
  });
});

describe('what the author reads', () => {
  const exported = 'export const q = 7.;';

  it('shows the written name in a hover and in a sentence', () => {
    const { hover } = bothHalves(
      fragmentProgram(
        'return N.r();',
        two(`function q(a: f32): f32 { return a; } ${HELD}`, exported),
      ),
    );
    expect(hover('q(1.)')).toContain('function q(a: f32): f32');
    for (const [held, code, sentence] of [
      [
        'const q: f32 = vec2(1.);',
        'TS8003',
        'Module const "N_q" is declared f32 but its value is vec2.',
      ],
      ['const q = foo;', 'TS8022', 'Unknown identifier "foo".'],
    ] as const) {
      const source = fragmentProgram('return N.r();', two(`${held} ${READ}`, exported));
      const { compiler, editor } = bothHalves(source);
      expect(compiler).toContain(`typeshade ${code}: ${sentence}`);
      expect(editor).toContain(`typeshade ${code}: ${sentence}`);
    }
  });

  it('points at the written declaration', () => {
    const source = fragmentProgram('return N.r();', two(`${ONE} ${CALLED}`, exported));
    const made = bothTake(source).result.module!.funcs.find((f) => f.name === 'N_a_q');
    const at = made!.nameSpan!;
    expect(source.slice(at.start, at.start + at.length)).toBe('q');
    expect(at.start).toBe(source.indexOf('q()'));
  });
});

describe('what stays refused', () => {
  const duplicated = (before: string): void => {
    const { compiler, editor } = bothHalves(fragmentProgram('return N.q;', before));
    expect(compiler).toContain('typeshade TS8023: Duplicate module const "N_q".');
    expect(editor).toContain('typeshade TS8023: Duplicate module const "N_q".');
  };

  it('reports two exported constants of one name', () => {
    duplicated(two('export const q = 1.;', 'export const q = 2.;'));
  });

  it('reports two constants of one block', () => {
    duplicated(two('const q = 1.; const q = 2.;', 'export const q = 3.;'));
  });

  for (const [name, pattern] of [
    ['an array', 'const [q] = [g1];'],
    ['an object', 'const { q } = { q: g1 };'],
  ] as const) {
    it(`refuses a call of a function that ${name} pattern of a block names`, () => {
      bothRefuse(
        fragmentProgram('return N.r();', G + two(`${pattern} ${HELD}`, 'export const q = g2;')),
        'TS8004',
        '"q" is declared by a destructuring outside a function, which is not supported yet. ' +
          'Give it a declaration of its own, "const q = ...".',
      );
    });
  }
});

describe('a namespace of another file', () => {
  const E = G.replaceAll('type F', 'export type F').replaceAll('function', 'export function');
  const evaluates = (library: string, before: string, body: string, want: number): void => {
    const { result } = bothTake(fragmentProgram(`return ${body};`, before), {
      compile: { readDocument: () => `"use typeshade";\n${E}${library}` },
    });
    expect(result.eval('f', [])).toBe(want);
  };

  it('is read block by block', () => {
    evaluates(
      two(`const q = g1; ${HELD}`, 'export const q = g2;').replaceAll(
        'namespace',
        'export namespace',
      ),
      "import { N } from './lib.shade';\n",
      'N.r() * 10. + N.q(1.)',
      23,
    );
  });

  it('stands beside a namespace of the same name', () => {
    evaluates(
      two(`const q = 1.; ${READ}`, 'export const q = 2.;').replaceAll(
        'namespace',
        'export namespace',
      ),
      "import { N as L } from './lib.shade';\n" +
        two(`const q = 3.; ${READ}`, 'export const q = 4.;'),
      'L.r() * 1000. + L.q * 100. + N.r() * 10. + N.q',
      1234,
    );
  });

  for (const [name, imported, base] of [
    ['by name', "import { g2, A } from './lib.shade';\nconst h = g2;\n", 'A'],
    ['through its module', "import * as L from './lib.shade';\nconst h = L.g2;\n", 'L.A'],
  ] as const) {
    it(`keeps a static field that a class inherits ${name}`, () => {
      evaluates(
        'export class A { static m: F = g1; }\n',
        `${imported}class B extends ${base} {}\n` +
          'namespace B { const m = h; export function r(): f32 { return m(1.); } }\n',
        'B.m(1.) * 10. + B.r()',
        23,
      );
    });
  }
});
