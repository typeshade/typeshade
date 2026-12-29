// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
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

describe('a name built from the one that the linker made', () => {
  it('is written as the author wrote it', () => {
    const held = 'namespace N { class q { static k: f32 = vec2(3.); } }\n';
    const sentence = 'Module const "q_k" is declared f32 but its value is vec2.';
    for (const other of ['', 'namespace N { export const q = 2.; }\n']) {
      const { compiler, editor } = bothHalves(fragmentProgram('return 1.;', held + other));
      expect(compiler).toEqual([`typeshade TS8003: ${sentence}`]);
      expect(editor).toContain(`typeshade TS8003: ${sentence}`);
    }
  });
});

describe('an exported member beside a static of another path', () => {
  const M = 'namespace N { export namespace M { export const q = g2; } }\n';
  takes([
    [
      'the namespace member moves',
      `class N { static M_q: F = g1; }\n${M}`,
      'N.M_q(1.) * 10. + N.M.q(1.)',
      23,
    ],
    [
      'and so does a private constant of a third path',
      `class N { static M_q: F = g1; }\n${M}` +
        'namespace N { const M_q = 5.; export function r(): f32 { return M_q; } }\n',
      'N.r() * 100. + N.M_q(1.) * 10. + N.M.q(1.)',
      523,
    ],
  ]);
});

describe('which declaration keeps the name', () => {
  const nested = (n: number, tail = ''): string =>
    `namespace M { export function q(): f32 { return ${String(n)}.; } }${tail}`;
  const R = ' export function r(): f32 { return M.q(); }';
  const emits = (
    name: string,
    before: string,
    body: string,
    want: Readonly<Record<string, number>>,
  ): void => {
    it(name, () => {
      const { result } = bothTake(fragmentProgram(`return ${body};`, G + before));
      const got = Object.keys(want).map((fn) => [fn, result.eval(fn, [])]);
      expect(Object.fromEntries(got)).toEqual(want);
    });
  };
  emits(
    'the member of an exported namespace, not of a private one of its name',
    `namespace N { ${nested(1, R)} }\nnamespace N { export ${nested(2)} }\n`,
    'N.r() * 10. + N.M.q()',
    { f: 12, N_M_q: 2, N_M_a_q: 1 },
  );
  emits(
    'the member of a dotted namespace, not of a private one of its name',
    `namespace N { ${nested(1, R)} }\nnamespace N.M { export function q(): f32 { return 2.; } }\n`,
    'N.r() * 10. + N.M.q()',
    { f: 12, N_M_q: 2, N_M_a_q: 1 },
  );
  emits(
    'a visible member, not one that an exported namespace of a private one exports',
    'namespace N { namespace M { export namespace K { export function q(): f32 { return 1.; } } } ' +
      'export function r(): f32 { return M.K.q(); } }\n' +
      'namespace N { export function M_K_q(): f32 { return 2.; } }\n',
    'N.r() * 10. + N.M_K_q()',
    { f: 12, N_M_K_q: 2 },
  );
  emits(
    'a class of the file, not a namespace member before it',
    'namespace N_M { export function q(): f32 { return 1.; } }\n' +
      'class N { static M_q(): f32 { return 2.; } }\n',
    'N_M.q() * 10. + N.M_q()',
    { f: 12, N_M_q: 2, N_M_a_q: 1 },
  );
  emits(
    'an entry, not a function of a nested namespace',
    'namespace N { export namespace M { export function q(): f32 { return 2.; } } }\n' +
      'namespace N { @compute([1]) export function M_q(): void {} }\n',
    'N.M.q()',
    { f: 2, N_M_a_q: 2 },
  );
  emits(
    'each overload of a private function moves with it',
    'namespace N { function q(a: f32): f32; function q(a: f32, b: f32): f32; ' +
      'function q(a: f32, b?: f32): f32 { return a + 1.; } ' +
      'export function r(): f32 { return q(1.); } }\n' +
      'namespace N { export const q = g2; }\n',
    'N.r() * 10. + N.q(1.)',
    { f: 23, N_r: 2 },
  );
  emits(
    'a class in a block that exports the namespace of its name',
    'namespace N { export class q { x = 1.; } export namespace q { export const k = g1; } }\n' +
      'namespace N { class q { x = 2.; } export function r(): f32 { return new q().x; } }\n',
    'N.r() * 100. + new N.q().x * 10. + N.q.k(1.)',
    { f: 212 },
  );
});

