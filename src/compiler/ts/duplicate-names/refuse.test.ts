// Verifies: Rule 3.2
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake, type BothHalvesOptions } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';

const LIBRARY = `"use typeshade";
export const N: f32 = 100.;
export interface T { a: f32 }
export class C { a: f32 = 1.; }
`;

const options: BothHalvesOptions = {
  fileName: '/p/a.shade.ts',
  compile: {
    readDocument: (name) => (name === '/p/b.shade.ts' ? LIBRARY : undefined),
  },
};

const program = (declarations: string, body = 'return 1.;'): string =>
  `"use typeshade";\n${declarations}\nexport function f(): f32 { ${body} }\n`;

function bothSay(source: string, said: string): void {
  const halves = bothHalves(source, options);
  expect(halves.compiler).toEqual([`typeshade ${said}`]);
  expect(halves.editor).toContain(`typeshade ${said}`);
}

const TOP = 'one module-scope name means one thing.';

describe('one name for two declarations at the top of a file', () => {
  it.each([
    [
      'const N = (x: f32): f32 => x;\nconst N = (x: f32): f32 => x * 2.;',
      `"N" is declared twice as a module const; ${TOP} Rename one of them.`,
    ],
    [
      'const N: f32 = 1.;\nfunction N(): f32 { return 2.; }',
      `"N" is declared as a module const and as a function; ${TOP} Rename one of them.`,
    ],
    [
      'function N(): f32 { return 2.; }\nlet N: f32 = 1.;',
      `"N" is declared as a function and as a module variable; ${TOP} Rename one of them.`,
    ],
    [
      'declare const N: uniform<f32>;\nclass N { a: f32 = 1.; }',
      `"N" is declared as a resource and as a class; ${TOP} Rename one of them.`,
    ],
    [
      'declare const N: override<f32>;\nenum N { A = 1 }',
      `"N" is declared as an override and as an enum; ${TOP} Rename one of them.`,
    ],
    [
      'type N = f32;\ntype N = i32;',
      `"N" is declared twice as a type alias; ${TOP} Rename one of them.`,
    ],
    [
      'interface N { a: f32 }\nenum N { A = 1 }',
      `"N" is declared as an interface and as an enum; ${TOP} Rename one of them.`,
    ],
    [
      'const N: f32 = 1.;\nnamespace N { export const a: f32 = 1.; }',
      `"N" is declared as a module const and as a namespace; ${TOP} Rename one of them.`,
    ],
  ])('%s', (declarations, sentence) => {
    bothSay(program(declarations), `TS8023: ${sentence}`);
  });

  it('says a mistake once where another check names it', () => {
    for (const declarations of [
      'const N: f32 = 1.;\nconst N: f32 = 2.;',
      'const N: f32 = 1.;\nlet N: f32 = 2.;',
      'function N(): f32 { return 1.; }\nfunction N(): f32 { return 2.; }',
      'declare const N: override<f32>;\ndeclare const N: uniform<f32>;',
    ])
      expect(bothHalves(program(declarations), options).compiler).toHaveLength(1);
  });
});

describe('one name for an import and a declaration', () => {
  const imported = "import { N } from './b.shade.ts';\n";
  it.each([
    ['const N: f32 = 2.;', 'module const'],
    ['let N: f32 = 2.;', 'module variable'],
    ['function N(): f32 { return 2.; }', 'function'],
    ['class N { a: f32 = 1.; }', 'class'],
  ])('%s', (declaration, kind) => {
    bothSay(
      program(imported + declaration),
      `TS8023: "N" is imported and is declared as a ${kind}; ${TOP} ` +
        `Rename the ${kind}, or import "N" under another name.`,
    );
  });

  it('an import that is written twice', () => {
    bothSay(
      program(imported + imported),
      `TS8023: "N" is imported twice; ${TOP} Remove one import, or give one another name.`,
    );
  });

  it.each([
    [
      'a type beside a value',
      "import { T } from './b.shade.ts';\nconst T: f32 = 2.;",
      'return 2.;',
    ],
    ['a value beside a type', "import { N } from './b.shade.ts';\ntype N = f32;", 'return 2.;'],
    ['another name', "import { N as M } from './b.shade.ts';\nconst N: f32 = 2.;", 'return N;'],
  ])('takes %s', (_, declarations, body) => {
    const { result } = bothTake(program(declarations, body), options);
    expect(compileModule(result.module!).fns['f']!()).toBe(2);
  });
});

