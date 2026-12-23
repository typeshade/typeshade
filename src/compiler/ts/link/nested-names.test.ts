// Verifies: Rule 3.9 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt } from '../../../core/passes/opt/index.js';
import { NO_LIBRARY_WARNING, bothTake, type BothHalves } from '../../../testing/both-halves.js';
import { withSharedApi } from '../program/session.js';

type Files = Readonly<Record<string, string>>;

const MAIN = '/app/main.shade.ts';
const LIB = '/app/lib.shade.ts';
const OTHER = '/app/other.shade.ts';
const D = '"use typeshade";\n';

function typescriptValue(files: Files, x: number): unknown {
  const run = (file: string): Record<string, (x: number) => unknown> => {
    const js = withSharedApi((api) =>
      api.transpileModule(files[file]!, {
        compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
      }),
    ).outputText;
    const exports = {};
    new Function(`return (exports, require) => {${js}\n};`)()(exports, (name: string) =>
      run(`/app/${name.slice(2)}.ts`),
    );
    return exports;
  };
  return run(MAIN)['g']!(x);
}

function linked(files: Files, want: number): BothHalves {
  const halves = bothTake(files[MAIN]!, {
    fileName: MAIN,
    allowedWarnings: [NO_LIBRARY_WARNING],
    compile: { readDocument: (file) => files[file] },
  });
  expect(typescriptValue(files, 4)).toBe(want);
  const values = (['O0', 'O1', 'O2'] as const).flatMap((level) =>
    [compileModule, compileModuleJs].map((make) =>
      (make(optimizeAt(halves.result.module, level)).fns['g'] as (x: number) => unknown)(4),
    ),
  );
  expect(values).toEqual(Array(6).fill(want));
  return halves;
}

function gives(library: string, want: number): BothHalves {
  return linked(
    {
      [MAIN]: `${D}import { r } from './lib.shade';\nfunction q(n: i32): i32 { return 100; }\nexport function g(x: i32): i32 { return r(x) + q(1); }\n`,
      [LIB]: `${D}${library}\n`,
    },
    want,
  );
}

const FUNCTION = 'function q(n: i32): i32 { return 7; }';
const CONSTANT = 'const q: i32 = 7;';
const USES = 'export function r(n: i32): i32 { return p(n) + READ - 7; }';

const NESTED: readonly (readonly [string, string, number])[] = [
  [
    'a function',
    'const p = (n: i32): i32 => { const q = (m: i32): i32 => m * 6; return q(n); };',
    24,
  ],
  [
    'a function, in a function expression',
    'const p = function (n: i32): i32 { const q = (m: i32): i32 => m * 6; return q(n); };',
    24,
  ],
  ['a value', 'const p = (n: i32): i32 => { const q = n * 6; return q; };', 24],
  [
    'a let that is written',
    'const p = (n: i32): i32 => { let q = n; q = q * 6; q++; return q; };',
    25,
  ],
  [
    'a name of a pattern',
    'const p = (n: i32): i32 => { const [q, w] = [n * 6, n]; return q + w; };',
    28,
  ],
  [
    'a shorthand field',
    'interface S { q: i32 }\nconst p = (n: i32): i32 => { const q = n * 6; const s: S = { q }; return s.q; };',
    24,
  ],
  [
    'a counter of a loop',
    'const p = (n: i32): i32 => { let s = 0; for (let q = 0; q < n; q++) { s += q; } return s; };',
    6,
  ],
  [
    'a value of a block',
    'const p = (n: i32): i32 => { let s = 0; { const q = n * 6; s = q; } return s; };',
    24,
  ],
  [
    'a value of a nested arrow',
    'const p = (n: i32): i32 => { const w = (k: i32): i32 => { const q = k * 6; return q; }; return w(n); };',
    24,
  ],
  [
    'a value of a generic arrow',
    'const p = <T extends i32 | u32>(n: T): T => { const q = n; return q; };',
    4,
  ],
  [
    'a value, under satisfies',
    'const p = ((n: i32): i32 => { const q = n * 6; return q; }) satisfies (n: i32) => i32;',
    24,
  ],
  ['a parameter', 'const p = (q: i32): i32 => q * 6;', 24],
  [
    'a function declaration',
    'const p = (n: i32): i32 => { function q(m: i32): i32 { return m * 6; } return q(n); };',
    24,
  ],
];

