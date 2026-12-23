// Verifies: Rule 4.2 (docs/language-design.md; traced in reqs/).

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
    expect(reported(importing(entry, { 'lib.shade.ts': library }))).toEqual([
      ['lib.shade.ts', 'TS8099', builtinDeclarationSentence(name)],
    ]);
    bothRefuse(U + library, 'TS8099', builtinDeclarationSentence(name));
  });
});

describe('an imported name that is a builtin type name', () => {
  it.each([
    [
      'from a struct of another name',
      "import { S as vec3 } from './lib.shade';\nexport function f(v: vec3): f32 { return v.q; }",
      { 'lib.shade.ts': 'export interface S { q: f32 }' },
    ],
    [
      'from a name exported under it',
      "import { vec3 } from './mid.shade';\nexport function f(v: vec3): f32 { return v.q; }",
      {
        'mid.shade.ts': "export { S as vec3 } from './lib.shade';",
        'lib.shade.ts': 'export interface S { q: f32 }',
      },
    ],
  ])('%s is refused on the import', (_what, entry, libraries) => {
    const halves = importing(entry, libraries);
    const sentence = builtinDeclarationSentence('vec3');
    expect(halves.compiler).toEqual([`typeshade TS8099: ${sentence}`]);
    expect(halves.editor).toEqual(halves.compiler);
  });

  it.each([
    [
      'an alias of the same type, imported as it',
      "import { V3 as vec3 } from './lib.shade';\nexport function f(v: vec3): f32 { return v.x; }",
      { 'lib.shade.ts': 'export type V3 = vec3f;' },
    ],
    [
      'an alias of the same type through an import',
      "import { V3 } from './lib.shade';\ntype vec3 = V3;\nexport function f(v: vec3): f32 { return v.x; }",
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