describe('declarations that merge', () => {
  const uneven = 'declarations that share a name are all exported or none is.';
  it('are all exported or none is', () => {
    bothSay(
      program('export function N(): f32 { return 1.; }\nnamespace N { export const a: f32 = 2.; }'),
      `TS8023: "N" is exported as a function and not as a namespace; ${uneven} ` +
        'Export both, or neither.',
    );
    bothSay(
      program(
        'namespace N { export const a: f32 = 1.; }\nexport namespace N { export const b: f32 = 2.; }',
      ),
      `TS8023: "N" is declared twice as a namespace, and only one of them is exported; ${uneven} ` +
        'Export both, or neither.',
    );
  });

  it.each([
    [
      'function N(): f32 { return 1.; }\nnamespace N { export const a: f32 = 1.; }',
      'return N() + N.a;',
    ],
    ['interface N { a: f32 }\nconst N = (a: f32): N => ({ a });', 'return N(2.).a;'],
    ['type N = f32;\nexport function N(): f32 { return 2.; }', 'return N();'],
    ['function N(a: f32): f32;\nfunction N(a: f32): f32 { return a; }', 'return N(2.);'],
  ])('%s', (declarations, body) => {
    const { result } = bothTake(program(declarations, body), options);
    expect(compileModule(result.module!).fns['f']!()).toBe(2);
  });
});

describe('one name for two declarations of a scope', () => {
  const LOCAL = 'one name of a scope means one thing. Rename one of them.';
  it.each([
    ['', 'const a = 2.; function a(): f32 { return 1.; } return a;', 'a const and as a function'],
    ['', 'let a = 2.; function a(): f32 { return 1.; } return a;', 'a variable and as a function'],
    [
      'function g(a: f32): f32 { function a(): f32 { return 1.; } return 1.; }',
      'return g(1.);',
      'a parameter and as a function',
    ],
    [
      'namespace A { export const a: f32 = 1.; export function a(): f32 { return 2.; } }',
      'return A.a;',
      'a const and as a function',
    ],
  ])('%s %s', (declarations, body, kinds) => {
    bothSay(program(declarations, body), `TS8023: "a" is declared as ${kinds}; ${LOCAL}`);
  });

  it.each([
    [
      'two functions',
      '',
      'function a(): f32 { return 1.; } function a(): f32 { return 2.; } return a();',
      'declared twice as a function',
    ],
    [
      'two clauses of a switch',
      'function g(x: i32): f32 { switch (x) { case 0: const a = 1.; return 1.; default: function a(): f32 { return 2.; } } return 1.; }',
      'return g(1);',
      'declared as a const and as a function',
    ],
    [
      'a destructured parameter',
      'interface P { a: f32 }\nfunction g({ a }: P): f32 { function a(): f32 { return 1.; } return 1.; }',
      'return g({ a: 1. });',
      'declared as a parameter and as a function',
    ],
    [
      'two blocks of a namespace',
      'namespace A { export const a: f32 = 1.; }\nnamespace A { export function a(): f32 { return 2.; } }',
      'return A.a;',
      'declared as a const and as a function',
    ],
  ])('%s', (_, declarations, body, kinds) => {
    bothSay(program(declarations, body), `TS8023: "a" is ${kinds}; ${LOCAL}`);
  });

  it('says each scope that declares a name twice', () => {
    const local = (name: string): string =>
      `function ${name}(): f32 { const a = 1.; function a(): f32 { return 1.; } return 1.; }`;
    expect(bothHalves(program(`${local('g')}\n${local('h')}`), options).compiler).toHaveLength(2);
  });

  it('says a clash of a namespace once', () => {
    const { compiler } = bothHalves(
      program('namespace A { export const a: f32 = 1.; export const a: f32 = 2.; }', 'return A.a;'),
      options,
    );
    expect(compiler).toEqual(['typeshade TS8023: Duplicate module const "A_a".']);
  });

  it('takes one name in two scopes', () => {
    const { result } = bothTake(
      program(
        'const a: f32 = 1.;\nfunction g(a: f32): f32 { { const a = 5.; } return a; }',
        '{ function h(): f32 { return 9.; } } function h(): f32 { return 1.; } ' +
          'if (h() > 0.) { const a = g(2.); return a; } return a;',
      ),
      options,
    );
    expect(compileModule(result.module!).fns['f']!()).toBe(2);
  });
});

