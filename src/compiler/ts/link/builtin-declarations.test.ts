// Verifies: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { compileTsSources } from '../module.js';
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { builtinDeclarationSentence } from '../type-map/builtin-declarations.js';

const U = '"use typeshade";\n';

const importing = (entry: string, libraries: Readonly<Record<string, string>>) =>
  bothHalves(U + entry, {
    compile: {
      readDocument: (file) => {
        const text = libraries[file.slice(file.lastIndexOf('/') + 1)];
        return text === undefined ? undefined : U + text;
      },
    },
  });

const reported = (halves: ReturnType<typeof bothHalves>) =>
  halves.result.diagnostics.map((d) => [d.fileName, d.code, d.message]);

describe('a declaration of a builtin type name in an imported file', () => {
  it.each([
    [
      'a private interface',
      'vec3',
      'interface vec3 { x: f32; y: f32; z: f32 }\nexport function g(): f32 { return 1.; }',
      "import { g } from './lib.shade';\nexport function f(v: vec3): f32 { return g() + v.x; }",
    ],
    [
      'an enum',
      'f32',
      'export enum f32 { A }\nexport function g(x: i32): i32 { return x; }',
      "import { g } from './lib.shade';\nexport function f(a: i32): i32 { return g(a); }",
    ],
    [
      'an interface imported under another name',
      'vec3',
      'export interface vec3 { q: f32 }',
      "import { vec3 as V } from './lib.shade';\nexport function f(v: V, w: vec3): f32 { return v.q + w.x; }",
    ],
    [
      'an interface imported under its name',
      'vec3',
      'export interface vec3 { q: f32 }',
      "import { vec3 } from './lib.shade';\nexport function f(v: vec3): f32 { return v.q; }",
    ],
    [
      'an interface that an imported function takes',
      'vec3',
      'export interface vec3 { x: f32 }\nexport function h(v: vec3): f32 { return v.x; }',
      "import { h } from './lib.shade';\nexport function f(a: f32): f32 { return h({ x: a }); }",
    ],
    [
      'a type parameter',
      'builtin',
      'export function g<builtin>(a: builtin): builtin { return a; }',
      "import { g } from './lib.shade';\nexport function f(a: f32): f32 { return g(a); }",
    ],
  ])('%s is refused in the library only', (_what, name, library, entry) => {
    const halves = importing(entry, { 'lib.shade.ts': library });
    expect(reported(halves)).toEqual([
      ['lib.shade.ts', 'TS8099', builtinDeclarationSentence(name)],
    ]);
    expect(halves.editor).toEqual([]);
    bothRefuse(U + library, 'TS8099', builtinDeclarationSentence(name));
  });
});

const GENERIC = 'export class S<T> { q: i32 = 1; w: T; constructor(w: T) { this.w = w; } }';
const importingGeneric = (argument: string) =>
  importing(
    `import { S as vec3 } from './lib.shade';\nexport function f(v: vec3<${argument}>): i32 { return v.q; }`,
    { 'lib.shade.ts': GENERIC },
  );
const NO_COMPONENT = "typeshade TS8022: .q — 'q' is not a component (xyzw / rgba).";

describe('a generic class imported under a vector name stays taken', () => {
  it('takes it with an argument that is no element type', () => {
    bothTake(
      `${U}import { S as vec3 } from './lib.shade';\nexport function f(v: vec3<vec2u>): i32 { return v.q; }`,
      { compile: { readDocument: () => U + GENERIC } },
    );
  });

  it.each(['i32', 'u32', 'f64'])(
    'compiles vec3<%s>, where the editor alone reads the builtin',
    (argument) => {
      const halves = importingGeneric(argument);
      expect(halves.compiler).toEqual([]);
      expect(halves.editor).toEqual([NO_COMPONENT]);
    },
  );

  it('compiles vec3<f32>, where the editor alone drops the argument', () => {
    const halves = importingGeneric('f32');
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([
      "typescript 2314: Generic type 'S<T>' requires 1 type argument(s).",
      'typeshade TS8019: "vec3" takes 1 type argument(s), got 0.',
      'typeshade TS8022: Unknown field "q" on S.',
    ]);
  });
});