describe('a name inside a top-level const of a library is no name of the file (#3171)', () => {
  it.each(NESTED)('%s, beside a function of that name', (_name, p, want) => {
    gives(`${p}\n${FUNCTION}\n${USES.replace('READ', 'q(n)')}`, want + 100);
  });

  it.each(NESTED)('%s, beside a constant of that name', (_name, p, want) => {
    gives(`${p}\n${CONSTANT}\n${USES.replace('READ', 'q')}`, want + 100);
  });

  it('writes the function of the file under its new name and calls the nested one', () => {
    const [, p] = NESTED[0]!;
    const { wgsl } = gives(`${p}\n${FUNCTION}\n${USES.replace('READ', 'q(n)')}`, 124).result;
    expect(wgsl).toContain('return p_q(n);');
    expect(wgsl).toContain('p(n) + lib_q(n)');
  });

  it.each([
    ['satisfies', 'satisfies (n: i32) => i32', ''],
    ['as', 'as (n: i32) => i32', ''],
    ['satisfies, at the top of the file', 'satisfies (n: i32) => i32', 'top'],
  ])('a function that calls itself under %s', (_name, claim, top) => {
    const q = `const q = function q(n: i32): i32 { return n <= 1 ? 1 : n * q(n - 1); } ${claim};`;
    gives(
      top === ''
        ? `export function r(n: i32): i32 { ${q} return q(n); }`
        : `${q}\nexport function r(n: i32): i32 { return q(n); }`,
      124,
    );
  });
});

describe('the own name of a function expression never hides an import whose emitted name is the same', () => {
  const F = 'function q(n: i32): i32 { return n + z; }';
  it.each([
    ['of the file', `const p = ${F};\nexport function g(x: i32): i32 { return p(x); }`],
    ['of a function', `export function g(x: i32): i32 { const p = ${F}; return p(x); }`],
    [
      'written as an argument',
      `function ap(f: (n: i32) => i32, n: i32): i32 { return f(n); }\nexport function g(x: i32): i32 { return ap(${F}, x); }`,
    ],
  ])('%s', (_name, body) => {
    linked(
      {
        [OTHER]: `${D}export const q: i32 = 1000;\n`,
        [MAIN]: `${D}import { q as z } from './other.shade';\n${body}\n`,
      },
      1004,
    );
  });
});

describe('a nested name never hides an import whose emitted name is the same', () => {
  const NAMESPACE =
    'namespace N { export const q: i32 = 3; export function f(n: i32): i32 { return q + z + n; } }\n';
  const SHAPES: readonly (readonly [string, string, number])[] = [
    ['a const', 'const p = (n: i32): i32 => { const q = n; return q + z; };', 1004],
    ['a const of a function', 'function p(n: i32): i32 { const q = n; return q + z; }', 1004],
    ['a parameter', 'const p = (q: i32): i32 => q + z;', 1004],
    [
      'a counter',
      'const p = (n: i32): i32 => { let s = 0; for (let q = 0; q < n; q++) { s += z + q; } return s; };',
      4006,
    ],
    ['a member of a namespace', `${NAMESPACE}const p = (n: i32): i32 => N.f(n) + N.q;`, 1010],
  ];

  for (const [beside, own, read] of [
    ['a function', FUNCTION, 'q(1)'],
    ['a constant', CONSTANT, 'q'],
  ] as const) {
    it.each(SHAPES)(`%s, beside ${beside} of the file`, (_name, p, want) => {
      linked(
        {
          [OTHER]: `${D}export const q: i32 = 1000;\nexport const w: i32 = 1;\n`,
          [LIB]: `${D}import { q as z } from './other.shade';\n${own}\n${p}\nexport function r(n: i32): i32 { return p(n) + ${read}; }\n`,
          [MAIN]: `${D}import { w } from './other.shade';\nimport { r } from './lib.shade';\nexport function g(x: i32): i32 { return r(x) + w; }\n`,
        },
        want + 8,
      );
    });
  }
});