describe('a static field that is declared twice', () => {
  it('is refused in both halves', () => {
    bothSay(
      program('class P { static a: f32 = 1.; static a: f32 = 2.; }', 'return P.a;'),
      'TS8035: Static field "a" is declared twice on "P"; a class has one static member of a name.',
    );
  });

  it('takes a static field beside a field, and one that a subclass declares again', () => {
    const { result } = bothTake(
      program(
        'class P { static a: f32 = 1.; a: f32 = 9.; }\nclass Q extends P { static a: f32 = 2.; }',
        'return Q.a;',
      ),
      options,
    );
    expect(compileModule(result.module!).fns['f']!()).toBe(2);
  });
});

describe('the files of a program', () => {
  const HOST = 'declare const h: extern<f32>;';
  const filesOf = (entry: string, library: string): BothHalvesOptions & { source: string } => ({
    source: `"use typeshade";\nimport { g } from './b.shade.ts';\n${entry}`,
    fileName: '/p/a.shade.ts',
    compile: {
      readDocument: (name) =>
        name === '/p/b.shade.ts'
          ? `"use typeshade";\n${library}`
          : name === '/p/c.ts'
            ? 'export interface T { a: number }'
            : undefined,
    },
  });

  it('may each declare one global of the host', () => {
    const { source, ...read } = filesOf(
      `${HOST}\nexport function f(): f32 { return g() + h; }`,
      `${HOST}\nexport function g(): f32 { return h; }`,
    );
    expect(bothHalves(source, read)).toMatchObject({ compiler: [], editor: [] });
  });

  it('are each read for a name that is declared twice', () => {
    const { source, ...read } = filesOf(
      'export function f(): f32 { return g(); }',
      'const K: f32 = 1.;\nfunction K(): f32 { return 2.; }\nexport function g(): f32 { return K(); }',
    );
    const { result } = bothHalves(source, read);
    expect(result.diagnostics.map((d) => [d.code, d.fileName, d.line])).toEqual([
      ['TS8023', '/p/b.shade.ts', 3],
    ]);
  });

  it('are read for the declarations that the module holds, as other mistakes are', () => {
    const { source, ...read } = filesOf(
      'export function f(): f32 { return g(); }',
      'const K: f32 = 1.;\nfunction K(): f32 { return 2.; }\nexport function g(): f32 { return 1.; }',
    );
    expect(bothHalves(source, read)).toMatchObject({ compiler: [], editor: [] });
  });

  it('say once that a plain file exports a type', () => {
    const { source, ...read } = filesOf(
      "import type { T } from './c.ts';\nconst T: f32 = 1.;\nexport function f(): f32 { return 1.; }",
      'export function g(): f32 { return 1.; }',
    );
    const { compiler } = bothHalves(source, read);
    expect(compiler).toHaveLength(1);
    expect(compiler[0]).toStartWith('typeshade TS8072');
  });
});