const STRUCT = 'export interface K { q: f32 }';
const CLASS = 'export class K { q: f32 = 0. }';
const ENUM = 'export enum K { A, B }';
const ALIAS = 'export type K = vec2u;';

describe('an import under a builtin type name that reads the file type stays taken', () => {
  it.each(['vec3', 'f32', 'mat3', 'sampler', 'builtin', 'location'])(
    'takes a struct, a class, an enum and an alias imported as %s',
    (name) => {
      for (const [library, result, body, emitted] of [
        [STRUCT, 'f32', 'return a.q;', 'fn f(a: K)'],
        [CLASS, 'f32', 'return a.q;', 'fn f(a: K)'],
        [ENUM, 'i32', 'return i32(a);', 'fn f(a: i32)'],
        [ALIAS, 'u32', 'return a.x;', 'fn f(a: vec2<u32>)'],
      ] as const) {
        const written = name === result ? 'vec2f' : result;
        const out = written === result ? body : `return vec2f(${body.slice(7, -1)});`;
        const halves = importing(
          `import { K as ${name} } from './lib.shade';\nexport function f(a: ${name}): ${written} { ${out} }`,
          { 'lib.shade.ts': library },
        );
        expect([halves.compiler, halves.editor]).toEqual([[], []]);
        expect(halves.result.wgsl).toContain(emitted);
      }
    },
  );

  it('takes a value call of the builtin beside an imported struct of its name', () => {
    const halves = importing(
      "import { K as vec3 } from './lib.shade';\nexport function f(a: vec3): vec3f { return vec3(a.q); }",
      { 'lib.shade.ts': STRUCT },
    );
    expect([halves.compiler, halves.editor]).toEqual([[], []]);
    expect(halves.result.wgsl).toContain('fn f(a: K) -> vec3<f32>');
  });

  it.each([
    [
      'an alias of the same type through an import',
      "import { V3 } from './lib.shade';\ntype vec3 = V3;\nexport function f(v: vec3): f32 { return v.x; }",
      { 'lib.shade.ts': 'export type V3 = vec3f;' },
    ],
    [
      'an alias of the same type through a namespace import',
      "import * as L from './lib.shade';\nexport type vec3 = L.V3;\nexport function f(v: vec3): f32 { return v.x; }",
      { 'lib.shade.ts': 'export type V3 = vec3f;' },
    ],
    [
      'a function under a type name',
      "import { g as f32 } from './lib.shade';\nexport function f(a: f32): f32 { return a + f32(); }",
      { 'lib.shade.ts': 'export function g(): f32 { return 1.; }' },
    ],
  ])('takes %s', (_what, entry, libraries) => {
    const halves = importing(entry, libraries);
    expect([halves.compiler, halves.editor]).toEqual([[], []]);
    expect(halves.result.wgsl).toBeDefined();
  });

  it('takes a file of its own that only declares an alias of the same type', () => {
    bothTake(`${U}export type V3 = vec3f;\n`);
  });
});

const DECLARED = 'export interface vec3 { q: f32 }';
const LIBRARY_G = 'export function g(): f32 { return 1.; }';

const VEC_USES: readonly (readonly [string, string])[] = [
  ['a local', 'export function f(): f32 { const a: vec3 = { q: 1. }; return a.q + g(); }'],
  [
    'a module constant',
    'const k: vec3 = { q: 1. };\nexport function f(): f32 { return k.q + g(); }',
  ],
  [
    'a storage binding',
    'declare const s: storage<vec3>;\nexport function f(): f32 { return s.q + g(); }',
  ],
  [
    'a uniform binding',
    'declare const u: uniform<vec3>;\nexport function f(): f32 { return u.q + g(); }',
  ],
  [
    'a class field',
    'class C { v: vec3; w: f32 = 0. }\nexport function f(c: C): f32 { const d = c.v; return d.q + c.w + g(); }',
  ],
  [
    'a function result',
    'function h(): vec3 { return { q: 1. }; }\nexport function f(): f32 { const b = h(); return b.q + g(); }',
  ],
];