describe('two declarations of one class or namespace', () => {
  for (const [name, member, other, read, sentence] of [
    ['constants', 'static q = 1.;', 'export const q = 2.;', 'N.q', 'Duplicate module const "N_q".'],
    [
      'functions',
      'static q(): f32 { return 1.; }',
      'export function q(): f32 { return 2.; }',
      'N.q()',
      '"N_q" is both the function "N_q" and the emitted name of "N.q"; rename one of them.',
    ],
  ] as const) {
    it(`${name} stay a duplicate`, () => {
      const { compiler, editor } = bothHalves(
        fragmentProgram(`return ${read};`, `class N { ${member} }\nnamespace N { ${other} }\n`),
      );
      expect(compiler).toEqual([`typeshade TS8023: ${sentence}`]);
      expect(editor).toContain(`typeshade TS8023: ${sentence}`);
    });
  }
});

describe('two statics of two classes beside a namespace', () => {
  it('stay refused, since no class of the file takes another name', () => {
    const { compiler, editor } = bothHalves(
      fragmentProgram(
        'return A.b_c() + A_b.c();',
        'class A { static b_c(): f32 { return 1.; } }\n' +
          'class A_b { static c(): f32 { return 2.; } }\nnamespace Z { export const k = 1.; }\n',
      ),
    );
    expect(compiler[0]).toBe(
      'typeshade TS8023: "A_b_c" is both the function "A_b_c" and the emitted name of "A_b.c"; ' +
        'rename one of them.',
    );
    expect(editor).toEqual([...compiler]);
  });
});

describe('a function that a destructuring names', () => {
  const UNSUPPORTED =
    '"h" is declared by a destructuring outside a function, which is not supported yet. ' +
    'Give it a declaration of its own, "const h = ...".';
  it('is read inside a function', () => {
    takesAsTypeScript(fragmentProgram('const [h] = [g1]; return h(1.);', G), 'f', [], 2);
  });
  it('is not said of a number that a function destructures, or of a constant', () => {
    for (const [before, body] of [
      ['', 'const [h] = [1.]; return h(1.);'],
      ['const h = 1.;\n', 'return h(1.);'],
    ] as const) {
      const { compiler, editor } = bothHalves(fragmentProgram(body, G + before));
      expect(compiler).toHaveLength(1);
      expect(compiler[0]).not.toContain(UNSUPPORTED);
      expect(editor).toContain(compiler[0]!);
    }
  });
  it('is said to come later where it does', () => {
    const { compiler, editor } = bothHalves(
      fragmentProgram('return 1.;', `${G}const k = h;\nconst [h] = [g1];\n`),
    );
    expect(compiler[0]).toBe(
      'typeshade TS8022: "h" is read before its declaration. Declare it above this line.',
    );
    expect(compiler.join()).not.toContain(UNSUPPORTED);
    expect(editor).toContain(compiler[0]!);
  });
});

describe('a member of a namespace of another file', () => {
  it('that only a type names keeps its block', () => {
    const { result } = bothTake(
      fragmentProgram(
        'return h({ x: 2. });',
        "import { N } from './lib.shade';\nfunction h(v: N.q): f32 { return v.x; }\n",
      ),
      {
        compile: {
          readDocument: () =>
            '"use typeshade";\nexport namespace N { export const p = 1.; }\n' +
            'export namespace N { export class q { x: f32; constructor(x: f32) { this.x = x; } } }\n',
        },
      },
    );
    expect(result.eval('f', [])).toBe(2);
  });
});

describe('an import alias in a file with such a pair', () => {
  const PAIR = 'namespace N { const q = 1.; }\nnamespace N { export const q = 2.; }\n';
  const ALIAS = '"import Z = N.q" is an import alias; a shader file names "N.q" where it reads it.';
  it('keeps its refusal', () => {
    bothRefuse(fragmentProgram('return 1.;', `${PAIR}import Z = N.q;\n`), 'TS8014', ALIAS);
  });
  it('and in a linked program', () => {
    bothRefuse(
      fragmentProgram(
        'return k;',
        "import { k } from './lib.shade';\nnamespace N { export const q = 2.; }\nimport Z = N.q;\n",
      ),
      'TS8014',
      ALIAS,
      { compile: { readDocument: () => '"use typeshade";\nexport const k = 1.;' } },
    );
  });
});