const ENUM_DECLARED = 'export enum f32 { A }';
const ENUM_G = 'export function g(): i32 { return 1; }';
const ENUM_USE =
  'export function f(): i32 { const e: f32 = f32.A; let k: f32 = e; k = e; return g(); }';

describe('the uses of a refused name report nothing more', () => {
  it.each(VEC_USES)('%s, declared in the entry', (_what, use) => {
    const halves = importing(`import { g } from './lib.shade';\n${DECLARED}\n${use}`, {
      'lib.shade.ts': LIBRARY_G,
    });
    const refusal = [`typeshade TS8099: ${builtinDeclarationSentence('vec3')}`];
    expect(halves.compiler).toEqual(refusal);
    expect(halves.editor).toEqual(refusal);
  });

  it.each(VEC_USES)('%s, declared in the library', (_what, use) => {
    const halves = importing(`import { g, vec3 } from './lib.shade';\n${use}`, {
      'lib.shade.ts': `${DECLARED}\n${LIBRARY_G}`,
    });
    expect(reported(halves)).toEqual([
      ['lib.shade.ts', 'TS8099', builtinDeclarationSentence('vec3')],
    ]);
    expect(halves.editor).toEqual([]);
  });

  it('an enum local, declared in the entry', () => {
    const halves = importing(`import { g } from './lib.shade';\n${ENUM_DECLARED}\n${ENUM_USE}`, {
      'lib.shade.ts': ENUM_G,
    });
    const refusal = [`typeshade TS8099: ${builtinDeclarationSentence('f32')}`];
    expect(halves.compiler).toEqual(refusal);
    expect(halves.editor).toEqual(refusal);
  });

  it('an enum local, declared in the library', () => {
    const halves = importing(`import { g, f32 } from './lib.shade';\n${ENUM_USE}`, {
      'lib.shade.ts': `${ENUM_DECLARED}\n${ENUM_G}`,
    });
    expect(reported(halves)).toEqual([
      ['lib.shade.ts', 'TS8099', builtinDeclarationSentence('f32')],
    ]);
    expect(halves.editor).toEqual([]);
  });

  it('a builtin of the refused name in the entry, which imports another name', () => {
    const halves = importing(
      "import { g } from './lib.shade';\nexport function f(): i32 { const a: f32 = 1.; return i32(a) + g(); }",
      { 'lib.shade.ts': `enum f32 { A }\n${ENUM_G}` },
    );
    expect(reported(halves)).toEqual([
      ['lib.shade.ts', 'TS8099', builtinDeclarationSentence('f32')],
    ]);
    expect(halves.editor).toEqual([]);
  });
});

describe('a file with no import or export among the files of a program', () => {
  it.each([
    ['type f32 = i32;', 1],
    ['class vec3 { q: f32 = 0. }\nclass vec3 { q: f32 = 0. }', 2],
    ['interface vec3 {}\ninterface vec3 {}', 0],
    ['interface vec3 { xy: vec2 }', 0],
    ['interface vec3 { q: f32 }', 1],
  ])('%s', (source, reports) => {
    const { diagnostics } = compileTsSources(
      [
        { fileName: 'a.shade.ts', source: `${U}export function f(a: f32): f32 { return a; }` },
        { fileName: 's.shade.ts', source: U + source },
      ],
      'a.shade.ts',
    );
    expect(diagnostics.map((d) => [d.code, d.fileName])).toEqual(
      Array.from({ length: reports }, () => ['TS8023', 's.shade.ts']),
    );
  });
});
